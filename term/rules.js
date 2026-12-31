'use strict';
// 純規則：不碰畫面、不碰網路。之後網頁版也用這份。
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const DANGER = { low: { pen: .05, die: .20, mult: 2 }, mid: { pen: .12, die: .30, mult: 3 }, high: { pen: .22, die: .45, mult: 5 } };

const SKILLS = {
  reborn:    { name: '重生者',   uses: 2, desc: '抉擇前預知某個選項的結果' },
  lucky:     { name: '幸運體質', uses: 2, desc: '結果不好時重擲一次' },
  iron_will: { name: '鋼鐵意志', uses: 1, desc: '擋下一次死亡' },
  curious:   { name: '好奇心',   uses: 3, desc: '多挖出一條隱藏路線' },
  sociable:  { name: '好相處',   uses: 2, desc: '找人幫忙：成功率 +25%，或化解仇家' },
};

function successRate(c, s, bonus = 0) {
  const stat = s.stats[c.key] ?? s.stats['運氣'];
  return clamp(.12 + stat * .0065 + s.stats['運氣'] * .003 - (c.risky ? DANGER[c.danger].pen : 0) + bonus, .06, .92);
}

function rollTier(c, s, rng, bonus = 0) {
  const p = successRate(c, s, bonus), x = rng();
  return x < p * .22 ? 'crit' : x < p ? 'win' : x < p + (1 - p) * .62 ? 'fail' : 'disaster';
}

// 危險越高，成功拿越多；失敗代價固定
function payoff(c, tier) {
  if (!c.gamble && !c.risky) return 1;
  const mult = c.risky ? DANGER[c.danger].mult : 1.5;
  return Math.round({ crit: 6 * mult, win: 3 * mult, fail: -2, disaster: -5 }[tier]);
}

const diesFrom = (c, tier, rng) => !!c.risky && tier === 'disaster' && rng() < DANGER[c.danger].die;

module.exports = { SKILLS, DANGER, clamp, successRate, rollTier, payoff, diesFrom };
