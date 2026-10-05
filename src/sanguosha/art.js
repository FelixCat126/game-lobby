// 三国杀原创视觉：剪纸/皮影风 25 将人物封面 + 牌面图标（全部从零绘制，无版权素材）。
// 导出 generalPortraitSvg(generalId) 与 cardIconSvg(sub)，返回内联 SVG 字符串。

const FACTION_THEME = {
  蜀: { c1: '#3a1512', c2: '#7a2a1d', robe: '#8f3222', edge: '#e8b04a', ring: '#d98a3f' },
  魏: { c1: '#101c33', c2: '#24457a', robe: '#2c4f8a', edge: '#bcd8ff', ring: '#6fa2e0' },
  吴: { c1: '#0a2b23', c2: '#175846', robe: '#1d6a52', edge: '#a8f0d4', ring: '#48c9a0' },
  群: { c1: '#241033', c2: '#4c2570', robe: '#5a2f85', edge: '#dcc2ff', ring: '#a06fe0' }
};

const SKIN = '#f0c9a0';
const SKIN_SHADE = '#d9a878';
const INK = '#1b1410';

const WEAPONS = {
  // 青龙偃月刀：长杆 + 宽弯刃
  guandao: `<g transform="rotate(18 50 60)"><rect x="47" y="8" width="3.6" height="86" rx="1.6" fill="${INK}"/>
    <path d="M50.5 10 C64 8 74 14 78 26 C70 24 62 26 54 30 L50.5 24 Z" fill="${INK}"/>
    <path d="M52 22 C58 20 66 21 72 24" stroke="#888" stroke-width="1" fill="none"/></g>`,
  // 丈八蛇矛：长杆 + 蛇形尖
  spear: `<g transform="rotate(20 50 60)"><rect x="47.5" y="14" width="3.2" height="82" rx="1.5" fill="${INK}"/>
    <path d="M49 14 C44 8 46 3 52 2 C50 6 52 9 55 12 C53 14 50 15 49 14 Z" fill="${INK}"/></g>`,
  // 方天画戟：杆 + 月牙戟
  halberd: `<g transform="rotate(16 50 60)"><rect x="47.3" y="12" width="3.4" height="84" rx="1.6" fill="${INK}"/>
    <path d="M49 12 L49 3 L52 3 L52 12 Z" fill="${INK}"/>
    <path d="M49 20 C40 22 36 28 37 34 C41 29 45 27 49 27 Z" fill="${INK}"/>
    <path d="M50 20 C59 22 63 28 62 34 C58 29 54 27 50 27 Z" fill="${INK}"/></g>`,
  // 双股剑
  twinblade: `<g transform="rotate(14 50 60)">
    <rect x="42" y="16" width="2.6" height="70" rx="1.2" fill="${INK}" transform="rotate(-6 42 50)"/>
    <rect x="54" y="16" width="2.6" height="70" rx="1.2" fill="${INK}" transform="rotate(6 55 50)"/></g>`,
  // 长剑
  sword: `<g transform="rotate(22 50 60)"><rect x="47.8" y="10" width="2.8" height="66" rx="1.3" fill="${INK}"/>
    <rect x="43" y="74" width="12.5" height="3" rx="1.4" fill="${INK}"/>
    <rect x="47.4" y="77" width="3.2" height="9" rx="1.4" fill="${INK}"/></g>`,
  // 长刀
  blade: `<g transform="rotate(20 50 60)"><rect x="47.5" y="16" width="3.2" height="66" rx="1.5" fill="${INK}"/>
    <path d="M50.7 16 C62 20 66 30 64 40 C56 34 52 30 50.7 24 Z" fill="${INK}"/></g>`,
  // 羽扇
  fan: `<g transform="rotate(-12 50 50)"><path d="M50 40 C38 24 44 12 54 8 C60 18 60 32 54 42 Z" fill="${INK}" opacity="0.9"/>
    <path d="M50 42 L50 56" stroke="${INK}" stroke-width="2.6" stroke-linecap="round"/>
    <path d="M52 14 C50 24 50 32 52 40 M57 12 C56 22 56 30 55 40 M47 16 C46 24 46 32 48 40" stroke="#666" stroke-width="0.8" fill="none"/></g>`,
  // 书卷
  scroll: `<g transform="rotate(-14 50 52)"><rect x="36" y="36" width="28" height="20" rx="3" fill="${INK}"/>
    <rect x="33" y="34" width="4.5" height="24" rx="2" fill="${INK}"/><rect x="62.5" y="34" width="4.5" height="24" rx="2" fill="${INK}"/>
    <path d="M40 42 L58 42 M40 47 L58 47 M40 52 L54 52" stroke="#777" stroke-width="1" /></g>`,
  // 药葫芦
  gourd: `<g transform="rotate(-10 50 50)"><path d="M50 30 C42 30 38 38 42 46 C34 52 34 66 50 68 C66 66 66 52 58 46 C62 38 58 30 50 30 Z" fill="${INK}"/>
    <rect x="48" y="24" width="4" height="8" rx="2" fill="${INK}"/>
    <path d="M44 50 C48 48 56 48 58 52" stroke="#777" stroke-width="1" fill="none"/></g>`,
  // 短匕（甘宁）
  dagger: `<g transform="rotate(30 50 60)"><rect x="48.6" y="24" width="2.6" height="40" rx="1.2" fill="${INK}"/>
    <rect x="45" y="62" width="10" height="2.6" rx="1.3" fill="${INK}"/><rect x="48.2" y="65" width="3" height="7" rx="1.4" fill="${INK}"/></g>`,
  // 弓
  bow: `<path d="M62 10 C78 34 78 62 62 84" fill="none" stroke="${INK}" stroke-width="3.4" stroke-linecap="round"/>
    <path d="M62 10 L62 84" stroke="${INK}" stroke-width="1" opacity="0.6"/>`,
  // 团扇（大乔/貂蝉）
  roundfan: `<g transform="rotate(-10 50 48)"><circle cx="52" cy="34" r="15" fill="${INK}" opacity="0.92"/>
    <circle cx="52" cy="34" r="10" fill="none" stroke="#777" stroke-width="0.8"/>
    <rect x="50.6" y="48" width="2.8" height="16" rx="1.4" fill="${INK}"/></g>`,
  // 无（双手拢袖）
  none: ''

  };

