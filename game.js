/* ═══════════════════════════════════════════════════════════
   輪迴模擬器 — 超凡之路
   隱藏數值 / 章節批次生成 / 詞條抽卡經濟 / 混世界 / 續玩存檔
   ═══════════════════════════════════════════════════════════ */

// ── 存檔 ──
const SAVE_KEY = 'multilife_v3';
const DEFAULT_SAVE = {
  aCoin: 300, bCoin: 0,
  ownedRealms: ['mortal'],
  carryCap: 3,                 // 詞條攜帶格上限
  inventory: {},               // { traitId: {count, level, equipped} }
  baseTalents: {},             // 魂魄轉化的永久基礎數值 { statKey: level }
  lifeRecords: [],
  activeLife: null,            // 中途存檔（本世完整狀態）
  // 新架構：每世開局由 AI 生成「人生大綱」+「人物關係網」，存這裡供後續章節引用
  outlines: {},                // { lifeNo: { realm, name, phases:[{ageRange, theme, keyEvents:[{age,name,type}]}], createdAt } }
  npcs: {}                     // { lifeNo: { npcId: { name, identity, firstMet, relation(-100~100), note } } }
};
let save = loadSave();
function loadSave() {
  let s; try { s = JSON.parse(localStorage.getItem(SAVE_KEY)); } catch(e){ s = null; }
  s = Object.assign({}, DEFAULT_SAVE, s || {});
  for (const k in DEFAULT_SAVE) if (s[k] === undefined) s[k] = (typeof DEFAULT_SAVE[k]==='object' && DEFAULT_SAVE[k]!==null) ? (Array.isArray(DEFAULT_SAVE[k])?[]:{}) : DEFAULT_SAVE[k];
  return s;
}
function persist() { localStorage.setItem(SAVE_KEY, JSON.stringify(save)); }

// ── 世界設定 ──
// 隱藏數值（hidden）：玩家平常看不到，靠事件/詞條才窺見。health 決定壽命。
// 顯性數值（shown）：現實看得到的（錢、名聲…），直接顯示。
const REALMS = {
  mortal: {
    name:'現代凡人', badge:'現代', emoji:'🌆', bgClass:'realm-mortal',
    shown:['財富','聲望'], shownInit:[0,0], shownUnit:['$',''],
    hidden:['健康','智慧','運氣','心性','人脈','體魄'], hiddenInit:[80,40,40,40,30,55],
    startAge:0, lifespan:78,
    context:'二十一世紀的現代都市，機遇與內捲並存。求學、就業、買房、婚戀、養老，平凡人在系統裡掙扎與微小的閃光。',
    moneyName:'財富', moneyMax:99999999,
  },
  rich: {
    name:'豪門世家', badge:'豪門', emoji:'💎', bgClass:'realm-rich',
    shown:['家產','聲望'], shownInit:[30000000,40], shownUnit:['$',''],
    hidden:['健康','城府','運氣','膽識','人脈','權位'], hiddenInit:[75,55,45,40,70,30],
    startAge:0, lifespan:80,
    context:'錦衣玉食的豪門大族，金山銀山卻暗藏家族傾軋、商戰與聯姻。出身即是起跑線，但守業比創業更難。',
    moneyName:'家產', moneyMax:9999999999,
  },
  noble: {
    name:'古代王朝', badge:'王朝', emoji:'⚔️', bgClass:'realm-noble',
    shown:['官品','功勳'], shownInit:[0,0], shownUnit:['',''],
    hidden:['健康','武藝','謀略','運氣','民心','忠義'], hiddenInit:[70,45,45,40,30,60],
    startAge:0, lifespan:62,
    context:'烽煙四起的封建王朝。寒門書生、將門之後或市井草莽，於朝堂、沙場、江湖之間求一條生路與功名。世道艱險，性命如草芥。',
    moneyName:'官品', moneyMax:9,
  },
  cultivator: {
    name:'修仙境界', badge:'修仙', emoji:'🌀', bgClass:'realm-cultivator',
    shown:['境界','靈石'], shownInit:[0,10], shownUnit:['',''],
    hidden:['壽元','悟性','根骨','運氣','道心','靈力'], hiddenInit:[100,55,50,40,60,20],
    startAge:0, lifespan:300,
    context:'靈氣復甦的修真世界，分練氣、築基、金丹、元嬰、化神、合體、大乘、渡劫。資質決定上限，機緣決定下限，逆天而行九死一生。',
    moneyName:'靈石', moneyMax:99999999, healthKey:'壽元',
  },
  immortal: {
    name:'神明境域', badge:'神明', emoji:'☀️', bgClass:'realm-immortal',
    shown:['神格','信徒'], shownInit:[1,0], shownUnit:['',''],
    hidden:['法則','因果','運氣','道行','權柄','混沌'], hiddenInit:[50,40,40,60,30,20],
    startAge:0, lifespan:1000000,
    context:'超脫輪迴的神明境域。你執掌某種天地法則，於諸神博弈、信仰興滅、宇宙存續之間做出抉擇，一念可動蒼生。',
    moneyName:'信徒', moneyMax:9999999999, healthKey:'法則',
  },
  chaos: {
    name:'混世界', badge:'混沌', emoji:'🌌', bgClass:'realm-chaos',
    shown:['命運值'], shownInit:[0], shownUnit:[''],
    hidden:['健康','悟性','運氣','心性','人脈','異力'], hiddenInit:[70,50,50,45,40,30],
    startAge:0, lifespan:120,
    context:'規則崩壞、諸界交融的混沌之境。多個世界的法則同時運作，現代都市可能一夜靈氣復甦，王朝戰場或闖入神明。一切皆有可能。',
    moneyName:'命運值', moneyMax:9999999, isChaos:true,
  },
};
const REALM_ORDER = ['mortal','rich','noble','cultivator','immortal','chaos'];
const REALM_COST = { rich:24, noble:56, cultivator:120, immortal:300, chaos:40 }; // 道果解鎖（原價/5）
 
function healthKeyOf(r){ return r.healthKey || '健康'; }

// ── 數值分類 ──
// 金錢類：以「元/單位」計，數值大、無上限（現實財富）
const MONEY_STATS = new Set(['財富','家產']);
// 抽象貨幣/位階類：各自尺度、無上限（非現實元）
const CURRENCY_STATS = new Set(['靈石','信徒','命運值','官品','境界','神格','神格','靈石']);
// 名聲類：無上限，但越高越難漲（邊際遞減）
const FAME_STATS = new Set(['名聲','聲望','功勳','名望','民心']);
const HEALTH_CAP = 120;   // 健康/壽元類上限（避免不死）

function isMoneyStat(k){ return MONEY_STATS.has(k); }
function isFameStat(k){ return FAME_STATS.has(k); }
// 財富成就分數 0~320：元世界用 log10（百萬≈120、千萬≈180、億≈240、十億≈300）；其餘貨幣用相對 moneyMax
function wealthAchievement(wealth, r){
  if(isMoneyStat(r.moneyName)) return clamp(Math.round((Math.log10(Math.max(wealth,1))-4)*60), 0, 320);
  const mx = r.moneyMax||1;
  return clamp(Math.round(Math.sqrt(Math.min(wealth,mx)/mx)*250), 0, 300);
}

// 聲望（身分地位）邊際效應：越高越難再漲，但仍能隨成就攀到數百（溫和衰減）
function addFame(current, gain) {
  if(gain<=0) return Math.max(0, current+gain);
  return current + gain * (90 / (90 + Math.max(0,current)));
}
// 統一的數值增減：依分類套用不同規則（金錢/名聲/健康/一般隱藏）
function bumpStat(stats, k, delta, hk){
  if(stats[k]===undefined) return;
  delta = Number(delta||0);
  if(!Number.isFinite(delta)) return;          // AI 偶爾給文字（如「築基」），不可把數值弄壞
  if(!Number.isFinite(stats[k])) stats[k]=0;   // 修復已經壞掉的存檔
  // 隱藏數值：單次變化上限 ±50（防 AI 一次性大扣/大加把超凡拉回幾近於無）
  if(!isMoneyStat(k) && !CURRENCY_STATS.has(k) && !isFameStat(k)){
    delta = clamp(delta, -50, 50);
  }
  if(isMoneyStat(k) || CURRENCY_STATS.has(k)){ stats[k]=Math.max(0, stats[k]+delta); return; } // 無上限
  if(isFameStat(k)){ stats[k]=Math.max(0, delta>0 ? addFame(stats[k],delta) : stats[k]+delta); return; } // 邊際遞減、無上限
  let v = stats[k]+delta;
  if(k===hk) v = clamp(v, 0, HEALTH_CAP);   // 健康類有上限
  else v = Math.max(0, v);                  // 其餘隱藏數值無上限
  stats[k]=v;
}
function levelWord(v){
  if (v>=1000) return '道果圓滿（修行已至巔峰，再進一步即是白日飛昇、證道不朽）';
  if (v>=850)  return '三花聚頂（內外圓融，萬法歸一，塵世已無敵手）';
  if (v>=700)  return '證道之境（觸及法則本源，一念可撼天地）';
  if (v>=560)  return '法天象地（身心與道合真，威能撼世）';
  if (v>=430)  return '通天徹地（道法大成，呼風喚雨，斷江開山）';
  if (v>=320)  return '超凡入聖（已非凡人所能企及，遠勝世間絕頂高手）';
  if (v>=250)  return '驚世駭俗（萬中無一的恐怖天賦，舉世罕見）';
  if (v>=180)  return '登峰造極（當世頂尖，宗師級別）';
  if (v>=120)  return '出類拔萃（遠超常人，一流好手）';
  if (v>=90)   return '極高';
  if (v>=70)   return '很高';
  if (v>=54)   return '偏高';
  if (v>=40)   return '中等';
  if (v>=26)   return '偏低';
  if (v>=12)   return '很低';
  return '幾近於無';
}
// 修仙境界：以「小境界」數字表示 0~33
//   0=凡人
//   1-4=煉氣（初/中/後/大圓滿）     壽元 120
//   5-8=築基                         壽元 150
//   9-12=金丹                        壽元 300
//   13-16=元嬰                       壽元 600
//   17-20=化神                       壽元 1200
//   21-24=融合                       壽元 2000
//   25-28=渡劫                       壽元 3500
//   29-32=大乘                       壽元 5000
//   33=飛昇（大乘圓滿，渡劫成功）    壽元無窮（神祇）
const CULTIVATION_TIERS = [
  { name:'凡人',     lifespan:120,   rank:'前' },
  { name:'煉氣',     lifespan:120,   rank:'低階' },
  { name:'築基',     lifespan:150,   rank:'低階' },
  { name:'金丹',     lifespan:300,   rank:'中階' },
  { name:'元嬰',     lifespan:600,   rank:'中階' },
  { name:'化神',     lifespan:1200,  rank:'高階' },
  { name:'融合',     lifespan:2000,  rank:'高階' },
  { name:'渡劫',     lifespan:3500,  rank:'頂階' },
  { name:'大乘',     lifespan:5000,  rank:'頂階' },
  { name:'飛昇',     lifespan:Infinity, rank:'仙' },
];
const CULTIVATION_SUB = ['初','中','後','大圓滿'];   // 每大境界的 4 個小境界
const CULTIVATION_PER_TIER = 4;
// 數字範圍：0=凡人、1-4=煉氣、5-8=築基、9-12=金丹、13-16=元嬰、17-20=化神、
//           21-24=融合、25-28=渡劫、29-32=大乘、33-36=大乘巔峰（渡劫中）、37=飛昇
// 為簡化：33~36 一律視為「大乘巔峰（渡劫前夕/渡劫中）」；37=飛昇
const CULTIVATION_MAX = 1 + (CULTIVATION_TIERS.length-1) * CULTIVATION_PER_TIER;   // 1 + 9*4 = 37
//   但：0=凡人、1-36=九大境界小境界(每 4 階)、37=飛昇 → 共 38 個 distinct
// 簡化最終版：CULTIVATION_MAX = 37
// 對應：境界 % 4 == 0 且境界>0 → 大圓滿；境界=0 → 凡人；境界=37 → 飛昇
// 提示詞要 AI 不要寫超過 37。
// 數字 → 文字
//   0=凡人、1-4=煉氣(初/中/後/大圓滿)、5-8=築基、9-12=金丹、13-16=元嬰、
//   17-20=化神、21-24=融合、25-28=渡劫、29-32=大乘、33=飛昇
function cultivationWord(n){
  n = Math.max(0, Math.min(CULTIVATION_MAX, Math.floor(Number(n)||0)));
  if(n===0) return CULTIVATION_TIERS[0].name;                                // 凡人
  if(n===CULTIVATION_MAX) return CULTIVATION_TIERS[CULTIVATION_TIERS.length-1].name;  // 飛昇
  // 33-36 視為大乘巔峰（渡劫中），不分小階
  if(n>=33) return '大乘巔峰(渡劫中)';
  const tier = Math.floor((n-1) / CULTIVATION_PER_TIER) + 1;   // 1..8
  const sub  = (n-1) % CULTIVATION_PER_TIER;                  // 0..3
  return CULTIVATION_TIERS[tier].name + CULTIVATION_SUB[sub];
}
// 取得當前境界的壽元上限
function cultivationLifespan(){
  if(gs&&gs.lifeCap) return gs.lifeCap;   // 控制台指定的壽命上限
  if(!gs || gs.realm.name!=='修仙境界') return gs?gs.realm.lifespan:78;
  const n = Math.max(0, Math.min(CULTIVATION_MAX, Math.floor(gs.stats['境界']||0)));
  if(n===0) return CULTIVATION_TIERS[0].lifespan;
  if(n===CULTIVATION_MAX) return Infinity;
  if(n>=33) return CULTIVATION_TIERS[8].lifespan;   // 大乘巔峰 → 5000
  const tier = Math.floor((n-1) / CULTIVATION_PER_TIER) + 1;
  return CULTIVATION_TIERS[tier].lifespan;
}

// 人生成就值 0~100 → 文字標籤
function lifeScoreLabel(s){
  s = Math.round(s);
  if(s<=20) return '清貧一生';
  if(s<=40) return '普通人';
  if(s<=60) return '小康之家';
  if(s<=80) return '中產之上';
  return '人生贏家';
}
function cultivationLifespan(){
  if(gs&&gs.lifeCap) return gs.lifeCap;   // 控制台指定的壽命上限
  if(!gs || gs.realm.name!=='修仙境界') return gs?gs.realm.lifespan:78;
  const n = Math.max(0, Math.min(CULTIVATION_MAX, Math.floor(gs.stats['境界']||0)));
  if(n===0) return CULTIVATION_TIERS[0].lifespan;
  if(n===CULTIVATION_MAX) return Infinity;
  if(n>=33) return CULTIVATION_TIERS[8].lifespan;   // 大乘巔峰 → 5000
  const tier = Math.floor((n-1) / CULTIVATION_PER_TIER) + 1;
  return CULTIVATION_TIERS[tier].lifespan;
}
function healthWord(v){
  if (v>=85) return '硬朗康健'; if (v>=65) return '身體無恙'; if (v>=45) return '略有小恙';
  if (v>=28) return '體弱多病'; if (v>=12) return '油盡燈枯'; return '命懸一線';
}
 
