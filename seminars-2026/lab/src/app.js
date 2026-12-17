/* ============================================================
   UI: state, rendering, player, modes (watch / predict / certificate / ticket),
   pseudocode + Python tabs, definitions strip, editor
   ============================================================ */
const $ = (s, r = document) => r.querySelector(s);
const ST = { mod: null, mods: {}, playing: null, residual: false, edit: false, editSel: -1, speed: 1, mode: 'watch', asking: null, feedback: null, tab: 'both', certRes: null };
const MANIM = { 'iso:Isomorphism': 'isomorphism', 'mst:Cut property': 'cut_property', 'match:Augmenting path': 'augmenting_path', 'flow:Residual network': 'residual_network', 'iso:Colour refinement (1-WL)': 'wl_refinement', 'match:Hall’s condition': 'hall_condition', 'color:Euler’s formula': 'euler_formula', 'color:Dual graph': 'planar_dual' };

function loadStore() { try { return JSON.parse(localStorage.getItem('graphlab') || '{}'); } catch (e) { return {}; } }
function saveStore(o) { try { localStorage.setItem('graphlab', JSON.stringify(Object.assign(loadStore(), o))); } catch (e) { } }

/* ---------- layouts by preset ---------- */
function applyLayout(g, kind, preset, fixedBox) {
  if (kind === 'pos' && preset && preset.pos) { const at = v => preset.pos[v.id] || preset.pos[v.label]; g.nodes.forEach(v => { const p = at(v); if (p) { v.x = p[0]; v.y = p[1]; } }); if (g.nodes.every(at)) return; }
  if (kind === 'petersen') { g.nodes.forEach(v => { const k = +v.label, a = -Math.PI / 2 + 2 * Math.PI * (k % 5) / 5, r = k < 5 ? 205 : 100; v.x = W / 2 + r * Math.cos(a); v.y = H / 2 + 10 + r * Math.sin(a); }); return; }
  if (kind === 'cube') { const P = { '000': [220, 400], '001': [580, 400], '010': [220, 120], '011': [580, 120], '100': [320, 330], '101': [480, 330], '110': [320, 190], '111': [480, 190] }; g.nodes.forEach(v => { const p = P[v.label]; if (p) [v.x, v.y] = p; }); if (g.nodes.some(v => !P[v.label])) forceLayout(g); return; }
  if (kind === 'grid') { const rows = Math.max(...g.nodes.map(v => v.label.charCodeAt(0) - 65)) + 1, cols = Math.max(...g.nodes.map(v => +v.label.slice(1))); const sx = Math.min(130, (W - 2 * PAD) / Math.max(1, cols - 1)), sy = Math.min(130, (H - 2 * PAD) / Math.max(1, rows - 1)); g.nodes.forEach(v => { const r = v.label.charCodeAt(0) - 65, c = +v.label.slice(1) - 1; v.x = W / 2 + (c - (cols - 1) / 2) * sx; v.y = H / 2 + (r - (rows - 1) / 2) * sy; }); return; }
  if (kind === 'wheel') { const others = g.nodes.filter(v => v.label !== 'h'); others.forEach((v, k) => { const a = -Math.PI / 2 + 2 * Math.PI * k / others.length; v.x = W / 2 + 200 * Math.cos(a); v.y = H / 2 + 200 * Math.sin(a); }); const h = g.nodes.find(v => v.label === 'h'); if (h) { h.x = W / 2; h.y = H / 2; } return; }
  if (kind === 'circle') return circleLayout(g);
  if (kind === 'columns') { const col = twoColoring(g); if (col) return columnsLayout(g, new Set(col.map((c, i) => c === 0 ? i : -1).filter(i => i >= 0))); }
  if ((g.parts || 1) > 1) return partsLayout(g);
  forceLayout(g, !fixedBox && typeof document !== 'undefined' && $('#svg') ? layoutBox() : undefined);
}

/* ---------- module state ---------- */
function modState(m) {
  if (!ST.mods[m.key]) {
    const s = { algo: m.algos[0].key, params: {}, text: '', graph: null, frames: [], fi: 0, presetKey: m.preset, layout: null, answered: new Set(), score: { right: 0, total: 0 }, cert: { k: 0, sel: new Set(), col: {}, text: '' }, ticketSeed: 1 };
    if (m.preset) { const p = PRESETS[m.preset]; s.text = p.text; s.layout = p.layout; }
    ST.mods[m.key] = s;
  }
  return ST.mods[m.key];
}
function currentAlgo() { const m = ST.mod, s = modState(m); return m.algos.find(a => a.key === s.algo) || m.algos[0]; }
function ensureGraph(m, s) { if (s.graph || m.own) return; s.graph = parseGraph(s.text); if (m.weighted) s.graph.weighted = true; applyLayout(s.graph, s.layout, PRESETS[s.presetKey]); }

/* ---------- params ---------- */
function paramValue(spec, s, g) {
  const v = s.params[s.algo + '.' + spec.id];
  if (spec.type === 'vertex') { if (!g || !g.nodes.length) return 0; const want = v ?? spec.def; let i = want !== undefined ? g.nodes.findIndex(x => x.label === want) : -1; if (i < 0) i = spec.last ? g.nodes.length - 1 : 0; return i; }
  if (v !== undefined) return spec.type === 'int' || spec.type === 'num' ? +v : v;
  return spec.def;
}
function currentParams() { const s = modState(ST.mod), a = currentAlgo(); const P = {}; for (const p of a.params) P[p.id] = paramValue(p, s, s.graph); return P; }
function renderParams() {
  const m = ST.mod, s = modState(m), a = currentAlgo(), g = s.graph; const box = $('#params'); box.innerHTML = '';
  for (const p of a.params) {
    const id = `p-${m.key}-${a.key}-${p.id}`; const wrap = document.createElement('label'); wrap.className = 'field' + (p.type === 'area' ? ' wide' : '') + (p.type === 'text' ? ' grow' : ''); wrap.htmlFor = id;
    wrap.innerHTML = `<span>${p.label}</span>`; let el;
    if (p.type === 'vertex' || p.type === 'select') {
      el = document.createElement('select'); const opts = p.type === 'vertex' ? (g ? g.nodes.map(v => [v.label, v.label]) : []) : p.options;
      for (const [val, txt] of opts) { const o = document.createElement('option'); o.value = val; o.textContent = txt; el.appendChild(o); }
      const cur = paramValue(p, s, g); el.value = p.type === 'vertex' ? (g && g.nodes[cur] ? g.nodes[cur].label : '') : cur;
    } else if (p.type === 'area') { el = document.createElement('textarea'); el.rows = 7; el.value = paramValue(p, s, g); el.spellcheck = false; }
    else { el = document.createElement('input'); el.type = (p.type === 'int' || p.type === 'num') ? 'number' : 'text'; if (p.min !== undefined) { el.min = p.min; el.max = p.max; } if (p.type === 'num') el.step = p.step || '0.5'; el.value = paramValue(p, s, g); el.spellcheck = false; el.autocomplete = 'off'; }
    el.id = id;
    el.addEventListener('change', () => { s.params[s.algo + '.' + p.id] = el.value; if (p.type !== 'area' && p.type !== 'text') run(); });
    if (p.type === 'text') el.addEventListener('keydown', e => { if (e.key === 'Enter') { s.params[s.algo + '.' + p.id] = el.value; run(); } });
    wrap.appendChild(el); box.appendChild(wrap);
  }
}

/* ---------- run ---------- */
function run(keepIndex = false) {
  const m = ST.mod, s = modState(m), a = currentAlgo(); stopPlay(); hideError(); ST.asking = null; ST.feedback = null;
  if (GUIDE.autoOn) try { renderGuide(m); } catch (e) { }
  try {
    ensureGraph(m, s);
    for (const p of a.params) { const ui = document.getElementById(`p-${m.key}-${a.key}-${p.id}`); if (ui) s.params[s.algo + '.' + p.id] = ui.value; }
    const P = currentParams();
    if (!a.own && (!s.graph || !s.graph.nodes.length)) throw new Error('The graph is empty. Add edges in the graph box below, or pick an example.');
    const busy = (a.key === 'conj' && P.n >= 8) || (a.key === 'planar' && s.graph && s.graph.edges.length > 40);
    const exec = () => {
      try {
        const r = a.run(s.graph, P); s.frames = r.frames; s.truncated = r.truncated; s.ownGraph = r.graph || null; s.answered = new Set(); s.score = { right: 0, total: 0 };
        s.fi = keepIndex ? Math.min(s.fi, s.frames.length - 1) : 0;
        if (a.key === 'gnp') s.fi = Math.min(14, s.frames.length - 1); else if (a.key === 'sa') s.fi = s.frames.length - 1;
        $('#narr').classList.remove('busy'); draw();
      } catch (e) { showError(e); }
    };
    if (busy) { $('#narr').classList.add('busy'); $('#msg').textContent = a.key === 'conj' ? 'Generating all graphs on 8 vertices (12 346 of them)…' : 'Testing planarity…'; setTimeout(exec, 30); } else exec();
  } catch (e) { showError(e); }
}
function showError(e) { console.error(e); const b = $('#err'); b.hidden = false; b.textContent = e.message || String(e); }
function hideError() { $('#err').hidden = true; }