// ---------- 头饰 / 髯须 / 附件 ----------

function headdress(type, edge) {
  switch (type) {
    case 'helmet': // 战盔
      return `<path d="M30 34 C30 20 40 13 50 13 C60 13 70 20 70 34 L70 40 L30 40 Z" fill="${INK}"/>
        <path d="M30 40 C36 37 64 37 70 40 L70 44 C62 41 38 41 30 44 Z" fill="${INK}"/>
        <circle cx="50" cy="10" r="3.4" fill="${edge}"/>
        <path d="M50 13 L50 20" stroke="${edge}" stroke-width="2"/>`;
    case 'lordcap': // 主公信帽（双耳）
      return `<path d="M32 36 C32 22 40 15 50 15 C60 15 68 22 68 36 L68 40 L32 40 Z" fill="${INK}"/>
        <rect x="24" y="30" width="9" height="3.4" rx="1.7" fill="${INK}"/>
        <rect x="67" y="30" width="9" height="3.4" rx="1.7" fill="${INK}"/>
        <circle cx="50" cy="20" r="2.6" fill="${edge}"/>`;
    case 'guanjin': // 纶巾（文人）
      return `<path d="M31 36 C31 22 40 14 50 14 C60 14 69 22 69 36 L69 41 L31 41 Z" fill="${INK}"/>
        <rect x="34" y="8" width="32" height="9" rx="4" fill="${INK}"/>
        <path d="M31 41 L26 52 L31 50 Z" fill="${INK}"/><path d="M69 41 L74 52 L69 50 Z" fill="${INK}"/>`;
    case 'topknot': // 束发
      return `<path d="M33 34 C33 22 40 15 50 15 C60 15 67 22 67 34 L67 38 L33 38 Z" fill="${INK}"/>
        <circle cx="50" cy="10" r="5" fill="${INK}"/>
        <rect x="47" y="7" width="6" height="3" rx="1.5" fill="${edge}"/>`;
    case 'zijin': // 吕布束发紫金冠 + 雉尾
      return `<path d="M33 34 C33 22 40 15 50 15 C60 15 67 22 67 34 L67 38 L33 38 Z" fill="${INK}"/>
        <rect x="40" y="6" width="20" height="10" rx="5" fill="${edge}" stroke="${INK}" stroke-width="1.6"/>
        <path d="M42 8 C30 -2 20 -2 12 6 C24 4 32 8 40 14 Z" fill="${INK}"/>
        <path d="M58 8 C70 -2 80 -2 88 6 C76 4 68 8 60 14 Z" fill="${INK}"/>`;
    case 'bun': // 女子发髻
      return `<path d="M32 36 C32 22 40 15 50 15 C60 15 68 22 68 36 L68 40 L32 40 Z" fill="${INK}"/>
        <circle cx="50" cy="9" r="6.5" fill="${INK}"/>
        <path d="M36 24 C33 18 36 13 41 12 Z" fill="${INK}"/><path d="M64 24 C67 18 64 13 59 12 Z" fill="${INK}"/>
        <rect x="58" y="2" width="12" height="2.6" rx="1.3" fill="${edge}" transform="rotate(-24 64 3)"/>
        <circle cx="50" cy="13" r="1.8" fill="${edge}"/>`;
    case 'cloth': // 布巾（华佗/吕蒙）
      return `<path d="M32 34 C32 21 40 15 50 15 C60 15 68 21 68 34 L68 38 L32 38 Z" fill="${INK}"/>
        <path d="M32 38 C38 35 62 35 68 38 L70 46 C62 40 38 40 30 46 Z" fill="${INK}"/>`;
    default:
      return '';
  }
}