// ── 詞條庫（5階稀有度）──
// kind: passive(被動改隱藏數值/壽命) / trigger(寫進提示詞讓AI生成專屬劇情) / both
// rarity: N R SR SSR UR
const TRAITS = [
  // ── N（10）──
  {id:'diligent', name:'勤奮', emoji:'📚', rarity:'N', desc:'做事踏實，智慧/悟性類緩慢增長。', passive:{智慧:6,悟性:6,道行:6}},
  {id:'healthy_body', name:'底子好', emoji:'🥦', rarity:'N', desc:'健康衰減略慢。', passive:{健康:8,壽元:8,體魄:6}},
  {id:'optimist', name:'樂天', emoji:'🙂', rarity:'N', desc:'心性穩定，逆境較不易崩。', passive:{心性:8,道心:8}},
  {id:'frugal', name:'節儉', emoji:'🪙', rarity:'N', desc:'財商略高，更懂得累積資產。', passive:{財商:6,運氣:4}},
  {id:'sociable', name:'好相處', emoji:'😀', rarity:'N', desc:'人脈累積更容易。', passive:{人脈:10,民心:8}},
  {id:'streetwise', name:'街頭智慧', emoji:'🛣️', rarity:'N', desc:'對底層社會的運作特別熟悉，城府/運氣略升。', passive:{城府:6,運氣:6,膽識:6}},
  {id:'patient', name:'耐心', emoji:'⏳', rarity:'N', desc:'不急躁、肯等，心性/悟性略升。', passive:{心性:6,悟性:6,道心:6}},
  {id:'curious', name:'好奇心', emoji:'🧐', rarity:'N', desc:'愛探索新知，智慧略升。', passive:{智慧:8,悟性:4}},
  {id:'tall_strong', name:'體格健壯', emoji:'💪', rarity:'N', desc:'身體底子好，體魄/武藝/根骨略升。', passive:{體魄:8,武藝:6,根骨:6}},
  {id:'charming', name:'討喜', emoji:'😊', rarity:'N', desc:'親和力略升，更容易遇貴人。', passive:{人脈:6,民心:6,信徒:0}},
  // ── R（12）──
  {id:'lucky', name:'幸運體質', emoji:'🍀', rarity:'R', desc:'運氣顯著提升，好結果機率增加，偶有意外之喜。', passive:{運氣:18}, type:'ability', trigger:'此人運氣極佳，偶爾應安排意外的好運（撿到機會、貴人相助）。'},
  {id:'iron_will', name:'鋼鐵意志', emoji:'🔥', rarity:'R', desc:'心性大增，重大打擊也壓得住。', passive:{心性:18,道心:18,忠義:10}},
  {id:'quick_mind', name:'機敏', emoji:'⚡', rarity:'R', desc:'智慧/謀略提升，危機中反應快。', passive:{智慧:14,謀略:14,悟性:10,城府:10}},
  {id:'strong_root', name:'天生神力', emoji:'💪', rarity:'R', desc:'體魄/武藝/根骨提升。', passive:{體魄:16,武藝:16,根骨:16}},
  {id:'silver_tongue', name:'伶牙俐齒', emoji:'🗣️', rarity:'R', desc:'能言善道，魅力/人脈/謀略提升。', passive:{人脈:12,民心:10,謀略:8}},
  {id:'night_owl', name:'夜貓子', emoji:'🌙', rarity:'R', desc:'在暗處行事更順，城府/運氣提升。', passive:{城府:14,運氣:10,膽識:8}},
  {id:'bookworm', name:'書蟲', emoji:'📖', rarity:'R', desc:'博覽群書，智慧/道行/悟性大幅提升。', passive:{智慧:18,道行:12,悟性:12}},
  {id:'war_veteran', name:'沙場老兵', emoji:'🗡️', rarity:'R', desc:'武藝/膽識/民心/忠義皆強，戰場常勝。', passive:{武藝:16,膽識:12,民心:8,忠義:8}},
  {id:'wealth_sense', name:'財商敏銳', emoji:'📈', rarity:'R', desc:'對金錢流向有直覺，財商/運氣/智慧提升。', passive:{財商:18,運氣:8,智慧:8}},
  {id:'vitality', name:'旺盛精力', emoji:'⚡', rarity:'R', desc:'健康/壽元/體魄皆提升，過勞耐受高。', passive:{健康:12,壽元:14,體魄:12}},
  {id:'meditation', name:'禪定', emoji:'🧘', rarity:'R', desc:'心如止水，悟性/道心/心性提升。', passive:{悟性:14,道心:14,心性:14}},
  {id:'face_reader', name:'察言觀色', emoji:'👁️', rarity:'R', desc:'看人精準，城府/智慧/人脈提升。', passive:{城府:14,智慧:10,人脈:10}},
  // ── SR（12）──
  {id:'rich_born', name:'富貴命', emoji:'💰', rarity:'SR', desc:'財運亨通，賺錢機會多。', passive:{運氣:12,財商:14}, type:'temperament', trigger:'此人財運亨通，賺錢機會應比常人多，但也易招人覬覦。'},
  {id:'noble_blood', name:'貴人緣', emoji:'🎩', rarity:'SR', desc:'人脈/權位提升，常遇提攜。', passive:{人脈:20,權位:15,權柄:15,聲望:10}, type:'ability', trigger:'此人總能遇到願意提攜他的貴人。'},
  {id:'genius', name:'天縱奇才', emoji:'🧠', rarity:'SR', desc:'智慧/悟性大幅提升，學什麼都快。', passive:{智慧:22,悟性:22,謀略:18,道行:18}, type:'ability', trigger:'此人天賦異稟，學習與頓悟遠超常人。'},
  {id:'tough_fate', name:'大難不死', emoji:'🛡️', rarity:'SR', desc:'健康下限托底，瀕死有機會挺過。', passive:{健康:10,壽元:15}, type:'ability', trigger:'此人命硬，瀕死的危機往往能死裡逃生。'},
  {id:'midas_touch', name:'點石成金', emoji:'✨', rarity:'SR', desc:'財商/運氣/權位/信徒皆升，做什麼都賺。', passive:{財商:22,運氣:12,權位:10,信徒:0}, type:'ability', trigger:'此人投資眼光極準，常有神來一筆的獲利；亦善於以錢滾錢。'},
  {id:'silver_hand', name:'翻雲覆雨（兵）', emoji:'⚔️', rarity:'SR', desc:'武藝/謀略/權柄並強，兵家大將之才。', passive:{武藝:22,謀略:18,權柄:14,膽識:10}, type:'ability', trigger:'此人善於用兵，戰場上算無遺策，常以少勝多。'},
  {id:'wise_old', name:'大智慧者', emoji:'🦉', rarity:'SR', desc:'智慧/道行/悟性/因果皆升，近乎覺者。', passive:{智慧:22,道行:22,悟性:20,因果:14}, type:'ability', trigger:'此人看穿世事本質，常有驚人之語讓人恍然大悟。'},
  {id:'ruler_breath', name:'王者氣息', emoji:'🦁', rarity:'SR', desc:'權柄/聲望/人心/信徒/民心皆強，領袖風範。', passive:{權柄:18,聲望:18,民心:14,信徒:14}, type:'temperament', trigger:'此人走到哪裡都有人追隨，自帶領袖光環，讓人願意聽命。'},
  {id:'heaven_eye', name:'天眼通', emoji:'🌀', rarity:'SR', desc:'悟性/因果/道行提升，第六感極強。', passive:{悟性:22,因果:18,道行:18}, type:'temperament', trigger:'此人常能預感危險與機緣，提前做出最佳選擇。'},
  {id:'sword_saint', name:'劍道宗師', emoji:'⚔️', rarity:'SR', desc:'武藝/根骨/體魄/膽識皆強，劍術入神。', passive:{武藝:24,根骨:18,體魄:14,膽識:10}, type:'ability', trigger:'此人在劍道上前無古人，一劍可破萬法。'},
  {id:'poison_immunity', name:'百毒不侵', emoji:'🐍', rarity:'SR', desc:'健康/壽元/體魄提升，免疫毒物。', passive:{健康:20,壽元:18,體魄:14}, type:'ability', trigger:'此人對毒物有抗性，仇家難以暗殺。'},
  {id:'ghost_step', name:'鬼影步', emoji:'👻', rarity:'SR', desc:'城府/運氣/膽識提升，善於潛行。', passive:{城府:18,運氣:14,膽識:14}, type:'ability', trigger:'此人在暗處行動如鬼神，難以被追蹤。'},
  // ── SSR（10）──
  {id:'phoenix', name:'浴火重生', emoji:'🦅', rarity:'SSR', desc:'每逢人生谷底，反而能觸底反彈、東山再起。', passive:{心性:15,運氣:12}, type:'ability', trigger:'此人有逆天改命之相，越是絕境越能爆發，安排絕處逢生的轉折。'},
  {id:'world_favor', name:'氣運之子', emoji:'🌟', rarity:'SSR', desc:'運氣極高，天地似乎都偏袒於他。', passive:{運氣:30}, type:'ability', trigger:'此人是天地氣運所鍾，重大關頭總有奇跡眷顧，但也可能引來嫉恨與劫難。'},
  {id:'mastermind', name:'翻雲覆雨', emoji:'🎭', rarity:'SSR', desc:'城府/謀略登峰，可操弄局勢。', passive:{謀略:28,城府:28,權位:20,權柄:20}, type:'ability', trigger:'此人深諳人心權謀，可設計安排他佈局翻盤、掌控他人命運的情節。'},
  {id:'immortal_root', name:'仙風道骨', emoji:'🌸', rarity:'SSR', desc:'修仙向極品，根骨/悟性/道心/靈力皆強。', passive:{根骨:25,悟性:25,道心:20,靈力:18}, type:'ability', trigger:'此人資質曠世，修行一日千里，機緣不絕。'},
  {id:'dragon_vein', name:'龍脈加身', emoji:'🐉', rarity:'SSR', desc:'王朝向極品，權柄/民心/功勳/忠義並強。', passive:{權柄:25,民心:22,忠義:18,膽識:14}, type:'ability', trigger:'此人帶天命而降，麾下將士如雲，戰無不勝。'},
  {id:'infinite_gold', name:'富可敵國', emoji:'💎', rarity:'SSR', desc:'財商/權位/信徒並強，理財之術天下無雙。', passive:{財商:30,權位:18,信徒:14,運氣:12}, type:'ability', trigger:'此人掌管的財富可敵一國，連動天下經濟。'},
  {id:'oracle', name:'神諭者', emoji:'🌌', rarity:'SSR', desc:'神明向，因果/道行/智慧/法則皆強。', passive:{因果:25,道行:25,智慧:20,法則:18}, type:'ability', trigger:'此人能聽見神諭、看見命運的絲線，常做出不可思議的精準判斷。'},
  {id:'sage_king', name:'聖君', emoji:'🏛️', rarity:'SSR', desc:'心性/道行/權柄/民心/信仰並強，治世之君。', passive:{心性:25,道行:20,權柄:22,民心:20,信徒:16}, type:'ability', trigger:'此人治下國泰民安、四海歸心，是百姓心中的聖君。'},
  {id:'demon_lord', name:'魔尊之姿', emoji:'😈', rarity:'SSR', desc:'城府/權柄/膽識/靈力並強，威壓群雄。', passive:{城府:25,權柄:22,膽識:18,靈力:20}, type:'ability', trigger:'此人霸道絕倫，手段鐵血，敵人聞風喪膽。'},
  {id:'fortune_child', name:'財神轉世', emoji:'🪙', rarity:'SSR', desc:'財商/運氣/信徒並強，金錢主動上門。', passive:{財商:32,運氣:18,信徒:14}, type:'ability', trigger:'此人無論做什麼都能賺錢，彷彿財神親自眷顧。'},
  // ── UR（10）──
  {id:'transmigrator', name:'重生者', emoji:'🔮', rarity:'UR', desc:'帶著前世記憶重活，洞悉未來走向。', passive:{智慧:20,運氣:20,悟性:15}, type:'ability', trigger:'此人擁有前世記憶，隱約知道未來大事，可借此趨吉避凶、提前布局，但歷史可能因他而改變。'},
  {id:'chosen_one', name:'天命主角', emoji:'👑', rarity:'UR', desc:'主角威能，絕境必有轉機，氣運滔天。', passive:{運氣:40,心性:20,健康:15,壽元:30}, type:'ability', trigger:'此人是天命所歸的主角，重大危機必有轉機與機緣，氣運凌駕眾生，但越強的命格越招致越強的敵手與天劫。'},
  {id:'system_host', name:'金手指', emoji:'📱', rarity:'UR', desc:'腦中有神秘係統相助，扮豬吃老虎。', passive:{智慧:25,運氣:25,悟性:20}, type:'ability', trigger:'此人綁定了一個神秘「係統」，會在關鍵時刻給予提示、獎勵或任務，使其能扮豬吃老虎、彎道超車。'},
  {id:'god_incarnate', name:'神降之身', emoji:'☀️', rarity:'UR', desc:'神明向極品，法則/信仰/權柄/因果並強。', passive:{法則:30,信徒:25,權柄:25,因果:22,道行:20}, type:'ability', trigger:'此人即神行走於世，言出法隨，能改寫世界規則，眾生皆向其頂禮。'},
  {id:'immortal_emperor', name:'仙帝之姿', emoji:'🌌', rarity:'UR', desc:'修仙向極品，根骨/悟性/道心/靈力/壽元並強。', passive:{根骨:28,悟性:28,道心:25,靈力:25,壽元:20}, type:'ability', trigger:'此人終將飛昇成仙、統御諸天，一路降妖除魔、證道不朽。'},
  {id:'hegemon', name:'千古一霸', emoji:'🐲', rarity:'UR', desc:'王朝向極品，權柄/民心/膽識/功勳並強。', passive:{權柄:30,民心:25,膽識:22,忠義:18,武藝:18}, type:'ability', trigger:'此人雄才大略、氣吞山河，必能一統天下、流芳千古。'},
  {id:'billionaire', name:'鈔票締造者', emoji:'💵', rarity:'UR', desc:'財富向極品，財商/權位/信徒/運氣並強。', passive:{財商:35,權位:22,信徒:18,運氣:18}, type:'ability', trigger:'此人所到之處皆是商機，其名即是品牌，其意志可撼動整個市場。'},
  {id:'prophet', name:'先知', emoji:'🔯', rarity:'UR', desc:'因果/智慧/悟性/法則並強，預知未來。', passive:{因果:30,智慧:28,悟性:25,法則:20}, type:'ability', trigger:'此人能看見未來的片段，憑預感避開諸多劫難，關鍵時刻指引眾人方向。'},
  {id:'demon_god', name:'魔神', emoji:'👹', rarity:'UR', desc:'城府/權柄/靈力/混沌並強，毀天滅地。', passive:{城府:30,權柄:28,靈力:28,混沌:22,膽識:20}, type:'ability', trigger:'此人行於黑暗，行事不拘一格，動輒傾國傾城、伏屍百萬。'},
  {id:'creator', name:'世界之子', emoji:'🌍', rarity:'UR', desc:'全屬性小幅提升，適應任何世界。', passive:{運氣:18,智慧:18,體魄:18,心性:18,人脈:15,財商:15}, type:'ability', trigger:'此人是世界意志的寵兒，無論投生到何種世界都能順應規則、開創局面。'},
];
// 每個詞條各等級實際能做到什麼（第 n 個 = Lv.n）
const TRAIT_LEVELS = {
  diligent:["肯比別人多花時間，長期練習的事會慢慢進步。"],
  healthy_body:["少生病，熬夜或受傷後恢復得比一般人快一點。"],
  optimist:["遇到壞事會難過，但隔一陣子就能重新站起來。"],
  frugal:["花錢前會多想一下，手上常存得住一些錢。"],
  sociable:["容易和人聊開，熟人願意幫小忙。"],
  streetwise:["看得出常見的騙局和行規，知道遇事該找誰。"],
  patient:["能忍住不急著出手，長期的事比較做得成。"],
  curious:["愛追問，常注意到別人忽略的小細節。"],
  tall_strong:["力氣和耐力勝過同齡人，打架不容易吃虧。"],
  charming:["第一次見面就讓人有好感。"],
  lucky:["常有小運氣：撿到便宜、剛好避開麻煩。", "運氣明顯好：關鍵時刻常有人或巧合幫上忙，大敗有機會變小敗。"],
  iron_will:["重大打擊下仍能做決定。", "幾乎沒有東西能讓你屈服，威逼利誘對你都沒用。"],
  quick_mind:["反應快，當場想得出脫身的說法。", "危機中一瞬間就看出破綻並反制對方。"],
  strong_root:["力氣遠超常人，能一人撂倒兩三個壯漢。", "天生怪力，徒手能掀翻車、砸開門牆。"],
  silver_tongue:["能把事情講得讓人心動，談判常占便宜。", "三言兩語就能讓敵人動搖、陌生人掏心。"],
  night_owl:["夜裡行事順手，不容易被人發現。", "在暗處如魚得水，能打聽到白天聽不到的消息。"],
  bookworm:["讀過很多書，常認得別人不懂的東西。", "博聞強記，看一遍就記住，冷門知識信手拈來。"],
  war_veteran:["打鬥沉著，懂得帶幾個人應敵。", "身經百戰，能看穿對手路數，以寡敵眾。"],
  wealth_sense:["看得出一門生意賺不賺。", "嗅得到資金流向，常比別人早一步進場和脫身。"],
  vitality:["精力充沛，連續熬幾天仍能撐住。", "幾乎不知疲倦，重傷後也能快速恢復。"],
  meditation:["能靜下心，不容易被情緒牽著走。", "心如止水，幻術、激將、誘惑都難以動搖你，偶有頓悟。"],
  face_reader:["看得出對方是否在說謊。", "一眼看出對方想要什麼、怕什麼。"],
  rich_born:["賺錢機會比別人多。", "機會接連上門，投下的錢多半有回報。", "財運驚人：巨大的生意自己找上你，也引來覬覦的人。"],
  noble_blood:["偶爾遇到肯拉你一把的人。", "總有前輩或有力人士願意提攜。", "頂層人物主動結交你，一句話就能替你解圍。"],
  genius:["學什麼都比別人快。", "看一次就會，能舉一反三、超過教你的人。", "千年難遇：自創方法，頓悟直接跨過別人數十年的苦功。"],
  tough_fate:["瀕死時能撐過一次。", "命很硬，絕境能撐過兩次。", "閻王不收：三次必死之局都能脫身，還常因禍得福。"],
  midas_touch:["投資眼光準。", "小本錢能滾成大錢，失手很少。", "經手的事幾乎都變成生意，能以一己之力攪動市場。"],
  silver_hand:["懂布陣調度，小場面少有敗績。", "能以少勝多，各方爭相招攬。", "用兵如神：一人指揮足以改寫勢力版圖。"],
  wise_old:["看事情比同輩通透。", "能點破他人心結與局勢關鍵。", "近乎覺者：一句話讓強者動容，看得見事情的因果。"],
  ruler_breath:["說話有分量，身邊人願意聽。", "自然成為領頭者，有人追隨賣命。", "王者威儀：陌生人也不敢違逆，一呼百應。"],
  heaven_eye:["危險臨近時會心悸預警。", "能預感機緣與陷阱的大致方向。", "看穿偽裝與隱藏之物，清楚感知哪條路有利。"],
  sword_saint:["劍術遠勝常人。", "一劍能敗同級高手。", "劍道通神：可越級斬敵，劍意本身就能震懾眾人。"],
  poison_immunity:["一般毒物對你無效。", "劇毒只讓你不適片刻，暗算很難得手。", "萬毒不侵，毒反而能化為己用，下毒者自食其果。"],
  ghost_step:["腳步輕，容易避人耳目。", "能潛入戒備之地而不被察覺。", "來去如鬼魅，沒有人追得上或困得住你。"],
  phoenix:["跌倒後總找得到翻身機會。", "每次重挫都讓你學到關鍵東西。", "越是絕境越能爆發，敗局常在最後一刻翻盤。", "浴火重生：失去一切後反而脫胎換骨，實力遠勝從前。"],
  world_favor:["運氣極好，意外多半對你有利。", "重大關頭常有奇遇。", "天地偏袒：敵人頻頻出錯，寶物自己現身。", "氣運所鍾：幾乎絕處必逢生，但也招來嫉恨與劫難。"],
  mastermind:["善於看局，能設小圈套。", "能讓對手照你的安排行動。", "同時操弄多方勢力，幕後左右大局。", "天下為棋：別人以為是自己的決定，其實都在你算中。"],
  immortal_root:["修行資質上佳。", "修行一日千里，前輩爭著收你。", "機緣不絕，瓶頸對你幾乎不存在。", "曠世仙資：天地靈氣自行匯聚，越階突破如常事。"],
  dragon_vein:["有帶兵治人的威望。", "麾下忠心，百姓歸附。", "戰無不勝，一方勢力望風歸降。", "天命所歸：舉事必有響應，山河氣運與你相連。"],
  infinite_gold:["理財遠勝常人。", "能掌握一個行業。", "財力足以左右一國政策。", "富可敵國：你的一個決定就震動天下經濟。"],
  oracle:["夢中偶得啟示。", "能解讀徵兆、言中吉凶。", "可代天傳言，眾人信服。", "言出近乎法旨，因果隨你的話偏移。"],
  sage_king:["待人公正，得人信賴。", "治理之處漸趨安定。", "萬民擁戴，賢才來投。", "聖君氣象：德望能化解戰爭，天下傳頌。"],
  demon_lord:["氣勢讓人忌憚。", "手段狠絕，能收服凶徒。", "魔威壓人，強者亦不敢妄動。", "魔尊降世：一念可令群雄俯首，正道聯手才敢一戰。"],
  fortune_child:["偶有橫財。", "錢財常自己找上門。", "投什麼漲什麼，虧損總能補回。", "財神轉世：財富取之不盡，敗光了也很快再起。"],
  transmigrator:["記得一些前世片段，可預知一步的結果。", "記得重要大事，可預知兩步。", "能依前世經驗提前布局，可預知三步。", "清楚大部分人生走向，熟知誰可信、誰會背叛。", "前世記憶完整：能搶走別人的機緣、改寫歷史，但歷史也會因此生變。"],
  chosen_one:["危急時常有轉機。", "遇敵反能得到好處。", "重大危機必出奇蹟，貴人與寶物接踵而來。", "越級戰勝強敵是常事，各方注目。", "天命主角：天地都替你鋪路，但招來的敵手與天劫也最強。"],
  system_host:["腦中系統偶爾給提示。", "系統會發任務並給獎勵。", "系統可鑑定人與物，兌換技能。", "能兌換高階功法與道具，扮豬吃老虎。", "系統全開：幾乎任何能力都可兌換，代價是完成它給的任務。"],
  god_incarnate:["身上偶現神異。", "能引動小型神蹟。", "言行可影響天象與人心。", "掌握一方法則，信徒眾多。", "神明降世：改寫規則、定人禍福，凡間無人能敵。"],
  immortal_emperor:["修行遠超同輩。", "越階而戰。", "壽元悠長，功法自通。", "同境無敵，帝威初顯。", "仙帝之姿：舉手鎮壓一界，時間與天劫都難奈你何。"],
  hegemon:["膽識過人，能聚眾。", "能打下一方基業。", "連戰連捷，諸侯臣服。", "橫掃天下，制度由你定。", "千古一霸：威名壓過歷代帝王，功業流傳萬世。"],
  billionaire:["賺錢手段高明。", "能創出大企業。", "掌握多個行業命脈。", "能影響國家與市場。", "鈔票締造者：你能創造全新的財富體系，錢只是你定的規則。"],
  prophet:["偶爾夢見將來片段。", "能預見近期大事。", "能看到不同選擇的後果。", "可推演多年局勢並提前布置。", "先知：過去未來盡在眼中，只有更高的存在能遮蔽。"],
  demon_god:["力量帶毀滅氣息。", "出手能毀一座院落。", "可夷平一座山城。", "混沌之力令一方戰慄。", "魔神：毀天滅地，世界的秩序因你動搖。"],
  creator:["到哪個世界都很快適應。", "能把一個世界的知識用在另一個世界。", "各方面都略勝常人，陌生處也吃得開。", "能感知世界的運作規則並鑽其漏洞。", "世界之子：世界本身接納你，規則願意為你讓步。"],
};
const RARITY = {
  N:  {label:'N',   rate:0.55, word:'普通', color:'r-N'},
  R:  {label:'R',   rate:0.28, word:'稀有', color:'r-R'},
  SR: {label:'SR',  rate:0.12, word:'史詩', color:'r-SR'},
  SSR:{label:'SSR', rate:0.04, word:'傳說', color:'r-SSR'},
  UR: {label:'UR',  rate:0.01, word:'神話', color:'r-UR'},
};
// 詞條觸發類型標籤：'ability'=能力(系統/重生等) / 'temperament'=氣質(主角光環/領袖氣質等)
function traitTag(t){
  if(!t.trigger) return null;        // 純被動→不標
  return t.type==='temperament' ? '氣質' : '能力';
}
// 詞條等級演出強度（Lv.1~5）
function traitIntensity(lv){
  return ['','輕微影響，極少出現','偶爾影響，每年約 1~2 次小事件','明顯影響，重大事件中至少一次主導','強烈影響，每隔幾年關鍵作用','逆天級影響，貫穿一生，幾乎決定人生走向'][Math.max(1,Math.min(5,lv||1))];
}
const RARITY_ORDER = ['N','R','SR','SSR','UR'];
const UPGRADE_NEED = 5;   // 升一級的基礎張數
// 升級消耗等差：升到下一級要 5×目前等級 張（Lv1→2=5、Lv2→3=10、Lv3→4=15…）
function upgradeCost(lv){ return UPGRADE_NEED * Math.max(1, lv||1); }
const MAX_TRAIT_LV = Infinity;   // 安全網；實際上限由稀有度 maxRarityLv 決定
// 各稀有度最高可升等級：N=1 / R=2 / SR=3 / SSR=4 / UR=5
const RARITY_MAX_LV = { N:1, R:2, SR:3, SSR:4, UR:5 };
function maxLvFor(t){ return t ? (RARITY_MAX_LV[t.rarity]||1) : 1; }
// 滿級重複 → 自動轉幣的回報（N/R/SR → 魂魄；SSR/UR → 道果）
const DUP_TO_A = { N:30, R:80, SR:200 };
const DUP_TO_B = { SSR:5, UR:15 };
function traitById(id){ return TRAITS.find(t=>t.id===id); }
function traitsByRarity(r){ return TRAITS.filter(t=>t.rarity===r); }
 
