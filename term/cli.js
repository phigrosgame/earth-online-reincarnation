#!/usr/bin/env node
'use strict';
// node term/cli.js [--skills reborn,lucky] [--seed 1]   互動遊玩
// node term/cli.js --auto 20000 [--skills ...]          自動跑很多局並比較
const R = require('./rules'), EVENTS = require('./events');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const mulberry = a => () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const TIER = { crit: '大成功', win: '小成功', fail: '失敗', disaster: '慘敗' };
const bad = t => t === 'fail' || t === 'disaster';

async function life(skills, rng, ask, log) {
  const s = { age: 18, score: 0, threat: 0, alive: true, cause: '壽終', uses: {}, stats: {} };
  for (const k of ['運氣', '智慧', '財商', '體魄', '膽識', '悟性', '人脈']) s.stats[k] = 40;
  for (const k of skills) s.uses[k] = R.SKILLS[k].uses;
  const spend = k => s.uses[k] > 0 && s.uses[k]--;
  for (let turn = 0; turn < 10 && s.alive; turn++, s.age += 6) {
    const ev = EVENTS[Math.floor(rng() * EVENTS.length)];
    const list = [...ev.choices], seen = new Map(); let help = 0;
    log(`\n── ${s.age} 歲｜成就 ${s.score}｜仇恨 ${s.threat}\n${ev.scene}`);
    let c;
    while (!c) {
      const menu = list.map((o, i) => ({ id: String(i + 1), o, label: o.text + (o.risky ? `（危險:${o.danger}）` : o.gamble ? '（賭）' : '') + (seen.has(o) ? ` → 預知:${TIER[seen.get(o)]}` : '') }));
      for (const k of skills) if (s.uses[k] > 0 && ['reborn', 'curious', 'sociable'].includes(k) && !(k === 'reborn' && !list.some(o => (o.gamble || o.risky) && !seen.has(o))) && !(k === 'curious' && list.includes(ev.hidden)) && !(k === 'sociable' && help))
        menu.push({ id: k, label: `【${R.SKILLS[k].name}】${R.SKILLS[k].desc}（剩 ${s.uses[k]}）` });
      const a = await ask(menu, s);
      if (a === 'curious' && spend(a)) list.push(ev.hidden);
      else if (a === 'sociable' && spend(a)) { if (s.threat) { s.threat = 0; log('朋友出面，仇家收手了。'); } else { help = .25; log('有人幫你，這次成功率 +25%。'); } }
      else if (a === 'reborn') {
        const n = await ask(list.map((o, i) => ({ id: String(i + 1), o, label: '預知：' + o.text })).filter(m => (m.o.gamble || m.o.risky) && !seen.has(m.o)), s);
        const o = list[n - 1];
        if (o && spend('reborn')) seen.set(o, R.rollTier(o, s, rng, help));
      } else c = list[a - 1];
    }
    const staked = c.gamble || c.risky;
    let tier = staked ? seen.get(c) ?? R.rollTier(c, s, rng, help) : null;
    if (bad(tier) && s.uses.lucky > 0) {
      log(`擲出【${TIER[tier]}】`);
      if (await ask([{ id: 'y', label: '【幸運體質】重擲' }, { id: 'n', label: '接受' }], s) === 'y') { spend('lucky'); tier = R.rollTier(c, s, rng, help); }
    }
    const gain = R.payoff(c, tier) + (!bad(tier) && c.bonusScore || 0);
    s.score += gain;
    if (c.enemy) s.threat += c.enemy;   // 修正：不賭的結仇選項也要累加
    log(`${tier ? '【' + TIER[tier] + '】' : ''}${c.text}，成就 ${gain >= 0 ? '+' : ''}${gain}`);
    let cause = null;
    if (staked && R.diesFrom(c, tier, rng)) cause = '冒險身亡';
    else if (s.threat >= 8 && rng() < R.clamp(s.threat * .004 - s.stats['運氣'] * .0006, 0, .4)) cause = '遭仇家報復';
    if (cause && spend('iron_will')) { log(`【鋼鐵意志】你撐過了「${cause}」。`); cause = null; }
    if (cause) { s.alive = false; s.cause = cause; }
  }
  log(`\n═ ${s.alive ? '壽終' : s.cause}，享年 ${s.age} 歲，成就 ${s.score}`);
  return s;
}

(async () => {
  const skills = (arg('skills', '') || '').split(',').filter(Boolean);
  const unknown = skills.filter(k => !R.SKILLS[k]);
  if (unknown.length) return console.error('沒有這個技能：' + unknown.join(',') + '；可用：' + Object.keys(R.SKILLS).join(','));
  const N = +arg('auto', 0), rng = mulberry(+arg('seed', Date.now() % 1e9));
  if (N) {
    // 自動玩家：有技能就用；預知到好結果就選它
    const bot = async (menu) => {
      if (menu[0].id === 'y') return 'y';
      if (menu[0].label.startsWith('預知：')) return menu[Math.floor(rng() * menu.length)].id;
      const good = menu.find(m => /預知:(大|小)成功/.test(m.label)); if (good) return good.id;
      const sk = menu.find(m => isNaN(m.id)); if (sk) return sk.id;
      const ok = menu.filter(m => !/預知:(失敗|慘敗)/.test(m.label));
      return ok[Math.floor(rng() * ok.length)].id;
    };
    console.log('技能組合            存活率  平均成就  仇殺率');
    for (const set of skills.length ? [[], skills] : [[], ...Object.keys(R.SKILLS).map(k => [k])]) {
      let alive = 0, score = 0, rev = 0;
      for (let i = 0; i < N; i++) { const s = await life(set, rng, bot, () => {}); alive += s.alive; score += s.score; rev += s.cause === '遭仇家報復'; }
      const name = set.map(k => R.SKILLS[k].name).join('+') || '不帶技能';
      console.log(name.padEnd(12, '　'), (alive / N * 100).toFixed(1) + '%', '  ', (score / N).toFixed(1), '  ', (rev / N * 100).toFixed(1) + '%');
    }
    return;
  }
  const rl = require('readline').createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  const ask = async menu => {
    for (;;) {
      menu.forEach((m, i) => console.log(`  ${i + 1}) ${m.label}`));
      process.stdout.write('> ');
      const { value, done } = await lines.next();
      if (done) process.exit(0);
      const m = menu[+value - 1];
      if (m) return m.id;
    }
  };
  await life(skills, rng, ask, console.log);
  rl.close();
})();