function beardFx(type) {
  switch (type) {
    case 'long': // 关羽美髯
      return `<path d="M33 52 C30 74 38 96 50 100 C62 96 70 74 67 52 C62 60 38 60 33 52 Z" fill="${INK}" opacity="0.94"/>
        <path d="M42 66 C40 76 44 86 50 90 C56 86 60 76 58 66" fill="none" stroke="#4a4038" stroke-width="1"/>`;
    case 'full': // 张飞络腮
      return `<path d="M30 46 C26 58 30 72 38 76 C34 66 36 56 38 52 C44 58 56 58 62 52 C64 56 66 66 62 76 C70 72 74 58 70 46 C66 56 34 56 30 46 Z" fill="${INK}"/>`;
    case 'short': // 短髯
      return `<path d="M36 54 C34 66 40 74 50 76 C60 74 66 66 64 54 C60 62 40 62 36 54 Z" fill="${INK}" opacity="0.9"/>`;
    case 'goatee': // 山羊须
      return `<path d="M45 62 C44 72 46 78 50 82 C54 78 56 72 55 62 C52 66 48 66 45 62 Z" fill="${INK}"/>`;
    default:
      return '';
  }
}

function extraFx(type, edge) {
  switch (type) {
    case 'zhugelian': // 诸葛亮羽扇在前（由 weapon fan 呈现）+ 鹅毛披
      return `<path d="M28 88 C36 80 64 80 72 88 L72 96 L28 96 Z" fill="${edge}" opacity="0.5"/>`;
    case 'huatuo': // 药葫芦挂腰间
      return `<circle cx="80" cy="70" r="6.5" fill="${edge}" opacity="0.9"/><rect x="78.5" y="60" width="3" height="5" fill="${INK}"/>`;
    default:
      return '';
  }
}

// ---------- 武将配置表 ----------