/* ---------- SVG rendering (shared by board and tickets) ---------- */
function renderGraph(F, g, opt = {}) {
  const n = g.nodes.length; const big = n > 40; const r0 = (big ? (n > 1000 ? 2.5 : n > 400 ? 4 : 7) : (n > 20 ? 15 : 20)) * SZ.n, r = r0 * (big ? 1 : nodeGrow()); const dir = g.directed; const out = [];
  if (F.hulls) out.push(`<g class="hulls">${F.hulls.map(h => { const pts = []; h.v.forEach(i => { const v = g.nodes[i]; if (!v) return; for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6; pts.push([v.x + (r + 10) * Math.cos(a), v.y + (r + 10) * Math.sin(a)]); } }); const H = pts.length ? convexHull(pts) : []; return H.length > 2 ? `<polygon class="hull ${h.cls || ''}" points="${H.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ')}"/>` : ''; }).join('')}</g>`);
  if (F.polys) out.push(`<g class="faces">${F.polys.map(p => `<polygon class="face ${p.cls || ''}" points="${p.pts.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ')}"/>`).join('')}</g>`);
  const items = [];
  if (!F.hideBase) g.edges.forEach((e, i) => { if (F.edgeLimit !== undefined && i >= F.edgeLimit) return; const c = (F.ec && F.ec[i]) || ''; if (c === 'hide') return; items.push({ u: e.u, v: e.v, cls: c, label: (F.elab && F.elab[i]) ?? (opt.weighted && !big ? fmt(e.w) : ''), dir, key: 'e' + i, base: i }); });
  (F.overlay || []).forEach((o, i) => items.push({ u: o.u, v: o.v, cls: (o.cls || '') + ' ov', label: o.label ?? '', dir: !!o.dir, key: 'o' + i, via: o.via }));
  const groups = new Map(); items.forEach((it, k) => { const key = it.via ? 'via' + k : Math.min(it.u, it.v) + ',' + Math.max(it.u, it.v); (groups.get(key) || groups.set(key, []).get(key)).push(it); });
  const edgeSvg = [], labSvg = [], arrowSvg = [], hitSvg = [];
  for (const [, arr] of groups) arr.forEach((it, k) => {
    const A = g.nodes[it.u], B = g.nodes[it.v]; if (!A || !B) return;
    let mx, my, cx, cy, off;
    if (it.via) { mx = it.via[0]; my = it.via[1]; cx = 2 * mx - (A.x + B.x) / 2; cy = 2 * my - (A.y + B.y) / 2; off = 1; }
    else { const cnt = arr.length; off = (k - (cnt - 1) / 2) * 30 * Math.max(1, SZ.l); const [P0, P1] = it.u < it.v ? [A, B] : [B, A]; const dx = P1.x - P0.x, dy = P1.y - P0.y; const L = Math.hypot(dx, dy) || 1; const nx = -dy / L, ny = dx / L; mx = (A.x + B.x) / 2 + nx * off; my = (A.y + B.y) / 2 + ny * off; cx = 2 * mx - (A.x + B.x) / 2; cy = 2 * my - (A.y + B.y) / 2; if (off) { mx += nx * off * 0.8; my += ny * off * 0.8; } }
    const ra = it.via ? 7 : r; const aw = Math.max(1, SZ.e);
    const t1x = cx - A.x, t1y = cy - A.y, l1 = Math.hypot(t1x, t1y) || 1; const t2x = B.x - cx, t2y = B.y - cy, l2 = Math.hypot(t2x, t2y) || 1;
    const sx = A.x + t1x / l1 * ra, sy = A.y + t1y / l1 * ra; const ex = B.x - t2x / l2 * (ra + (it.dir ? 2 : 0)), ey = B.y - t2y / l2 * (ra + (it.dir ? 2 : 0));
    const d = off === 0 ? `M${sx.toFixed(1)},${sy.toFixed(1)}L${ex.toFixed(1)},${ey.toFixed(1)}` : `M${sx.toFixed(1)},${sy.toFixed(1)}Q${cx.toFixed(1)},${cy.toFixed(1)} ${ex.toFixed(1)},${ey.toFixed(1)}`;
    edgeSvg.push(`<path class="ed ${it.cls}" d="${d}"/>`);
    if (opt.hits && it.base !== undefined) hitSvg.push(`<path class="hit" data-e="${it.base}" d="${d}"><title>${esc(g.nodes[it.u].label)}–${esc(g.nodes[it.v].label)}</title></path>`);
    if (it.dir) { const ux = t2x / l2, uy = t2y / l2, s2 = 10 * aw, w2 = 5 * aw; const bx = ex - ux * s2, by = ey - uy * s2; arrowSvg.push(`<path class="ah ${it.cls}" d="M${ex.toFixed(1)},${ey.toFixed(1)}L${(bx - uy * w2).toFixed(1)},${(by + ux * w2).toFixed(1)}L${(bx + uy * w2).toFixed(1)},${(by - ux * w2).toFixed(1)}Z"/>`); }
    if (it.label !== '' && it.label !== undefined) labSvg.push(`<text class="el ${it.cls}" x="${mx.toFixed(1)}" y="${my.toFixed(1)}" dy="0.36em" text-anchor="middle">${esc(it.label)}</text>`);
  });
  out.push(`<g class="edges">${edgeSvg.join('')}${arrowSvg.join('')}</g><g class="elabels">${labSvg.join('')}</g><g class="hits">${hitSvg.join('')}</g>`);
  const pins = opt.pins || new Map();
  const nodeOne = (v, i) => {
    const c = (F.nc && F.nc[i]) || ''; const tag = F.ntag && F.ntag[i]; const sel = opt.editSel === i ? ' esel' : ''; const pin = pins.get(i); const outerLab = big && (pin || c === 'cur');
    const rr = c === 'dualv' ? 9 * SZ.n : r;
    return `<g class="nd ${c}${sel}${pin ? ' pinned' : ''}" data-i="${i}" transform="translate(${v.x.toFixed(1)},${v.y.toFixed(1)})"><title>${esc(v.label)}${tag ? ' · ' + esc(tag) : ''}</title>${pin ? `<circle class="pinring" r="${rr + 6}"/>` : ''}<circle r="${rr}"/>${!big ? `<text class="nl" dy="0.36em" text-anchor="middle" style="font-size:${((c === 'dualv' ? 11 : r0 * (v.label.length <= 2 ? 0.85 : v.label.length === 3 ? 0.75 : 0.58)) * SZ.l).toFixed(1)}px">${esc(v.label.length > 6 ? v.label.slice(0, 5) + '…' : v.label)}</text>` : ''}${tag && !big ? `<text class="nt" x="${rr + 3}" y="${-rr + 2}">${esc(tag)}</text>` : ''}${outerLab ? `<text class="ol" x="${rr + 5}" y="4">${esc(v.label)}${tag ? ' · ' + esc(tag) : ''}</text>` : ''}${pin ? `<text class="pl" y="${-(rr + 12)}" text-anchor="middle">${esc(pin)}</text>` : ''}</g>`;
  };
  const order = g.nodes.map((v, i) => i).sort((a, b) => (pins.has(a) || (F.nc && F.nc[a] === 'cur') ? 1 : 0) - (pins.has(b) || (F.nc && F.nc[b] === 'cur') ? 1 : 0));
  out.push(`<g class="nodes">${order.map(i => nodeOne(g.nodes[i], i)).join('')}</g>`);
  return out.join('');
}

function certSpec() { const list = CERTS[ST.mod.key] || []; const s = modState(ST.mod); return list[Math.min(s.cert.k, list.length - 1)]; }
function certFrame() {
  const s = modState(ST.mod), spec = certSpec(); const F = { msg: '', nc: {}, ec: {}, ntag: {}, elab: {} };
  if (!spec) return F;
  if (spec.sel === 'v') s.cert.sel.forEach(i => F.nc[i] = 'sel');
  if (spec.sel === 'e') s.cert.sel.forEach(i => F.ec[i] = 'match');
  if (spec.sel === 'col') Object.entries(s.cert.col).forEach(([i, c]) => { if (c) { F.nc[i] = 'k' + ((c - 1) % 10); F.ntag[i] = String(c); } });
  if (ST.certRes) { Object.assign(F.nc, ST.certRes.nc || {}); Object.assign(F.ec, ST.certRes.ec || {}); }
  return F;
}
function draw() {
  syncEdgeLength();
  const m = ST.mod, s = modState(m);
  const certMode = ST.mode === 'cert';
  let F, g;
  if (certMode) { F = certFrame(); g = s.graph; if (!g) { $('#svg').innerHTML = ''; return; } }
  else { const idx = ST.asking !== null ? s.fi : s.fi; const F0 = s.frames[idx]; if (!F0) { $('#svg').innerHTML = ''; return; } F = (ST.residual && F0.alt) ? Object.assign({}, F0, F0.alt) : F0; g = F.graph || s.ownGraph || s.graph; }
  const pins = new Map();
  if (g === s.graph && !certMode) for (const p of currentAlgo().params) if (p.type === 'vertex') { const i = paramValue(p, s, g); if (g.nodes[i]) pins.set(i, (pins.has(i) ? pins.get(i) + ' / ' : '') + p.label); }
  const ask = ST.asking !== null ? s.frames[ST.asking].ask : null;
  $('#svg').innerHTML = renderGraph(F, g, { pins, weighted: m.weighted || g.weighted, editSel: ST.edit ? ST.editSel : -1, hits: certMode || (ask && ask.type === 'edge') });
  $('#svg').classList.toggle('editing', ST.edit); $('#svg').classList.toggle('picking', certMode || !!(ask && (ask.type === 'vertex' || ask.type === 'edge')));
  // narration + player
  $('#player').hidden = certMode; $('#certbar').hidden = !certMode; $('#askbar').hidden = !(ST.asking !== null || ST.feedback);
  if (certMode) { renderCertBar(); $('#msg').innerHTML = certSpec() ? esc(certSpec().hint) : 'No certificate checks for this session.'; }
  else {
    $('#msg').innerHTML = F.msg || '';
    const total = s.frames.length; $('#scrub').max = total - 1; $('#scrub').value = s.fi; $('#pos').textContent = `${s.fi + 1} / ${total}${s.truncated ? '+' : ''}`;
    $('#prev').disabled = $('#first').disabled = s.fi === 0; $('#next').disabled = $('#last').disabled = s.fi === total - 1;
    renderAskBar();
  }
  $('#zstart').hidden = !(g === s.graph && currentAlgo().params.some(p => p.type === 'vertex'));
  $('#resid').hidden = !m.residual || certMode; $('#resid').setAttribute('aria-pressed', ST.residual);
  $('#score').textContent = ST.mode === 'predict' ? `Predictions: ${s.score.right} / ${s.score.total}` : '';
  renderTabs(F); applyFolds($('#state'));
}

