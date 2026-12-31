'use strict';
// 離線假事件。選項數量與種類刻意不固定。
const S = (text, x = {}) => ({ text, ...x });
const G = (text, key) => ({ text, key, gamble: true });
const R = (text, key, danger) => ({ text, key, risky: true, danger });
module.exports = [
  { scene: '朋友邀你投資他的公司。', choices: [S('婉拒'), G('投一小筆', '財商'), R('押上全部積蓄', '財商', 'high')], hidden: S('先查帳，發現他另有金主，改投金主', { bonusScore: 8 }) },
  { scene: '颱風夜，鄰居的屋子開始淹水。', choices: [S('打電話求救'), R('涉水過去救人', '體魄', 'high')], hidden: G('從屋頂拉繩索接人', '智慧') },
  { scene: '上司把他的錯算在你頭上。', choices: [S('忍下來'), S('當眾拆穿他', { enemy: 16 }), G('私下收集證據再攤牌', '智慧')], hidden: S('發現他背後還有更大的弊案', { enemy: 8, bonusScore: 6 }) },
  { scene: '重要考試前一週，你發燒了。', choices: [S('休息，明年再考'), G('抱病應考', '智慧')], hidden: G('申請延期考場', '人脈') },
  { scene: '深山裡傳說有座沒人回來過的舊礦坑。', choices: [S('不去'), R('只探入口', '膽識', 'low'), R('走到最深處', '膽識', 'high')], hidden: R('沿舊水道繞進去', '智慧', 'mid') },
  { scene: '一位陌生老人說要教你一門手藝。', choices: [S('客氣地走開'), S('每週去學', { bonusScore: 2 }), G('辭職跟他學', '悟性')], hidden: S('認出他是失蹤多年的名匠', { bonusScore: 10 }) },
  { scene: '你撞見權貴子弟欺負人。', choices: [S('裝沒看見'), R('衝上去打', '體魄', 'mid')].map((c, i) => i ? { ...c, enemy: 20 } : c), hidden: G('錄影後匿名公開', '智慧') },
];