const SURNAME = {
  liubei:        '刘',
  guanyu:        '关',
  zhangfei:      '张',
  zhugeliang:    '诸葛',
  zhaoyun:       '赵',
  machao:        '马',
  huangyueying:  '黄',
  caocao:        '曹',
  simayi:        '司马',
  xiahou:        '夏侯',
  zhangliao:     '张',
  xuchu:         '许',
  guojia:        '郭',
  zhenji:        '甄',
  sunquan:       '孙',
  ganning:       '甘',
  lvmeng:        '吕',
  huanggai:      '黄',
  zhouyu:        '周',
  daqiao:        '大乔',
  luxun:         '陆',
  sunshangxiang: '孙',
  lvbu:          '吕',
  diaochan:      '貂',
  huatuo:        '华',
  jiaxu:         '贾',
  huangzhong:    '黄',
  weiyan:        '魏',
  jiangwei:      '姜',
  pangtong:      '庞',
  xiahouyuan:    '夏侯',
  caoren:        '曹',
  sunce:         '孙',
  caopi:         '曹',
  xushu:         '徐',
  lusu:          '鲁',
  yuanshao:      '袁',
  menghuo:       '孟',
  lingtong:      '凌',
  fazheng:       '法',
  dianwei:       '典',
  taishici:      '太',
  zhoutai:       '周',
  xiaoqiao:      '小乔',
  zhangjiao:     '张',
  yuji:          '于',
  xunyu:         '荀',
  wolong:        '诸葛',
  yanliang:      '颜',
  pangde:        '庞',
  xuhuang:       '徐',
  zhurong:       '祝融',
  sunjian:       '孙',
  dongzhuo:      '董',
  caiwenji:      '蔡',
  liushan:       '刘',
  zhanghe:       '张',
  dengai:        '邓',
  zhangzhao:     '张昭',
  zuoci:         '左',
  caozhi:        '曹',
  zhangchunhua:  '张',
  yujin:         '于',
  masu:          '马',
  xusheng:       '徐',
  chengong:      '陈',
  gaoshun:       '高',
  xunyou:        '荀',
  wangyi:        '王',
  caozhang:      '曹',
  zhonghui:      '钟',
  liaohua:       '廖',
  madai:         '马',
  bulianshi:     '步',
  handang:       '韩',
  chengpu:       '程',
  huaxiong:      '华',
  liubiao:       '刘',
  zhangyi:       '张',
  wuguotai:     '吴',
  guanxingzhangbao: '关',
};

const FACTIONS = {
    liubei:        '蜀',
    guanyu:        '蜀',
    zhangfei:      '蜀',
    zhugeliang:    '蜀',
    zhaoyun:       '蜀',
    machao:        '蜀',
    huangyueying:  '蜀',
    caocao:        '魏',
    simayi:        '魏',
    xiahou:        '魏',
    zhangliao:     '魏',
    xuchu:         '魏',
    guojia:        '魏',
    zhenji:        '魏',
    sunquan:       '吴',
    ganning:       '吴',
    lvmeng:        '吴',
    huanggai:      '吴',
    zhouyu:        '吴',
    daqiao:        '吴',
    luxun:         '吴',
    sunshangxiang: '吴',
    lvbu:          '群',
    diaochan:      '群',
    huatuo:        '群',
    jiaxu:         '群',
    huangzhong:    '蜀',
    weiyan:        '蜀',
    jiangwei:      '蜀',
    pangtong:      '蜀',
    xiahouyuan:    '魏',
    caoren:        '魏',
    sunce:         '吴',
    caopi:         '魏',
    xushu:         '蜀',
    lusu:          '吴',
    yuanshao:      '群',
    menghuo:       '群',
    lingtong:      '吴',
    fazheng:       '蜀',
    dianwei:       '魏',
    taishici:      '吴',
    zhoutai:       '吴',
    xiaoqiao:      '吴',
    zhangjiao:     '群',
    yuji:          '群',
    xunyu:         '魏',
    wolong:        '蜀',
    yanliang:      '群',
    pangde:        '群',
    xuhuang:       '魏',
    zhurong:       '群',
    sunjian:       '吴',
    dongzhuo:      '群',
    caiwenji:      '群',
    liushan:       '蜀',
    zhanghe:       '魏',
    dengai:        '魏',
    zhangzhao:     '吴',
    zuoci:         '群',
    caozhi:        '魏',
    zhangchunhua:  '魏',
    yujin:         '魏',
    masu:          '蜀',
    xusheng:       '吴',
    chengong:      '群',
    gaoshun:       '群',
    xunyou:        '魏',
    wangyi:        '魏',
    caozhang:      '魏',
    zhonghui:      '魏',
    liaohua:       '蜀',
    madai:         '蜀',
    bulianshi:     '吴',
    handang:       '吴',
    chengpu:       '吴',
    huaxiong:      '群',
    liubiao:       '群',
    zhangyi:       '蜀',
    wuguotai:     '吴',
    guanxingzhangbao: '蜀',
};

