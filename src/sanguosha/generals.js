// 标准版 25 名武将与约 40 个技能的元数据（实现见 skills.js / actions.js）

export const GENERALS = [
  // 蜀
  { id: 'liubei', name: '刘备', faction: '蜀', hp: 4, gender: 'm', skills: ['rende', 'jijiang'] },
  { id: 'guanyu', name: '关羽', faction: '蜀', hp: 4, gender: 'm', skills: ['wusheng'] },
  { id: 'zhangfei', name: '张飞', faction: '蜀', hp: 4, gender: 'm', skills: ['paoxiao'] },
  { id: 'zhugeliang', name: '诸葛亮', faction: '蜀', hp: 3, gender: 'm', skills: ['guanxing', 'kongcheng'] },
  { id: 'zhaoyun', name: '赵云', faction: '蜀', hp: 4, gender: 'm', skills: ['longdan'] },
  { id: 'machao', name: '马超', faction: '蜀', hp: 4, gender: 'm', skills: ['mashu', 'tieji'] },
  { id: 'huangyueying', name: '黄月英', faction: '蜀', hp: 3, gender: 'f', skills: ['jizhi', 'qicai'] },
  // 魏
  { id: 'caocao', name: '曹操', faction: '魏', hp: 4, gender: 'm', skills: ['jianxiong', 'hujia'] },
  { id: 'simayi', name: '司马懿', faction: '魏', hp: 3, gender: 'm', skills: ['fankui', 'guicai'] },
  { id: 'xiahou', name: '夏侯惇', faction: '魏', hp: 4, gender: 'm', skills: ['ganglie'] },
  { id: 'zhangliao', name: '张辽', faction: '魏', hp: 4, gender: 'm', skills: ['tuxi'] },
  { id: 'xuchu', name: '许褚', faction: '魏', hp: 4, gender: 'm', skills: ['luoyi'] },
  { id: 'guojia', name: '郭嘉', faction: '魏', hp: 3, gender: 'm', skills: ['tiandu', 'yiji'] },
  { id: 'zhenji', name: '甄姬', faction: '魏', hp: 3, gender: 'f', skills: ['luoshen', 'qingguo'] },
  // 吴
  { id: 'sunquan', name: '孙权', faction: '吴', hp: 4, gender: 'm', skills: ['zhiheng', 'jiuyuan'] },
  { id: 'ganning', name: '甘宁', faction: '吴', hp: 4, gender: 'm', skills: ['qixi'] },
  { id: 'lvmeng', name: '吕蒙', faction: '吴', hp: 4, gender: 'm', skills: ['keji'] },
  { id: 'huanggai', name: '黄盖', faction: '吴', hp: 4, gender: 'm', skills: ['kurou'] },
  { id: 'zhouyu', name: '周瑜', faction: '吴', hp: 3, gender: 'm', skills: ['yingzi', 'fanjian'] },
  { id: 'daqiao', name: '大乔', faction: '吴', hp: 3, gender: 'f', skills: ['guose', 'liuli'] },
  { id: 'luxun', name: '陆逊', faction: '吴', hp: 3, gender: 'm', skills: ['qianxun', 'lianying'] },
  { id: 'sunshangxiang', name: '孙尚香', faction: '吴', hp: 3, gender: 'f', skills: ['jieyin', 'xiaoji'] },
  // 群
  { id: 'lvbu', name: '吕布', faction: '群', hp: 4, gender: 'm', skills: ['wushuang'] },
  { id: 'diaochan', name: '貂蝉', faction: '群', hp: 3, gender: 'f', skills: ['lijian', 'biyue'] },
  { id: 'huatuo', name: '华佗', faction: '群', hp: 3, gender: 'm', skills: ['jijiu', 'qingnang'] },
  { id: 'jiaxu', name: '贾诩', faction: '群', hp: 3, gender: 'm', skills: ['luanwu', 'wansha', 'weimu'] },
  // 风 / 火扩展
  { id: 'huangzhong', name: '黄忠', faction: '蜀', hp: 4, gender: 'm', skills: ['liegong'] },
  { id: 'weiyan', name: '魏延', faction: '蜀', hp: 4, gender: 'm', skills: ['kuanggu'] },
  { id: 'jiangwei', name: '姜维', faction: '蜀', hp: 4, gender: 'm', skills: ['tiaoxin'] },
  { id: 'pangtong', name: '庞统', faction: '蜀', hp: 3, gender: 'm', skills: ['niepan'] },
  { id: 'xiahouyuan', name: '夏侯渊', faction: '魏', hp: 4, gender: 'm', skills: ['shensu'] },
  { id: 'caoren', name: '曹仁', faction: '魏', hp: 4, gender: 'm', skills: ['jushou'] },
  { id: 'sunce', name: '孙策', faction: '吴', hp: 4, gender: 'm', skills: ['jiangang'] },
  // 林 / 其他扩展
  { id: 'caopi', name: '曹丕', faction: '魏', hp: 3, gender: 'm', skills: ['xingshang', 'fangzhu'] },
  { id: 'xushu', name: '徐庶', faction: '蜀', hp: 3, gender: 'm', skills: ['wuyan'] },
  { id: 'lusu', name: '鲁肃', faction: '吴', hp: 3, gender: 'm', skills: ['haoshi'] },
  { id: 'yuanshao', name: '袁绍', faction: '群', hp: 4, gender: 'm', skills: ['luanji'] },
  { id: 'menghuo', name: '孟获', faction: '群', hp: 4, gender: 'm', skills: ['huoshou', 'zaiqi'] },
  { id: 'lingtong', name: '凌统', faction: '吴', hp: 4, gender: 'm', skills: ['xuanfeng'] },
  { id: 'fazheng', name: '法正', faction: '蜀', hp: 3, gender: 'm', skills: ['enyuan'] },
  { id: 'dianwei', name: '典韦', faction: '魏', hp: 4, gender: 'm', skills: ['qiangxi'] },
  // ===== 风包（官方 8 将：夏侯渊/曹仁/黄忠/魏延/小乔/周泰/张角/于吉） =====
  { id: 'taishici', name: '太史慈', faction: '吴', hp: 4, gender: 'm', skills: ['tianyi'] },
  { id: 'zhoutai', name: '周泰', faction: '吴', hp: 4, gender: 'm', skills: ['buqu'] },
  { id: 'xiaoqiao', name: '小乔', faction: '吴', hp: 3, gender: 'f', skills: ['hongyan', 'tianxiang'] },
  { id: 'zhangjiao', name: '张角', faction: '群', hp: 3, gender: 'm', skills: ['jilei', 'guidao'] },
  { id: 'yuji', name: '于吉', faction: '群', hp: 3, gender: 'm', skills: ['guhuo'] },
];