/* ---------- resizable split between the board and the side panel ---------- */
const PW_MIN = 240, BOARD_MIN = 280;
function panelKey() { return ST.tab === 'both' ? 'both' : 'one'; }
function applyPanelWidth() {
  const st = $('#stage'), w = (loadStore().pw || {})[panelKey()];
  if (w) st.style.setProperty('--pw', `min(${Math.round(w)}px, max(${PW_MIN}px, calc(100% - ${BOARD_MIN + 18}px)))`); else st.style.removeProperty('--pw');
  const sp = $('#splitter'), pan = st.querySelector('.statepanel');
  if (sp && pan) { sp.setAttribute('aria-valuenow', Math.round(pan.offsetWidth)); sp.setAttribute('aria-valuemin', PW_MIN); sp.setAttribute('aria-valuemax', Math.max(PW_MIN, Math.round(st.clientWidth - BOARD_MIN - 18))); }
}
function setPanelWidth(w) {
  const st = $('#stage'), max = Math.max(PW_MIN, st.clientWidth - BOARD_MIN - 18);
  const pw = Object.assign({}, loadStore().pw || {});
  if (w == null) delete pw[panelKey()]; else pw[panelKey()] = Math.min(max, Math.max(PW_MIN, w));
  saveStore({ pw }); applyPanelWidth();
}
function initSplitter() {
  const sp = $('#splitter'), st = $('#stage');
  const k = () => st.getBoundingClientRect().width / Math.max(1, st.offsetWidth); // page text size zooms the layout
  const panelW = () => st.querySelector('.statepanel').offsetWidth;
  sp.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); sp.setPointerCapture(e.pointerId); sp.classList.add('drag'); document.body.classList.add('resizing');
    const move = ev => { const r = st.getBoundingClientRect(); setPanelWidth((r.right - ev.clientX) / k() - 9); };
    const up = () => { sp.releasePointerCapture(e.pointerId); sp.classList.remove('drag'); document.body.classList.remove('resizing'); sp.removeEventListener('pointermove', move); sp.removeEventListener('pointerup', up); sp.removeEventListener('pointercancel', up); };
    sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up); sp.addEventListener('pointercancel', up);
  });
  sp.addEventListener('dblclick', () => setPanelWidth(null));
  sp.addEventListener('keydown', e => {
    const step = e.shiftKey ? 80 : 24;
    if (e.key === 'ArrowLeft') setPanelWidth(panelW() + step);
    else if (e.key === 'ArrowRight') setPanelWidth(panelW() - step);
    else if (e.key === 'Home') setPanelWidth(10000);
    else if (e.key === 'End') setPanelWidth(PW_MIN);
    else if (e.key === 'Enter' || e.key === 'Escape') setPanelWidth(null);
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  window.addEventListener('resize', applyPanelWidth);
}

/* ---------- draggable border between pseudocode and state ---------- */
const PANE_MIN = 110; // in the panel's own (text-size-scaled) pixels
function pcodeFrac() { const f = +loadStore().pf; return f > 0 && f < 1 ? f : 1.05 / 2.05; }
function applyPcodeFrac() {
  const st = $('#state'), f = loadStore().pf;
  if (f) { st.style.setProperty('--pfa', f + 'fr'); st.style.setProperty('--pfb', (1 - f) + 'fr'); } else { st.style.removeProperty('--pfa'); st.style.removeProperty('--pfb'); }
  const sp = st.querySelector('.psplit'); if (sp) sp.setAttribute('aria-valuenow', Math.round(pcodeFrac() * 100));
}
function setPcodeFrac(f) {
  const two = $('#state .both2');
  if (f == null || !two) { saveStore({ pf: null }); applyPcodeFrac(); return; }
  const w = two.clientWidth - 17, lo = Math.min(0.5, PANE_MIN / Math.max(1, w));
  saveStore({ pf: Math.min(1 - lo, Math.max(lo, f)) }); applyPcodeFrac();
}
function initPaneSplit() {
  const box = $('#state'); applyPcodeFrac();
  const frac = () => { const pc = box.querySelector('.pcode'), two = box.querySelector('.both2'); return pc.offsetWidth / Math.max(1, two.clientWidth - 17); };
  box.addEventListener('pointerdown', e => {
    const sp = e.target.closest('.psplit'); if (!sp || e.button !== 0) return;
    e.preventDefault(); sp.classList.add('drag'); document.body.classList.add('resizing');
    const move = ev => { const two = box.querySelector('.both2'); if (!two) return; const r = two.getBoundingClientRect(), k = r.width / Math.max(1, two.offsetWidth); setPcodeFrac((ev.clientX - r.left - 8.5 * k) / Math.max(1, r.width - 17 * k)); const s2 = box.querySelector('.psplit'); if (s2) s2.classList.add('drag'); };
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); document.body.classList.remove('resizing'); box.querySelectorAll('.psplit').forEach(x => x.classList.remove('drag')); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  });
  box.addEventListener('dblclick', e => { if (e.target.closest('.psplit')) setPcodeFrac(null); });
  box.addEventListener('keydown', e => {
    if (!e.target.closest('.psplit')) return;
    const step = e.shiftKey ? 0.1 : 0.04;
    if (e.key === 'ArrowLeft') setPcodeFrac(frac() - step);
    else if (e.key === 'ArrowRight') setPcodeFrac(frac() + step);
    else if (e.key === 'Home') setPcodeFrac(0);
    else if (e.key === 'End') setPcodeFrac(1);
    else if (e.key === 'Enter' || e.key === 'Escape') setPcodeFrac(null);
    else return;
    e.preventDefault(); e.stopPropagation();
  });
}

/* ---------- text size in the side panel ---------- */
const TZ_STEPS = [0.8, 0.9, 1, 1.1, 1.25, 1.4, 1.6, 1.8, 2];
/* one A− / 100% / A+ control: ids <p>down, <p>val, <p>up; stored under key; the factor goes into CSS variable --<p> on target */
function textSizer(p, key, target) {
  const get = () => +loadStore()[key] || 1;
  const apply = () => {
    const z = get(), t = $(target);
    if (z === 1) t.style.removeProperty('--' + p); else t.style.setProperty('--' + p, z);
    $('#' + p + 'val').textContent = Math.round(z * 100) + '%';
    $('#' + p + 'down').disabled = z <= TZ_STEPS[0]; $('#' + p + 'up').disabled = z >= TZ_STEPS[TZ_STEPS.length - 1];
  };
  const step = d => {
    const z = get(), next = d > 0 ? TZ_STEPS.find(v => v > z + 1e-9) : [...TZ_STEPS].reverse().find(v => v < z - 1e-9);
    saveStore({ [key]: d === 0 ? 1 : (next || z) }); apply();
  };
  $('#' + p + 'down').onclick = () => step(-1); $('#' + p + 'up').onclick = () => step(1); $('#' + p + 'val').onclick = () => step(0);
  apply();
}
function initTextSize() { textSizer('tz', 'tz', '#state'); textSizer('dz', 'dz', '#defs'); textSizer('pz', 'pz', '#app'); }

/* collapsible blocks in the panel keep the viewer's choice from step to step */
function applyFolds(box) { const f = loadStore().folds || {}; box.querySelectorAll('details[data-fold]').forEach(d => { if (f[d.dataset.fold] === false) d.open = false; }); }

