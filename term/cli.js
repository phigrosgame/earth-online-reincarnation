#!/usr/bin/env node
'use strict';
// 直接載入上一層的 game.js，只把畫面換成終端機。預設用假 AI；設了 GEMINI_API_KEY 就用真的。
//   node term/cli.js [--traits transmigrator:5,lucky] [--realm mortal]
//   node term/cli.js --auto 500 [--traits ...]     自動跑很多世，和不帶詞條比較
const fs = require('fs'), path = require('path'), vm = require('vm');
const script = new vm.Script(fs.readFileSync(path.join(__dirname, '..', 'game.js'), 'utf8') +
  '\n;globalThis.__={get gs(){return gs},get save(){return save},TRAITS,REALMS,maxLvFor};', { filename: 'game.js' });
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const pick = a => a[Math.floor(Math.random() * a.length)];
const KEY = process.env.GEMINI_API_KEY;

function fakeAI(prompt, ctx) {
  const gs = ctx.__.gs;
  if (prompt.includes('人生大綱設計師')) return JSON.stringify({ phases: [{ ageRange: '0~100', theme: '測試', keyEvents: [] }], npcs: [] });
  if (prompt.includes('骰子已判定')) return JSON.stringify({ effects: prompt.includes('成功：') ? { [gs.realm.moneyName]: 200000, [gs.realm.hidden[1]]: 3 } : { [gs.realm.hidden[0]]: -5 }, outcome: '（假AI）照擲出的結果發生了。' });
  if (prompt.includes('結語')) return '（假AI結語）';
  if (prompt.includes('判斷此行動')) return JSON.stringify({ gamble: true, key: '運氣', effects: {}, outcome: '嘗試去做' });
  const age = gs.age, key = () => pick(gs.realm.hidden.slice(1));
  return JSON.stringify({
    daily: [{ age: age + 1, text: '（假AI）平常的一年。', effects: {} }],
    major: { age: age + 2, scene: '（假AI）遇到一個重大抉擇。', choices: [
      { text: '平穩度過', effects: {}, outcome: '沒事發生。' },
      { text: '賭一把', gamble: true, key: key(), outcome: '試了。' },
      { text: '冒險', risky: true, danger: pick(['low', 'mid', 'high']), key: key(), outcome: '放手一搏' },
      { text: '當面得罪人', makesEnemy: true, outcome: '結下樑子。' }] } });
}

function newGame(traits, say) {
  const events = [], waiting = [];
  const emit = e => waiting.length ? waiting.shift()(e) : events.push(e);
  const next = () => events.length ? Promise.resolve(events.shift()) : new Promise(r => waiting.push(r));
  const els = {};
  const el = () => { const t = { style: {}, value: '', classList: { add() {}, remove() {}, toggle() {} } };
    return new Proxy(t, { get: (o, k) => k in o ? o[k] : (k === 'querySelector' ? () => el() : k === 'querySelectorAll' ? () => [] : () => {}) }); };
  const store = {};
  const ctx = vm.createContext({
    console: { log() {}, warn() {}, error() {}, groupCollapsed() {}, groupEnd() {} },
    document: { getElementById: id => els[id] ||= el(), querySelector: () => el(), querySelectorAll: () => [], createElement: () => el() },
    localStorage: { getItem: k => store[k] ?? (k === 'multilife_gemini_keys' ? JSON.stringify([KEY || 'fake']) : null), setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } },
    setTimeout, clearTimeout, setInterval, clearInterval, fetch, confirm: () => true,
  });
  ctx.window = ctx;
  script.runInContext(ctx);
  ctx.sleep = async () => {};
  ctx.showToast = m => { if (KEY && /⚠️|⏳/.test(m)) say(m); };
  ctx.addFlowLine = (age, text) => { say(`${age}歲  ${text}`); return el(); };
  ctx.addFlowMajor = (age, scene, choice, outcome) => say(`▸ ${choice}\n  ↳ ${outcome}`);
  ctx.renderDailyOpts = () => {};
  ctx.showMajor = async mj => { ctx.__.gs.choosing = true; ctx.shown = mj; };
  if (!KEY) ctx.callAI = async p => fakeAI(p, ctx);
  const origEnd = ctx.endLife, origNext = ctx.nextChapter;
  ctx.endLife = async (early, cause) => { const gs = ctx.__.gs; if (!gs.alive) return; await origEnd(early, cause); emit({ type: 'end', rec: ctx.__.save.lifeRecords.at(-1) }); };
  ctx.nextChapter = async (...a) => { ctx.shown = null; await origNext(...a); if (ctx.__.gs.alive) emit(ctx.shown ? { type: 'turn', major: ctx.shown } : { type: 'error' }); };
  for (const [id, lv] of traits) {
    const t = ctx.__.TRAITS.find(t => t.id === id);
    ctx.__.save.inventory[id] = { count: 1, level: Math.min(lv, ctx.__.maxLvFor(t)), equipped: true };
  }
  return { ctx, next, els };
}

