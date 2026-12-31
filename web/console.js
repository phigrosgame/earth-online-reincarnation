// 網頁版控制台：全部用按鈕，不靠 eval
window.__log = [];
const __note = m => { window.__log.push(new Date().toLocaleTimeString() + ' ' + m); window.__log = window.__log.slice(-30); };
const __toast = showToast; showToast = (m, d) => { __note(m); __toast(m, d); };
window.addEventListener('error', e => __note('錯誤：' + e.message));
window.__tier = (() => { try { return localStorage.getItem('web_tier') || 'quick'; } catch (e) { return 'quick'; } })();

showCodeModal = function () {
  const box = document.querySelector('#code-modal .modal');
  box.textContent = '';
  const el = (tag, text, parent = box, cls) => { const n = document.createElement(tag); if (text != null) n.textContent = text; if (cls) n.className = cls; parent.appendChild(n); return n; };
  const btn = (text, fn, parent) => { const b = el('button', text, parent, 'mini-btn'); b.style.margin = '3px'; b.onclick = fn; return b; };
  const done = m => { persist(); renderHub(); if (gs && gs.alive) { renderStats(); updateGameHeader(); renderCurrentTraits(); autoSaveActive(); } showToast(m); showCodeModal(); };
  el('h3', '🛠 控制台');

  el('div', `魂魄 ${save.aCoin}　道果 ${save.bCoin}`, box, 'section-label');
  btn('+1000 魂魄', () => { save.aCoin += 1000; done('魂魄 +1000'); });
  btn('+100 道果', () => { save.bCoin += 100; done('道果 +100'); });
  btn('解鎖全部世界', () => { save.ownedRealms = REALM_ORDER.slice(); done('世界全開'); });

  el('div', '詞條（給了就裝備上）', box, 'section-label');
  const sel = el('select'); sel.id = 'con-trait';
  TRAITS.forEach(t => { const o = el('option', `${t.rarity} ${t.name}`, sel); o.value = t.id; });
  const lvSel = el('select'); lvSel.id = 'con-lv';
  [1, 2, 3, 4, 5].forEach(n => { el('option', 'Lv.' + n, lvSel).value = n; });
  btn('給我', () => {
    const t = traitById(sel.value), level = Math.min(Number(lvSel.value), maxLvFor(t));
    save.inventory[t.id] = { count: 1, level, equipped: true };
    save.carryCap = Math.max(save.carryCap, equippedCount());
    if (gs && gs.alive) {
      gs.traits = gs.traits.filter(x => x.id !== t.id).concat({ id: t.id, name: t.name, emoji: t.emoji, level, rarity: t.rarity, trigger: t.trigger || '' });
      if (gs.used) delete gs.used[t.id];
    }
    done(`${t.name} Lv.${level}${gs && gs.alive ? '，這一世立刻生效' : ''}`);
  });
  btn('卸下全部', () => { for (const k in save.inventory) save.inventory[k].equipped = false; if (gs && gs.alive) gs.traits = []; done('詞條已卸下'); });

  if (gs && gs.alive) {
    el('div', '這一世的數值（含隱藏），改完按套用', box, 'section-label');
    const inputs = {};
    Object.keys(gs.stats).forEach(k => {
      const row = el('label', k + ' '); row.style.cssText = 'display:inline-block;margin:3px;font-size:13px';
      const i = el('input', null, row); i.type = 'number'; i.value = Math.round(gs.stats[k]); i.style.width = '90px'; inputs[k] = i;
    });
    el('div', '壽命上限（歲，留空＝照境界；「壽元」那格是健康，最高 120）', box).style.fontSize = '13px';
    const cap = el('input'); cap.type = 'number'; cap.value = gs.lifeCap || ''; cap.style.width = '140px';
    el('div');
    btn('套用數值', () => { for (const k in inputs) { let v = Number(inputs[k].value); if (inputs[k].value === '' || !Number.isFinite(v)) continue; if ((k === '壽元' || k === '健康') && v > 120) { if (!cap.value) cap.value = v; v = 120; } gs.stats[k] = v; } gs.lifeCap = Number(cap.value) > 0 ? Number(cap.value) : 0; autoSaveActive(); done(gs.lifeCap ? `數值已套用，壽命上限 ${gs.lifeCap} 歲` : '數值已套用'); });
    btn(gs.undying ? '✓ 不死：開' : '不死：關', () => { gs.undying = !gs.undying; autoSaveActive(); done(gs.undying ? '不死已開啟' : '不死已關閉'); });
    btn('清除仇家', () => { gs.threat = 0; gs.threatNote = ''; done('仇家清掉了'); });
  }

  el('div', 'AI 模型', box, 'section-label');
  [['quick', '快（Haiku 級）'], ['default', '預設（寫得較細）']].forEach(([v, name]) =>
    btn((window.__tier === v ? '✓ ' : '') + name, () => { window.__tier = v; try { localStorage.setItem('web_tier', v); } catch (e) {} done('模型：' + name); }));

  el('div', '最近訊息（出錯時貼給我）', box, 'section-label');
  const pre = el('pre', window.__log.join('\n') || '目前沒有'); pre.style.cssText = 'white-space:pre-wrap;font-size:11px;max-height:120px;overflow:auto';
  btn('關閉', () => closeModal('code-modal'));
  box.style.maxHeight = '85vh'; box.style.overflowY = 'auto';
  openModal('code-modal');
};
const __fab = document.createElement('button');
__fab.textContent = '🛠'; __fab.id = 'con-fab';
__fab.style.cssText = 'position:fixed;right:10px;bottom:10px;z-index:50;width:44px;height:44px;border-radius:50%;border:1px solid var(--border2);background:var(--bg3);color:var(--text);font-size:20px;opacity:.85';
__fab.onclick = () => showCodeModal();
document.body.appendChild(__fab);
