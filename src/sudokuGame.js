const PUZZLES = [
  {
    puzzle: '530070000600195000098000060800060003400803001700020006060000280000419005000080079',
    solution: '534678912672195348198342567859761423426853791713924856961537284287419635345286179'
  },
  {
    puzzle: '009000010320001400000000053700480000080006040000039005630000000001800064040000500',
    solution: '459723816327651489816948253793485621185276943264139785638594172571862394942317568'
  }
];

function pickPuzzle() {
  return PUZZLES[Math.floor(Math.random() * PUZZLES.length)];
}

export function createSudokuGame(root) {
  root.innerHTML = `
    <section class="panel sudoku-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">已填</span>
          <strong data-role="filled">0/81</strong>
        </div>
        <div class="stat-card">
          <span class="label">错误</span>
          <strong data-role="errors">0</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="actions">
        <button data-action="new" type="button">换一题</button>
        <button data-action="clear" type="button">清空可填项</button>
      </div>

      <div class="sudoku-board" data-role="board"></div>

      <p class="help">点击空格输入 1-9，系统会高亮错误项，全部正确后自动完成。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const filledEl = root.querySelector('[data-role="filled"]');
  const errorsEl = root.querySelector('[data-role="errors"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const newButton = root.querySelector('[data-action="new"]');
  const clearButton = root.querySelector('[data-action="clear"]');

  let puzzle = pickPuzzle();
  let values = [];

  function loadPuzzle() {
    puzzle = pickPuzzle();
    values = puzzle.puzzle.split('');
    renderBoard();
  }

  function countErrors() {
    let errors = 0;
    for (let index = 0; index < 81; index += 1) {
      const value = values[index];
      if (value !== '0' && value !== puzzle.solution[index]) {
        errors += 1;
      }
    }
    return errors;
  }

  function countFilled() {
    return values.filter((value) => value !== '0').length;
  }

  function isComplete() {
    return values.join('') === puzzle.solution;
  }

  function syncStatus() {
    const filled = countFilled();
    const errors = countErrors();
    filledEl.textContent = `${filled}/81`;
    errorsEl.textContent = String(errors);

    if (isComplete()) {
      statusEl.textContent = '已完成';
      document.body.dataset.status = 'gameover';
    } else if (errors > 0) {
      statusEl.textContent = '有错误';
      document.body.dataset.status = 'paused';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
  }

  function renderBoard() {
    if (!boardEl) {
      return;
    }

    boardEl.innerHTML = '';
    const fragment = document.createDocumentFragment();

    for (let index = 0; index < 81; index += 1) {
      const given = puzzle.puzzle[index] !== '0';
      const input = document.createElement('input');
      input.className = 'sudoku-cell';
      input.type = 'text';
      input.inputMode = 'numeric';
      input.maxLength = 1;
      input.dataset.index = String(index);

      const value = values[index];
      if (value !== '0') {
        input.value = value;
      }

      if (given) {
        input.readOnly = true;
        input.classList.add('given');
      } else if (value !== '0' && value !== puzzle.solution[index]) {
        input.classList.add('invalid');
      }

      fragment.appendChild(input);
    }

    boardEl.appendChild(fragment);
    syncStatus();
  }

  function onInput(event) {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }

    const index = Number(target.dataset.index);
    if (Number.isNaN(index) || puzzle.puzzle[index] !== '0') {
      return;
    }

    const normalized = target.value.replace(/[^1-9]/g, '').slice(0, 1);
    target.value = normalized;
    values[index] = normalized || '0';
    syncStatus();
    renderBoard();
  }

  function clearEditable() {
    values = values.map((value, index) => (puzzle.puzzle[index] === '0' ? '0' : value));
    renderBoard();
  }

  function onNew() {
    loadPuzzle();
  }

  function onClear() {
    clearEditable();
  }

  boardEl?.addEventListener('input', onInput);
  newButton?.addEventListener('click', onNew);
  clearButton?.addEventListener('click', onClear);

  loadPuzzle();

  return {
    destroy() {
      boardEl?.removeEventListener('input', onInput);
      newButton?.removeEventListener('click', onNew);
      clearButton?.removeEventListener('click', onClear);
      root.innerHTML = '';
    },
    resize() {}
  };
}