async function play(traits, realm, ask, say) {
  const { ctx, next, els } = newGame(traits, say);
  ctx.beginLife(realm, 'random', [], false);
  const gs = ctx.__.gs;
  say(`${gs.name}　詞條：${gs.traits.map(t => t.name + ' Lv.' + t.level).join('、') || '無'}`);
  say('起始數值：' + Object.entries(gs.stats).map(([k, v]) => k + Math.round(v)).join(' '));
  for (;;) {
    const e = await next();
    if (e.type === 'end') return e.rec;
    if (e.type === 'error') throw new Error('AI 沒有回傳可用的章節');
    const cs = e.major.choices;
    say(`\n── ${gs.age}歲｜${e.major.scene}`);
    cs.forEach((c, i) => say(`  ${i + 1}) ${c.text}${c.risky ? `（危險:${c.danger}）` : c.gamble ? '（賭）' : ''}`));
    const a = await ask(cs);
    if (typeof a === 'number') ctx.pickMajor(a);
    else { (els['custom-input'] ||= { value: '' }).value = a; ctx.pickCustom(); }
  }
}

(async () => {
  const traits = (arg('traits', '') || '').split(',').filter(Boolean).map(s => { const [id, lv] = s.split(':'); return [id, +lv || 1]; });
  const realm = arg('realm', 'mortal');
  const probe = newGame([], () => {}).ctx.__;
  const bad = traits.filter(([id]) => !probe.TRAITS.some(t => t.id === id));
  if (bad.length || !probe.REALMS[realm]) return console.error('沒有這個詞條或世界。詞條：' + probe.TRAITS.map(t => t.id).join(' ') + '\n世界：' + Object.keys(probe.REALMS).join(' '));
  const N = +arg('auto', 0);
  if (N) {
    if (KEY) return console.error('自動模式只用假 AI，請先 unset GEMINI_API_KEY');
    for (const set of traits.length ? [[], traits] : [[]]) {
      let age = 0; const causes = {};
      for (let i = 0; i < N; i++) { const r = await play(set, realm, async cs => Math.floor(Math.random() * cs.length), () => {}); age += r.age; causes[r.cause] = (causes[r.cause] || 0) + 1; }
      console.log(`${set.map(t => t.join(':')).join(',') || '不帶詞條'}｜平均享年 ${(age / N).toFixed(1)}｜死因 ` + Object.entries(causes).map(([k, v]) => `${k} ${(v / N * 100).toFixed(1)}%`).join('、'));
    }
    return;
  }
  const rl = require('readline').createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  const rec = await play(traits, realm, async cs => {
    for (;;) {
      process.stdout.write('輸入編號，或直接打你想做的事 > ');
      const { value, done } = await lines.next();
      if (done) process.exit(0);
      const v = value.trim(), n = +v;
      if (Number.isInteger(n) && n >= 1 && n <= cs.length) return n - 1;
      if (v && Number.isNaN(n)) return v;
    }
  }, console.log);
  console.log(`\n═ 享年 ${rec.age}歲（${rec.cause}）\n${rec.summary}`);
  rl.close();
})().catch(e => { console.error(e.message); process.exit(1); });