// 基礎天賦（魂魄轉化永久數值）
const BASE_TALENTS = [
  {key:'健康', name:'強健根基', emoji:'❤️', desc:'所有世界起始健康/壽元 +', per:5, cost:150, max:8},
  {key:'運氣', name:'天生好命', emoji:'🍀', desc:'所有世界起始運氣 +', per:5, cost:200, max:8},
  {key:'智慧', name:'慧根', emoji:'🧠', desc:'起始智慧/悟性 +', per:5, cost:180, max:8},
  {key:'心性', name:'定力', emoji:'🧘', desc:'起始心性/道心 +', per:5, cost:160, max:8},
];
 
// ── 道果商店 ──
function bShopItems(){
  return [
    {id:'cap', name:'擴充攜帶格', emoji:'🎒', desc:`目前 ${save.carryCap} 格 → ${save.carryCap+1} 格`, cost: 2 + Math.max(0, save.carryCap-3), can: true, act:()=>{ save.carryCap++; } },
    {id:'premium', name:'高階祈願（保底SSR）', emoji:'✨', desc:'必得一張 SSR 以上詞條', cost:5, can:true, act:()=>{ const t=pullOne('SSRUP'); applyPull([t]); renderGachaResult([t]); showToast(`✨ 獲得 ${RARITY[t.rarity].label} ${traitById(t.id).name}`); } },
  ];
}

// ── API KEY（支援多把金鑰輪替）──
const KEY_STORE = 'multilife_gemini_key';     // 舊：單把（相容）
const KEYS_STORE = 'multilife_gemini_keys';   // 新：多把（JSON 陣列）
let keyCursor = 0;                            // 目前使用第幾把
const keyCooldown = {};                      // 金鑰 -> 冷卻到期時間戳（429 後暫時跳過）

function getKeys(){
  let arr=[];
  try { arr = JSON.parse(localStorage.getItem(KEYS_STORE)||'[]'); } catch(e){ arr=[]; }
  if(!Array.isArray(arr)) arr=[];
  // 相容舊單把
  const old = localStorage.getItem(KEY_STORE);
  if(old && !arr.includes(old)) arr.unshift(old);
  return arr.filter(Boolean);
}
function setKeys(arr){
  arr = [...new Set(arr.filter(Boolean))];
  localStorage.setItem(KEYS_STORE, JSON.stringify(arr));
  localStorage.setItem(KEY_STORE, arr[0]||'');   // 同步單把供相容
}
function getSavedKey(){ return getKeys()[0] || ''; }   // 沿用舊呼叫
// 取下一把「未在冷卻」的金鑰
function pickKey(){
  const keys=getKeys(); if(keys.length===0) return null;
  const now=Date.now();
  for(let i=0;i<keys.length;i++){
    const idx=(keyCursor+i)%keys.length; const k=keys[idx];
    if(!keyCooldown[k] || keyCooldown[k]<now){ keyCursor=idx; return {key:k, idx, total:keys.length}; }
  }
  // 全部冷卻中 → 回傳冷卻最快結束的
  let best=keys[0], bt=Infinity;
  keys.forEach(k=>{ const t=keyCooldown[k]||0; if(t<bt){bt=t;best=k;} });
  return {key:best, idx:keys.indexOf(best), total:keys.length, allCooling:true, readyAt:bt};
}
function showKeyModal(){ openModal('key-modal'); document.getElementById('key-input').value = getKeys().join('\n'); renderKeyCount(); }
function renderKeyCount(){ const el=document.getElementById('key-count'); if(el){ const n=getKeys().length; el.textContent = n? `目前已存 ${n} 把金鑰，將輪流使用（撞額度自動換下一把）` : ''; } }
function confirmKey(){
  const raw=document.getElementById('key-input').value||'';
  const arr=raw.split(/[\n,\s]+/).map(s=>s.trim()).filter(Boolean);
  if(arr.length===0){ showToast('請輸入至少一把 API Key'); return; }
  setKeys(arr); keyCursor=0;
  closeModal('key-modal'); showToast(`✅ 已儲存 ${arr.length} 把金鑰`);
}

// ── AI ──
const AI_MODEL = 'gemini-3.1-flash-lite';
const AI_COOLDOWN_MS = 60000;   // 金鑰撞 429 後冷卻 60 秒
async function callAI(prompt, maxTokens=8192){
  const keys = getKeys();
  if(keys.length===0){ console.warn('[AI] 尚未設定 API Key'); showKeyModal(); return null; }
  const reqId = Math.random().toString(36).slice(2,7);
  console.groupCollapsed(`%c[AI ${reqId}] 請求 → ${AI_MODEL}（${keys.length} 把金鑰）`, 'color:#7c6af7');
  console.log('prompt:', prompt);

  const maxAttempts = Math.max(keys.length, 1) + 2;   // 每把試一次 + 退避重試
  let backoff = 2000;
  let rawText = null;

  for(let attempt=0; attempt<maxAttempts; attempt++){
    const pk = pickKey();
    if(!pk){ break; }
    // 全部金鑰都在冷卻 → 等到最快可用者
    if(pk.allCooling){
      const wait = Math.max(1000, (pk.readyAt||Date.now()+backoff) - Date.now());
      console.warn(`[AI ${reqId}] 所有金鑰冷卻中，等待 ${Math.round(wait/1000)}s`);
      showToast(`⏳ 額度限流中，${Math.round(wait/1000)} 秒後自動重試…`);
      await sleep(Math.min(wait, 12000));
    }
    const key = pk.key;
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${AI_MODEL}:generateContent?key=${key}`;
    let res, data;
    try {
      res = await fetch(url, { method:'POST', headers:{'Content-Type':'application/json'},
        body: JSON.stringify({ contents:[{parts:[{text:prompt}]}], generationConfig:{temperature:1.0, maxOutputTokens:maxTokens, responseMimeType:'application/json'} }) });
    } catch(e){
      console.error(`[AI ${reqId}] fetch 失敗（網路/CORS）金鑰#${pk.idx+1}:`, e);
      await sleep(backoff); backoff=Math.min(backoff*2, 10000); continue;
    }
    console.log(`[AI ${reqId}] 金鑰#${pk.idx+1}/${pk.total} HTTP`, res.status, res.statusText);
    try { data = await res.json(); }
    catch(e){ console.error(`[AI ${reqId}] 回應非 JSON:`, e); await sleep(backoff); backoff=Math.min(backoff*2,10000); continue; }

    if(data.error){
      const code=data.error.code;
      console.error(`[AI ${reqId}] API 錯誤 code=${code} status=${data.error.status} 金鑰#${pk.idx+1}:`, data.error.message);
      if(code===429){
        keyCooldown[key]=Date.now()+AI_COOLDOWN_MS;   // 此金鑰冷卻
        keyCursor=(pk.idx+1)%pk.total;                // 換下一把
        const remain = keys.filter(k=>!keyCooldown[k]||keyCooldown[k]<Date.now()).length;
        console.warn(`[AI ${reqId}] 金鑰#${pk.idx+1} 撞 429，冷卻 ${AI_COOLDOWN_MS/1000}s，剩 ${remain} 把可用`);
        showToast(remain>0?`⚠️ 金鑰#${pk.idx+1} 限流，換下一把…`:`⏳ 金鑰皆限流，稍候自動重試…`);
        if(remain===0){ await sleep(backoff); backoff=Math.min(backoff*2,12000); }
        continue;   // 換金鑰重試
      }
      if(code===400||code===403){ console.groupEnd(); showToast('⚠️ 金鑰#'+(pk.idx+1)+' 無效或被拒：'+data.error.message); showKeyModal(); return null; }
      if(code===404){ console.groupEnd(); showToast('⚠️ 模型不存在（'+AI_MODEL+'）'); return null; }
      if(code===503){ console.warn(`[AI ${reqId}] 服務過載 503，退避重試`); await sleep(backoff); backoff=Math.min(backoff*2,12000); continue; }
      console.groupEnd(); showToast('AI 錯誤：'+data.error.message); return null;
    }

    const cand=data.candidates?.[0]; const finish=cand?.finishReason;
    if(finish && finish!=='STOP'){
      console.warn(`[AI ${reqId}] finishReason=${finish}`, cand?.safetyRatings||'');
      if(finish==='MAX_TOKENS') showToast('⚠️ 回應被截斷（MAX_TOKENS）');
      if(finish==='SAFETY'){ showToast('⚠️ 內容被安全機制阻擋（SAFETY）'); }
    }
    rawText = cand?.content?.parts?.[0]?.text || null;
    if(rawText){ console.log(`[AI ${reqId}] ✅ 成功（金鑰#${pk.idx+1}）:`, rawText); console.groupEnd(); return rawText; }
    console.error(`[AI ${reqId}] 空回應 finishReason=${finish}，重試`);
    await sleep(backoff); backoff=Math.min(backoff*2,10000);
  }
  console.error(`[AI ${reqId}] 重試耗盡，放棄`); console.groupEnd();
  showToast('⚠️ 多次重試後仍失敗，請看 Console 或稍後再試');
  return null;
}
function parseJSON(raw){
  if(!raw){ console.warn('[parseJSON] 輸入為空'); return null; }
  try{ const s=raw.replace(/```json?/g,'').replace(/```/g,'').trim(); const a=s.indexOf('{'); const b=s.lastIndexOf('}'); if(a<0||b<0){ console.error('[parseJSON] 找不到 JSON 物件邊界，原文:', raw); return null; } return JSON.parse(s.slice(a,b+1)); }
  catch(e){ console.error('[parseJSON] JSON.parse 失敗:', e, '\n原文:', raw); return null; }
}

// ── 遊戲狀態 ──
let gs = null;

function buildContextLine(){
  const r = gs.realm;
  // 顯性給數字，隱性給文字分級
  const shownStr = r.shown.map(s=>`${s}:${fmtMoney(gs.stats[s], s, r)}`).join('，');
  const hk = healthKeyOf(r);
  const hiddenStr = r.hidden.map(s=> s===hk ? `${s}(身體狀態:${healthWord(gs.stats[s])})` : `${s}:${levelWord(gs.stats[s])}`).join('，');
  return { shownStr, hiddenStr };
}
// 大額金錢以「萬/億」呈現，易讀
function moneyText(v){
  v = Math.round(v);
  if(v>=1e8) return (v/1e8).toFixed(v>=1e9?0:2).replace(/\.00$/,'')+'億';
  if(v>=1e4) return (v/1e4).toFixed(v>=1e6?0:1).replace(/\.0$/,'')+'萬';
  return v.toLocaleString();
}
function fmtMoney(v, key, r){
  v = Math.round(v);
  const i = r.shown.indexOf(key);
  const unit = (r.shownUnit&&i>=0)?r.shownUnit[i]:'';
  // 修仙世界：境界用中文境界名（境界:5 → 化神），靈石仍顯示數字；境界上限 8（渡劫/飛昇）
  if(r && r.name==='修仙境界' && key==='境界'){
    const lv = Math.max(0, Math.min(CULTIVATION_MAX, v));
    return cultivationWord(lv);
  }
  if(unit==='$') return '$'+moneyText(v);            // 元：用萬/億
  if(isFameStat(key)) return Math.round(v).toLocaleString();
  return v.toLocaleString();
}

function initLife(realmId, gender, mixRealms, mixRandom){
  const r = REALMS[realmId];
  const equipped = equippedTraits();
  let stats = {};
  r.shown.forEach((s,i)=> stats[s]=r.shownInit[i]);
  r.hidden.forEach((s,i)=> stats[s]=r.hiddenInit[i]);
  // 基礎天賦永久加成
  for(const k in save.baseTalents){
    const bt = BASE_TALENTS.find(b=>b.key===k); if(!bt) continue;
    const add = bt.per * save.baseTalents[k];
    // 套到同義數值
    applySynonym(stats, k, add);
  }
  // 詞條被動（只加隱藏數值，不再給「出生現金」）
  const hk0 = healthKeyOf(r);
  equipped.forEach(({t,level})=>{
    const scale = 1 + (level-1)*0.4;
    if(t.passive) for(const k in t.passive){ bumpStat(stats, k, t.passive[k]*scale, hk0); }
  });
  // 起始財富一律從世界基準開始（新生兒＝0，不因詞條出生即暴富）。
  // 「富貴命」等改以被動數值＋劇情(trigger，財運亨通、機會多)體現，而非出生送現金。

  const g = (gender==='male'||gender==='female')?gender:(Math.random()<0.5?'male':'female');
  gs = {
    realmId, realm:r, gender:g, name: randomName(realmId,g),
    age: r.startAge, alive:true,
    stats,
    mixRealms: mixRealms||[], mixRandom: !!mixRandom,
    traits: equipped.map(e=>({id:e.t.id, name:e.t.name, emoji:e.t.emoji, level:e.level, rarity:e.t.rarity, trigger:e.t.trigger||''})),
    history: [],          // 大事件選擇紀錄
    flow: [],             // 日常小事件流（{age,text,peek}）
    chapter: 0,
    pendingMajor: null,   // 當前大事件
    branchCache: null,    // 預生成的各選項後續（map: choiceIndex -> nextChapter）
    choosing: false,
    aLifeEarned: 0,
    bigEvents: 0,
    setbacks: 0,          // 本世已遭遇重大挫折次數（限 1~3）
    threat: 0,            // 仇敵/威脅值：越高越可能被報復、暗殺（非自然死亡）
    threatNote: '',       // 最近結怨的對象描述（給 AI 用）
    years: 0,             // 本世已過年數（純意外死亡用）
    career: null,         // 玩家選擇的職業方向（18/22 歲固定節點）
    careerChosenAt: null, // 已記錄選過職業的年齡，避免重複觸發
    lifeScore: 0,          // 隱藏「人生成就值」0~100：抉擇+成就累積，結局時反映
    seed: Math.floor(Math.random()*1e9),
  };
}
// 18 歲、22 歲為固定職業選擇節點
const CAREER_AGES = [18, 22];
function needsCareerChoice(){
  if(!gs || !gs.alive) return false;
  if(!CAREER_AGES.includes(gs.age)) return false;
  if(gs.careerChosenAt === gs.age) return false;   // 當年齡已選過
  if(gs.career) return false;                       // 已選定職業
  return true;
}
function applySynonym(stats, key, add){
  const groups = [['健康','壽元'],['運氣'],['智慧','悟性','道行'],['心性','道心']];
  const g = groups.find(gr=>gr.includes(key)) || [key];
  // 同義健康鍵以 HEALTH_CAP 為上限，其餘無上限
  g.forEach(k=>{ if(stats[k]!==undefined){ let v=stats[k]+add; stats[k]=(k==='健康'||k==='壽元'||k==='法則')?clamp(v,0,HEALTH_CAP):Math.max(0,v); } });
}
function clamp(v,a,b){ return Math.max(a,Math.min(b,v)); }

const NAME_POOLS = {
  mortal:{male:['林建宏','王志豪','張宗翰','陳冠廷','黃柏睿'],female:['陳雅婷','李淑芬','黃怡君','林思妤','吳佳穎']},
  rich:{male:['文景瑞','霍天行','傅珩宇','顧亦深','慕容軒'],female:['沈璧瑤','顧晴嵐','薛霜月','慕容雪','蘇沁雪']},
  noble:{male:['蕭戰羽','燕清風','韓玉書','楚離塵','趙無極'],female:['沈醉夢','白卿雲','蘇晚晴','柳如煙','蕭楚楚']},
  cultivator:{male:['蒼玄子','雲霄逸','冥淵','靈虛子','葉孤鴻'],female:['夜明珠','碧落','凌霜雪','月華','蘇紫嫣']},
  immortal:{male:['太初','永恆之燭','法則化身','終焉','鴻濛'],female:['虛無','混沌之源','星辰之母','寂滅','太陰']},
  chaos:{male:['無名','歸墟','錯位','拾光','逆旅'],female:['無名','歸墟','錯位','拾光','逆旅']},
};
function randomName(realm,gender){ const pool=NAME_POOLS[realm]||NAME_POOLS.mortal; let g=gender; if(g!=='male'&&g!=='female')g=Math.random()<0.5?'male':'female'; const l=pool[g]; return l[Math.floor(Math.random()*l.length)]; }
function genderLabel(g){ return g==='male'?'男':g==='female'?'女':'隨機'; }

// ── 詞條/背包 ──
function equippedTraits(){
  const out=[];
  for(const id in save.inventory){ const it=save.inventory[id]; if(it.equipped){ const t=traitById(id); if(t) out.push({t, level:it.level||1}); } }
  return out;
}
function equippedCount(){ let n=0; for(const id in save.inventory) if(save.inventory[id].equipped) n++; return n; }

// 抽卡
function rollRarity(forceMin){
  const order = RARITY_ORDER;
  let pool = order;
  if(forceMin){ pool = order.slice(order.indexOf(forceMin)); }
  // 依機率
  let total = pool.reduce((a,r)=>a+RARITY[r].rate,0);
  let x = Math.random()*total;
  for(const r of pool){ x-=RARITY[r].rate; if(x<=0) return r; }
  return pool[pool.length-1];
}
function pullOne(mode){
  let rarity;
  if(mode==='SSRUP') rarity = Math.random()<0.5?'SSR':(Math.random()<0.8?'SSR':'UR');
  else if(mode==='SRUP') rarity = rollRarity('SR');
  else rarity = rollRarity();
  const cands = traitsByRarity(rarity);
  const t = cands[Math.floor(Math.random()*cands.length)];
  return {id:t.id, rarity};
}
function applyPull(pulls){
  // 滿級重複 → 自動轉幣，不再增加 count/level
  pulls.forEach(p=>{
    if(!save.inventory[p.id]) save.inventory[p.id]={count:0, level:1, equipped:false};
    const it=save.inventory[p.id];
    const cap=maxLvFor(traitById(p.id));
    if((it.level||1) >= cap){
      // 已滿級：轉幣
      if(DUP_TO_A[p.rarity]) save.aCoin += DUP_TO_A[p.rarity];
      else if(DUP_TO_B[p.rarity]) save.bCoin += DUP_TO_B[p.rarity];
      it.count = (it.count||0) + 0; // 仍不增加持有數
    } else {
      it.count++;
    }
  });
  persist();
}
let lastPullMode=1;
function doPull(n){
  lastPullMode=n;
  const cost = n===1?100:900;
  if(save.aCoin<cost){ showToast('🔹 魂魄不足'); return; }
  save.aCoin-=cost;
  let pulls=[];
  for(let i=0;i<n;i++) pulls.push(pullOne());
  if(n===10 && !pulls.some(p=>RARITY_ORDER.indexOf(p.rarity)>=2)){ pulls[9]=pullOne('SRUP'); } // 十連保底SR+
  applyPull(pulls);
  renderGachaResult(pulls);
  updateWallet();
}
function renderGachaResult(pulls){
  const box=document.getElementById('gacha-result');
  box.innerHTML = pulls.map(p=>{
    const t=traitById(p.id); const it=save.inventory[p.id];
    const cap=maxLvFor(t);
    const isFull = (it.level||1) >= cap;
    let dup;
    if(isFull){
      const reward = DUP_TO_A[p.rarity] ? `🔹+${DUP_TO_A[p.rarity]} 魂魄` : (DUP_TO_B[p.rarity]?`🔸+${DUP_TO_B[p.rarity]} 道果`:'');
      dup = `<span class="dup-note">已滿 Lv.${cap}（${RARITY[t.rarity].label} 上限）→ 自動轉幣 ${reward||''}</span>`;
    } else if(it.count>1){
      dup = `<span class="dup-note">＋1（持有${it.count}，升至 Lv.${(it.level||1)+1} 需 ${upgradeCost(it.level||1)} 張）</span>`;
    } else {
      dup = '<span class="dup-note">新獲得！</span>';
    }
    return `<div class="pull-card"><span class="rarity-badge ${RARITY[p.rarity].color}">${RARITY[p.rarity].label}</span>
      <span style="font-size:18px">${t.emoji}</span>
      <div style="flex:1"><div style="font-size:13px;font-weight:500">${t.name}</div><div style="font-size:11px;color:var(--text2)">${t.desc}</div>${dup}</div></div>`;
  }).join('');
}

