/**
 * 猜成语 — 成语版 Wordle
 * - 从常见成语库中随机出一个四字成语，6 次机会内猜中。
 * - 每次输入 4 个汉字：绿=字对位对，橙=字对位错，灰=无此字（同字去重计数）。
 * - 放宽规则：猜测不必来自成语库，只要是 4 个汉字即可，降低门槛。
 */

const IDIOMS = [
  '一心一意', '三心二意', '四面八方', '五光十色', '六神无主', '七上八下', '九牛一毛', '十全十美',
  '百发百中', '千军万马', '万事如意', '龙飞凤舞', '虎头蛇尾', '马到成功', '羊入虎口', '猴年马月',
  '鸡飞狗跳', '鼠目寸光', '牛刀小试', '守株待兔', '画龙点睛', '杯弓蛇影', '亡羊补牢', '杀鸡取卵',
  '井底之蛙', '画蛇添足', '掩耳盗铃', '拔苗助长', '刻舟求剑', '狐假虎威', '滥竽充数', '南辕北辙',
  '买椟还珠', '一鸣惊人', '负荆请罪', '完璧归赵', '纸上谈兵', '卧薪尝胆', '破釜沉舟', '四面楚歌',
  '草木皆兵', '风声鹤唳', '指鹿为马', '退避三舍', '唇亡齿寒', '居安思危', '刮目相看', '手不释卷',
  '悬梁刺股', '凿壁偷光', '闻鸡起舞', '程门立雪', '胸有成竹', '雪中送炭', '锦上添花', '火上浇油',
  '雪上加霜', '水到渠成', '水滴石穿', '百川归海', '海阔天空', '山清水秀', '千变万化', '日新月异',
  '举一反三', '触类旁通', '融会贯通', '集思广益', '群策群力', '众志成城', '同舟共济', '并肩作战',
  '随波逐流', '锲而不舍', '持之以恒', '半途而废', '浅尝辄止', '脚踏实地', '实事求是', '名不虚传',
  '名副其实', '表里如一', '言行一致', '口是心非', '阳奉阴违', '两面三刀', '笑里藏刀', '暗箭伤人',
  '光明磊落', '大公无私', '舍己为人', '助人为乐', '雪中送暖', '锦衣玉食', '粗茶淡饭', '家常便饭',
  '山珍海味', '狼吞虎咽', '细嚼慢咽', '走马观花', '浮光掠影', '一目十行', '过目不忘', '博闻强识',
  '才高八斗', '学富五车', '出类拔萃', '鹤立鸡群', '百里挑一', '凤毛麟角', '屈指可数', '寥寥无几',
  '不计其数', '数不胜数', '琳琅满目', '眼花缭乱', '应接不暇', '目不转睛', '聚精会神', '全神贯注',
  '心不在焉', '三心两意', '犹豫不决', '当机立断', '斩钉截铁', '雷厉风行', '慢条斯理', '不慌不忙',
  '手忙脚乱', '七手八脚', '轻而易举', '易如反掌', '难如登天', '大海捞针', '海底捞月', '竹篮打水',
  '一箭双雕', '一举两得', '得不偿失', '因小失大', '贪小失大', '知足常乐', '心满意足', '称心如意',
  '左右为难', '进退两难', '骑虎难下', '进退维谷', '无孔不入', '有机可乘', '天衣无缝', '十拿九稳',
  '万无一失', '漏洞百出', '破绽百出', '首尾呼应', '前因后果', '来龙去脉', '归根结底', '追根溯源',
  '翻箱倒柜', '东张西望', '左顾右盼', '高瞻远瞩', '深谋远虑', '未雨绸缪', '临阵磨枪', '仓促上阵',
  '心平气和', '和颜悦色', '眉开眼笑', '愁眉苦脸', '大惊失色', '惊弓之鸟', '胆小如鼠', '勇往直前',
  '奋不顾身', '挺身而出', '临危不惧', '泰然自若', '若无其事', '不动声色', '面不改色', '心花怒放',
  '怒发冲冠', '火冒三丈', '暴跳如雷', '垂头丧气', '灰心丧气', '东山再起', '卷土重来', '重整旗鼓',
  '百折不挠', '宁死不屈', '威风凛凛', '气势汹汹', '盛气凌人', '和蔼可亲', '平易近人', '温文尔雅',
  '彬彬有礼', '落落大方', '理直气壮', '强词夺理', '胡搅蛮缠', '通情达理', '善解人意', '体贴入微',
  '独一无二', '绝无仅有', '史无前例', '空前绝后', '惊天动地', '翻天覆地', '日积月累', '积少成多',
  '万众一心', '齐心协力', '同心同德', '志同道合', '情同手足', '亲密无间', '形影不离', '朝夕相处',
  '红颜薄命', '青梅竹马', '两小无猜', '天长地久', '海枯石烂', '花好月圆', '良辰美景', '春暖花开',
  '春华秋实', '鸟语花香', '湖光山色', '崇山峻岭', '悬崖峭壁', '一望无际', '一马平川', '沃野千里'
];

const MAX_TRIES = 6;

function pickAnswer(exclude) {
  const pool = IDIOMS.filter((item) => item !== exclude);
  return pool[Math.floor(Math.random() * pool.length)];
}

/** 标准 Wordle 反馈：绿=位对，橙=字对位错（去重计数），灰=无 */
function judgeGuess(guess, answer) {
  const result = Array(4).fill('miss');
  const used = Array(4).fill(false);

  for (let i = 0; i < 4; i += 1) {
    if (guess[i] === answer[i]) {
      result[i] = 'hit';
      used[i] = true;
    }
  }

  for (let i = 0; i < 4; i += 1) {
    if (result[i] === 'hit') continue;
    for (let j = 0; j < 4; j += 1) {
      if (used[j] || j === i) continue;
      if (guess[i] === answer[j]) {
        result[i] = 'present';
        used[j] = true;
        break;
      }
    }
  }

  return result;
}

