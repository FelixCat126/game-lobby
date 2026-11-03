import test from 'node:test';
import assert from 'node:assert/strict';
import { BOARD, CHARACTERS, EXPANSION_BOARD, METROPOLIS_BOARD } from '../src/monopoly/data.js';
import { MAPS, getMap } from '../src/monopoly/maps.js';
import {
  getDioramaTheme,
  renderDioramaBuilding,
  renderDioramaDecor,
  renderDioramaLot,
  renderPawnAvatar
} from '../src/monopoly/diorama.js';

function assertValidSvg(markup) {
  assert.ok(markup.includes('<svg'), '应包含 SVG 根元素');
  assert.ok(!/undefined|NaN/.test(markup), 'SVG 不应包含未计算值');
  assert.ok(!/<script|(?:href|src)=["']https?:/i.test(markup), '模型不得依赖脚本或外部资源');
}

test('微缩景观：全部 100 格与 0–5 级建筑都能生成有效 SVG', () => {
  for (const tile of [...BOARD, ...EXPANSION_BOARD, ...METROPOLIS_BOARD]) {
    const variants = new Set();
    for (let houses = 0; houses <= 5; houses += 1) {
      const markup = renderDioramaBuilding({ ...tile, houses });
      assertValidSvg(markup);
      variants.add(markup);
    }
    if (tile.type === 'street') assert.equal(variants.size, 6, `${tile.name} 的六档建筑应有六种外观`);
    else assert.equal(variants.size, 1, `${tile.name} 特殊建筑不应随房屋数变化`);
  }
});

test('微缩景观：未开发地标不会误标 HOTEL，五级酒店才显示酒店招牌', () => {
  const shanghai = BOARD.find((tile) => tile.id === 'royal-bay');
  const empty = renderDioramaBuilding({ ...shanghai, name: '上海', houses: 0 });
  const hotel = renderDioramaBuilding({ ...shanghai, name: '上海', houses: 5 });
  assert.ok(!empty.includes('HOTEL'));
  assert.ok(hotel.includes('HOTEL'));
});

test('微缩景观：所有权旗帜、抵押底座和六张地图装饰完整', () => {
  const empty = renderDioramaLot(false, false);
  const owned = renderDioramaLot(true, false);
  const mortgaged = renderDioramaLot(true, true);
  assert.ok(!empty.includes('var(--owner-color)'));
  assert.ok(owned.includes('var(--owner-color)'));
  assert.ok(mortgaged.includes('#a7a9a4'));
  for (const pack of MAPS) {
    const markup = renderDioramaDecor(getMap(pack.id));
    assertValidSvg(markup);
    assert.ok(markup.includes('mnp-decor-0'), `${pack.name} 缺少特色装饰`);
  }
});

test('微缩景观：八位角色拥有差异化头像与地图主题', () => {
  const avatars = new Set();
  for (const character of CHARACTERS) {
    const markup = renderPawnAvatar(character.id);
    assertValidSvg(markup);
    assert.ok(markup.includes('var(--player-color)'));
    avatars.add(markup);
  }
  assert.equal(avatars.size, CHARACTERS.length, '角色头像不应只是换名字');
  const oceans = new Set(MAPS.map((pack) => getDioramaTheme(pack.id).oceanA));
  assert.equal(oceans.size, MAPS.length, '各地图应有独立海面色调');
});