// 合成升級
function upgradeTrait(id){
  const it=save.inventory[id]; if(!it) return;
  const t=traitById(id); if(!t) return;
  const curLv=it.level||1;
  const cap=maxLvFor(t);
  if(curLv>=cap){ showToast(`${RARITY[t.rarity].label} 詞條最高 Lv.${cap}（已滿級，再抽到會自動轉幣）`); return; }
  const cost=upgradeCost(curLv);
  if(it.count<cost){ showToast(`需要 ${cost} 張，目前 ${it.count}`); return; }
  it.count-=cost; it.level=curLv+1;
  persist(); renderInventory();
  showToast(`⬆️ ${t.name} 升至 Lv.${it.level}`);
}
// 詞條轉基礎數值（消耗 1 張該詞條 + 魂魄? 這裡用消耗張數轉化 baseTalents）
function dissolveTrait(id){
  const it=save.inventory[id]; if(!it||it.count<1) return;
  const t=traitById(id);
  // 依稀有度給 A 幣
  const refund = {N:30,R:80,SR:200,SSR:500,UR:1500}[t.rarity];
  it.count--; if(it.count<=0 && !it.equipped){ /* 保留條目以記錄 level */ }
  save.aCoin+=refund; persist(); renderInventory(); updateWallet();
  showToast(`♻️ 分解 ${t.name}，獲得 🔹${refund} 魂魄`);
}
function toggleEquip(id){
  const it=save.inventory[id]; if(!it) return;
  if(it.equipped){ it.equipped=false; }
  else { if(equippedCount()>=save.carryCap){ showToast(`攜帶格已滿（${save.carryCap}）`); return; } it.equipped=true; }
  persist(); renderInventory();
}

// 基礎天賦購買
function buyBaseTalent(key){
  const bt=BASE_TALENTS.find(b=>b.key===key); if(!bt) return;
  const lv=save.baseTalents[key]||0;          // 無上限
  const cost=bt.cost*(lv+1);                   // 成本隨等級遞增
  if(save.aCoin<cost){ showToast('🔹 魂魄不足'); return; }
  save.aCoin-=cost; save.baseTalents[key]=lv+1; persist(); renderInventory(); updateWallet();
  showToast(`${bt.name} → Lv.${lv+1}`);
}

// ── 渲染 HUB ──
function renderHub(){
  updateWallet();
  // realms
  const grid=document.getElementById('realm-grid');
  grid.innerHTML = REALM_ORDER.map(id=>{
    const r=REALMS[id]; const owned=save.ownedRealms.includes(id);
    const isChaos=id==='chaos';
    const chaosReady = save.ownedRealms.length>=3;
    let unlockHtml, cls='', click='';
    if(owned){ unlockHtml=`<div class="realm-unlock" style="color:var(--teal)">✓ 已解鎖</div>`; click=`onclick="startGame('${id}')"`; }
    else if(isChaos && !chaosReady){ unlockHtml=`<div class="realm-unlock">解鎖任意 3 個世界後開放</div>`; cls='locked'; }
    else { unlockHtml=`<div class="realm-unlock"><span>🔸</span> ${REALM_COST[id]} 道果解鎖</div>`; cls='locked'; click=`onclick="tryUnlock('${id}')"`; }
    return `<div class="realm-card ${cls}" data-realm="${id}" ${click}>
      <div class="realm-icon">${r.emoji}</div><div class="realm-name">${r.name}</div>
      <div class="realm-desc">${r.context.slice(0,46)}…</div>${unlockHtml}</div>`;
  }).join('');
  // continue banner
  const cb=document.getElementById('continue-banner');
  if(save.activeLife){ cb.style.display='flex'; const L=save.activeLife;
    document.getElementById('cb-detail').textContent=`${REALMS[L.realmId].name} · ${L.name}（${genderLabel(L.gender)}）· ${L.age}歲`;
  } else cb.style.display='none';
  // records
  const recs=document.getElementById('life-records');
  if(save.lifeRecords.length===0){ recs.textContent='尚未開始任何人生。'; }
  else { const total=save.lifeRecords.length;
    recs.innerHTML = save.lifeRecords.map((r,i)=>({r,i})).reverse().slice(0,8).map(({r,i})=>
      `<div class="rec-row" onclick="showLifeReview(${i})"><span>第${i+1}世 · ${r.realm} · ${r.name}${r.gender?'（'+genderLabel(r.gender)+'）':''} · ${r.age}歲${r.earlyDeath?' ⚰️':''}</span><span style="color:var(--acoin);font-size:12px">+🔹${r.aCoin}${r.bCoin?` 🔸${r.bCoin}`:''} ›</span></div>`
    ).join('') + (total>8?`<div style="padding:6px 0;color:var(--text2);font-size:12px">共 ${total} 世，僅顯示最近 8 世</div>`:'');
  }
}
function updateWallet(){ document.getElementById('w-a').textContent=save.aCoin; document.getElementById('w-b').textContent=save.bCoin; }

// ── MODALS ──
function openModal(id){ document.getElementById(id).classList.add('show'); }
function closeModal(id){ document.getElementById(id).classList.remove('show'); }
// ── 兌換碼 / 控制台 ──
function showCodeModal(){ openModal('code-modal'); }
function runCode(){
  const src = (document.getElementById('code-input')?.value || '').trim();
  const out = document.getElementById('code-output');
  if(!src){ out.style.display='block'; out.textContent='（空）'; return; }
  // 提供 save/gs/console/showToast/renderHub 等 game.js 變數給代碼使用
  // 用 new Function 把上下文用參數帶入，但仍在 window 作用域執行（可改 window.x）
  let result;
  try {
    const fn = new Function('save', 'gs', 'console', `
      with (window) { return (function(){ ${src} })(); }
    `);
    result = fn(save, (typeof gs!=='undefined'?gs:null), console);
  } catch(e){
    out.style.display='block';
    out.style.color = '#f87171';
    out.textContent = '❌ ' + (e && e.message ? e.message : e);
    return;
  }
  out.style.display='block';
  out.style.color = 'var(--teal)';
  out.textContent = '✅ 執行完成' + (result!==undefined? '\n→ '+(typeof result==='object'?JSON.stringify(result):result) : '');
  // 自動更新畫面
  try{ if(typeof updateWallet==='function') updateWallet(); }catch(e){}
  try{ if(typeof renderHub==='function') renderHub(); }catch(e){}
}
window.runCode = runCode;

function showGacha(){
  document.getElementById('gacha-rates').innerHTML = RARITY_ORDER.map(r=>`${RARITY[r].label}（${RARITY[r].word}）${(RARITY[r].rate*100).toFixed(0)}%`).join('　');
  document.getElementById('gacha-result').innerHTML='';
  document.getElementById('pull1').disabled = save.aCoin<100;
  document.getElementById('pull10').disabled = save.aCoin<900;
  updateWallet(); openModal('gacha-modal');
}
function showInventory(){ renderInventory(); openModal('inv-modal'); }
function renderInventory(){
  document.getElementById('inv-cap').textContent=save.carryCap;
  document.getElementById('inv-cap2').textContent=save.carryCap;
  document.getElementById('inv-equipped-n').textContent=equippedCount();
  const grid=document.getElementById('inv-grid');
  // 基礎天賦區
  let html = `<div class="section-label" style="margin-top:4px">永久基礎天賦（魂魄轉化）</div>`;
  html += BASE_TALENTS.map(bt=>{ const lv=save.baseTalents[bt.key]||0; const cost=bt.cost*(lv+1);
    return `<div class="inv-item"><span style="font-size:18px">${bt.emoji}</span><div class="inv-main"><div class="inv-name">${bt.name} <span class="lv">Lv.${lv}</span></div><div class="inv-desc">${bt.desc}${bt.per*lv}（下一級 +${bt.per}）</div></div><div class="inv-ops"><button class="mini-btn" ${save.aCoin<cost?'disabled':''} onclick="buyBaseTalent('${bt.key}')">🔹${cost}</button></div></div>`;
  }).join('');
  // 詞條區
  html += `<div class="section-label" style="margin-top:14px">詞條（裝備 / 升級 / 分解）</div>`;
  const owned = Object.keys(save.inventory).filter(id=>save.inventory[id].count>0 || save.inventory[id].equipped);
  if(owned.length===0){ html+=`<div style="color:var(--text2);font-size:13px;padding:8px 0">尚無詞條，去「詞條抽取所」抽取。</div>`; }
  else {
    owned.sort((a,b)=> RARITY_ORDER.indexOf(traitById(b).rarity)-RARITY_ORDER.indexOf(traitById(a).rarity));
    html += owned.map(id=>{ const it=save.inventory[id]; const t=traitById(id); const lv=it.level||1;
      const cap=maxLvFor(t);
      const cost=upgradeCost(lv);
      const canUp = it.count>=cost && lv<cap;
      const prog = lv<cap ? Math.min(it.count/cost,1) : 1;
      return `<div class="inv-item ${it.equipped?'equipped':''}">
        <span class="rarity-badge ${RARITY[t.rarity].color}">${RARITY[t.rarity].label}</span>
        <div class="inv-main"><div class="inv-name">${t.emoji} ${t.name} <span class="lv">Lv.${lv}/${cap}</span> <span style="color:var(--text3);font-size:11px">×${it.count}</span></div>
          <div class="inv-desc">${t.desc}</div>
          ${lv<cap?`<div class="upgrade-bar"><i style="width:${prog*100}%"></i></div><div style="font-size:10px;color:var(--text3);margin-top:3px">${it.count}/${cost} 張升至 Lv.${lv+1}（${RARITY[t.rarity].label} 最高 Lv.${cap}）</div>`
          :`<div style="font-size:10px;color:var(--gold);margin-top:3px">已達 ${RARITY[t.rarity].label} 上限 Lv.${cap}，再抽到會自動轉幣</div>`}</div>
        <div class="inv-ops">
          <button class="mini-btn ${it.equipped?'on':''}" onclick="toggleEquip('${id}')">${it.equipped?'已裝備':'裝備'}</button>
          <button class="mini-btn" ${canUp?'':'disabled'} onclick="upgradeTrait('${id}')">升級</button>
          <button class="mini-btn" ${it.count<1?'disabled':''} onclick="dissolveTrait('${id}')">分解</button>
        </div></div>`;
    }).join('');
  }
  grid.innerHTML=html;
}
function showBShop(){
  const grid=document.getElementById('bshop-grid');
  grid.innerHTML = bShopItems().map(it=>
    `<div class="inv-item"><span style="font-size:18px">${it.emoji}</span><div class="inv-main"><div class="inv-name">${it.name}</div><div class="inv-desc">${it.desc}</div></div><div class="inv-ops"><button class="mini-btn" ${(!it.can||save.bCoin<it.cost)?'disabled':''} onclick="buyBItem('${it.id}')">🔸${it.cost}</button></div></div>`
  ).join('') + `<div style="font-size:11px;color:var(--text2);margin-top:8px">解鎖新世界請在主畫面點該世界卡片（消耗 道果）。</div>`;
  updateWallet(); openModal('bshop-modal');
}
function buyBItem(id){
  const it=bShopItems().find(x=>x.id===id); if(!it) return;
  if(!it.can){ showToast('無法購買'); return; }
  if(save.bCoin<it.cost){ showToast('🔸 道果不足'); return; }
  save.bCoin-=it.cost; it.act(); persist(); showBShop(); updateWallet();
  if(id==='cap') showToast(`🎒 攜帶格 → ${save.carryCap}`);
}
function tryUnlock(realmId){
  const cost=REALM_COST[realmId];
  if(realmId==='chaos' && save.ownedRealms.length<3){ showToast('需先解鎖任意 3 個世界'); return; }
  if(save.bCoin<cost){ showToast(`需要 🔸${cost} 道果`); return; }
  if(!confirm(`花費 ${cost} 道果解鎖「${REALMS[realmId].name}」？`)) return;
  save.bCoin-=cost; save.ownedRealms.push(realmId); persist(); renderHub();
  showToast(`解鎖世界：${REALMS[realmId].emoji} ${REALMS[realmId].name}`);
}

// ── 開始遊戲（先選性別 / 混世界設定）──
let pendingRealm=null, mixSel={realms:[], random:false};
function startGame(realmId){
  pendingRealm=realmId; mixSel={realms:[], random:false};
  const r=REALMS[realmId];
  document.getElementById('start-realm-name').textContent=`${r.emoji} ${r.name}`;
  const mixCfg=document.getElementById('mix-config');
  if(realmId==='chaos'){
    mixCfg.style.display='block';
    const others=save.ownedRealms.filter(x=>x!=='chaos');
    document.getElementById('mix-realm-list').innerHTML = others.map(x=>
      `<div class="mix-realm-opt" data-r="${x}" onclick="toggleMixRealm('${x}')"><div class="chk"></div><div>${REALMS[x].emoji} ${REALMS[x].name}</div></div>`
    ).join('') || '<div style="color:var(--text2);font-size:12px">尚無其他已解鎖世界</div>';
    document.getElementById('mix-random').classList.remove('sel');
    document.getElementById('mix-random').querySelector('.chk').textContent='';
  } else mixCfg.style.display='none';
  openModal('start-modal');
}
function toggleMixRealm(x){ const el=document.querySelector(`.mix-realm-opt[data-r="${x}"]`); const i=mixSel.realms.indexOf(x); if(i>=0){mixSel.realms.splice(i,1); el.classList.remove('sel'); el.querySelector('.chk').textContent='';} else {mixSel.realms.push(x); el.classList.add('sel'); el.querySelector('.chk').textContent='✓';} }
function toggleMixRandom(){ mixSel.random=!mixSel.random; const el=document.getElementById('mix-random'); el.classList.toggle('sel',mixSel.random); el.querySelector('.chk').textContent=mixSel.random?'✓':''; }
function pickGender(g){ closeModal('start-modal'); const realmId=pendingRealm; pendingRealm=null; if(!realmId) return; beginLife(realmId,g,mixSel.realms.slice(),mixSel.random); }

function beginLife(realmId,gender,mixRealms,mixRandom){
  if(save.activeLife && !confirm('開始新的一世將覆蓋上一個未完成的人生，確定？')) return;
  save.activeLife=null;
  initLife(realmId,gender,mixRealms,mixRandom);
  enterGameScreen();
  document.getElementById('flow-container').innerHTML='';
  document.getElementById('scene-container').innerHTML='';
  document.getElementById('choices-container').innerHTML='';
  // 開局生成大綱 + 人物關係表（一次性 AI 呼叫，後續章節引用）
  genSeq++;   // 作廢上一世還在跑的生成
  delete save.outlines[currentLifeNo()]; delete save.npcs[currentLifeNo()];
  const me=gs;
  document.getElementById('choices-container').innerHTML='<div class="loading-scene"><div class="loading-dots"><span></span><span></span><span></span></div> 正在寫下你這一世的大綱…</div>';
  generateLifeOutline().then(()=>{ if(me===gs) nextChapter(true); });
}

// ── 新架構：開局 AI 生大綱 + 人物關係表 ──
async function generateLifeOutline(){
  if(!gs || !gs.alive) return;
  const lifeNo = currentLifeNo();
  // 若已有（同世重抽）就略過
  if(save.outlines[lifeNo] && save.npcs[lifeNo]) return;
  const r = gs.realm;
  const prompt = `你是輪迴模擬器的「人生大綱設計師」。為以下角色設計一份**完整且具體**的人生大綱。
【角色】${gs.name}（${genderLabel(gs.gender)}性），投生至「${r.name}」世界，從 0 歲活到壽元上限。${r.isChaos?`這是混世界，已混入世界：${gs.mixRealms.map(x=>REALMS[x].name).join('、')}${gs.mixRandom?' + 隨機世界':''}。`:''}
【參考架構】
- 凡人世界：6 階段（童年啟蒙 0~12 / 青春求學 13~22 / 初入社會 23~30 / 築巢期 31~45 / 承重期 46~60 / 晚年 61~臨終）
- 修仙世界：分境界（煉氣→築基→金丹→元嬰→化神→融合→渡劫→大乘→飛昇）
- 豪門/王朝/神明：依世界觀自訂 3~5 階段

【請生成】
1. \`phases\`：3~6 個階段。每個含：ageRange（如 "0~12"）、theme（一句話主題）、keyEvents（3~6 個關鍵事件節點，每個含 age/name/type：milestone=人生里程碑 / choice=重大抉擇 / tragedy=可能發生的悲劇）。
2. \`npcs\`：5~8 個此世重要的 NPC，含：name（具體中文姓名）、identity（身份如「父親/摯友/師父/仇敵」）、firstMet（第一次出現的年齡）、relation（-100~100，0=中性）、note（一句話備註）。
3. 所有地點、人名、宗門、城市、技能都**給具體名稱**（如「天瀾城/林家/青雲宗/太荒吞天訣」），不要寫「某城/某人」。

只輸出 JSON：
{
 "phases":[{"ageRange":"0~12","theme":"...","keyEvents":[{"age":5,"name":"...","type":"milestone"}]}],
 "npcs":[{"name":"...","identity":"...","firstMet":5,"relation":50,"note":"..."}]
}`;
  try {
    const raw = await callAI(prompt, 4096);
    const data = parseJSON(raw);
    if(data && Array.isArray(data.phases)){
      save.outlines[lifeNo] = {
        realm: r.name, name: gs.name, gender: gs.gender,
        phases: data.phases, createdAt: Date.now()
      };
      const npcs = Array.isArray(data.npcs) ? data.npcs : [];
      save.npcs[lifeNo] = {};
      npcs.forEach((n,i)=>{
        const id = 'npc_' + i;
        save.npcs[lifeNo][id] = {
          name: String(n.name||'匿名').slice(0,20),
          identity: String(n.identity||'').slice(0,30),
          firstMet: Number(n.firstMet)||0,
          relation: clamp(Number(n.relation)||0, -100, 100),
          note: String(n.note||'').slice(0,80)
        };
      });
      persist();
      if(typeof showToast==='function') showToast(`📜 大綱生成：${data.phases.length} 階段 + ${npcs.length} 個 NPC`);
      console.log('%c[大綱] 第'+lifeNo+'世已生成 '+data.phases.length+' 階段 + '+npcs.length+' 個 NPC','color:#a99ff7');
    } else {
      console.warn('[大綱] AI 回傳無效，使用空大綱');
    }
  } catch(e){
    console.error('[大綱] 生成失敗：', e);
  }
}
// 取得當前大綱文字（給 AI 提示詞用）
function getOutlineText(){
  const lifeNo = currentLifeNo();
  const o = save.outlines[lifeNo];
  if(!o) return '';
  let s = `\n【本世人生大綱（只是目前的命運走向；與玩家已做的事衝突時，一律以已發生的事為準，死掉或毀掉的人事物不可再出現）】`;
  o.phases.forEach((p,i)=>{
    s += `\n  階段 ${i+1}（${p.ageRange}）：${p.theme}`;
    if(Array.isArray(p.keyEvents)){
      p.keyEvents.forEach(e=>{ s += `\n    - ${e.age}歲【${e.type}】${e.name}`; });
    }
  });
  return s;
}
// 大事件後，依玩家的選擇改寫「之後」的命運；過去的階段不動
async function reviseOutline(choice, outcome){
  const me=gs, lifeNo=currentLifeNo(), o=save.outlines[lifeNo];
  if(!o) return;
  const prompt=`你是輪迴模擬器的「人生大綱設計師」。玩家剛做了一件事，請依它的後果改寫他「${me.age}歲之後」的人生大綱。
【原大綱】${JSON.stringify(o.phases)}
【他剛做的事】${choice}
【結果】${outcome}
【已發生、必須遵守】${(me.facts||[]).slice(-20).join('；')||'無'}
規則：後果要明顯改變走向（新的敵人、盟友、地點、目標）；已死亡或毀滅的人事物不可再出現；不要把他拉回原本的劇本；事情很小就只微調。用繁體中文。
只輸出 JSON：{"phases":[{"ageRange":"${me.age}~...","theme":"...","keyEvents":[{"age":${me.age+1},"name":"...","type":"choice"}]}]}，1~3 個階段，每個 2~4 個事件。`;
  try{
    const data=parseJSON(await callAI(prompt, 2048));
    if(me!==gs || !data || !Array.isArray(data.phases) || !data.phases.length) return;
    const past=o.phases.filter(p=>{ const m=String(p.ageRange).match(/(\d+)\D+(\d+)/); return m && +m[2]<=me.age; }).slice(-2);
    save.outlines[lifeNo]={...o, phases:past.concat(data.phases)};
    persist();
  }catch(e){ console.warn('[大綱] 改寫失敗', e); }
}
// 取得當前 NPC 表文字（給 AI 提示詞用）
function getNpcText(){
  const lifeNo = currentLifeNo();
  const npcs = save.npcs[lifeNo];
  if(!npcs || !Object.keys(npcs).length) return '';
  let s = `\n【本世人物關係表（重要 NPC，請優先重訪這些角色；互動後其關係值會更新）】`;
  Object.entries(npcs).forEach(([id,n])=>{
    s += `\n  - ${n.name}（${n.identity}，關係 ${n.relation}）: ${n.note}`;
  });
  s += `\n  提示：與已有 NPC 互動時，請用「記住並延續」方式呈現（他們的過往會影響今日），並透過新事件緩慢調整關係值（正向或負向）。`;
  return s;
}
// 更新 NPC 關係值（供章節生成時內嵌呼叫，預留介面；本版先用簡化版）
function adjustNpc(name, delta, newNote){
  const lifeNo = currentLifeNo();
  const npcs = save.npcs[lifeNo];
  if(!npcs) return;
  const found = Object.values(npcs).find(n=>n.name===name);
  if(found){
    found.relation = clamp(found.relation + delta, -100, 100);
    if(newNote) found.note = String(newNote).slice(0,80);
    persist();
  }
}