/* ---------- state / pseudocode / python tabs ---------- */
function renderTabs(F) {
  const m = ST.mod, s = modState(m), a = currentAlgo();
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === ST.tab));
  const box = $('#state');
  $('#stage').classList.toggle('both', ST.tab === 'both');
  applyPanelWidth();
  const stateHTML = () => ST.mode === 'cert' ? (ST.certRes ? cert(ST.certRes.ok ? 'yes' : 'no', ST.certRes.ok ? 'Certificate accepted' : 'Not accepted', ST.certRes.msg) : '<p class="note">Select, then press Check.</p>') : (F.panel || '<p class="note">Nothing to show for this step.</p>');
  const idea = IDEAS[m.key + '.' + a.key] ? `<p class="idea"><b>How it works.</b> ${IDEAS[m.key + '.' + a.key].replace(/ Idea: (.)/, (x, c) => `</p><p class="idea idea2"><b>Idea.</b> ${c.toUpperCase()}`)}</p>` : '';
  const codeHTML = (withIdea = true) => {
    const lines = PSEUDO[m.key + '.' + a.key]; if (!lines) return (withIdea ? idea : '') + '<p class="note">This view compares algorithms or runs a search; it has no single pseudocode.</p>';
    const cur = ST.mode === 'cert' ? -1 : F.line;
    return (withIdea ? idea : '') + `<ol class="pseudo" start="0">${lines.map((l, i) => { const lv = Math.round((l.length - l.trimStart().length) / 2); return `<li class="${i === cur ? 'on' : ''}${lv ? ' ind' : ''}" style="--lv:${lv}"><code>${esc(l.trimStart())}</code></li>`; }).join('')}</ol><p class="note">${cur !== undefined && cur >= 0 ? 'The highlighted line produced this step.' : 'Step through the run to follow the highlighted line.'}</p>`;
  };
  if (ST.tab === 'state') { box.innerHTML = stateHTML(); return; }
  if (ST.tab === 'code') { box.innerHTML = codeHTML(); return; }
  if (ST.tab === 'both') {
    // pseudocode and the data structures it changes, visible together (two columns when the panel is wide enough)
    box.innerHTML = `${idea}<div class="both2"><section class="pane pcode" aria-label="Pseudocode"><p class="paneh">Pseudocode</p>${codeHTML(false)}</section><div class="psplit" role="separator" aria-orientation="vertical" aria-label="Resize pseudocode and state (drag, or use the arrow keys; double-click to reset)" title="Drag to balance pseudocode and state. Double-click to reset." tabindex="0" aria-valuemin="20" aria-valuemax="80" aria-valuenow="${Math.round(pcodeFrac() * 100)}"><span class="grip"></span></div><section class="pane pstate" aria-label="State"><p class="paneh">State</p>${stateHTML()}</section></div>`;
    const on = box.querySelector('.pseudo li.on'), pc = box.querySelector('.pcode'); if (on && pc && pc.scrollHeight > pc.clientHeight) pc.scrollTop = Math.max(0, on.offsetTop - pc.clientHeight / 3);
    return;
  }
  let code; try { code = pythonSnippet(m.key, a.key, s.ownGraph || s.graph, currentParams()); } catch (e) { code = '# ' + e.message; }
  box.innerHTML = `<div class="pyhead"><span class="note">networkx code for the graph on the board</span><button type="button" id="copypy">Copy</button></div><pre class="py"><code>${esc(code)}</code></pre>`;
  $('#copypy').onclick = async () => { const b = $('#copypy'); try { await navigator.clipboard.writeText(code); b.textContent = 'Copied'; } catch (e) { const r = document.createRange(); r.selectNodeContents($('pre.py')); const sl = getSelection(); sl.removeAllRanges(); sl.addRange(r); b.textContent = 'Selected'; } setTimeout(() => b.textContent = 'Copy', 1400); };
}

/* ---------- prediction mode ---------- */
function answerText(F, g) {
  const a = F.ask; if (a.type === 'vertex') return a.answer.map(i => g.nodes[i] ? g.nodes[i].label : i).join(' or ');
  if (a.type === 'edge') return a.answer.map(i => edgeName(g, i).replace(/<[^>]+>/g, '')).join(' or ');
  return a.answer.join(' or ');
}
function renderAskBar() {
  const bar = $('#askbar'); const s = modState(ST.mod);
  if (ST.asking !== null) {
    const F = s.frames[ST.asking], a = F.ask; let ctl = '';
    if (a.type === 'number') ctl = `<input id="askin" type="number" step="any" aria-label="Your answer"><button type="button" id="asksub" class="primary">Check</button>`;
    else if (a.type === 'choice') ctl = a.options.map((o, k) => `<button type="button" class="askopt" data-k="${k}">${esc(o)}</button>`).join('');
    else ctl = `<span class="note">Click ${a.type === 'vertex' ? 'a vertex' : 'an edge'} on the board.</span>`;
    bar.className = 'askbar'; bar.innerHTML = `<b>Predict:</b> ${esc(a.prompt)} <span class="askctl">${ctl}<button type="button" id="askskip">Show me</button></span>`;
    if (a.type === 'number') { const go2 = () => submitAnswer(+$('#askin').value); $('#asksub').onclick = go2; $('#askin').onkeydown = e => { if (e.key === 'Enter') go2(); }; setTimeout(() => $('#askin') && $('#askin').focus(), 0); }
    bar.querySelectorAll('.askopt').forEach(b => b.onclick = () => submitAnswer(a.options[+b.dataset.k]));
    $('#askskip').onclick = () => submitAnswer(null);
  } else if (ST.feedback) {
    bar.className = 'askbar ' + (ST.feedback.ok ? 'good' : ST.feedback.skip ? '' : 'bad'); bar.innerHTML = ST.feedback.html;
  }
}
function submitAnswer(val) {
  const s = modState(ST.mod); const i = ST.asking; const F = s.frames[i]; const g = F.graph || s.ownGraph || s.graph;
  const ok = val !== null && F.ask.answer.some(x => typeof x === 'number' && typeof val === 'number' ? Math.abs(x - val) < 1e-9 : String(x) === String(val));
  s.answered.add(i); if (val !== null) { s.score.total++; if (ok) s.score.right++; }
  const shown = F.ask.type === 'vertex' && val !== null ? (g.nodes[val] ? g.nodes[val].label : val) : F.ask.type === 'edge' && val !== null ? edgeName(g, val).replace(/<[^>]+>/g, '') : val;
  ST.feedback = val === null ? { skip: true, html: `Answer: <b>${esc(answerText(F, g))}</b>.` } : ok ? { ok: true, html: `<b>Right.</b> ${F.ask.answer.length > 1 ? `Any of ${esc(answerText(F, g))} was correct (a tie).` : ''}` } : { ok: false, html: `<b>Not quite:</b> you chose ${esc(String(shown))}, the answer is <b>${esc(answerText(F, g))}</b>. Read the step below to see why.` };
  ST.asking = null; s.fi = i; draw();
}