const isChinese = (ch) => /[\u4e00-\u9fff]/.test(ch);

export function createIdiomGame(root) {
  root.innerHTML = `
    <section class="panel idiom-game">
      <section class="stats" aria-label="游戏信息">
        <div class="stat-card">
          <span class="label">答案库</span>
          <strong>${IDIOMS.length}</strong>
        </div>
        <div class="stat-card">
          <span class="label">已用机会</span>
          <strong data-role="tries">0/6</strong>
        </div>
        <div class="stat-card">
          <span class="label">状态</span>
          <strong data-role="status" class="status-badge">进行中</strong>
        </div>
      </section>

      <div class="idiom-board" data-role="board"></div>

      <div class="actions">
        <input class="guess-input" data-role="input" type="text" maxlength="4"
          placeholder="输入 4 个汉字" autocomplete="off" enterkeyhint="send" />
        <button data-action="submit" type="button">确认</button>
        <button data-action="new" type="button">换一题</button>
      </div>

      <p class="help" data-role="message">猜一个四字成语：绿=字对位对，橙=字对位错，灰=无此字。允许任意 4 个汉字的猜测，不必来自成语库。</p>
    </section>
  `;

  const boardEl = root.querySelector('[data-role="board"]');
  const inputEl = root.querySelector('[data-role="input"]');
  const triesEl = root.querySelector('[data-role="tries"]');
  const statusEl = root.querySelector('[data-role="status"]');
  const messageEl = root.querySelector('[data-role="message"]');
  const submitButton = root.querySelector('[data-action="submit"]');
  const newButton = root.querySelector('[data-action="new"]');

  let answer = pickAnswer('');
  let guesses = []; // { text, marks }
  let solved = false;

  function renderBoard() {
    const rows = [];
    guesses.forEach(({ text, marks }) => {
      rows.push(`
        <div class="idiom-row revealed">
          ${text.split('').map((ch, i) => `<span class="idiom-tile ${marks[i]}">${ch}</span>`).join('')}
        </div>
      `);
    });
    if (!solved) {
      rows.push(`
        <div class="idiom-row active">
          ${Array.from({ length: 4 }, (_, i) => `<span class="idiom-tile ${i < (inputEl.value || '').length ? 'typing' : ''}">${(inputEl.value || '')[i] || ''}</span>`).join('')}
        </div>
      `);
    }
    const remaining = Math.max(0, MAX_TRIES - guesses.length - (solved ? 0 : 1));
    for (let i = 0; i < remaining; i += 1) {
      rows.push('<div class="idiom-row"><span class="idiom-tile"></span><span class="idiom-tile"></span><span class="idiom-tile"></span><span class="idiom-tile"></span></div>');
    }
    boardEl.innerHTML = rows.join('');
  }

  function render() {
    renderBoard();
    triesEl.textContent = `${guesses.length}/${MAX_TRIES}`;
    if (solved) {
      statusEl.textContent = '已猜中';
      document.body.dataset.status = 'gameover';
    } else if (guesses.length >= MAX_TRIES) {
      statusEl.textContent = '机会用完';
      document.body.dataset.status = 'gameover';
    } else {
      statusEl.textContent = '进行中';
      document.body.dataset.status = 'running';
    }
    submitButton.disabled = solved || guesses.length >= MAX_TRIES;
    inputEl.disabled = solved || guesses.length >= MAX_TRIES;
  }

  function submitGuess() {
    const raw = (inputEl.value || '').trim();
    if (raw.length !== 4) {
      messageEl.textContent = '请输入 4 个汉字。';
      return;
    }
    if (![...raw].every(isChinese)) {
      messageEl.textContent = '只能包含汉字。';
      return;
    }

    const marks = judgeGuess(raw, answer);
    guesses.push({ text: raw, marks });
    inputEl.value = '';

    if (raw === answer) {
      solved = true;
      messageEl.textContent = `猜中啦！答案就是「${answer}」，共用了 ${guesses.length} 次机会。`;
    } else if (guesses.length >= MAX_TRIES) {
      messageEl.textContent = `机会用完，答案是「${answer}」。点「换一题」再来。`;
    } else {
      messageEl.textContent = `还剩 ${MAX_TRIES - guesses.length} 次机会。`;
    }
    render();
  }

  function newGame() {
    answer = pickAnswer(answer);
    guesses = [];
    solved = false;
    inputEl.value = '';
    messageEl.textContent = '猜一个四字成语：绿=字对位对，橙=字对位错，灰=无此字。';
    render();
    inputEl.focus();
  }

  function onKeyDown(event) {
    if (event.key === 'Enter') {
      event.preventDefault();
      submitGuess();
    }
  }

  function onInput() {
    // 只保留汉字，最多 4 个
    const clean = [...(inputEl.value || '')].filter(isChinese).slice(0, 4).join('');
    inputEl.value = clean;
    renderBoard();
  }

  submitButton.addEventListener('click', submitGuess);
  newButton.addEventListener('click', newGame);
  inputEl.addEventListener('keydown', onKeyDown);
  inputEl.addEventListener('input', onInput);

  render();

  return {
    destroy() {
      submitButton.removeEventListener('click', submitGuess);
      newButton.removeEventListener('click', newGame);
      inputEl.removeEventListener('keydown', onKeyDown);
      inputEl.removeEventListener('input', onInput);
      root.innerHTML = '';
    },
    resize() {}
  };
}