// ── 模板庫（任務 16 的提示詞引導；runtime 仍由 AI 自由填具體名）──
const TEMPLATES = {
  mortal: [
    '【家庭】父母/伴侶/孩子生病，你[請假照顧/花錢請護工/自己扛著]…',
    '【家庭】家族聚會，親戚炫耀孩子成績，你[附和/沉默/轉移話題]…',
    '【職場】上司交辦緊急專案，你[加班/推掉/找同事幫忙]…',
    '【職場】新同事[熱情/冷淡/敵視]你…',
    '【社交】朋友約聚會，你[赴約/推辭/帶家人]…',
    '【社交】同學會遇見[初戀/死對頭/多年未見同桌]…',
    '【經濟】看中[理財/投資]機會，風險高，你[投/不投/投小部分]…',
    '【健康】健檢報告[血糖/血壓/血脂]偏高，醫師建議[運動/吃藥/戒口]…',
  ],
  cultivator: [
    '【宗門】外門弟子[挑釁/求助/結交]，涉及資源/名額之爭…',
    '【修煉】閉關衝擊瓶頸，靈氣暴走/頓悟/走火入魔…',
    '【機緣】發現前人洞府/古傳承/奇珍異草…',
    '【敵對】魔修/邪修來犯，宗門或同伴遭劫…',
    '【道心】斬斷塵緣、心魔試煉、執念抉擇…',
  ],
  rich: [
    '【家族】家族會議討論[繼承/分家/投資/聯姻]…',
    '【商戰】競爭對手[挖角/抄襲/狙擊]，你[反擊/合縱/退讓]…',
    '【社交】上流晚宴，[敵對家族/政治人物/名媛]的試探…',
  ],
  noble: [
    '【朝堂】[帝王/宰相/政敵]下旨/設局，你[奉旨/抗命/周旋]…',
    '【戰場】敵軍壓境，你[出戰/守城/求援]…',
    '【江湖】刺客/俠客/[武林高手]上門/路過，捲入恩怨…',
  ],
  immortal: [
    '【神戰】諸神博弈，[敵神/盟友]前來議事/挑戰…',
    '【信仰】信徒暴增/叛教，地盤動盪…',
    '【法則】天地震動，[新法則] 降臨，需要抉擇…',
  ],
  chaos: [
    '【混沌】現代都市一夜靈氣復甦，你[覺醒/異變/失憶]…',
    '【跨界】王朝戰場出現現代武器，[神/魔/特工]介入…',
  ],
};
function getTemplateHint(r, gs){
  const key = gs.realmId;
  let list = TEMPLATES[key] || TEMPLATES.mortal;
  // 混世界：合併多個世界的模板
  if(r.isChaos){
    const seen = new Set();
    const merged = [];
    [key, ...(gs.mixRealms||[])].forEach(k=>{
      const arr = TEMPLATES[k] || TEMPLATES.mortal;
      arr.forEach(t=>{ if(!seen.has(t)){ seen.add(t); merged.push(t); } });
    });
    list = merged;
  }
  if(!list || !list.length) return '';
  return `\n【參考事件模板庫（可自由改編，優先以「本世大綱」+「人物表」為主）】\n  - ${list.join('\n  - ')}`;
}
function enterGameScreen(){
  const r=gs.realm;
  document.getElementById('hub').classList.remove('active');
  const g=document.getElementById('game'); g.className='screen active '+r.bgClass;
  document.getElementById('realm-badge').textContent=r.badge;
  document.getElementById('g-name').textContent=gs.name;
  updateGameHeader(); renderStats(); switchTab('story');
}
function updateGameHeader(){ const r=gs.realm; document.getElementById('g-info').textContent=`${r.name} · ${genderLabel(gs.gender)} · ${gs.age}歲`; }
function renderStats(){
  const r=gs.realm; const el=document.getElementById('g-shown');
  if(!el) return;
  clampShownCaps();   // 顯示前先把 shown 數值夾在合理上限（境界 0~8、官品 0~9、神格 0~9）
  // 顯性數值顯示在名字下方（文字式，像名字一樣的位置）；隱性數值不顯示
  el.innerHTML = r.shown.map(s=>`<span class="gs-item"><span class="gs-k">${s}</span> <span class="gs-v">${fmtMoney(gs.stats[s],s,r)}</span></span>`).join('<span class="gs-sep">·</span>');
}
function renderCurrentTraits(){
  const ct=document.getElementById('current-traits');
  setTimeout(()=>{
    const add=(s)=>{ const d=document.createElement('div'); d.style.cssText='width:100%;font-size:13px;line-height:1.7;margin-top:8px;white-space:pre-wrap'; d.textContent=s; ct.appendChild(d); };
    ct.querySelectorAll('.trait-note').forEach(n=>n.remove());
    if(gs.persona) add('【你這個人】\n'+gs.persona);
    if(gs.traits.length) add(gs.traits.map(t=>`${t.emoji} ${t.name} Lv.${t.level||1}：${levelText(t)}`).join('\n'));
  },0);
  ct.innerHTML = gs.traits.length? gs.traits.map(t=>`<div class="active-trait">${t.emoji} ${t.name}${t.level>1?` Lv.${t.level}`:''}</div>`).join('') : '<span style="color:var(--text2);font-size:13px">本世未攜帶詞條</span>';
}

// ═══ 章節批次生成 ═══
// 每個大事件選完 → 一次生成「接下來幾年日常小事件(暗調隱藏數值) + 下一個大事件(4選+1手輸)」
// 為省等待：一次只生成『實際走到的那條線』。手輸時才另外生成。
function chapterPrompt(prevChoiceText){
  const r=gs.realm;
  const {shownStr,hiddenStr}=buildContextLine();
  const recentBig = gs.history.slice(-3).map(h=>`${h.age}歲:${h.choice}`).join('；')||'剛出生';
  // 詞條：數值類直接列被動+值；非數值類用「【能力】/【氣質】」標籤 + 觸發描述
  // 同時按 Lv 給演出強度（Lv.1~5）
  const traitDesc = gs.traits.length? gs.traits.map(t=>{
    const lv=t.level||1; const cap=maxLvFor(t);
    const intensity = traitIntensity(lv);
    if(t.trigger){
      const tag = traitTag(t);
      const tagStr = tag ? `【${tag}】` : '';
      return `「${t.name}」[${t.rarity}・Lv.${lv}/${cap}] ${tagStr}（${intensity}）：${t.trigger}`;
    } else {
      const nums = Object.entries(t.passive||{}).filter(([k,v])=>v>0).map(([k,v])=>`${k}+${v}`).join('，');
      return `「${t.name}」[${t.rarity}・Lv.${lv}/${cap}]（被動：${nums||'融入底子'}；${intensity}）`;
    }
  }).join('\n  ') : '無';
  // 觸發型詞條——額外強調演出；UR/SSR 級絕不可讓人生平凡
  const triggerTraits = gs.traits.filter(t=>t.trigger);
  const urTraits = triggerTraits.filter(t=>t.rarity==='UR' || t.rarity==='SSR');
  const traitPowerLine = triggerTraits.length ? `【詞條威能・重要】角色擁有特殊詞條，你必須讓它們「明顯地」影響劇情，而非一筆帶過：\n  - 每隔一段時間，就應該有「一個重大事件」是直接由某個詞條的能力/氣質主導觸發的（例如「金手指」係統發布任務或獎勵、「重生者」憑前世記憶提前布局、「天命主角」絕境逢生）。\n  - 請嚴格按上方「強度描述」演出：Lv.1=輕微 → Lv.5=逆天級貫穿一生。\n  - 多個詞條可以疊加聯動。` : '';
  const urPowerLine = urTraits.length ? `\n【UR/SSR 級・不得平凡】此世攜帶 ${urTraits.length} 個高階(UR/SSR)詞條：${urTraits.map(t=>'「'+t.name+'」['+t.rarity+'・Lv.'+(t.level||1)+']').join('、')}。這是改變人生走向級別的存在，你「絕對不允許」這一世過得平凡無奇。每個重大事件都應讓它們的效果明顯體現，例如絕境逢生、天降大運、預言應驗、主角光環閃耀。` : '';
  let mixDesc='';
  if(r.isChaos){
    const mixed=gs.mixRealms.map(x=>REALMS[x].name);
    if(gs.mixRandom) mixed.push('隨機未知世界');
    mixDesc = mixed.length? `這是混世界，融合了以下世界觀的元素，請讓它們交織出現、彼此衝突或融合：${mixed.join('、')}。` : '這是混世界，世界觀混亂多變。';
  }
  const hk=healthKeyOf(r);
  const toneLine = lifeToneLine();
  const setbackLine = `目前這一生已遭遇重大挫折 ${gs.setbacks||0} 次。重大挫折（如重病、破產、親人離世、事業崩盤、牢獄之災）必須非常稀少：一輩子大約只發生 1~3 次，且每個章節出現的機率很低（約一兩成以下）。${(gs.setbacks||0)>=3?'此生已達上限，請勿再安排重大挫折，讓人生平穩推進。':'若這個章節不是適合的時機，就不要安排重大挫折，維持平凡日常即可。'}`;
  // 注入開局生成的大綱與人物表
  const outlineText = getOutlineText();
  const npcText = getNpcText();
  const templateHint = getTemplateHint(r, gs);
  const hpVal = gs.stats[hk];
  const healthLine = (hpVal!==undefined && hpVal<45) ? `【健康提醒】主角目前身體狀態「${healthWord(hpVal)}」。請在 daily 中自然透出病徵（咳嗽、易疲倦、白髮、舊疾發作、就醫等），讓玩家感覺到健康在走下坡。` : '';
  const threatLine = (gs.threat||0)>=8 ? `【暗流】主角因過往選擇已結下仇怨（${gs.threatNote||'有人記恨在心'}，威脅程度${levelWord(gs.threat)}）。可在劇情中讓這股敵意若隱若現（被跟蹤、收到威脅、暗中使絆），但是否釀成致命報復由遊戲擲骰決定，你不要擅自寫死主角。` : '';
  return `你是沉浸式人生模擬遊戲的敘事引擎。用繁體中文。
【敘事視角・強制】用第二人稱：日常、場景、回覆、結果、結語一律稱主角為「你」，不可用主角姓名、「我」或「他／她」指主角。
【世界觀】${r.context}${mixDesc}
【角色】${gs.name}（${genderLabel(gs.gender)}性），現在${gs.age}歲。所在世界壽命約 ${r.name==='修仙境界'?cultivationLifespan():r.lifespan} 年。
【境界年齡表（修仙限定）】0=凡人、1-4=煉氣(初/中/後/大圓滿)、5-8=築基、9-12=金丹、13-16=元嬰、17-20=化神、21-24=融合、25-28=渡劫、29-32=大乘、33-36=大乘巔峰(渡劫中)、37=飛昇。
　 壽元上限：凡人/煉氣=120、築基=150、金丹=300、元嬰=600、化神=1200、融合=2000、渡劫=3500、大乘=5000、飛昇=無窮。
　 提示：境界應大致隨年齡成長（凡人 0 歲以上 12 歲前應在「凡人/煉氣初期」；150 歲前不太可能到「化神」以上；除非有奇遇/奪舍/轉世等合理事件，否則境界不能遠超該年齡的合理範圍）。修仙大境界跨越罕見，每一次大突破都是足以載入史冊的事件。
【抉擇間隔・動態】根據當前年齡與境界，每次「重大抉擇」之間的日常小事件數量應合理：
  - 凡人/煉氣（壽命 120 以下）：每次大抉擇間隔 1~3 年（日常快節奏）
  - 築基/金丹（壽命 150~300）：每次大抉擇間隔 5~10 年
  - 元嬰/化神（壽命 600~1200）：每次大抉擇間隔 20~50 年
  - 融合/渡劫（壽命 2000~3500）：每次大抉擇間隔 50~150 年
  - 大乘（壽命 5000）：每次大抉擇間隔 100~300 年
  凡人世界則每次大抉擇間隔 1~3 年。一世內請大致遵循此節奏。
【境界由遊戲計算，照「可見狀態」寫，不要自己宣布突破或跌落】\n【可見狀態】${shownStr}${outlineText}${templateHint}
【隱藏狀態】${hiddenStr}
　（這些是角色的天賦底蘊，旁人無法得知精確值，但會從其表現感受到。「超凡」級別的數值代表此人在該方面是世間頂尖乃至非人的存在，劇情中必須明確體現出這種碾壓性的天賦差距——例如智慧超凡者一眼看穿騙局、過目不忘、運籌帷幄；運氣超凡者屢屢逢凶化吉、撿到天大機緣。切勿把天賦超凡的人寫得跟普通人一樣平庸。）
【最近發生過的事（依序，必須接得上）】
${gs.flow.slice(-14).map(f=>`${f.age}歲 ${f.major?f.choice+' → '+(f.outcome||''):f.text}`).join('\n')||'尚無'}
【連貫性・強制】
  - 你有哪些關係（父母、師父、同門、道侶、弟子、仇人、宗門、住處、職業），只看上面的經過、「必須記得的事」和本章實際寫出的事。
  - 沒寫過拜師或入門，就沒有師父、師兄弟、弟子、洞府或藏經閣。新人物第一次出現要交代他是誰、你們怎麼認識的；要拜師、入宗門、收徒，必須做成 major 讓玩家自己決定。
  - 年份跳很多時，第一則 daily 要交代這段期間你在做什麼，不可直接換一個人生。
【攜帶詞條】
  ${traitDesc}
${personaBlock()}
${realmLine()}
【近期重大經歷】${recentBig}
【上一個選擇】${prevChoiceText||'（人生剛開始）'}

【人生基調】${toneLine}
【挫折節制】${setbackLine}
${traitPowerLine}
${urPowerLine}
${healthLine}
${threatLine}
${gs.age===0?'【特別說明】角色剛出生，這是人生的起點。daily 應從嬰幼兒時期寫起（出生、普通家庭、牙牙學語、上幼稚園、童年點滴），年齡從 0 或 1 歲開始遞增。預設是一個再普通不過的家庭，按部就班地長大、升學。':''}
請生成「一個人生章節」，包含：
1. daily：請依上方「抉擇間隔・動態」的範圍生成日常小事（每則20~40字，生動具體，平實寫普通人的生活：上學、考試、打工、交友、戀愛、工作、瑣事）。凡人世界 2~5 年、修仙凡人/煉氣 1~3 年、築基/金丹 5~10 年、元嬰/化神 20~50 年、融合/渡劫 50~150 年、大乘 100~300 年。年齡要從目前年齡往後遞增、合理。
   - 每則可暗中微調隱藏數值（effects，範圍小 -5~+5）。
   - 其中「約一半」的日常小事可附帶 2 個輕量選項（opts），屬於無關緊要的生活小抉擇（例如早餐吃什麼、週末怎麼過、要不要回老同學訊息）。這些 opts 影響極小（effects 範圍 -2~+2，甚至可為空），每個 opt 要有一句簡短的 reply。沒有選項的日常就不要放 opts。
2. major：一個需要玩家慎重抉擇的重大事件（場景描述70~120字），發生在這些日常之後。提供「正好4個」分量十足的選項。

重要規則：
- 平凡是常態，飛黃騰達是難得的例外。一個普通人要變有錢、出人頭地非常困難，需要長期積累、正確抉擇加上一點運氣，單一選擇「絕不可」讓人一步登天暴富。多數章節就是平實的人生推進。
- 家庭關係、出身好壞是「機率事件」而非預設：大多數角色擁有普通和睦的家庭。只有在少數情況才安排家庭不睦、原生家庭問題，不要每一世都把主角寫成出身悲慘或家庭破碎。
- 【絕對不可重設/大扣隱藏數值】：上一章結尾的隱藏數值（健康/運氣/智慧/心性/悟性/道心/靈力 等）會完整帶入下一章。本章的 daily/major 只能在「該章節實際發生的事」之上做小幅調整（-5~+5），「絕對不要」為了所謂「平衡」把上一章剛被拉高的數值大幅扣回或歸零。即使描寫了挫折、跌落、失敗，當章 effects 也不可把任何隱藏數值一次性扣超過 15。請用「事件自然演變」而非「數值重設」來推動劇情。
- 【成敗由遊戲擲骰決定，不是你】：凡是「成敗未定」的選項——創業、投資、考試、打官司、比武、表白、賭一把、與人對抗——請標 "gamble":true，並用 "key" 指出主導成敗的隱藏數值（例如創業用"財商"或"智慧"、打官司用"謀略"、比武用"武藝"）。你「不要自己假定成功」，outcome 只寫「嘗試去做」的中性描述即可，真正結果（大成功/小成功/失敗/慘敗）由遊戲擲骰後再請你描寫。
- 風險選項（risky=true）：代表「可能危及生命或身體」的冒險（飆車、極限運動、涉險、鋌而走險、火拼）。加 "danger"（"low"/"mid"/"high"）。慘敗時遊戲會依危險度判定是否橫死/重傷。
- 結怨選項（makesEnemy=true）：若某選項會得罪危險人物（黑道、權貴、仇家），標 makesEnemy 並用 "enemyNote" 簡述結了什麼仇。這會累積「威脅值」，日後可能招致報復橫死（由遊戲判定）。
- 隱藏數值門檻：好處應「需要某種隱藏狀態足夠」才容易成功，不足則代價慘重。
- 多描寫與他人（家人、同學、同事、對手、貴人、愛人）的互動細節與情感。
${r.name==='修仙境界'?`- 【修仙靈石・境界加成】靈石的「獲取量」依境界呈指數增長：每跨一個大境界（大境界＝練氣→築基→金丹→元嬰→化神→合體→大乘→渡劫）靈石變化幅度約為上一個大境界的 4 倍。即：練氣 1×、築基 4×、金丹 16×、元嬰 64×、化神 256×、合體 1024×、大乘 4096×、渡劫 16384×。請在日常與事件的靈石增減中體現這個規模（修練資源隨境界暴漲）。境界變化（突破、降階）請用「突破」/「跌落」動詞顯著演出。`:''}
${isMoneyStat(r.moneyName)?`- 【金錢尺度，極重要】「${r.moneyName}」以「元」計。請用符合現實且「夠大」的數字，並體現「財富會隨事業規模加速累積（規模效應）」：受薪族年存數萬~數十萬；做小生意年賺數十萬~數百萬；開公司有成，一筆就該進帳數百萬到數千萬，事業壯大後年收上看千萬至上億；打贏大官司、賣掉公司、上市可一次數千萬到數億。普通上班族一輩子約累積百萬；千萬是成功的生意人；上億是頂級富豪。effects 量級範例：小生意 +800000、公司獲利 +5000000、賣公司 +80000000、破產 -10000000。不要因為謹慎而給太小的數字——玩家「開公司、打官司好幾次」就應該明顯往千萬、上億邁進。其餘隱藏數值仍用小數字（-8~+8）。`:`- 「${r.moneyName}」等貨幣/位階用合理且夠大的量級增減（成功的大事一次要給足）。其餘隱藏數值仍用小數字（-8~+8）。`}
- 聲望（身分地位象徵，非虛名）：當角色取得實質地位（升遷、創業有成、當上主管/老闆、揚名）時，聲望應「明顯提升」（可給較大正值，遊戲內部會自動套用邊際遞減）；落魄、醜聞才下降。別讓有成就的人聲望卻很低。
- effects 的鍵必須是這些狀態之一：${[...r.shown,...r.hidden].join('、')}。${hk}歸零代表死亡。長期過勞、拼命應扣${hk}。
- 所有選項與日常文字都「不要出現任何數字或屬性名」。
- 若這個 major 是一次重大挫折，請在 major 加上 "setback":true（遵守上面的挫折節制）。
- 【選項自由，不可套公式】4 個選項要依「這個場景」發想，方向彼此很不同（可以是求助、欺瞞、離開、結盟、創造新機會、什麼都不做、做出人意料的事）。gamble / risky / makesEnemy 只在行動本身真的符合時才標：可能 0 個，也可能 3 個，順序隨意。不要每次都「穩、賭、險、結仇」各一個。
- 只有「做了之後會改變往後命運」的選項（滅門、叛出、結盟、離開、得罪大人物…）加 "shift":true，日常小事不要加。
- 跟人較量的選項另加 "gamble":true、"target":"對手名稱"、"targetRealm":對手境界數字（${REALM_SCALE}）。
- 危險或得罪人的選項不代表壞事，往往有別處拿不到的回報。
- 至少 1 個選項要用到角色的詞條或這一生累積的人事物（若有）。
- 不寫任何性內容，也不描寫自殘或自殺。
【這一生已經發生、必須記得的事】${(gs.facts||[]).slice(-12).join('；')||'尚無'}
${needsCareerChoice()?`- 【職業節點・強制】此世角色現年 ${gs.age} 歲，正是「${gs.age===18?'高中升大學選系':'大學畢業踏入職場'}」的人生關口。你「必須」把本次 major 設計成「選擇職業方向/科系/創業路徑」的重大事件。場景與選項都要圍繞職業抉擇展開（4 個選項各自代表不同的職業方向，例如科系、職業類型、創業等）。請勿生成與職業無關的事件。`:''}
${gs.career?`- 【當前職業】玩家已選定的職業方向：「${gs.career}」。後續所有章節中，日常與重大事件都應緊扣這個職業的發展軌跡：升遷/換工作/行業波動/瓶頸/人脈圈/專業危機等。不要再安排「選職業」事件。`:''}

嚴格只輸出 JSON（不要markdown）：
{
 "daily":[
   {"age":數字,"text":"日常小事","effects":{}},
   {"age":數字,"text":"帶選擇的日常","opts":[{"text":"輕量選項","reply":"選後一句旁白","effects":{}},{"text":"另一選項","reply":"旁白","effects":{}}]}
 ],
 "major":{
   "age":數字,
   "scene":"重大事件場景描述",
   "setback":false,
   "choices":[
     {"text":"行動(不含數字)","effects":{"狀態名":數值},"outcome":"選後簡短結果(25字內)"},
     {"text":"行動","outcome":"..."},
     {"text":"行動","outcome":"..."},
     {"text":"行動","outcome":"..."}
   ]
 }
}`;
}
// 依「第幾世 + 攜帶詞條強度」決定人生基調：越前期/越弱越平凡
function lifeToneLine(){
  const lifeNo = (save.lifeRecords?.length||0) + 1;
  const power = gs.traits.reduce((a,t)=>a + (['N','R','SR','SSR','UR'].indexOf(t.rarity)+1)*(t.level||1), 0);
  if(lifeNo===1 && power<3){
    return '這是玩家的「第一世」，且沒有強力詞條加持。請務必把他寫成一個再普通不過的人：普通家庭、正常上學升學、平凡的煩惱與快樂。這一生的核心難題，是如何在平凡中抓住機會、突破階級翻身（極不容易）。不要安排任何天降橫財、神秘力量或主角威能。';
  }
  if(power<6){
    return '這一世詞條加持有限，整體仍應是「普通人」的人生，腳踏實地。出人頭地很難，需要長期努力與機運。';
  }
  if(power<15){
    return '這一世帶有一定的詞條優勢，主角比常人更有潛力，但仍需努力與抉擇才能成就一番事業。';
  }
  return '這一世詞條強大，主角天賦異稟、氣運不凡，可以有較多突破常人的際遇與超凡發展，但越強也越容易招致強敵與劫難。';
}