export const SKILL_INFO = {
  rende: { name: '仁德', desc: '出牌阶段可将手牌交给其他角色，累计≥2张时回复1点体力（每阶段限一次）。' },
  jijiang: { name: '激将', desc: '主公技：需要使用或打出杀时，可请蜀势力角色代打。', lord: true },
  wusheng: { name: '武圣', desc: '红色牌可当杀使用或打出。' },
  paoxiao: { name: '咆哮', desc: '出杀不限次数。' },
  guanxing: { name: '观星', desc: '准备阶段观看牌堆顶X张（X=存活数≤5）并重排。' },
  kongcheng: { name: '空城', desc: '锁定：没有手牌时不能成为杀和决斗的目标。' },
  longdan: { name: '龙胆', desc: '杀当闪、闪当杀使用或打出。' },
  mashu: { name: '马术', desc: '锁定：计算与其他角色的距离-1。' },
  tieji: { name: '铁骑', desc: '杀指定目标后判定：非♠则该杀不可被闪响应。' },
  jizhi: { name: '集智', desc: '使用非延时锦囊时摸一张牌。' },
  qicai: { name: '奇才', desc: '锁定：使用锦囊无距离限制。' },
  jianxiong: { name: '奸雄', desc: '受到伤害后可获得造成伤害的牌。' },
  hujia: { name: '护驾', desc: '主公技：需要使用或打出闪时，可请魏势力角色代打。', lord: true },
  fankui: { name: '反馈', desc: '受到伤害后可获得伤害来源的一张牌。' },
  guicai: { name: '鬼才', desc: '判定牌生效前可用一张手牌替换之。' },
  ganglie: { name: '刚烈', desc: '受到伤害后判定：非♥则来源弃2张手牌或受1点伤害。' },
  tuxi: { name: '突袭', desc: '摸牌阶段可改为获得至多两名角色各一张手牌。' },
  luoyi: { name: '裸衣', desc: '摸牌阶段可少摸1张，本回合杀与决斗伤害+1。' },
  tiandu: { name: '天妒', desc: '判定牌生效后获得之。' },
  yiji: { name: '遗计', desc: '每受到1点伤害摸2张牌并分配给任意角色。' },
  luoshen: { name: '洛神', desc: '准备阶段判定：黑色则获得判定牌并可重复。' },
  qingguo: { name: '倾国', desc: '黑色装备牌当闪使用或打出。' },
  zhiheng: { name: '制衡', desc: '出牌阶段限一次：弃任意手牌并摸等量的牌。' },
  jiuyuan: { name: '救援', desc: '主公技：濒死时他人对你使用桃回复+1。', lord: true },
  qixi: { name: '奇袭', desc: '黑色牌当过河拆桥使用。' },
  keji: { name: '克己', desc: '本回合未造成且未受到伤害时跳过弃牌阶段。' },
  kurou: { name: '苦肉', desc: '出牌阶段限一次：失去1点体力摸2张牌。' },
  yingzi: { name: '英姿', desc: '锁定：摸牌阶段多摸1张牌。' },
  fanjian: { name: '反间', desc: '出牌阶段限一次：目标选一种花色并获得你的一张手牌，花色不同则受1点伤害。' },
  guose: { name: '国色', desc: '红色牌当乐不思蜀使用。' },
  liuli: { name: '流离', desc: '成为杀的目标时可转移给距离1内的其他角色。' },
  qianxun: { name: '谦逊', desc: '锁定：不能成为顺手牵羊和乐不思蜀的目标。' },
  lianying: { name: '连营', desc: '失去手牌后手牌为空时可摸1张（每回合一次）。' },
  jieyin: { name: '结姻', desc: '出牌阶段限一次：弃2张手牌，令自己和一名受伤男性角色各回复1点。' },
  xiaoji: { name: '枭姬', desc: '失去装备区的一张牌时摸2张牌。' },
  wushuang: { name: '无双', desc: '锁定：你的杀需2张闪响应，决斗对手每次需打出2张杀。' },
  lijian: { name: '离间', desc: '出牌阶段限一次：弃1张手牌，令两名男性角色决斗。' },
  biyue: { name: '闭月', desc: '结束阶段摸1张牌。' },
  jijiu: { name: '急救', desc: '回合外红色牌当桃使用。' },
  qingnang: { name: '青囊', desc: '出牌阶段限一次：弃1张手牌，令一名已受伤角色回复1点。' },
  // 风 / 火扩展
  liegong: { name: '烈弓', desc: '锁定：使用杀指定目标后，若你的手牌数大于其手牌数或你的体力值不大于其体力值，此杀不可被闪响应。' },
  kuanggu: { name: '狂骨', desc: '锁定：你对距离1以内的角色造成伤害后，回复1点体力。' },
  tiaoxin: { name: '挑衅', desc: '出牌阶段限一次：令攻击范围内含有你的一名角色选择——对你出杀，或让你弃置其一张牌。' },
  shensu: { name: '神速', desc: '摸牌阶段开始时，可跳过摸牌并视为对任意距离的一名角色使用一张杀。' },
  jushou: { name: '据守', desc: '结束阶段可摸三张牌并翻面（跳过下个回合）。' },
  weimu: { name: '帷幕', desc: '锁定：黑色的锦囊牌对你无效。' },
  wansha: { name: '完杀', desc: '锁定：你的回合内，除你和濒死角色外，其他角色不能使用桃。' },
  jiangang: { name: '激昂', desc: '锁定：使用红色杀或决斗指定目标后、或成为其目标后，摸一张牌。' },
  niepan: { name: '涅槃', desc: '限定技：濒死时弃置所有牌，将体力回复至3点。' },
  xingshang: { name: '行殇', desc: '锁定：其他角色死亡时，你获得其所有牌。' },
  fangzhu: { name: '放逐', desc: '你受到伤害后，可令一名其他角色翻面并摸X张牌（X为你已损失的体力值）。' },
  wuyan: { name: '无言', desc: '锁定：你使用的普通锦囊不能指定其他角色为目标，其他角色的普通锦囊也不能指定你。' },
  haoshi: { name: '好施', desc: '锁定：摸牌阶段多摸两张牌；若手牌数大于5，将一半手牌交给手牌最少的其他角色。' },
  luanji: { name: '乱击', desc: '出牌阶段限一次：将两张手牌当【万箭齐发】使用。' },
  huoshou: { name: '祸首', desc: '锁定：【南蛮入侵】对你无效。' },
  xuanfeng: { name: '旋风', desc: '失去装备区的牌后，可对距离1以内的一名角色造成1点伤害。' },
  enyuan: { name: '恩怨', desc: '锁定：他人令你回复体力时其摸一张牌；他人对你造成伤害后，其交给你一张手牌否则失去1点体力。' },
  qiangxi: { name: '强袭', desc: '出牌阶段限两次：减1点体力或弃置一张武器牌，对攻击范围内的一名角色造成1点伤害。' },
  // ===== 风包技能（官方文本） =====
  buqu: { name: '不屈', desc: '锁定：你体力值为1时，不会因杀的伤害而阵亡（改为濒死状态）。' },
  tianyi: { name: '天义', desc: '出牌阶段限一次：与一名角色拼点，赢则本回合攻击范围无限、可多使用一张杀且杀可额外指定一名目标；没赢则本回合不能使用杀。' },
  hongyan: { name: '红颜', desc: '锁定：你的黑桃牌均视为红桃牌。' },
  tianxiang: { name: '天香', desc: '当你受到伤害时，可弃置一张红桃手牌并选择一名其他角色，将此伤害转移给该角色，然后其摸X张牌（X为其已损失的体力值）。' },
  jilei: { name: '雷击', desc: '当你使用或打出【闪】时，可令一名角色判定：若结果为黑桃，你对其造成2点雷电伤害。' },
  guidao: { name: '鬼道', desc: '在一名角色的判定牌生效前，你可以打出一张黑色牌替换之。' },
  guhuo: { name: '蛊惑', desc: '你可以扣置一张手牌当任意基本牌或普通锦囊牌使用或打出。有角色质疑则亮出此牌：为假则此牌作废，为真则质疑者各失去1点体力。' },
  luanwu: { name: '乱武', desc: '限定技，出牌阶段：令所有其他角色选择——对与其距离最近的另一名角色使用一张杀，或失去1点体力。' }
};

const byId = new Map(GENERALS.map((g) => [g.id, g]));

export function findGeneral(id) {
  return byId.get(id) || null;
}

export function skillName(skillId) {
  return SKILL_INFO[skillId]?.name || skillId;
}