/* ---------- certificate mode ---------- */
function renderCertBar() {
  const list = CERTS[ST.mod.key] || []; const s = modState(ST.mod); const spec = certSpec(); const bar = $('#certbar');
  if (!list.length) { bar.innerHTML = '<p class="note">This session has no certificate checks. Try another session.</p>'; return; }
  bar.innerHTML = `<label class="field"><span>Certificate</span><select id="certkind">${list.map((c, k) => `<option value="${k}" ${k === s.cert.k ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>${spec.sel === 'text' ? `<label class="field grow"><span>Your answer</span><input id="certtext" type="text" spellcheck="false" autocomplete="off" value="${esc(s.cert.text)}"></label>` : ''}<button type="button" id="certcheck" class="primary">Check</button><button type="button" id="certclear">Clear</button>`;
  $('#certkind').onchange = e => { s.cert.k = +e.target.value; s.cert.sel = new Set(); s.cert.col = {}; ST.certRes = null; draw(); };
  $('#certcheck').onclick = () => { const sp = certSpec(); const t = $('#certtext'); if (t) s.cert.text = t.value; const val = sp.sel === 'text' ? s.cert.text : sp.sel === 'col' ? s.cert.col : s.cert.sel; try { ST.certRes = sp.check(s.graph, val, { P: currentParams() }); } catch (e) { ST.certRes = { ok: false, msg: esc(e.message) }; } if (ST.tab !== 'both') ST.tab = 'state'; draw(); };
  $('#certclear').onclick = () => { s.cert.sel = new Set(); s.cert.col = {}; s.cert.text = ''; ST.certRes = null; draw(); };
  const t = $('#certtext'); if (t) t.onkeydown = e => { if (e.key === 'Enter') $('#certcheck').click(); };
}
function certClick(kind, i) {
  const s = modState(ST.mod), spec = certSpec(); if (!spec) return; ST.certRes = null;
  if (kind === 'v' && spec.sel === 'v') { s.cert.sel.has(i) ? s.cert.sel.delete(i) : s.cert.sel.add(i); }
  else if (kind === 'v' && spec.sel === 'col') { s.cert.col[i] = ((s.cert.col[i] || 0) + 1) % ((spec.colors || 10) + 1); }
  else if (kind === 'e' && spec.sel === 'e') { s.cert.sel.has(i) ? s.cert.sel.delete(i) : s.cert.sel.add(i); }
  else return;
  draw();
}

/* ---------- exit tickets ---------- */
const SHOW_KEYS = !(typeof window !== 'undefined' && window.GRAPHLAB_PUBLIC);
function renderTicket() {
  const m = ST.mod, s = modState(m); const gen = TICKETS[m.key]; const box = $('#ticket');
  if (!gen) { box.innerHTML = '<p class="note">No exit ticket for this session.</p>'; return; }
  let t; try { t = gen(s.ticketSeed); } catch (e) { box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
  let fig = '';
  if (t.text) { const g = parseGraph(t.text); if (m.weighted) g.weighted = true; applyLayout(g, t.layout || 'force', undefined, true); fig = `<svg class="tsvg" viewBox="0 0 800 520" role="img" aria-label="Ticket graph">${renderGraph({ nc: {}, ec: {}, ntag: {}, elab: {} }, g, { weighted: g.weighted })}</svg>`; }
  else if (t.seq) fig = `<p class="tseq">( ${esc(t.seq.split(' ').join(', '))} )</p>`;
  box.innerHTML = `<div class="trow"><label class="field"><span>Seed (e.g. the student’s number)</span><input id="tseed" type="number" min="1" max="99999" value="${s.ticketSeed}"></label><button type="button" id="tgen" class="primary">Generate</button><button type="button" id="tnext">Next seed</button>${t.text ? '<button type="button" id="tload">Open in the lab</button>' : ''}${SHOW_KEYS ? '<button type="button" id="tkeys">Copy answer keys for seeds 1–30</button>' : ''}</div>
    <div class="tbody"><div class="tfig">${fig}</div><div class="ttext"><h3>Exit ticket · seed ${s.ticketSeed}</h3><p>${t.task}</p><p class="note">Work on paper with the lab closed. The same seed always gives the same instance.</p>${SHOW_KEYS ? `<details><summary>Answer key (for the teacher)</summary><p class="mono">${esc(t.answer)}</p></details>` : '<p class="note">Answer keys are only in the teacher’s copy of the lab.</p>'}</div></div>`;
  $('#tgen').onclick = () => { s.ticketSeed = Math.max(1, +$('#tseed').value || 1); renderTicket(); };
  $('#tseed').onkeydown = e => { if (e.key === 'Enter') $('#tgen').click(); };
  $('#tnext').onclick = () => { s.ticketSeed++; renderTicket(); };
  if ($('#tload')) $('#tload').onclick = () => { setMode('watch'); s.graph = null; s.presetKey = null; setGraphText(t.text, t.layout || 'force'); };
  if ($('#tkeys')) $('#tkeys').onclick = async () => { const lines = []; for (let k = 1; k <= 30; k++) { try { const x = gen(k); lines.push(`Seed ${k}: ${x.answer}`); } catch (e) { lines.push(`Seed ${k}: (error)`); } } const txt = `${m.title}: exit-ticket answer keys\n\n` + lines.join('\n'); const b = $('#tkeys'); try { await navigator.clipboard.writeText(txt); b.textContent = 'Copied 30 keys'; } catch (e) { $('#ticket').insertAdjacentHTML('beforeend', `<textarea class="keys" readonly>${esc(txt)}</textarea>`); b.textContent = 'Shown below'; } setTimeout(() => b.textContent = 'Copy answer keys for seeds 1–30', 1800); };
}

/* ---------- modes ---------- */
function setMode(mode) {
  ST.mode = mode; ST.asking = null; ST.feedback = null; ST.certRes = null; stopPlay();
  document.querySelectorAll('#modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === mode));
  $('#stage').hidden = mode === 'ticket'; $('#ticket').hidden = mode !== 'ticket'; $('.controls').classList.toggle('dim', mode === 'ticket');
  if (mode === 'ticket') renderTicket(); else draw();
}

/* ---------- player ---------- */
function go(i) {
  const s = modState(ST.mod); i = Math.max(0, Math.min(s.frames.length - 1, i)); ST.feedback = null;
  if (ST.mode === 'predict' && i === s.fi + 1 && i > 0 && s.frames[i] && s.frames[i].ask && !s.answered.has(i)) { ST.asking = i; stopPlay(); draw(); return; }
  ST.asking = null; s.fi = i; draw();
}
function stopPlay() { if (ST.playing) { clearInterval(ST.playing); ST.playing = null; } $('#play').textContent = 'Play'; $('#play').setAttribute('aria-pressed', 'false'); }
function togglePlay() {
  const s = modState(ST.mod); if (ST.playing) return stopPlay(); if (ST.asking !== null) return;
  if (s.fi >= s.frames.length - 1) { s.fi = 0; s.answered = new Set(); }
  $('#play').textContent = 'Pause'; $('#play').setAttribute('aria-pressed', 'true');
  ST.playing = setInterval(() => { if (s.fi >= s.frames.length - 1 || ST.asking !== null) return stopPlay(); go(s.fi + 1); }, 900 / ST.speed);
}

/* ---------- editor ---------- */
function syncEditor() {
  const m = ST.mod, s = modState(m); const a = currentAlgo();
  $('#editor').hidden = !!m.own; $('#ownnote').hidden = !(a.own && !m.own);
  if (m.own) return;
  $('#gtext').value = s.text;
  const sel = $('#preset'); sel.innerHTML = '<option value="">Load an example…</option>';
  const groups = {}; for (const [k, p] of Object.entries(PRESETS)) (groups[p.group || 'Other'] ||= []).push([k, p]);
  for (const [gname, arr] of Object.entries(groups)) { const og = document.createElement('optgroup'); og.label = gname; for (const [k, p] of arr) { const o = document.createElement('option'); o.value = k; o.textContent = p.name; og.appendChild(o); } sel.appendChild(og); }
  $('#g6').value = ''; $('#editbtn').disabled = !!a.own; $('#editbtn').setAttribute('aria-pressed', ST.edit && !a.own);
}
function setGraphText(text, layout) {
  const m = ST.mod, s = modState(m);
  const g = parseGraph(text); if (m.weighted) g.weighted = true;
  const old = s.graph ? new Map(s.graph.nodes.map(v => [v.id, v])) : new Map();
  const keep = !layout && g.nodes.length && g.nodes.every(v => old.has(v.id));
  if (keep) g.nodes.forEach(v => { const o = old.get(v.id); v.x = o.x; v.y = o.y; }); else { applyLayout(g, layout, PRESETS[s.presetKey]); setView(null); }
  s.text = text; s.graph = g; s.layout = layout || s.layout; $('#gtext').value = text; s.cert.sel = new Set(); s.cert.col = {}; ST.certRes = null;
  renderParams(); run();
}
function loadPreset(key) { const p = PRESETS[key]; if (!p) return; const s = modState(ST.mod); s.presetKey = key; s.graph = null; setGraphText(p.text, p.layout || 'force'); }

/* ---------- definitions strip ---------- */
const ANIMS = [];
/* ---------- edge length: spread the drawing about its centre ---------- */
function boardGraphs() { const s = modState(ST.mod); return [...new Set([s.graph, s.ownGraph, ...(s.frames || []).map(F => F && F.graph)].filter(Boolean))]; }
function spreadBase() { const s = modState(ST.mod); return s.graph || s.ownGraph || displayedGraph(); }
function syncEdgeLength() { const g = spreadBase(), f = (g && g._spread) || 1, inp = $('#sz-len'); if (!inp) return; inp.value = f; inp.nextElementSibling.textContent = Math.round(f * 100) + '%'; }
function setEdgeLength(f) {
  const base = spreadBase(), g0 = displayedGraph(); if (!base || !g0 || !g0.nodes.length) return;
  const k = f / (base._spread || 1), cx = g0.nodes.reduce((a, v) => a + v.x, 0) / g0.nodes.length, cy = g0.nodes.reduce((a, v) => a + v.y, 0) / g0.nodes.length;
  for (const g of new Set(boardGraphs().concat([g0]))) g.nodes.forEach(v => { v.x = cx + (v.x - cx) * k; v.y = cy + (v.y - cy) * k; });
  base._spread = f;
  // keep everything visible: zoom out to the drawing when it outgrows the board, back to the normal view when it fits again
  const b = baseView(), pad = 34; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  g0.nodes.forEach(v => { x0 = Math.min(x0, v.x - pad); x1 = Math.max(x1, v.x + pad); y0 = Math.min(y0, v.y - pad); y1 = Math.max(y1, v.y + pad); });
  if (x0 < b[0] || y0 < b[1] || x1 > b[0] + b[2] || y1 > b[1] + b[3]) {
    const A = b[2] / b[3]; let w = x1 - x0, h = y1 - y0; if (w / h < A) w = h * A; else h = w / A;
    w = Math.max(w, b[2]); h = Math.max(h, b[3]); ST.spreadView = true; setViewFree([(x0 + x1 - w) / 2, (y0 + y1 - h) / 2, w, h]);
  } else if (ST.spreadView) { ST.spreadView = false; setView(null); }
  draw(); syncEdgeLength();
}
/* a view wider than the base one (zoomed out past Fit), used only by the edge-length control */
function setViewFree(v) { ST.zoomed = true; ST.view = v; $('#svg').setAttribute('viewBox', v.map(x => x.toFixed(1)).join(' ')); $('#zfit').disabled = false; }

/* ---------- draggable height of the board's drawing ---------- */
const BH_MIN = 200, BH_MAX = 1600;
function applyBoardHeight() {
  const svg = $('#svg'), h = +loadStore().bh;
  svg.classList.toggle('customh', !!h); if (h) svg.style.setProperty('--bh', Math.round(h) + 'px'); else svg.style.removeProperty('--bh');
  const hd = $('#bhandle'); if (hd) hd.setAttribute('aria-valuenow', Math.round(svg.clientHeight));
}
function setBoardHeight(h) { saveStore({ bh: h == null ? null : Math.min(BH_MAX, Math.max(BH_MIN, h)) }); applyBoardHeight(); }
function initBoardHeight() {
  const hd = $('#bhandle'), svg = $('#svg'); applyBoardHeight();
  hd.addEventListener('pointerdown', e => {
    if (e.button !== 0) return;
    e.preventDefault(); hd.setPointerCapture(e.pointerId); hd.classList.add('drag'); document.body.classList.add('resizing-v');
    const k = svg.getBoundingClientRect().height / Math.max(1, svg.clientHeight), y0 = e.clientY, h0 = svg.clientHeight;
    const move = ev => setBoardHeight(h0 + (ev.clientY - y0) / k);
    const up = () => { hd.releasePointerCapture(e.pointerId); hd.classList.remove('drag'); document.body.classList.remove('resizing-v'); hd.removeEventListener('pointermove', move); hd.removeEventListener('pointerup', up); hd.removeEventListener('pointercancel', up); };
    hd.addEventListener('pointermove', move); hd.addEventListener('pointerup', up); hd.addEventListener('pointercancel', up);
  });
  hd.addEventListener('dblclick', () => setBoardHeight(null));
  hd.addEventListener('keydown', e => {
    const step = e.shiftKey ? 80 : 24, h = svg.clientHeight;
    if (e.key === 'ArrowDown') setBoardHeight(h + step);
    else if (e.key === 'ArrowUp') setBoardHeight(h - step);
    else if (e.key === 'Enter' || e.key === 'Escape') setBoardHeight(null);
    else return;
    e.preventDefault(); e.stopPropagation();
  });
  /* keep the unzoomed view matched to the board's shape; a zoomed view keeps its centre and width */
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => {
    if (!ST.zoomed) return setView(null);
    const [x, y, w, h] = ST.view, b = baseView(), nh = w * b[3] / b[2]; setView([x, y + (h - nh) / 2, w, nh]);
  }).observe(svg);
}

/* ---------- draggable width of the definition cards (one width for all cards) ---------- */
const DCW_MIN = 240, DCW_MAX = 900;
function applyCardWidth() {
  const w = +loadStore().dcw, d = $('#defs');
  if (w) d.style.setProperty('--dcw', `min(${Math.round(w)}px, calc(100vw - 48px))`); else d.style.removeProperty('--dcw');
}
function setCardWidth(w) { saveStore({ dcw: w == null ? null : Math.min(DCW_MAX, Math.max(DCW_MIN, w)) }); applyCardWidth(); }
function initCardResize() {
  const box = $('#defcards'); applyCardWidth();
  box.addEventListener('pointerdown', e => {
    const h = e.target.closest('.dresize'); if (!h || e.button !== 0) return;
    e.preventDefault(); const card = h.closest('.dcard'), x0 = e.clientX, k = card.getBoundingClientRect().width / Math.max(1, card.offsetWidth), w0 = card.offsetWidth, left0 = card.offsetLeft - box.scrollLeft;
    h.classList.add('drag'); document.body.classList.add('resizing');
    const move = ev => { setCardWidth(w0 + (ev.clientX - x0) / k); const nl = card.offsetLeft - box.scrollLeft; if (nl !== left0) box.scrollLeft += nl - left0; };
    const up = () => { document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', up); document.removeEventListener('pointercancel', up); h.classList.remove('drag'); document.body.classList.remove('resizing'); };
    document.addEventListener('pointermove', move); document.addEventListener('pointerup', up); document.addEventListener('pointercancel', up);
  });
  box.addEventListener('dblclick', e => { if (e.target.closest('.dresize')) setCardWidth(null); });
  box.addEventListener('keydown', e => {
    const h = e.target.closest('.dresize'); if (!h) return;
    const w = h.closest('.dcard').offsetWidth, step = e.shiftKey ? 80 : 24;
    if (e.key === 'ArrowRight') setCardWidth(w + step);
    else if (e.key === 'ArrowLeft') setCardWidth(w - step);
    else if (e.key === 'Enter' || e.key === 'Escape') setCardWidth(null);
    else return;
    e.preventDefault(); e.stopPropagation();
  });
}

function renderDefs(m) {
  ANIMS.forEach(a => a.stop()); ANIMS.length = 0;
  const defs = DEFS[m.key] || []; const box = $('#defcards');
  box.innerHTML = defs.map((d, k) => { const vid = MANIM[m.key + ':' + d.term]; return `<article class="dcard" data-k="${k}"><h3>${esc(d.term)}</h3>${d.why ? `<p class="dwhy"><b>Why we need it.</b> ${d.why}</p>` : ''}<p class="dtext">${d.text}</p>${d.practice ? `<p class="dpractice">Practice: ${sheetRefs(d.practice)}</p>` : ''}<div class="dfig"><svg class="defsvg" viewBox="0 0 300 190" role="img" aria-label="Animation: ${esc(d.term)}"></svg>${vid ? `<video class="dvideo" hidden controls playsinline preload="none" aria-label="Manim animation: ${esc(d.term)}"><source src="videos/${vid}.webm" type="video/webm"><source src="videos/${vid}.mp4" type="video/mp4"></video>` : ''}</div><p class="dcap" aria-live="polite"></p><div class="dctl"><button type="button" class="dplay">Play</button><span class="ddots"></span>${d.gen ? '<button type="button" class="dboard">Use the board’s graph</button>' : ''}${vid ? '<button type="button" class="dvid">Manim version</button>' : ''}</div><p class="dmsg note" hidden></p><div class="dresize" role="separator" aria-orientation="vertical" tabindex="0" aria-label="Card width (drag, or use the arrow keys; double-click to reset)" title="Drag to make all cards wider or narrower. Double-click to reset."></div></article>`; }).join('');
  box.querySelectorAll('.dcard').forEach(card => {
    const d = defs[+card.dataset.k]; let A;
    try { A = new DefAnim(card, d); } catch (e) { card.querySelector('.dcap').textContent = 'Animation failed: ' + e.message; return; }
    ANIMS.push(A); A.renderDots(); A.apply(0, false);
    card.querySelector('.dplay').onclick = () => A.play();
    const vb = card.querySelector('.dvid'); if (vb) vb.onclick = () => { const v = card.querySelector('video'), sv = card.querySelector('svg'); const show = v.hidden; v.hidden = !show; sv.style.display = show ? 'none' : ''; vb.textContent = show ? 'Back to the animation' : 'Manim version'; if (show) { A.stop(); v.play().catch(() => { }); } else v.pause(); };
    const bb = card.querySelector('.dboard'); if (bb) bb.onclick = () => { const s = modState(ST.mod); const err = A.useBoard(s.ownGraph || s.graph); const msg = card.querySelector('.dmsg'); msg.hidden = !err; msg.textContent = err || ''; };
  });
}

/* legend: the algorithm's own, if it has one, else the session's */
function renderLegend() {
  const m = ST.mod, a = currentAlgo(), L = (a && a.legend) || m.legend;
  $('#legend').innerHTML = L.map(([kind, cls, txt]) => txt ? `<span class="lg"><svg width="${kind === 'n' ? 16 : 26}" height="16" aria-hidden="true">${kind === 'n' ? `<g class="nd ${cls}" transform="translate(8,8)"><circle r="6"/></g>` : kind === 'a' ? `<rect class="hull ${cls}" x="2" y="2" width="22" height="12" rx="6"/>` : `<path class="ed ${cls}" d="M2,8L24,8"/>`}</svg>${txt}</span>` : '').join('');
}

/* ---------- module switch ---------- */
function openModule(key) {
  const m = MODULES.find(x => x.key === key) || MODULES[0]; ST.mod = m; ST.edit = false; ST.editSel = -1; ST.residual = false; stopPlay(); setView(null);
  document.querySelectorAll('#nav button').forEach(b => b.setAttribute('aria-current', b.dataset.key === key ? 'page' : 'false'));
  $('#mnum').textContent = String(m.num).padStart(2, '0'); $('#mtitle').textContent = m.title; $('#mstudio').textContent = `Studio: ${m.studio}`; $('#manchor').textContent = m.anchor;
  const s = modState(m);
  const tabs = $('#algos'); tabs.innerHTML = '';
  m.algos.forEach(a => { const b = document.createElement('button'); b.type = 'button'; b.textContent = a.name; b.setAttribute('aria-pressed', a.key === s.algo); b.onclick = () => { s.algo = a.key; tabs.querySelectorAll('button').forEach(x => x.setAttribute('aria-pressed', x === b)); renderLegend(); renderParams(); syncEditor(); run(); }; tabs.appendChild(b); });
  renderLegend();
  $('#modes [data-mode="cert"]').disabled = !(CERTS[m.key] || []).length; $('#modes [data-mode="ticket"]').disabled = !TICKETS[m.key];
  renderTasks(m); renderDefs(m); GUIDE.ans = {}; GUIDE.autoOn = false; renderGuide(m);
  try { ensureGraph(m, s); } catch (e) { }
  renderParams(); syncEditor();
  if ((ST.mode === 'cert' && !(CERTS[m.key] || []).length) || (ST.mode === 'ticket' && !TICKETS[m.key])) ST.mode = 'watch';
  run(true); setMode(ST.mode);
  saveStore({ mod: key });
  if (location.hash.slice(1) !== key) history.replaceState(null, '', '#' + key);
}
function renderTasks(m) {
  $('#tasks').innerHTML = m.tasks.map((t, i) => `<li><span class="tag">${t.tag}</span><div class="tt"><p>${t.text}</p>${t.setup ? `<button type="button" class="setup" data-t="${i}">Set up in the lab</button>` : ''}</div></li>`).join('');
  const SH = SHEETS[m.key] || [];
  $('#refs').innerHTML = m.refs.map(([b, s]) => `<li>${BOOKS[b]}: ${s}</li>`).join('') + SH.map(b => `<li>${sheetLink(b.ps)} (PDF): ${b.items.map(it => `${it.p} ${esc(it.title.replace(/ \(.*\)$/, ''))}`).join('; ')}</li>`).join('');
  renderSheets(m);
  $('#netstats').hidden = m.key !== 'random';
  if (m.key === 'random') $('#netstats').innerHTML = `<h3>Real networks from the course data folder</h3><div class="tw"><table class="compact num"><thead><tr><th>network</th><th>n</th><th>m</th><th>avg deg</th><th>clustering C</th><th>density p</th><th>C / p</th><th>avg path</th></tr></thead><tbody>${NETSTATS.map(r => `<tr><td>${esc(r.name)}${r.type ? ` <span class="note">(${r.type.includes('D') ? 'directed' : ''}${r.type.includes('D') && r.type.includes('W') ? ', ' : ''}${r.type.includes('W') ? 'weighted' : ''})</span>` : ''}${r.extra ? ` <span class="note">(${esc(r.extra)})</span>` : ''}</td><td>${r.n.toLocaleString()}</td><td>${r.m.toLocaleString()}</td><td>${r.k.toFixed(1)}</td><td>${r.C.toFixed(3)}</td><td>${r.p.toExponential(1)}</td><td>${Math.round(r.C / r.p).toLocaleString()}</td><td>${r.L == null ? '—' : r.L.toFixed(1)}</td></tr>`).join('')}</tbody></table></div><p class="note">From <code>data/summary_statistics.csv</code>. G(n, p) with the same n and m has C ≈ p, so C/p ≈ 1, and average path length ≈ ln n / ln(avg deg). The sexual-contact network is not from the course folder: it is the Brazilian online-community data of Rocha, Liljeros and Holme (PNAS 107, 2010), as listed on Netzschleuder (networks.skewed.de, “escorts”: 16 730 people, 50 632 reported encounters, mean degree 6.05). Every edge joins a buyer to an escort, so the graph is bipartite and has no triangles at all: C = 0, far <em>below</em> G(n, p). Its degrees are very uneven (standard deviation 16.8 against a mean of 6), and such heterogeneity matters for how sexually transmitted infections spread.</p>`;
  document.querySelectorAll('#tasks .setup').forEach(b => b.onclick = () => applySetup(m.tasks[+b.dataset.t].setup));
}
function renderSheets(m) {
  const SH = SHEETS[m.key] || [];
  $('#sheetsec').hidden = !SH.length;
  $('#msheets').innerHTML = SH.length ? `Problem sets: ${SH.map(b => sheetLink(b.ps, `PS ${b.ps}`)).join(' · ')} — <button type="button" class="linkbtn" id="tosheets">what to try in the lab</button>` : '';
  $('#msheets').hidden = !SH.length;
  $('#sheets').innerHTML = SH.map((b, bi) => `<div class="sheet"><h4>${sheetLink(b.ps, `Problem set ${b.ps}`)} <span class="note">PDF</span></h4><ol class="tasks">${b.items.map((it, ii) => `<li><span class="tag">${esc(it.p)}</span><div class="tt"><p>${esc(it.title)} <span class="note">(${pagesText(it.page)})</span></p>${it.note ? `<p class="note">${it.note}</p>` : ''}${it.runs ? `<div class="runs">${it.runs.map(([lab0], ri) => `<button type="button" class="setup" data-r="${bi}.${ii}.${ri}">${esc(lab0)}</button>`).join('')}</div>` : ''}</div></li>`).join('')}</ol></div>`).join('');
  document.querySelectorAll('#sheets .setup').forEach(btn => btn.onclick = () => { const [bi, ii, ri] = btn.dataset.r.split('.').map(Number); applySetup(SH[bi].items[ii].runs[ri][1]); });
  const tb = $('#tosheets'); if (tb) tb.onclick = () => $('#sheetsec').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}
function applySetup(su) {
  const m = ST.mod, s = modState(m); if (ST.mode === 'ticket' || ST.mode === 'cert') setMode('watch');
  if (su.algo) { s.algo = su.algo; document.querySelectorAll('#algos button').forEach((b, i) => b.setAttribute('aria-pressed', m.algos[i].key === su.algo));  renderLegend(); }
  if (su.params) for (const [k, v] of Object.entries(su.params)) s.params[s.algo + '.' + k] = String(v);
  if (su.preset) { const p = PRESETS[su.preset]; s.presetKey = su.preset; s.graph = null; s.text = p.text; s.layout = p.layout || 'force'; ensureGraph(m, s); setView(null); }
  renderParams(); syncEditor(); run();
  $('#stage').scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
}

/* ---------- pointer: drag, edit, pick ---------- */
function svgPoint(evt) { const svg = $('#svg'); const pt = svg.createSVGPoint(); pt.x = evt.clientX; pt.y = evt.clientY; return pt.matrixTransform(svg.getScreenCTM().inverse()); }
function displayedGraph() { const s = modState(ST.mod); if (ST.mode === 'cert') return s.graph; const F = s.frames[s.fi]; return (F && F.graph) || s.ownGraph || s.graph; }
/* the unzoomed view: the 800 × 520 drawing area, widened or heightened to the board's shape when the user has dragged its height */
function baseView() {
  const svg = $('#svg'), w = svg.clientWidth, h = svg.clientHeight;
  if (!loadStore().bh || !w || !h) return [0, 0, W, H];
  const A = w / h;
  if (A < W / H) { const vh = W / A; return [0, -(vh - H) / 2, W, vh]; }
  const vw = H * A; return [-(vw - W) / 2, 0, vw, H];
}
/* where fresh force layouts go: the visible area minus the usual margin */
function layoutBox() { const [x, y, w, h] = baseView(); return { x0: x + PAD, x1: x + w - PAD, y0: y + PAD, y1: y + h - PAD, stretch: !!loadStore().bh }; }
function setView(v) { ST.zoomed = !!v; ST.view = v || baseView(); $('#svg').setAttribute('viewBox', ST.view.map(x => x.toFixed(1)).join(' ')); $('#zfit').disabled = !v; }
function zoomAt(px, py, f) { const [x, y, w, h] = ST.view || baseView(), bw = baseView()[2]; const nw = Math.max(bw / 8, Math.min(bw, w * f)), k = nw / w; if (nw >= bw - 0.5) return setView(null); setView([px - (px - x) * k, py - (py - y) * k, nw, h * k]); }
function initPointer() {
  const svg = $('#svg'); let drag = null, moved = false, raf = 0, pan = null;
  svg.addEventListener('wheel', e => { e.preventDefault(); const p = svgPoint(e); zoomAt(p.x, p.y, e.deltaY < 0 ? 0.85 : 1 / 0.85); }, { passive: false });
  svg.addEventListener('pointerdown', e => {
    const nd = e.target.closest('.nd'); const g = displayedGraph(); if (!g) return;
    if (nd) { drag = { i: +nd.dataset.i, g }; moved = false; svg.setPointerCapture(e.pointerId); e.preventDefault(); return; }
    const hit = e.target.closest('.hit');
    if (hit) { const i = +hit.dataset.e; if (ST.mode === 'cert') { certClick('e', i); return; } const s = modState(ST.mod); if (ST.asking !== null && s.frames[ST.asking].ask.type === 'edge') { submitAnswer(i); return; } }
    if (!ST.edit && ST.view) { pan = { x: e.clientX, y: e.clientY, v: ST.view.slice() }; svg.setPointerCapture(e.pointerId); svg.classList.add('panning'); return; }
    if (ST.edit && ST.mode !== 'cert') { const s = modState(ST.mod); if (s.ownGraph || currentAlgo().own) return; const p = svgPoint(e); let k = 1; const labels = new Set(s.graph.nodes.map(v => v.label)); while (labels.has('v' + k)) k++; const name = 'v' + k; s.graph.nodes.push({ id: '0|' + name, label: name, x: p.x, y: p.y, part: 0 }); s.text = graphToText(s.graph); $('#gtext').value = s.text; renderParams(); run(true); }
  });
  svg.addEventListener('pointermove', e => {
    if (pan) { const s = pan.v[2] / svg.clientWidth; setView([pan.v[0] - (e.clientX - pan.x) * s, pan.v[1] - (e.clientY - pan.y) * s, pan.v[2], pan.v[3]]); return; }
    if (!drag) return; const p = svgPoint(e); const v = drag.g.nodes[drag.i]; if (Math.abs(p.x - v.x) + Math.abs(p.y - v.y) < 3 && !moved) return; v.x = Math.max(12, Math.min(W - 12, p.x)); v.y = Math.max(12, Math.min(H - 12, p.y)); moved = true; if (!raf) raf = requestAnimationFrame(() => { raf = 0; draw(); });
  });
  const end = () => {
    if (drag && !moved) {
      const s = modState(ST.mod), i = drag.i;
      if (ST.mode === 'cert') certClick('v', i);
      else if (ST.asking !== null && s.frames[ST.asking].ask.type === 'vertex') submitAnswer(i);
      else if (ST.edit && !s.ownGraph && !currentAlgo().own && drag.g === s.graph) {
        if (ST.editSel < 0) { ST.editSel = i; draw(); } else if (ST.editSel === i) { ST.editSel = -1; draw(); }
        else { const a = ST.editSel, b = i; const k = s.graph.edges.findIndex(e => (e.u === a && e.v === b) || (!s.graph.directed && e.u === b && e.v === a)); if (k >= 0) s.graph.edges.splice(k, 1); else s.graph.edges.push({ u: a, v: b, w: 1 }); ST.editSel = -1; s.text = graphToText(s.graph); $('#gtext').value = s.text; run(true); }
      }
    }
    drag = null; if (pan) { pan = null; svg.classList.remove('panning'); }
  };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', () => { drag = null; pan = null; svg.classList.remove('panning'); });
}

/* ---------- boot ---------- */
function boot() {
  const nav = $('#nav'); nav.innerHTML = MODULES.map(m => `<button type="button" data-key="${m.key}"><span class="nn">${String(m.num).padStart(2, '0')}</span><span class="nt2">${m.title}</span></button>`).join('');
  nav.querySelectorAll('button').forEach(b => b.onclick = () => openModule(b.dataset.key));
  $('#first').onclick = () => { stopPlay(); ST.asking = null; const s = modState(ST.mod); s.fi = 0; ST.feedback = null; draw(); }; $('#prev').onclick = () => { stopPlay(); ST.asking = null; const s = modState(ST.mod); s.fi = Math.max(0, s.fi - 1); ST.feedback = null; draw(); };
  $('#next').onclick = () => { stopPlay(); if (ST.asking === null) go(modState(ST.mod).fi + 1); }; $('#last').onclick = () => { stopPlay(); ST.asking = null; const s = modState(ST.mod); s.fi = s.frames.length - 1; ST.feedback = null; draw(); };
  $('#play').onclick = togglePlay; $('#scrub').oninput = e => { stopPlay(); ST.asking = null; ST.feedback = null; modState(ST.mod).fi = +e.target.value; draw(); };
  $('#speed').onchange = e => { ST.speed = +e.target.value; if (ST.playing) { stopPlay(); togglePlay(); } };
  $('#rerun').onclick = () => run();
  $('#resid').onclick = () => { ST.residual = !ST.residual; draw(); };
  document.querySelectorAll('#modes button').forEach(b => b.onclick = () => setMode(b.dataset.mode));
  document.querySelectorAll('#tabs button').forEach(b => b.onclick = () => { ST.tab = b.dataset.tab; draw(); });
  $('#applyg').onclick = () => { try { hideError(); setGraphText($('#gtext').value, null); } catch (e) { showError(e); } };
  $('#preset').onchange = e => { if (e.target.value) { try { hideError(); loadPreset(e.target.value); } catch (er) { showError(er); } e.target.value = ''; } };
  $('#g6in').onclick = () => { try { hideError(); const g = decodeGraph6($('#g6').value); const s = modState(ST.mod); s.graph = null; s.presetKey = null; setGraphText(graphToText(g), 'force'); } catch (e) { showError(e); } };
  $('#g6out').onclick = async () => { const g = displayedGraph(); if (!g) return; const code = encodeGraph6(g); $('#g6').value = code; const btn = $('#g6out'); try { await navigator.clipboard.writeText(code); btn.textContent = 'Copied'; } catch (e) { $('#g6').select(); btn.textContent = 'Selected'; } setTimeout(() => btn.textContent = 'Export and copy', 1400); };
  { const sel = $('#laysel'); sel.innerHTML = '<option value="auto">Automatic</option>' + Object.entries(LAYOUTS).map(([k, t]) => `<option value="${k}">${t}</option>`).join(''); }
  const layRoot = g => { const s = modState(ST.mod), p = currentAlgo().params.find(q => q.type === 'vertex'); return p && g === s.graph ? paramValue(p, s, g) : -1; };
  const relayout = fresh => {
    const g = displayedGraph(); if (!g) return; const kind = $('#laysel').value, seed = fresh ? Math.floor(Math.random() * 1e6) : 7;
    if (kind === 'auto') { (g.parts || 1) > 1 ? partsLayout(g) : forceLayout(g, layoutBox(), 350, seed); g._scale = 1; }
    else if (!layoutGraph(g, kind, layoutBox(), { seed, root: layRoot(g) })) return showError(new Error('This graph is not bipartite, so there is no two-column layout.'));
    hideError(); const b = spreadBase(); if (b) b._spread = 1; ST.spreadView = false; setView(null); draw();
  };
  $('#laysel').onchange = () => relayout(false);
  $('#lay-force').onclick = () => relayout(true);
  const turn = (deg, mx, my) => { const g = displayedGraph(); if (!g) return; if (my) { rotateGraph(g, 180, layoutBox(), true); } else rotateGraph(g, deg, layoutBox(), mx); draw(); };
  $('#rotl').onclick = e => turn(e.shiftKey ? -90 : -15);
  $('#rotr').onclick = e => turn(e.shiftKey ? 90 : 15);
  $('#flipx').onclick = () => turn(0, true);
  $('#flipy').onclick = () => turn(0, false, true);
  $('#zin').onclick = () => { const [x, y, w, h] = ST.view || [0, 0, W, H]; zoomAt(x + w / 2, y + h / 2, 0.7); };
  $('#zout').onclick = () => { const [x, y, w, h] = ST.view || [0, 0, W, H]; zoomAt(x + w / 2, y + h / 2, 1 / 0.7); };
  $('#zfit').onclick = () => setView(null);
  $('#zstart').onclick = () => { const s = modState(ST.mod), g = displayedGraph(); const p = currentAlgo().params.find(q => q.type === 'vertex'); const i = p && g === s.graph ? paramValue(p, s, g) : -1; const v = g && g.nodes[i]; if (!v) return; const w = W / 2.6, h = H / 2.6; setView([v.x - w / 2, v.y - h / 2, w, h]); };
  $('#editbtn').onclick = () => { ST.edit = !ST.edit; ST.editSel = -1; $('#editbtn').setAttribute('aria-pressed', ST.edit); $('#edithint').hidden = !ST.edit; draw(); };
  const setSizes = (o, rebuild) => {
    for (const k of ['n', 'e', 'l']) { const v = Math.min(3, Math.max(0.5, +o[k] || 1)); SZ[k] = v; document.documentElement.style.setProperty('--sz-' + k, v); const inp = $('#sz-' + k); inp.value = v; inp.nextElementSibling.textContent = Math.round(v * 100) + '%'; }
    saveStore({ sizes: { n: SZ.n, e: SZ.e, l: SZ.l } });
    draw();
    if (rebuild) { const box = $('#defcards'), x = box.scrollLeft; renderDefs(ST.mod); box.scrollLeft = x; }
  };
  ['n', 'e', 'l'].forEach(k => { const inp = $('#sz-' + k); inp.oninput = () => setSizes(Object.assign({}, SZ, { [k]: +inp.value }), false); inp.onchange = () => setSizes(SZ, true); });
  $('#szreset').onclick = () => { setSizes({ n: 1, e: 1, l: 1 }, true); setEdgeLength(1); };
  $('#sz-len').oninput = () => setEdgeLength(+$('#sz-len').value);
  $('#sizebtn').onclick = () => { const b = $('#sizebtn'), on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', on); $('#sizebar').hidden = !on; };
  $('#state').addEventListener('toggle', e => { const d = e.target; if (d.matches && d.matches('details[data-fold]')) saveStore({ folds: Object.assign({}, loadStore().folds, { [d.dataset.fold]: d.open }) }); }, true);
  $('#state').addEventListener('click', e => { // copy buttons inside panels (e.g. the ILP as an LP file)
    const b = e.target.closest('.copybtn'); if (!b) return;
    const pre = b.parentElement.querySelector(`pre[data-kind="${b.dataset.copy}"]`); if (!pre) return;
    const done = ok => { const t = b.textContent; b.textContent = ok ? 'Copied' : 'Select the text and copy'; setTimeout(() => { b.textContent = t; }, 1600); };
    const show = () => { b.parentElement.querySelectorAll('pre.lpsrc').forEach(p => { p.hidden = p !== pre; }); const r = document.createRange(); r.selectNodeContents(pre); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(r); };
    show(); try { navigator.clipboard.writeText(pre.textContent).then(() => done(true), () => done(false)); } catch (err) { done(false); }
  });
  initSplitter(); initPaneSplit(); initTextSize(); initCardResize(); initBoardHeight();
  const setSide = (show, focus) => {
    $('#app').classList.toggle('noside', !show); $('#sideshow').hidden = show;
    $('#sidehide').setAttribute('aria-expanded', show); $('#sideshow').setAttribute('aria-expanded', show);
    saveStore({ noside: !show });
    if (focus) (show ? $('#sidehide') : $('#sideshow')).focus();
  };
  $('#sidehide').onclick = () => setSide(false, true);
  $('#sideshow').onclick = () => setSide(true, true);
  setSide(!loadStore().noside, false);
  document.addEventListener('keydown', e => {
    if (e.target.closest('input, textarea, select')) return;
    if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey && !e.altKey) { setSide($('#app').classList.contains('noside'), false); e.preventDefault(); return; }
    if (ST.mode === 'cert' || ST.mode === 'ticket') return;
    if (e.key === 'ArrowRight') { stopPlay(); if (ST.asking === null) go(modState(ST.mod).fi + 1); e.preventDefault(); }
    else if (e.key === 'ArrowLeft') { stopPlay(); ST.asking = null; ST.feedback = null; const s = modState(ST.mod); s.fi = Math.max(0, s.fi - 1); draw(); e.preventDefault(); }
    else if (e.key === ' ' && !e.target.closest('button')) { togglePlay(); e.preventDefault(); }
  });
  initPointer();
  { const z = loadStore().sizes; if (z) for (const k of ['n', 'e', 'l']) { const v = Math.min(3, Math.max(0.5, +z[k] || 1)); SZ[k] = v; document.documentElement.style.setProperty('--sz-' + k, v); const inp = $('#sz-' + k); inp.value = v; inp.nextElementSibling.textContent = Math.round(v * 100) + '%'; } }
  const start = location.hash.slice(1) || loadStore().mod || 'traverse';
  openModule(MODULES.some(m => m.key === start) ? start : 'traverse');
  window.addEventListener('hashchange', () => { const k = location.hash.slice(1); if (k && k !== ST.mod.key && MODULES.some(m => m.key === k)) openModule(k); });
}
document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', boot) : boot();