let genSeq=0, retryArgs=[];
async function nextChapter(first, prevChoiceText){
  const my=++genSeq, me=gs;
  const stale=()=>my!==genSeq || me!==gs;
  gs.choosing=false;
  const choicesCont=document.getElementById('choices-container');
  const sceneCont=document.getElementById('scene-container');
  sceneCont.innerHTML='';
  choicesCont.innerHTML=`<div class="loading-scene"><div class="loading-dots"><span></span><span></span><span></span></div> 命運正在編織你的人生…</div>`;

  if(!first) cultivate(3);
  ensurePersona();   // 背景生成，不擋劇情
  const data = await askWithFiles(chapterPrompt(prevChoiceText), 8192, String(prevChoiceText||''));
  if(stale()) return;
  if(!data || !data.major || !data.major.choices){
    retryArgs=[!!first, prevChoiceText||''];
    console.error('[nextChapter] 章節資料無效，data =', data, '（需含 major.choices）');
    choicesCont.innerHTML=`<div style="color:var(--coral);font-size:13px;padding:8px 0">⚠️ 這一章沒生成成功<button class="mini-btn" style="margin-left:8px" onclick="nextChapter(retryArgs[0], retryArgs[1])">重試</button></div>`;
    return;
  }
  gs.chapter++;
  // 播放日常小事件（逐條淡入，暗中套用 effects；部分附輕量選項，但「不阻擋」流程）
  const daily = Array.isArray(data.daily)?data.daily:[];
  for(const d of daily){
    if(stale()) return;
    const prevAge=gs.age;
    if(typeof d.age==='number') gs.age=d.age;
    // 流逝的年數：自然健康衰減 + 純意外死亡判定
    const dead = await tickYears(prevAge, gs.age);
    if(dead) return;
    applyEffects(d.effects, true);
    const lineEl = addFlowLine(d.age??gs.age, d.text, false);
    gs.flow.push({age:d.age??gs.age, text:d.text});
    if(Array.isArray(d.opts) && d.opts.length) renderDailyOpts(lineEl, d.opts);
    renderStats(); updateGameHeader();
    if(checkDeath()) return;
    await sleep(420);
  }
  if(stale()) return;
  // 偶發：窺見一項當前隱藏數值（提高顯示機率）
  maybeRevealHidden();
  // 疾病死亡判定（健康過低可能病死）
  if(!transcended() && rollIllnessDeath() && !cheatDeath()){ await sleep(500); endLife(true,'illness'); return; }
  // 小事件播完 → 顯示大事件
  const mj=data.major;
  if(typeof mj.age==='number'){ const dead2=await tickYears(gs.age, mj.age); if(dead2) return; gs.age=mj.age; }
  gs.pendingMajor=mj;
  updateGameHeader();
  await showMajor(mj);
  autoSaveActive();
}

// 每過 N 年：自然健康衰減（年老加速）+ 純意外（天災人禍）判定
const ACCIDENT_PER_YEAR = 0.0007;   // 約 0.07%/年 → 一生(~75年)累積≈5%
// 修煉進度由程式算：悟性/根骨/道心/靈力越高突破越快，境界越高越難
function cultivate(years){
  if(!gs || gs.realm.name!=='修仙境界' || gs.stats['境界']===undefined || years<=0) return;
  const avg=['悟性','根骨','道心','靈力'].reduce((a,k)=>a+(gs.stats[k]||0),0)/4;
  const before=Math.max(0, Math.floor(Number(gs.stats['境界'])||0));
  gs.stats['境界']=before;
  if(before>=CULTIVATION_MAX) return;
  const tier=Math.floor(Math.max(0,before-1)/CULTIVATION_PER_TIER);
  gs.cultP=(gs.cultP||0) + years*0.5*Math.pow(avg/100,2)/(1+tier*0.25);
  const up=Math.min(Math.floor(gs.cultP), CULTIVATION_PER_TIER, CULTIVATION_MAX-before);   // 一次最多一個大境界
  if(up<=0) return;
  gs.cultP-=Math.floor(gs.cultP);
  gs.stats['境界']=before+up;
  const line=`✨ 突破：${cultivationWord(before)} → ${cultivationWord(before+up)}`;
  addFlowLine(gs.age,line,false); gs.flow.push({age:gs.age,text:line});
  renderStats();
}
async function tickYears(fromAge, toAge){
  const r=gs.realm; const hk=healthKeyOf(r);
  let yrs = Math.max(0, Math.round((toAge||0)-(fromAge||0)));
  for(let i=0;i<yrs;i++){
    gs.years++;
    // 自然衰減：壯年後逐年加速
    const a = (fromAge||0)+i+1;
    const lifeCap = gs.lifeCap || (r.name==='修仙境界' ? cultivationLifespan() : r.lifespan);
    const ratio = a/lifeCap;
    let decay = (0.15 + Math.max(0, ratio-0.55)*7) * (lv('healthy_body')?0.6:1);   // 0.55倍壽命後明顯衰老
    if(transcended()) continue;
    if(gs.stats[hk]!==undefined) gs.stats[hk]=clamp(gs.stats[hk]-decay,0,120);
    // 純意外（與行為無關的橫禍）
    if(Math.random()<ACCIDENT_PER_YEAR && !cheatDeath()){
      await accidentDeath();
      return true;
    }
    if(gs.stats[hk]!==undefined && gs.stats[hk]<=0){ endLife(true,'aging'); return true; }
  }
  renderStats();
  return false;
}
async function accidentDeath(){
  const causes=['一場猝不及防的車禍','突如其來的地震','一次空難','失足墜落的意外','一場無情的天災','搶救無效的急症'];
  const cause=causes[Math.floor(Math.random()*causes.length)];
  addFlowMajor(gs.age, `${gs.age}歲這年，命運沒有任何預兆。`, '——', `${cause}，奪走了你的生命。世事無常，誰也料想不到。`);
  gs.flow.push({age:gs.age, major:true, scene:'命運沒有任何預兆。', choice:'——', outcome:`${cause}，奪走了你的生命。`});
  gs.history.push({age:gs.age, scene:'意外', choice:'——', outcome:`${cause}，橫死。`});
  await sleep(700); endLife(true,'accident');
}
// 疾病死亡：健康越低、年紀越大，病死機率越高
function rollIllnessDeath(){
  const hk=healthKeyOf(gs.realm); const hp=gs.stats[hk]; if(hp===undefined) return false;
  if(hp>35) return false;
  const p = (35-hp)/35 * 0.18;   // 健康0時約18%/章 病死
  return Math.random()<p;
}
// 窺見隱藏數值：以一句日常情境顯示某項當前實際分級
function maybeRevealHidden(){
  if(Math.random()>0.4) return;   // 提高到 40% 機率
  const r=gs.realm; const hk=healthKeyOf(r);
  const hid=r.hidden.filter(k=>gs.stats[k]!==undefined);
  if(!hid.length) return;
  const k=hid[Math.floor(Math.random()*hid.length)];
  const v=gs.stats[k];
  let line;
  if(k===hk){ line=`🔍 一次健康檢查：醫生說你目前「${healthWord(v)}」。`; }
  else if(k==='智慧'||k==='悟性'||k==='謀略'||k==='道行'){ line=`🔍 一場考核顯示，你的${k}「${levelWord(v)}」。`; }
  else if(k==='運氣'||k==='因果'){ line=`🔍 路邊算命先生端詳片刻：「你近來的${k}，${levelWord(v)}。」`; }
  else { line=`🔍 你隱約意識到，自己的${k}「${levelWord(v)}」。`; }
  addFlowLine(gs.age, line, true);
  gs.flow.push({age:gs.age, text:line, peek:true});
}

// 日常輕量選項：內嵌渲染，點選套用微小影響並顯示旁白；不阻擋流程、無跳過鈕
function renderDailyOpts(lineEl, opts){
  const wrap=document.createElement('div'); wrap.className='daily-opts';
  opts.slice(0,3).forEach(o=>{
    const b=document.createElement('button'); b.className='daily-opt'; b.textContent=o.text;
    b.onclick=()=>{
      if(wrap.dataset.done) return; wrap.dataset.done='1';
      applyEffects(o.effects,true); renderStats();
      wrap.remove();
      if(o.reply){ const r=document.createElement('div'); r.className='daily-reply'; r.style.marginTop='4px'; r.textContent='— '+o.reply; lineEl.querySelector('.year-txt').appendChild(r); }
    };
    wrap.appendChild(b);
  });
  lineEl.querySelector('.year-txt').appendChild(wrap);
}

function addFlowLine(age, text, peek){
  const flow=document.getElementById('flow-container');
  const div=document.createElement('div');
  div.className='year-line'+(peek?' peek':'');
  div.innerHTML=`<div class="year-age">${age}歲</div><div class="year-txt">${peek&&!String(text).startsWith('🔍')?'🔍 ':''}${text}</div>`;
  flow.appendChild(div);
  document.querySelector('.game-content').scrollTop = document.querySelector('.game-content').scrollHeight;
  return div;
}
// 把已決定的大事件寫進「人生」時間流，永久保留
function addFlowMajor(age, scene, choiceText, outcome){
  const flow=document.getElementById('flow-container');
  const div=document.createElement('div'); div.className='flow-major';
  div.innerHTML=`<div class="fm-tag">${gs.realm.emoji} ${age}歲 · 重大抉擇</div>
    <div class="fm-scene">${scene||''}</div>
    <div class="fm-choice">▸ 你的選擇：<b>${choiceText}</b>${outcome?`<div class="fm-outcome">↳ ${outcome}</div>`:''}</div>`;
  flow.appendChild(div);
  document.querySelector('.game-content').scrollTop = document.querySelector('.game-content').scrollHeight;
}

async function showMajor(mj){
  const sceneCont=document.getElementById('scene-container');
  const box=document.createElement('div'); box.className='scene-box major';
  box.innerHTML=`<div class="scene-age-tag">${gs.realm.emoji} ${mj.age??gs.age}歲 · 抉擇</div><div class="scene-text scene-typing" id="typing-text"></div>`;
  sceneCont.innerHTML=''; sceneCont.appendChild(box);
  const textEl=box.querySelector('#typing-text'); const text=mj.scene||'';
  await typeText(textEl, text);
  // choices
  const cont=document.getElementById('choices-container');
  const letters=['A','B','C','D','E','F'];
  let html=`<div class="choices-label">你的選擇</div><div class="choices-grid">`;
  mj.choices.forEach((c,idx)=>{
    let hint='';
    if(c.risky){
      const dw={low:'有些風險，或許有意外',mid:'⚠ 此舉危險，可能傷身甚至喪命',high:'☠ 極度危險，恐有性命之憂'}[c.danger]||'⚠ 充滿變數，成敗難料';
      hint=`<div class="choice-hint hint-risk">${dw}</div>`;
    } else if(c.gamble){
      hint=`<div class="choice-hint hint-gate">🎲 成敗未知，全看你的本事與運氣</div>`;
    } else if(c.makesEnemy){
      hint=`<div class="choice-hint hint-risk">⚠ 此舉恐結下危險的仇家</div>`;
    }
    // 天眼通：看得到成功機率
    if(lv('heaven_eye') && (c.risky||c.gamble)){
      const key=(c.key&&gs.stats[c.key]!==undefined)?c.key:'運氣';
      const pen={low:0.05,mid:0.12,high:0.22}[c.danger]||0;
      const s=clamp(0.12+(gs.stats[key]??40)*0.0065+(gs.stats['運氣']??40)*0.003-pen+(gs.realm.name==='修仙境界'?(gs.stats['境界']||0)*0.01:0),0.06,0.97);
      hint+=`<div class="choice-hint hint-gate">🌀 天眼：成功約 ${Math.round(s*100)}%</div>`;
    }
    if(c.fate) hint+=`<div class="choice-hint hint-gate">🔮 前世記憶：這一步會「${TIER_LABEL[c.fate.tier]}」${c.fate.die?'，而且會死':''}</div>`;
    html+=`<button class="choice-btn ${(c.risky||c.makesEnemy)?'risky-tag':''}" onclick="pickMajor(${idx})"><div class="choice-letter">${letters[idx]}</div><div><div>${c.text}</div>${hint}</div></button>`;
    if(usesLeft('transmigrator')>0 && !c.fate) html+=`<button class="mini-btn" onclick="foresee(${idx})">🔮 回想 ${letters[idx]} 的結果（剩 ${usesLeft('transmigrator')}）</button>`;
  });
  html+=`</div><div class="choices-label">或，自己決定</div><div class="choice-custom"><input id="custom-input" placeholder="輸入你想採取的行動…" onkeydown="if(event.key==='Enter')pickCustom()"><button onclick="pickCustom()">執行</button></div>`;
  cont.innerHTML=html;
  gs.choosing=true;
  document.querySelector('.game-content').scrollTop = document.querySelector('.game-content').scrollHeight;
}

function applyEffects(effects, silent){
  if(!effects) return;
  const hk=healthKeyOf(gs.realm);
  for(const k in effects){ bumpStat(gs.stats, k, effects[k], hk); }
  clampShownCaps();
}
// 把所有 shown 數值的合理上限套上（修仙境界 0~8、神明神格 0~9、王朝官品 0~9）
function clampShownCaps(){
  if(!gs || !gs.realm) return;
  if(gs.realm.name==='修仙境界' && gs.stats['境界']!==undefined){
    gs.stats['境界']=clamp(gs.stats['境界'], 0, CULTIVATION_MAX);
  }
  if(gs.stats['官品']!==undefined){   // 王朝 官品 0~9
    gs.stats['官品']=clamp(gs.stats['官品'], 0, 9);
  }
  if(gs.stats['神格']!==undefined){
    gs.stats['神格']=clamp(gs.stats['神格'], 0, 9);
  }
}
function checkDeath(){
  const hk=healthKeyOf(gs.realm);
  if(!transcended() && gs.stats[hk]!==undefined && gs.stats[hk]<=0){ endLife(true,'illness'); return true; }
  // 修仙世界壽元依境界動態（凡人/煉氣 120、築基 150、金丹 300…大乘 5000）
  const lifeCap = gs.lifeCap || (gs.realm.name==='修仙境界' ? cultivationLifespan() : gs.realm.lifespan);
  if(!gs.undying && gs.age>=lifeCap){ endLife(false,'old'); return true; }
  return false;
}