const PORTRAITS = {
  liubei:        { head: 'helmet', beard: 'none', weapon: 'blade', extra: null },
  guanyu:        { head: 'helmet', beard: 'none', weapon: 'dagger', extra: null },
  zhangfei:      { head: 'guanjin', beard: 'short', weapon: 'halberd', extra: null },
  zhugeliang:    { head: 'cloth', beard: 'none', weapon: 'bow', extra: null },
  zhaoyun:       { head: 'topknot', beard: 'goatee', weapon: 'halberd', extra: null },
  machao:        { head: 'helmet', beard: 'short', weapon: 'sword', extra: null },
  huangyueying:  { head: 'bun', beard: 'none', weapon: 'twinblade', extra: null },
  caocao:        { head: 'helmet', beard: 'none', weapon: 'bow', extra: null },
  simayi:        { head: 'lordcap', beard: 'long', weapon: 'roundfan', extra: null },
  xiahou:        { head: 'helmet', beard: 'full', weapon: 'sword', extra: null },
  zhangliao:     { head: 'cloth', beard: 'short', weapon: 'halberd', extra: null },
  xuchu:         { head: 'lordcap', beard: 'goatee', weapon: 'blade', extra: null },
  guojia:        { head: 'lordcap', beard: 'long', weapon: 'dagger', extra: null },
  zhenji:        { head: 'bun', beard: 'none', weapon: 'halberd', extra: null },
  sunquan:       { head: 'topknot', beard: 'long', weapon: 'dagger', extra: null },
  ganning:       { head: 'topknot', beard: 'none', weapon: 'dagger', extra: null },
  lvmeng:        { head: 'helmet', beard: 'long', weapon: 'blade', extra: null },
  huanggai:      { head: 'guanjin', beard: 'full', weapon: 'roundfan', extra: null },
  zhouyu:        { head: 'lordcap', beard: 'short', weapon: 'halberd', extra: null },
  daqiao:        { head: 'bun', beard: 'none', weapon: 'fan', extra: null },
  luxun:         { head: 'cloth', beard: 'full', weapon: 'blade', extra: null },
  sunshangxiang: { head: 'bun', beard: 'none', weapon: 'roundfan', extra: null },
  lvbu:          { head: 'cloth', beard: 'long', weapon: 'blade', extra: null },
  diaochan:      { head: 'bun', beard: 'none', weapon: 'fan', extra: null },
  huatuo:        { head: 'lordcap', beard: 'long', weapon: 'roundfan', extra: null },
  jiaxu:         { head: 'cloth', beard: 'short', weapon: 'guandao', extra: null },
  huangzhong:    { head: 'lordcap', beard: 'full', weapon: 'roundfan', extra: null },
  weiyan:        { head: 'helmet', beard: 'full', weapon: 'spear', extra: null },
  jiangwei:      { head: 'guanjin', beard: 'full', weapon: 'guandao', extra: null },
  pangtong:      { head: 'topknot', beard: 'none', weapon: 'fan', extra: null },
  xiahouyuan:    { head: 'lordcap', beard: 'full', weapon: 'sword', extra: null },
  caoren:        { head: 'helmet', beard: 'none', weapon: 'bow', extra: null },
  sunce:         { head: 'lordcap', beard: 'long', weapon: 'dagger', extra: null },
  caopi:         { head: 'cloth', beard: 'long', weapon: 'bow', extra: null },
  xushu:         { head: 'cloth', beard: 'goatee', weapon: 'blade', extra: null },
  lusu:          { head: 'guanjin', beard: 'full', weapon: 'blade', extra: null },
  yuanshao:      { head: 'guanjin', beard: 'long', weapon: 'sword', extra: null },
  menghuo:       { head: 'topknot', beard: 'none', weapon: 'sword', extra: null },
  lingtong:      { head: 'guanjin', beard: 'long', weapon: 'blade', extra: null },
  fazheng:       { head: 'helmet', beard: 'long', weapon: 'gourd', extra: null },
  dianwei:       { head: 'topknot', beard: 'none', weapon: 'fan', extra: null },
  taishici:      { head: 'guanjin', beard: 'none', weapon: 'twinblade', extra: null },
  zhoutai:       { head: 'topknot', beard: 'goatee', weapon: 'halberd', extra: null },
  xiaoqiao:      { head: 'bun', beard: 'none', weapon: 'fan', extra: null },
  zhangjiao:     { head: 'cloth', beard: 'long', weapon: 'sword', extra: null },
  yuji:          { head: 'cloth', beard: 'goatee', weapon: 'gourd', extra: null },
  xunyu:         { head: 'lordcap', beard: 'goatee', weapon: 'roundfan', extra: null },
  wolong:        { head: 'cloth', beard: 'none', weapon: 'fan', extra: null },
  yanliang:      { head: 'helmet', beard: 'full', weapon: 'blade', extra: null },
  pangde:        { head: 'helmet', beard: 'short', weapon: 'spear', extra: null },
  xuhuang:       { head: 'helmet', beard: 'short', weapon: 'halberd', extra: null },
  zhurong:       { head: 'bun', beard: 'none', weapon: 'dagger', extra: null },
  sunjian:       { head: 'guanjin', beard: 'full', weapon: 'guandao', extra: null },
  dongzhuo:      { head: 'lordcap', beard: 'full', weapon: 'sword', extra: null },
  caiwenji:      { head: 'bun', beard: 'none', weapon: 'roundfan', extra: null },
  liushan:       { head: 'topknot', beard: 'none', weapon: 'roundfan', extra: null },
  zhanghe:       { head: 'helmet', beard: 'goatee', weapon: 'spear', extra: null },
  dengai:        { head: 'helmet', beard: 'none', weapon: 'blade', extra: null },
  zhangzhao:     { head: 'lordcap', beard: 'long', weapon: 'roundfan', extra: null },
  zuoci:         { head: 'cloth', beard: 'long', weapon: 'gourd', extra: null },
  caochong:      { head: 'bun', beard: 'none', weapon: 'gourd', extra: null },
  guohuai:       { head: 'helmet', beard: 'short', weapon: 'blade', extra: null },
  manchong:      { head: 'helmet', beard: 'short', weapon: 'sword', extra: null },
  guanping:      { head: 'helmet', beard: 'none', weapon: 'blade', extra: null },
  liufeng:       { head: 'helmet', beard: 'none', weapon: 'halberd', extra: null },
  jianyong:      { head: 'cloth', beard: 'goatee', weapon: 'fan', extra: null },
  panzhangmazhong: { head: 'helmet', beard: 'full', weapon: 'halberd', extra: null },
  yufan:         { head: 'cloth', beard: 'long', weapon: 'fan', extra: null },
  zhuran:        { head: 'helmet', beard: 'none', weapon: 'blade', extra: null },
  fuhuanghou:    { head: 'bun', beard: 'none', weapon: 'roundfan', extra: null },
  liru:          { head: 'cloth', beard: 'goatee', weapon: 'fan', extra: null },
  chenqun:       { head: 'cloth', beard: 'long', weapon: 'fan', extra: null },
  caozhen:       { head: 'helmet', beard: 'short', weapon: 'sword', extra: null },
  zhongyao:      { head: 'cloth', beard: 'long', weapon: 'fan', extra: null },
  hanhaoshihuan: { head: 'helmet', beard: 'full', weapon: 'blade', extra: null },
  zhoucang:      { head: 'helmet', beard: 'full', weapon: 'halberd', extra: null },
  zhangsong:     { head: 'cloth', beard: 'goatee', weapon: 'fan', extra: null },
  wuyi:          { head: 'helmet', beard: 'short', weapon: 'halberd', extra: null },
  guyong:        { head: 'lordcap', beard: 'long', weapon: 'roundfan', extra: null },
  sunluban:      { head: 'bun', beard: 'none', weapon: 'dagger', extra: null },
  zhuhuan:       { head: 'helmet', beard: 'short', weapon: 'sword', extra: null },
  jushou:        { head: 'cloth', beard: 'long', weapon: 'fan', extra: null },
  caifuren:      { head: 'bun', beard: 'none', weapon: 'fan', extra: null },
  caorui:        { head: 'lordcap', beard: 'none', weapon: 'fan', extra: null },
  caoxiu:        { head: 'helmet', beard: 'none', weapon: 'sword', extra: null },
  xiahoushi:     { head: 'bun', beard: 'none', weapon: 'dagger', extra: null },
  liuchen:       { head: 'helmet', beard: 'none', weapon: 'halberd', extra: null },
  zhangyi2:      { head: 'helmet', beard: 'none', weapon: 'sword', extra: null },
  sunxiu:        { head: 'lordcap', beard: 'short', weapon: 'fan', extra: null },
  zhuzhi:        { head: 'helmet', beard: 'short', weapon: 'blade', extra: null },
  quanchong:     { head: 'helmet', beard: 'none', weapon: 'halberd', extra: null },
  gongsunshan:   { head: 'helmet', beard: 'full', weapon: 'sword', extra: null },
  guotufengji:   { head: 'cloth', beard: 'long', weapon: 'fan', extra: null },
  caozhi:        { head: 'cloth', beard: 'long', weapon: 'fan', extra: null },
  zhangchunhua:  { head: 'bun', beard: 'none', weapon: 'dagger', extra: null },
  yujin:         { head: 'helmet', beard: 'short', weapon: 'halberd', extra: null },
  masu:          { head: 'cloth', beard: 'none', weapon: 'fan', extra: null },
  xusheng:       { head: 'helmet', beard: 'none', weapon: 'sword', extra: null },
  chengong:      { head: 'cloth', beard: 'goatee', weapon: 'fan', extra: null },
  gaoshun:       { head: 'helmet', beard: 'full', weapon: 'halberd', extra: null },
  xunyou:        { head: 'cloth', beard: 'none', weapon: 'fan', extra: null },
  wangyi:        { head: 'bun', beard: 'none', weapon: 'roundfan', extra: null },
  caozhang:      { head: 'helmet', beard: 'goatee', weapon: 'sword', extra: null },
  zhonghui:      { head: 'cloth', beard: 'long', weapon: 'fan', extra: null },
  liaohua:       { head: 'helmet', beard: 'full', weapon: 'blade', extra: null },
  madai:         { head: 'helmet', beard: 'short', weapon: 'sword', extra: null },
  bulianshi:     { head: 'bun', beard: 'none', weapon: 'dagger', extra: null },
  handang:       { head: 'helmet', beard: 'short', weapon: 'halberd', extra: null },
  chengpu:       { head: 'helmet', beard: 'short', weapon: 'spear', extra: null },
  huaxiong:      { head: 'helmet', beard: 'full', weapon: 'halberd', extra: null },
  liubiao:       { head: 'helmet', beard: 'goatee', weapon: 'sword', extra: null },
  zhangyi:       { head: 'helmet', beard: 'short', weapon: 'sword', extra: null },
  wuguotai:     { head: 'bun', beard: 'none', weapon: 'roundfan', extra: null },
  guanxingzhangbao: { head: 'helmet', beard: 'short', weapon: 'blade', extra: null },
};


