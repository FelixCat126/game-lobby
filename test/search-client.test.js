import test from 'node:test';
import assert from 'node:assert/strict';
import { createSearchClient, SEARCH_CANCELLED } from '../src/shared/searchClient.js';

class FakeWorker {
  static instances = [];
  constructor() {
    this.posted = [];
    this.terminated = false;
    FakeWorker.instances.push(this);
  }
  postMessage(message) {
    this.posted.push(message);
  }
  respond(result, epoch = this.posted.at(-1).epoch) {
    this.onmessage?.({ data: { epoch, result } });
  }
  terminate() {
    this.terminated = true;
  }
}

test('Worker 搜索：只接收当前 epoch 的结果，取消后旧结果不落地', async () => {
  const original = globalThis.Worker;
  globalThis.Worker = FakeWorker;
  FakeWorker.instances = [];
  try {
    const client = createSearchClient('./workers/fake.js');
    const first = client.request({ value: 1 });
    const worker = FakeWorker.instances[0];
    const firstEpoch = worker.posted[0].epoch;
    const second = client.request({ value: 2 });
    assert.equal(await first, SEARCH_CANCELLED, '被新请求取代的旧搜索标记为取消');

    const secondEpoch = worker.posted[1].epoch;
    worker.respond({ value: 99 }, firstEpoch);
    worker.respond({ value: 2 }, secondEpoch);
    assert.deepEqual(await second, { value: 2 }, '只接受最新 epoch 的结果');

    const third = client.request({ value: 3 });
    client.cancel();
    assert.equal(await third, SEARCH_CANCELLED, '重启/销毁取消在途搜索');
    worker.respond({ value: 3 });
    client.destroy();
    assert.equal(worker.terminated, true);
  } finally {
    globalThis.Worker = original;
  }
});

test('Worker 创建失败：request 返回 null，由调用方同步回退', async () => {
  const original = globalThis.Worker;
  class BrokenWorker {
    constructor() {
      throw new Error('unsupported');
    }
  }
  globalThis.Worker = BrokenWorker;
  try {
    const client = createSearchClient('./workers/fake.js');
    assert.equal(await client.request({ value: 1 }), null);
    assert.equal(client.failed, true);
    client.destroy();
  } finally {
    globalThis.Worker = original;
  }
});