async function pickMajor(idx){
  if(!gs.choosing) return; gs.choosing=false;
  const c=gs.pendingMajor.choices[idx];
  document.querySelectorAll('.choice-btn').forEach((b,i)=>{ b.onclick=null; if(i===idx) b.classList.add('picked'); });
  await resolveChoice(c.text, c);
}
async function pickCustom(){
  if(!gs.choosing) return;
  const inp=document.getElementById('custom-input'); const txt=(inp.value||'').trim();
  if(!txt){ showToast('請輸入你的行動'); return; }
  if(/自殺|自盡|輕生|尋死|跳樓|上吊|割腕|自殘|燒炭|不想活/.test(txt)){ showToast('這個遊戲不演。如果你是認真的，打 1925 找人講', 6000); return; }
  gs.choosing=false;
  document.querySelectorAll('.choice-btn').forEach(b=>b.onclick=null);
  // 手輸：請 AI 裁定這個自由行動的後果
  const cont=document.getElementById('choices-container');
  cont.innerHTML=`<div class="loading-scene"><div class="loading-dots"><span></span><span></span><span></span></div> 推演你的選擇…</div>`;
  const c = await judgeCustom(txt);
  if(c.skip){ showToast('這個遊戲不寫。換一個行動吧', 4000); gs.choosing=true; await showMajor(gs.pendingMajor); return; }
  await resolveChoice(txt, c);
}
function levelText(t){ const a=TRAIT_LEVELS[t.id]; return a ? a[Math.min(t.level||1,a.length)-1] : ''; }
function traitLines(){
  const list=[...(gs.traits||[])].sort((a,b)=>RARITY_ORDER.indexOf(b.rarity)-RARITY_ORDER.indexOf(a.rarity));
  return list.map(t=>`${t.name} Lv.${t.level||1}：${levelText(t)}`).join('\n  ') || '無';
}
function traitKey(){ return (gs.traits||[]).map(t=>t.id+(t.level||1)).sort().join(','); }
// 把詞條設定揉成這個角色自己的描述（詞條有變才重寫）
async function ensurePersona(){
  if(!gs || !gs.traits.length){ if(gs){ gs.persona=''; gs.personaKey=''; renderCurrentTraits(); } return; }
  const key=traitKey(), me=gs;
  if(gs.personaKey===key) return;
  gs.personaKey=key;
  const raw=await callAI(`把下面的能力設定寫成這個角色的個人描述，繁體中文、第二人稱「你」，150~250字。要像在描述一個人，不是條列。
只能依照設定寫，能力強弱照原文，不可加強、不可新增能力；相近的能力合併，最強的放前面。不寫任何性內容。
角色：${gs.name}，世界：${gs.realm.name}
能力設定：
  ${traitLines()}
只輸出描述本身。`);
  if(me!==gs) return;
  if(raw && traitKey()===key){ gs.persona=raw.trim().slice(0,600); renderCurrentTraits(); autoSaveActive(); }
  else gs.personaKey='';
}
function personaBlock(){ return (gs.persona?`【這個人】${gs.persona}\n`:'')+`【各能力的實際上限（不可超過，也不可打折）】\n  ${traitLines()}`; }
// 裁定與描寫都要知道角色有哪些詞條，否則能力形同不存在
function realmLine(){
  if(!gs || gs.realm.name!=='修仙境界') return '';
  const n=gs.stats['境界']||0;
  const scale = n>=37 ? '已飛昇為仙。舞台是仙界：仙庭、古神、開闢洞天、干預下界。'
    : n>=33 ? '大乘巔峰，天劫將至。本章的重大事件必須是渡劫飛昇（含心魔、仇敵趁劫出手）。'
    : n>=29 ? '大乘期，一界頂尖。各派老祖要向你行禮，凡人視你如神明；事件是界域之爭、上古秘境、天道異變。'
    : n>=21 ? '融合、渡劫期，一方霸主。事件是勢力存亡、妖王、秘境爭奪。'
    : n>=13 ? '元嬰、化神期，一方高人。事件是一城安危、各方勢力拉攏、高階法寶。'
    : n>=5 ? '築基、金丹期，已非凡人。事件是求道門路、斬妖、拍賣、同階爭鋒。'
    : '凡人或煉氣初學。';
  return `【目前境界：${cultivationWord(n)}】${scale}\n事件規模、敵人層級、旁人態度、你能做到的事都必須符合這個境界。遠低於你的敵人不可能威脅你；即使沿用舊場景，也要寫出境界的碾壓。不管年紀多小都一樣。`;
}
function traitBrief(){
  const list=[...(gs.traits||[])].sort((a,b)=>RARITY_ORDER.indexOf(b.rarity)-RARITY_ORDER.indexOf(a.rarity));
  return list.length ? list.map(t=>`${t.name}Lv.${t.level||1}${t.trigger&&(t.rarity==='UR'||t.rarity==='SSR')?'（'+t.trigger+'）':''}`).join('、') : '無';
}
const OBEY='【玩家的行動是主角】結果必須正面寫出這個行動本身發生了什麼，不可改寫成別的事、不可只寫場景原本的發展。行動用到某個詞條時，要讓那個能力明顯發威，效果大小依詞條稀有度與等級；高階能力可以打破常理（例如直接突破大境界、召喚系統、震懾全場），並如實反映在 effects（境界、靈石等給足）。';
async function judgeCustom(actionText){
  const r=gs.realm; const {shownStr,hiddenStr}=buildContextLine(); const hk=healthKeyOf(r);
  const prompt=`【敘事視角・強制】用第二人稱：日常、場景、回覆、結果、結語一律稱主角為「你」，不可用主角姓名、「我」或「他／她」指主角。
沉浸式人生模擬。角色${gs.name}（${genderLabel(gs.gender)}），${gs.age}歲。世界：${r.name}。
可見狀態：${shownStr}。隱藏狀態：${hiddenStr}。
此刻場景：${gs.pendingMajor.scene}
玩家選擇自由行動：「${actionText}」
${personaBlock()}
${realmLine()}
${OBEY}
已經發生、必須記得的事：${(gs.facts||[]).slice(-12).join('；')||'尚無'}
玩家可以做任何事，世界可以長出新的人物、地點、機會（出國、開公司、報警都可以）。不要因為場景沒提到就敷衍或說做不到；缺條件就讓他往那個目標推進一步。
用 "fact" 寫一句這次行動之後應該被記住的事（新認識的人、去了哪裡、開了什麼、得罪了誰）。
若內容涉及性行為，或自殘、自殺，只輸出 {"skip":true}。
判斷此行動屬於哪種：
- 若是「成敗未定」的行動（創業、投資、打官司、表白、比試、賭一把…），設 "gamble":true 並用 "key" 指出主導成敗的隱藏數值名。成敗交給遊戲擲骰，你不要假定成功，outcome 只寫中性的「嘗試去做」。
- 若是「危及生命/身體」的冒險，設 "risky":true 與 "danger"（low/mid/high）。
- 若會得罪危險人物，設 "makesEnemy":true 與 "enemyNote"。
- 若是跟某人或某群人較量（打、殺、搶、威壓、鬥法），設 "gamble":true、"target":"對手名稱"、"targetRealm":對手中最強者的境界數字。${REALM_SCALE}。
- 若只是平常行動，直接給 effects 與 outcome 結果即可。
- 這件事會改變往後命運（人死、勢力覆滅、離開、結下大仇或大緣）才設 "shift":true，日常小事 false。
普通人不可能因單一行動一步登天暴富。effects 鍵須為：${[...r.shown,...r.hidden].join('、')}。${hk}歸零代表死亡。
只輸出JSON：{"effects":{"狀態名":數值},"outcome":"結果或嘗試描述(40字內)","gamble":false,"key":"","risky":false,"danger":"low","makesEnemy":false,"enemyNote":"","fact":"","shift":false,"target":"","targetRealm":null}`;
  const d=await askWithFiles(prompt, 1024, actionText);
  return d || {effects:{}, outcome:'你的選擇沒有激起太多波瀾。'};
}

// ═══ 危機骰子：程式先擲出四級結果，再交給 Gemini 照結果生成劇情 ═══
// 適用 risky（冒險，含死亡）或 gamble（成敗未定，如創業/打官司/對抗）的選項。
const TIER_LABEL = { crit:'大成功', win:'小成功', fail:'失敗', disaster:'慘敗' };
function rollTier(c){
  const r=gs.realm;
  const key = (c.key && gs.stats[c.key]!==undefined) ? c.key : '運氣';
  const stat = gs.stats[key] ?? 40;
  const luck = gs.stats['運氣'] ?? 40;
  // 成功基準：受主導數值與運氣影響；danger 越高越難成功
  const dangerPenalty = {low:0.05, mid:0.12, high:0.22}[c.danger] || 0;
  let succ = clamp(0.12 + stat*0.0065 + luck*0.003 - dangerPenalty + (gs.stats['境界']&&r.name==='修仙境界'?gs.stats['境界']*0.01:0), 0.06, 0.97);
  const foe=targetRealm(c);   // 有對手時，境界差距才是主因：差一個大境界（4級）約 ±32%
  if(foe!==null) succ=clamp(0.5 + ((gs.stats['境界']||0)-foe)*0.08 + (luck-50)*0.001 - dangerPenalty, 0.03, 0.99);
  const x = Math.random();
  const critP = succ*0.22;
  const winP  = succ;
  const failP = succ + (1-succ)*0.62;
  let tier = x<critP?'crit' : x<winP?'win' : x<failP?'fail' : 'disaster';
  // 幸運體質 / 氣運之子：慘敗有機會只算失敗
  if(tier==='disaster' && Math.random() < lv('lucky')*0.25 + lv('world_favor')*0.2) tier='fail';
  return {tier, key, succ};
}
// 結怨/威脅累加（被報復、暗殺的非自然死亡來源）
// 元嬰以上不再老死、病死、出意外（仍可能死於冒險或仇殺）
function transcended(){ return gs.undying || (gs.lifeCap||0)>gs.age || gs.realm.name==='修仙境界' && (gs.stats['境界']||0)>=13; }
function lv(id){ const x=(gs.traits||[]).find(t=>t.id===id); return x?(x.level||1):0; }
function usesLeft(id){ return lv(id) - ((gs.used||{})[id]||0); }
function spend(id){ gs.used=gs.used||{}; gs.used[id]=(gs.used[id]||0)+1; }
// 大難不死：致命時擋下一次（每級一次）
function cheatDeath(){
  if(usesLeft('tough_fate')<=0) return false;
  spend('tough_fate');
  const hk=healthKeyOf(gs.realm); gs.stats[hk]=Math.max(gs.stats[hk]||0, 40);
  addFlowLine(gs.age,'🛡️ 大難不死：這一劫你硬是撐了過來。',false);
  gs.flow.push({age:gs.age,text:'🛡️ 大難不死，撐過一劫。'});
  return true;
}
// 重生者：先看到這一步的結果（每級一次）
function foresee(idx){
  if(!gs.choosing||usesLeft('transmigrator')<=0) return;
  const c=gs.pendingMajor.choices[idx];
  if(!(c.risky||c.gamble)){ showToast('你記得：這一步沒什麼變數'); return; }
  if(!c.fate){ spend('transmigrator'); c.fate=rollFate(c); autoSaveActive(); }
  showMajor(gs.pendingMajor);
}
function rollFate(c){
  const {tier}=rollTier(c);
  let die=false;
  if(c.risky&&tier==='disaster') die=Math.random()<({low:0.35,mid:0.55,high:0.78}[c.danger||'mid']||0.55);
  return {tier,die};
}
// ═══ 資料夾：人物/地點/勢力/物品各一張卡，平常只給 AI 看名字，需要時才調出內容 ═══
function fileIndex(){
  const f=gs.files=gs.files||{};
  Object.values(save.npcs[currentLifeNo()]||{}).forEach(n=>{
    if(!f[n.name]) f[n.name]={type:'人物', t:0, notes:[`${n.identity}。${n.note||''}`]};
  });
  return f;
}
const REALM_SCALE='境界用數字：0凡人,1-4煉氣,5-8築基,9-12金丹,13-16元嬰,17-20化神,21-24融合,25-28渡劫,29-32大乘,37仙';
// 每個人都有境界，但第一次用到才決定，決定後記在他的卡上
function targetRealm(c){
  if(gs.realm.name!=='修仙境界') return null;
  const name=String(c.target||'').trim().slice(0,20); if(!name) return null;
  const f=fileIndex();
  if(Object.prototype.hasOwnProperty.call(f,name) && Number.isFinite(f[name].realm)) return f[name].realm;
  const n=Number(c.targetRealm);
  if(c.targetRealm===undefined || c.targetRealm===null || c.targetRealm==='' || !Number.isFinite(n)) return null;
  const v=clamp(Math.round(n),0,CULTIVATION_MAX);
  f[name]={type:'人物', notes:[], ...(Object.prototype.hasOwnProperty.call(f,name)?f[name]:{}), t:Date.now(), realm:v};
  return v;
}
function foeLine(c){
  const v=targetRealm(c); if(v===null) return '';
  return `【對手】${c.target}，境界${cultivationWord(v)}；你是${cultivationWord(gs.stats['境界']||0)}。交手的過程必須符合這個差距。`;
}
function fileText(name){
  const c=fileIndex()[name];
  const npc=Object.values(save.npcs[currentLifeNo()]||{}).find(n=>n.name===name);
  const seen=(gs.flow||[]).map(x=>x.text||`${x.choice||''} → ${x.outcome||''}`)
    .map((s,i)=>({s,age:gs.flow[i].age})).filter(x=>x.s.includes(name)).slice(-8);
  const realm=gs.realm.name!=='修仙境界'||c.type!=='人物' ? '' : Number.isFinite(c.realm) ? `，境界${cultivationWord(c.realm)}` : '，境界未定（用到時依身份決定，並在 cards 回報 realm）';
  return `◆${name}（${c.type}${realm}${npc?`，關係 ${npc.relation}`:''}）\n  紀錄：${c.notes.join('；')}`
    +(seen.length?`\n  相關經過：${seen.map(x=>`${x.age}歲 ${x.s.slice(0,80)}`).join('／')}`:'');
}
function saveCards(cards){
  if(!Array.isArray(cards)) return;
  const f=fileIndex();
  cards.slice(0,8).forEach(c=>{
    const name=String(c&&c.name||'').trim().slice(0,20), note=String(c&&c.note||'').trim().slice(0,60);
    const realm=c.realm===undefined||c.realm===null||c.realm===''||!Number.isFinite(Number(c.realm)) ? null : clamp(Math.round(Number(c.realm)),0,CULTIVATION_MAX);
    if(!name||(!note&&realm===null)) return;
    const old=Object.prototype.hasOwnProperty.call(f,name) ? f[name] : {type:String(c.type||'其他').slice(0,6), notes:[]};
    f[name]={...old, t:Date.now(), notes:note ? old.notes.concat(`${gs.age}歲：${note}`).slice(-12) : old.notes};
    if(realm!==null) f[name].realm=realm;
  });
}
// 回傳解析好的 JSON。AI 回 {"need":[名字]} 時，把那幾張卡附上再問一次（只多這一次）
async function askWithFiles(prompt, maxTokens, hint=''){
  const me=gs, f=fileIndex();
  const names=Object.keys(f).sort((a,b)=>f[b].t-f[a].t).slice(0,80);
  const named=names.filter(n=>hint.includes(n)).slice(0,5);   // 玩家直接點名的，不用問就附上
  const base=prompt
    +(names.length?`\n【資料夾目錄】${names.map(n=>`${n}(${f[n].type})`).join('、')}`:'')
    +(named.length?`\n【已調出的資料】\n${named.map(fileText).join('\n')}`:'')
    +`\n輸出的 JSON 最外層另加 "cards":[{"name":"名字","type":"人物|地點|勢力|物品","note":"這次發生的事或變化(40字內)"}]，只記重要的，沒有就 []。`
    +(gs.realm.name==='修仙境界' ? `\n人物的境界只在這次用得到（交手、威壓、拜師…）時才在該人的 cards 加 "realm"。${REALM_SCALE}。` : '');
  const ask=names.length>named.length ? `\n若必須知道目錄裡某項的詳細經過才寫得對，就「只」輸出 {"need":["名字"]}（最多5個），系統會把資料給你；不需要就直接照格式寫。` : '';
  let d=parseJSON(await callAI(base+ask, maxTokens));
  if(d && Array.isArray(d.need) && me===gs){
    const need=d.need.filter(n=>names.includes(n)).slice(0,5);
    if(need.length && typeof showToast==='function') showToast(`📂 調出：${need.join('、')}`);
    d=parseJSON(await callAI(base+`\n【已調出的資料】\n${need.map(fileText).join('\n')||'查無資料'}\n請直接照格式輸出，不要再要資料。`, maxTokens));
  }
  if(d && me===gs) saveCards(d.cards);
  return d;
}
function rememberFact(f){ if(typeof f==='string'&&f.trim()){ gs.facts=(gs.facts||[]).concat(f.trim().slice(0,60)).slice(-30); } }
function addThreat(amount, note){
  gs.threat = clamp((gs.threat||0)+amount, 0, 100);
  if(note) gs.threatNote = note;
}
// 每章：依威脅值判定是否遭報復橫死（非自然死亡，與行為相關）
function rollRetaliation(){
  if((gs.threat||0)<8) return false;
  const luck = gs.stats['運氣'] ?? 40;
  let p = gs.threat*0.0035 * (1 - luck/250);   // 威脅100、運氣低時約 0.35%? 太低→放大
  p = clamp(gs.threat*0.004 - luck*0.0006, 0, 0.4);
  if(lv('poison_immunity')) p*=0.3;   // 百毒不侵：仇家難以暗殺
  return Math.random()<p;
}

async function resolveChoice(choiceText, c){
  document.querySelectorAll('#flow-container .daily-opts').forEach(el=>el.remove());
  const scene=gs.pendingMajor.scene;
  const hk=healthKeyOf(gs.realm);
  if(gs.pendingMajor.setback) gs.setbacks=(gs.setbacks||0)+1;
  // 職業節點：玩家在 18/22 歲作出選擇 → 存入 gs.career
  if(needsCareerChoice() && !gs.career){
    gs.career = choiceText.length>20 ? choiceText.slice(0,20)+'…' : choiceText;
    gs.careerChosenAt = gs.age;
    showToast(`💼 職業方向：${gs.career}`);
  }

  const staked = !!(c.risky || c.gamble);
  if(c.makesEnemy){ addThreat({low:8,mid:16,high:26}[c.danger||'mid']||16, c.enemyNote||'你樹立了危險的敵人'); }
  let finalOutcome = c.outcome||'';
  let fatal=false, fatalCause='';
  let tier=null;   // 骰子等級（用於成就值累積）

  if(staked){
    // 1) 程式擲骰決定四級結果
    const fate = c.fate || rollFate(c); tier = fate.tier;
    // 2) 冒險(risky)且慘敗 → 可能當場橫死（大難不死可擋）
    if(fate.die && !gs.undying && !cheatDeath()){ fatal=true; fatalCause='risk'; }
    // 3) 結怨選項累加威脅
    // 4) 交給 Gemini 照「擲出的結果」生成劇情與數值
    const loadCont=document.getElementById('choices-container');
    loadCont.innerHTML=`<div class="loading-scene"><div class="loading-dots"><span></span><span></span><span></span></div> 命運的骰子已落定…</div>`;
    const narr = await narrateTiered(choiceText, c, tier, fatal, fatalCause);
    rememberFact(narr.fact);
    c={...c, shift:narr.shift};
    finalOutcome = `【${TIER_LABEL[tier]}】${narr.outcome||c.outcome||''}`;
    if(fatal){ gs.stats[hk]=0; } else { applyEffects(narr.effects||c.effects, false); }
  } else {
    applyEffects(c.effects, false);
  }

  // 與行為無關之外：本章報復橫死判定（高威脅時）
  if(!fatal && !gs.undying && rollRetaliation() && !cheatDeath()){ fatal=true; fatalCause='retaliation'; gs.stats[hk]=0;
    finalOutcome += `${finalOutcome?'　':''}${retaliationFlavor()}`; }
  // 人生成就值累積（依骰子等級）
  if(!fatal){
    const td = {crit:6, win:3, fail:-1, disaster:-3}[tier] || 0;
    gs.lifeScore = clamp((gs.lifeScore||0) + td + (staked?0:1), 0, 100);
  }

  rememberFact(c.fact);
  gs.pendingMajor=null;
  if(!fatal && tier!=='fail' && tier!=='disaster' && /修煉|閉關|突破|打坐|調息|飛[升昇]|渡劫/.test(choiceText)) cultivate(tier==='crit'?6:3);
  addFlowMajor(gs.age, scene, choiceText, finalOutcome);
  document.getElementById('scene-container').innerHTML='';
  document.getElementById('choices-container').innerHTML='';
  gs.flow.push({age:gs.age, major:true, scene, choice:choiceText, outcome:finalOutcome});
  gs.history.push({age:gs.age, scene, choice:choiceText, outcome:finalOutcome});
  gs.bigEvents++;
  renderStats(); updateGameHeader(); renderHistory();
  autoSaveActive();
  if(fatal){ await sleep(800); endLife(true, fatalCause==='retaliation'?'retaliation':'risk'); return; }
  if(checkDeath()) return;
  const me=gs;
  if(c.shift===true || c.makesEnemy) document.getElementById('choices-container').innerHTML='<div class="loading-scene"><div class="loading-dots"><span></span><span></span><span></span></div> 命運正在改寫…</div>';
  // 是否需要改大綱：由生成結果的同一次回覆順便判斷，不多花一次呼叫
  if(c.shift===true || c.makesEnemy) await reviseOutline(choiceText, finalOutcome);
  if(me!==gs || !gs.alive) return;
  nextChapter(false, `${choiceText}（結果：${finalOutcome}）`);
}
// 叫 Gemini 照「程式擲出的結果等級」生成劇情，不准它自己改成功/失敗
async function narrateTiered(choiceText, c, tier, fatal, fatalCause){
  const r=gs.realm; const {shownStr,hiddenStr}=buildContextLine(); const hk=healthKeyOf(r);
  const tierDesc = {
    crit:'大成功：結果遠超預期，帶來明顯正面收穫。',
    win:'小成功：大致順利，有一些正面收穫但有限。',
    fail:'失敗：事與願違，付出代價、招致損失或挫折。',
    disaster:'慘敗：徹底失敗，後果嚴重（重大損失／重傷／結仇／名譽掃地等）。'
  }[tier];
  const deathLine = fatal ? `\n【重要】本次結果為「致命」：主角在這次事件中${fatalCause==='retaliation'?'遭仇敵報復而身亡':'遭遇致命變故而死亡'}。請寫出符合情境的橫死經過（例如被黑惡勢力滅口、車禍、鬥爭中喪命、被陷害致死等），語氣沉重。` : '';
  const prompt=`【敘事視角・強制】用第二人稱：日常、場景、回覆、結果、結語一律稱主角為「你」，不可用主角姓名、「我」或「他／她」指主角。
沉浸式人生模擬。角色${gs.name}（${genderLabel(gs.gender)}），${gs.age}歲。世界：${r.name}。
可見狀態：${shownStr}。隱藏狀態：${hiddenStr}。
場景：${gs.pendingMajor.scene}
玩家的選擇：「${choiceText}」
${personaBlock()}
${realmLine()}
${OBEY}
${c.danger==='high'&&(tier==='crit'||tier==='win')?'這是高風險行動成功，回報要明顯大於一般選擇。':''}不寫任何性內容，也不描寫自殘或自殺。
${foeLine(c)}
【骰子已判定結果等級】${tierDesc}${deathLine}
請「嚴格依照上述判定的結果等級」生成這次選擇的後果，絕對不可以擅自把失敗寫成成功、或把慘敗寫成圓滿。
給出符合該等級的數值變化（effects，鍵須為：${[...r.shown,...r.hidden].join('、')}；慘敗/失敗應有負面變化，成功則正面）。
${isMoneyStat(r.moneyName)?`若這是關於金錢/事業的抉擇，「${r.moneyName}」（以元計）的變化要「夠大且符合規模效應」：大成功＝賺進數百萬到數億（如創業大成 +5000000~+50000000、賣公司/上市 +數千萬到數億）；小成功＝數十萬到數百萬；失敗＝損失數十萬到數百萬；慘敗＝重大虧損、可能破產（-數百萬到-數千萬）。別給太小的金額。成功取得地位時聲望也明顯提升。`:''}
shift：只有這件事改變往後命運（人死、勢力覆滅、離開、結下大仇或大緣）才填 true。
只輸出JSON：{"effects":{"狀態名":數值},"outcome":"結果描述(80~150字，有畫面與他人反應，符合判定等級)","fact":"之後應該記住的事(一句)","shift":false}`;
  const d=await askWithFiles(prompt, 1024, choiceText);
  return d || {effects:c.effects||{}, outcome:c.outcome||TIER_LABEL[tier]};
}
function retaliationFlavor(){
  const f=['多年的恩怨終於找上門——你死於仇敵的報復。','一顆子彈，了結了你樹敵太多的一生。','你低估了敵人的狠辣，最終橫死他手。','黑暗中的清算如約而至，你沒能逃過。'];
  return f[Math.floor(Math.random()*f.length)];
}