// Official artwork is primary; absent legacy icons fall back to the printed name.
const CARD_ICONS = Object.freeze({});
const cardIconCache = new Map();
function FACTION_THEMEByGeneral(generalId) {
  return FACTION_THEME[FACTIONS[generalId]] || FACTION_THEME.群;
}
export function cardIconSvg(sub) {
  if (cardIconCache.has(sub)) return cardIconCache.get(sub);
  const body = CARD_ICONS[sub];
  if (!body) { cardIconCache.set(sub, ''); return ''; }
  const svg = `<svg class="sg-cf-icon-svg" viewBox="0 0 48 48" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${body}</svg>`;
  cardIconCache.set(sub, svg);
  return svg;
}

const portraitCache = new Map();

// 卡面类型 → 底色风格键（basic/trick/delay/equip）
export function cardStyleType(card) {
  if (card.type === 'equip') return 'equip';
  if (card.type === 'delay') return 'delay';
  if (card.type === 'trick') return 'trick';
  return 'basic';
}

export function generalPortraitSvg(generalId) {
  if (portraitCache.has(generalId)) return portraitCache.get(generalId);
  const cfg = PORTRAITS[generalId];
  if (!cfg) {
    const fallback = `<svg class="sg-portrait-svg" viewBox="0 0 100 120"><circle cx="50" cy="58" r="48" fill="#333"/><text x="50" y="65" text-anchor="middle" fill="#fff" font-size="20">?</text></svg>`;
    portraitCache.set(generalId, fallback);
    return fallback;
  }
  const g = FACTION_THEMEByGeneral(generalId);
  const surname = SURNAME[generalId] || '将';
  const skin = cfg.head === 'bun' ? '#f5d6b5' : SKIN;
  const svg = `<svg class="sg-portrait-svg" viewBox="0 0 100 120" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <defs><radialGradient id="pbg-${generalId}" cx="50%" cy="38%" r="75%"><stop offset="0%" stop-color="${g.c2}"/><stop offset="100%" stop-color="${g.c1}"/></radialGradient></defs>
  <circle cx="50" cy="58" r="48" fill="url(#pbg-${generalId})"/>
  <circle cx="50" cy="58" r="48" fill="none" stroke="${g.ring}" stroke-width="2.4"/>
  <circle cx="50" cy="58" r="43.5" fill="none" stroke="${g.ring}" stroke-width="0.9" opacity="0.55" stroke-dasharray="3 4"/>
  ${WEAPONS[cfg.weapon] || ''}
  <path d="M18 118 C22 92 36 84 50 84 C64 84 78 92 82 118 Z" fill="${g.robe}"/>
  <path d="M18 118 C22 92 36 84 50 84 L50 118 Z" fill="#000" opacity="0.14"/>
  <path d="M42 86 L50 100 L58 86" fill="none" stroke="${g.edge}" stroke-width="2.6"/>
  <ellipse cx="50" cy="52" rx="19" ry="22" fill="${skin}"/>
  <path d="M31 50 C33 36 40 28 50 28 C60 28 67 36 69 50 C64 44 36 44 31 50 Z" fill="${INK}"/>
  ${headdress(cfg.head, g.edge)}
  ${beardFx(cfg.beard)}
  <path d="M40 47 q3 -2.4 6 0 M54 47 q3 -2.4 6 0" stroke="${INK}" stroke-width="1.8" fill="none" stroke-linecap="round"/>
  <path d="M46 58 q4 2.4 8 0" stroke="${INK}" stroke-width="1.5" fill="none" stroke-linecap="round"/>
  ${extraFx(cfg.extra, g.edge)}
  <g transform="translate(66 92)">
    <rect x="0" y="0" width="26" height="26" rx="5" fill="#b4271f" stroke="#7d1a14" stroke-width="1.5"/>
    <text x="13" y="19.5" text-anchor="middle" font-family="'Kaiti SC','STKaiti','KaiTi',serif" font-size="${surname.length > 1 ? 12 : 16}" font-weight="700" fill="#ffe9dd">${surname}</text>
  </g>
</svg>`;
  portraitCache.set(generalId, svg);
  return svg;
}