function renderHistory(){
  const list=document.getElementById('history-list');
  list.innerHTML=[...gs.history].reverse().map(h=>`<div class="history-entry"><div class="age">${h.age}歲</div><div>${(h.scene||'').slice(0,70)}…</div><div class="choice-made">→ ${h.choice}${h.outcome?` <span style="color:var(--teal)">↳ ${h.outcome}</span>`:''}</div></div>`).join('') || '<div style="color:var(--text2);font-size:13px">尚無重大事件。</div>';
}

// ── 死亡 / 結算 ──
const DEATH_TITLE = { accident:'天有不測', retaliation:'死於仇敵', risk:'命喪冒險', illness:'病逝', aging:'油盡燈枯', old:'壽終正寢' };
async function endLife(earlyDeath, cause){
  if(!gs || !gs.alive) return;   // 防重入（多個死亡管道同時觸發）
  gs.alive=false; gs.choosing=false; gs.choosing=false; gs.deathCause=cause||'';  save.activeLife=null;
  document.getElementById('choices-container').innerHTML='';
  const r=gs.realm;
  const moneyKey=r.moneyName; const wealth=gs.stats[moneyKey]||0;
  const ach = wealthAchievement(wealth, r);   // 財富成就 0~320（百萬≈120、千萬≈180、億≈240、十億≈300）
  const lifeCap = gs.lifeCap || (r.name==='修仙境界' ? cultivationLifespan() : r.lifespan);
  const ageRatio = clamp(gs.age/lifeCap, 0, 1);
  // 人生成就值（隱藏 0~100，結局才顯示）
  const ls = Math.round(gs.lifeScore||0);
  // 魂魄（常用幣，較慷慨）：基礎 + 抉擇 + 財富成就 + 壽命 + 成就值×2
  let aCoin = 50 + gs.bigEvents*14 + ach + Math.round(ageRatio*50) + ls*2;
  aCoin = Math.min(aCoin, 4000);
  // 道果（稀有幣）：依財富階層 + 聲望 + 善終 + 成就值，無上限
  let bCoin = 0;
  if(ach>=120) bCoin += 1;   // 達百萬（小有積蓄）
  if(ach>=180) bCoin += 1;   // 達千萬級富人
  if(ach>=240) bCoin += 1;   // 達億級富豪
  if(ach>=300) bCoin += 1;   // 達十億級首富/巔峰
  // 聲望（身分地位）來源：找出本世的聲望類顯性數值
  const repKey = r.shown.find(s=>isFameStat(s));
  const rep = repKey ? (gs.stats[repKey]||0) : 0;
  if(rep>=60)  bCoin += 1;    // 小有名望
  if(rep>=150) bCoin += 1;    // 一方人物
  if(rep>=300) bCoin += 1;    // 名動天下
  // 成就值 0~100：21/41/61/81 為分階，分階即 +1 道果
  if(ls>=21) bCoin += 1;      // 普通人
  if(ls>=41) bCoin += 1;      // 小康之家
  if(ls>=61) bCoin += 1;      // 中產之上
  if(ls>=81) bCoin += 1;      // 人生贏家
  if(!earlyDeath && gs.age>=lifeCap*0.85) bCoin += 1;   // 善終
  // 死亡年齡加成：年齡 ≥ 70 歲 → 額外 log3(年齡) 道果
  if(gs.age >= 70){
    bCoin += Math.floor(Math.log(gs.age) / Math.log(3));
  }
  // 無上限（移除 cap）
  gs.aLifeEarned=aCoin;

  // 結語
  if(transcended()) earlyDeath=false;   // 高境界活了幾百歲不叫早逝
  const summary = await deathSummary(earlyDeath, cause);
  save.aCoin+=aCoin; save.bCoin+=bCoin;
  save.lifeRecords.push({
    lifeNo: currentLifeNo(),
    realm:r.name, realmId:gs.realmId, name:gs.name, gender:gs.gender, age:gs.age,
    earlyDeath, cause, aCoin, bCoin, summary,
    lifeScore: gs.lifeScore||0,
    shown:r.shown.map(s=>({name:s,val:fmtMoney(gs.stats[s],s,r)})),
    log:gs.history.map(h=>({age:h.age,choice:h.choice,outcome:h.outcome})),
    flow:gs.flow.slice(-40),
  });
  persist();

  const emojis={mortal:'🕊️',rich:'💰',noble:'⚔️',cultivator:'🌀',immortal:'✨',chaos:'🌌'};
  document.getElementById('end-emoji').textContent=emojis[gs.realmId]||'🕊️';
  document.getElementById('end-title').textContent=(cause&&DEATH_TITLE[cause])?DEATH_TITLE[cause]:(earlyDeath?'英年早逝':'走完一生');
  document.getElementById('end-story').textContent=summary;
  document.getElementById('end-rewards').innerHTML=`
    <div class="reward-row"><span class="reward-label">享年</span><span class="reward-val">${gs.age}歲</span></div>
    <div class="reward-row"><span class="reward-label">重大抉擇</span><span class="reward-val">${gs.bigEvents} 次</span></div>
    <div class="reward-row"><span class="reward-label">人生成就值</span><span class="reward-val" style="color:var(--gold)">${Math.round(gs.lifeScore||0)} / 100 <span style="font-size:11px;color:var(--text3)">${lifeScoreLabel(gs.lifeScore||0)}</span></span></div>
    ${r.shown.map(s=>`<div class="reward-row"><span class="reward-label">${s}</span><span class="reward-val">${fmtMoney(gs.stats[s],s,r)}</span></div>`).join('')}
    <div class="reward-row" style="border-top:1px solid var(--border);padding-top:8px;margin-top:4px"><span class="reward-label">獲得</span><span class="reward-val" style="color:var(--acoin)">🔹 ${aCoin} 魂魄${bCoin?`　🔸 ${bCoin} 道果`:''}</span></div>`;
  document.getElementById('end-btns').innerHTML=`<button class="end-btn" onclick="backToHub()">返回轉世所</button><button class="end-btn primary" onclick="reincarnate()">立即輪迴 →</button>`;
  document.getElementById('end-overlay').style.display='flex';
}
async function deathSummary(earlyDeath, cause){
  const r=gs.realm; const hist=gs.history.map(h=>`${h.age}歲${h.choice}`).join('；')||'平淡一生';
  const causeText = {accident:'死於一場無常的意外（天災人禍）',retaliation:'因樹敵太多，遭仇敵報復而身亡',risk:'因一次冒險而命喪',illness:'積勞成疾、health耗盡而病逝',aging:'油盡燈枯而終',old:'壽終正寢'}[cause]||'';
  const prompt=`【敘事視角・強制】用第二人稱：日常、場景、回覆、結果、結語一律稱主角為「你」，不可用主角姓名、「我」或「他／她」指主角。
為這段人生寫結語（繁體中文，80~120字，詩意不做作，依走向可感慨/豁達/悲壯）：
世界：${r.name}；角色：${gs.name}（${genderLabel(gs.gender)}）；終年：${gs.age}歲；死因：${causeText||(earlyDeath?'死於非命/早逝':'壽終')}。
人生大事：${hist}。
請讓結語呼應其死因與一生經歷。只輸出結語文字。`;
  return await callAI(prompt,512) || `${gs.name}走完了這一生，在${gs.age}歲時${causeText||'悄然落幕'}，留下屬於自己的印記。`;
}
function backToHub(){ document.getElementById('end-overlay').style.display='none'; document.getElementById('game').classList.remove('active'); document.getElementById('hub').classList.add('active'); renderHub(); }
function reincarnate(){ document.getElementById('end-overlay').style.display='none'; const rid=gs.realmId; backToHub(); startGame(rid); }

// ── 中途存檔 / 續玩 ──
function currentLifeNo(){ return (save.lifeRecords?.length||0) + 1; }
function autoSaveActive(){
  if(!gs || !gs.alive) return;
  save.activeLife = {
    lifeNo: currentLifeNo(),
    realmId:gs.realmId, gender:gs.gender, name:gs.name, age:gs.age,
    stats:gs.stats, traits:gs.traits, history:gs.history, flow:gs.flow,
    chapter:gs.chapter, pendingMajor:gs.pendingMajor, bigEvents:gs.bigEvents, setbacks:gs.setbacks,
    threat:gs.threat, threatNote:gs.threatNote, years:gs.years,
    career:gs.career, careerChosenAt:gs.careerChosenAt,
    lifeScore:gs.lifeScore,
    facts:gs.facts, files:gs.files, used:gs.used, cultP:gs.cultP, lifeCap:gs.lifeCap, undying:gs.undying, persona:gs.persona, personaKey:gs.persona?gs.personaKey:'',
    mixRealms:gs.mixRealms, mixRandom:gs.mixRandom,
  };
  persist();
}
function resumeLife(){
  const L=save.activeLife; if(!L) return;
  const r=REALMS[L.realmId];
  gs={ realmId:L.realmId, realm:r, gender:L.gender, name:L.name, age:L.age, alive:true,
    stats:L.stats, traits:L.traits||[], history:L.history||[], flow:L.flow||[],
    chapter:L.chapter||0, pendingMajor:L.pendingMajor, branchCache:null, choosing:false,
    bigEvents:L.bigEvents||0, setbacks:L.setbacks||0, threat:L.threat||0, threatNote:L.threatNote||'', years:L.years||0,
    career:L.career||null, careerChosenAt:L.careerChosenAt||null,
    lifeScore:L.lifeScore||0,
    facts:L.facts||[], files:L.files||{}, used:L.used||{}, cultP:L.cultP||0, lifeCap:L.lifeCap||0, undying:!!L.undying, persona:L.persona||'', personaKey:L.personaKey||'',
    mixRealms:L.mixRealms||[], mixRandom:L.mixRandom||false, aLifeEarned:0 };
  enterGameScreen();
  renderCurrentTraits();
  // 重建畫面
  const flow=document.getElementById('flow-container'); flow.innerHTML='';
  gs.flow.slice(-16).forEach(f=> f.major ? addFlowMajor(f.age,f.scene,f.choice,f.outcome) : addFlowLine(f.age,f.text,f.peek));
  renderHistory();
  if(gs.pendingMajor){ document.getElementById('scene-container').innerHTML=''; document.getElementById('choices-container').innerHTML=''; showMajor(gs.pendingMajor); }
  else nextChapter(false);
  showToast('已載入上一世進度');
}
function confirmBack(){
  if(gs && gs.alive){ autoSaveActive(); showToast('已暫存本世，可從主畫面繼續'); }
  document.getElementById('game').classList.remove('active');
  document.getElementById('hub').classList.add('active'); renderHub();
}

// ── 回顧 ──
function showLifeReview(idx){
  const L=save.lifeRecords[idx]; if(!L) return;
  const emojis={mortal:'🕊️',rich:'💰',noble:'⚔️',cultivator:'🌀',immortal:'✨',chaos:'🌌'};
  document.getElementById('end-emoji').textContent=emojis[L.realmId]||'🕊️';
  document.getElementById('end-title').textContent=`第${idx+1}世 · ${L.name}`;
  document.getElementById('end-story').textContent=L.summary||'（無結語）';
  const shownStr=(L.shown||[]).map(s=>`${s.name} ${s.val}`).join('　');
  const logStr=(L.log||[]).map(h=>`<div style="padding:3px 0;border-bottom:1px solid var(--border);font-size:12px;text-align:left"><span style="color:var(--text2)">${h.age}歲</span>　${h.choice}${h.outcome?`<span style="color:var(--teal)"> ↳ ${h.outcome}</span>`:''}</div>`).join('')||'<span style="color:var(--text2)">無重大事件</span>';
  document.getElementById('end-rewards').innerHTML=`
    <div class="reward-row"><span class="reward-label">世界 / 性別</span><span class="reward-val">${L.realm} · ${genderLabel(L.gender)}</span></div>
    <div class="reward-row"><span class="reward-label">享年</span><span class="reward-val">${L.age}歲${L.earlyDeath?'（早逝）':''}</span></div>
    <div class="reward-row"><span class="reward-label">獲得</span><span class="reward-val">🔹${L.aCoin} 魂魄${L.bCoin?` 🔸${L.bCoin} 道果`:''}</span></div>
    <div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--border);font-size:12px;color:var(--text2);text-align:left">最終：${shownStr}</div>
    <div style="margin-top:8px;max-height:200px;overflow-y:auto">${logStr}</div>`;
  document.getElementById('end-btns').innerHTML=`<button class="end-btn primary" onclick="closeReview()">關閉</button>`;
  document.getElementById('end-overlay').style.display='flex';
}
function closeReview(){ document.getElementById('end-overlay').style.display='none'; }

// ── tabs / utils ──
function switchTab(name){
  ['story','history','traits'].forEach(t=>{ document.getElementById('tab-'+t).classList.toggle('active',t===name); document.getElementById('tab-'+t+'-content').style.display=t===name?'':'none'; });
  if(name==='traits') renderCurrentTraits();
  if(name==='history') renderHistory();
}
function showToast(msg,dur=2500){ const t=document.getElementById('toast'); t.textContent=msg; t.classList.add('show'); clearTimeout(t._t); t._t=setTimeout(()=>t.classList.remove('show'),dur); }
function sleep(ms){ return new Promise(r=>setTimeout(r,ms)); }
async function typeText(el,text){ return new Promise(res=>{ let i=0; const iv=setInterval(()=>{ el.textContent=text.slice(0,++i); if(i>=text.length){ clearInterval(iv); el.classList.remove('scene-typing'); res(); } },16); }); }

// ── 開發者指令（Console 用）──
// 用法：grant(魂魄, 道果)。例：grant(100000, 500) 給 10萬魂魄 + 500道果。
// 省略參數預設各給一批：grant() = +100000 魂魄 +1000 道果。也可只給一種：grant(50000) / grant(0, 200)。
function grant(a, b){
  a = (a===undefined) ? 100000 : Number(a)||0;
  b = (b===undefined) ? 1000   : Number(b)||0;
  save.aCoin += a; save.bCoin += b;
  persist(); updateWallet(); if(typeof renderHub==='function') renderHub();
  const msg = `已給予　🔹魂魄 +${a}（共 ${save.aCoin}）　🔸道果 +${b}（共 ${save.bCoin}）`;
  if(typeof showToast==='function') showToast(msg);
  console.log('%c'+msg, 'color:#5bb8ff;font-weight:bold');
  return {魂魄:save.aCoin, 道果:save.bCoin};
}
window.grant = grant;

// 調整「永久基礎天賦」等級。用法：setTalent('健康', 50) 或 setTalent() 列出所有可用 key。
function setTalent(key, level){
  const keys = BASE_TALENTS.map(b=>b.key);
  if(key===undefined){ console.log('可用天賦 key：', keys.join(' / '), '\n用法 setTalent(key, 等級)，例 setTalent("運氣", 30)'); return keys; }
  if(!keys.includes(key)){ console.warn('找不到天賦：'+key+'，可用：'+keys.join('/')); return; }
  save.baseTalents[key] = Math.max(0, Math.floor(Number(level)||0));
  persist(); if(typeof renderInventory==='function') renderInventory();
  const msg = `天賦「${key}」設為 Lv.${save.baseTalents[key]}（下世起始生效）`;
  if(typeof showToast==='function') showToast(msg);
  console.log('%c'+msg,'color:#f0c040;font-weight:bold');
  return save.baseTalents;
}
// 調整「詞條」等級（並確保已擁有）。用法：setTrait('genius', 10) 或 setTrait() 列出所有詞條 id。
function setTrait(id, level){
  if(id===undefined){ console.log('可用詞條 id：\n'+TRAITS.map(t=>`  ${t.id}  (${t.rarity}) ${t.name}`).join('\n')+'\n用法 setTrait(id, 等級)，例 setTrait("system_host", 20)'); return TRAITS.map(t=>t.id); }
  const t = traitById(id);
  if(!t){ console.warn('找不到詞條 id：'+id+'。輸入 setTrait() 查看清單'); return; }
  const lv = Math.max(1, Math.floor(Number(level)||1));
  if(!save.inventory[id]) save.inventory[id] = {count:0, level:lv, equipped:false};
  save.inventory[id].level = lv;
  persist(); if(typeof renderInventory==='function') renderInventory();
  const msg = `詞條「${t.name}」設為 Lv.${lv}（去背包裝備後生效）`;
  if(typeof showToast==='function') showToast(msg);
  console.log('%c'+msg,'color:#a99ff7;font-weight:bold');
  return save.inventory[id];
}
window.setTalent = setTalent;
window.setTrait = setTrait;

// 一鍵重開：清掉所有 localStorage 存檔，回到預設標題畫面
// 用法：reset()   或   reset('keep')  →  保留代幣/詞條只重生中段
function reset(mode){
  try {
    if(mode==='keep'){
      // 軟重置：保留 aCoin/bCoin/inventory/baseTalents/ownedRealms/carryCap/outlines/npcs
      // 清掉中途存檔 + 當前世
      save.activeLife = null;
      try{ if(typeof gs!=='undefined' && gs){ gs.alive=false; } }catch(e){}
      if(typeof closeAllModals==='function') closeAllModals();
      try{ document.getElementById('end-overlay').style.display='none'; }catch(e){}
      try{ document.getElementById('game').classList.remove('active'); document.getElementById('hub').classList.add('active'); }catch(e){}
      try{ if(typeof renderHub==='function') renderHub(); }catch(e){}
      persist();
      const msg='🧹 已軟重置（中段清空、代幣詞條保留）';
      if(typeof showToast==='function') showToast(msg);
      console.log('%c'+msg,'color:#ffcf5b;font-weight:bold');
      return { mode:'keep' };
    }
    // 硬重置：刪掉整個存檔
    localStorage.removeItem(SAVE_KEY);
    location.reload();
  } catch(e){
    console.error('reset 失敗：', e);
    return { error: String(e) };
  }
}
window.reset = reset;
function closeAllModals(){ document.querySelectorAll('.modal-overlay.show').forEach(el=>el.classList.remove('show')); }

// ── init ──
renderHub();
if(!getSavedKey()) setTimeout(showKeyModal, 600);
