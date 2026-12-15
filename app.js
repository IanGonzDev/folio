{
'use strict';
const SF = 'https://api.scryfall.com';
const KEY = 'binder.v1', OPTS = 'binder.opts';
const $ = s => document.querySelector(s);
const book = $('#book'), pL = $('#pL'), pR = $('#pR'), desk = $('#desk');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = n => n == null ? '—' : '$' + n.toFixed(2);
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const safeUrl = u => typeof u === 'string' && u.startsWith('https://') ? u : '';

/* ---------- estado ---------- */
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const state = load(KEY, null) || { cards: {}, fresh: true };
const opts = Object.assign({ prices: true, sound: true }, load(OPTS, {}));
const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ cards: state.cards })); } catch {} };
const saveOpts = () => { try { localStorage.setItem(OPTS, JSON.stringify(opts)); } catch {} };
let view = 0, spread = true, flip = null, popSlot = null, targetSlot = null, finish = 'n', detailSlot = null;

const pageCount = () => {
  const keys = Object.keys(state.cards).map(Number);
  const need = keys.length ? Math.floor(Math.max(...keys) / 9) + 2 : 1;
  const n = Math.max(6, need);
  return n + (n % 2);
};
const firstEmpty = from => { let i = Math.max(0, from); while (state.cards[i]) i++; return i; };

/* ---------- sonido (ruido filtrado, sin archivos) ---------- */
let ac = null;
const noise = (dur, type, f0, f1, vol, delay = 0) => {
  if (!opts.sound) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    const t = ac.currentTime + delay, len = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, len, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = buf; fl.type = type; fl.Q.value = 0.8;
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(fl).connect(g).connect(ac.destination); src.start(t);
  } catch {}
};
const sndFlip = () => { noise(0.34, 'bandpass', 1400, 3800, 0.10); noise(0.07, 'lowpass', 900, 400, 0.16, 0.3); };
const sndTuck = () => noise(0.09, 'lowpass', 1200, 300, 0.22);
const sndLand = () => noise(0.12, 'lowpass', 500, 120, 0.2);
const sndPick = () => noise(0.06, 'highpass', 2500, 4000, 0.05);

/* ---------- dibujar ---------- */
function pocketHtml(i) {
  const c = state.cards[i];
  if (!c) return `<div class="pocket empty${targetSlot === i ? ' target' : ''}" data-slot="${i}"><span class="plus">+</span></div>`;
  const tag = c.p != null ? `<span class="tag">${esc(money(c.p))}</span>` : '';
  return `<div class="pocket${popSlot === i ? ' pop' : ''}" data-slot="${i}"><div class="card${c.finish === 'f' ? ' foil' : ''}" title="${esc(c.name)}">` +
    `<img src="${esc(safeUrl(c.img))}" alt="${esc(c.name)}" decoding="async" draggable="false">${tag}</div></div>`;
}
const pageHtml = idx => { let h = ''; if (idx >= 0) for (let k = 0; k < 9; k++) h += pocketHtml(idx * 9 + k); return h; };
function renderPage(el, idx) {
  el.classList.toggle('blank', idx < 0);
  el.innerHTML = pageHtml(idx);
}
function size() {
  const r = desk.getBoundingClientRect();
  const w = r.width - 32, h = r.height - 16;
  spread = w >= 640 && w / h > 1.05;
  const wu = spread ? 8.6 : 4.75, hu = spread ? 5.9 : 5.5;
  const c = Math.max(30, Math.min(w / wu, h / hu));
  book.style.setProperty('--c', c.toFixed(2) + 'px');
  book.classList.toggle('single', !spread);
  if (spread) view -= view % 2;
}
function render() {
  size();
  const n = pageCount();
  view = clamp(view, 0, n - (spread ? 2 : 1));
  if (spread) { renderPage(pL, view); renderPage(pR, view + 1); } else renderPage(pR, view);
  popSlot = null;
  $('#pageLbl').textContent = spread ? `Páginas ${view + 1}–${view + 2} de ${n}` : `Página ${view + 1} de ${n}`;
  $('#prev').disabled = view <= 0;
  $('#next').disabled = view + (spread ? 2 : 1) >= n;
  const list = Object.values(state.cards);
  $('#count').textContent = list.length === 1 ? '1 carta' : `${list.length} cartas`;
  $('#total').textContent = money(list.reduce((s, c) => s + (c.p || 0), 0));
  document.body.classList.toggle('hide-prices', !opts.prices);
}

/* ---------- hoja que se da vuelta ----------
   La hoja se arma con tiras encadenadas: cada una cuelga del borde de la anterior
   y gira un poco más, así la hoja se curva como papel. Un resorte la mueve:
   sigue al dedo con algo de retraso (peso) y rebota apenas al caer. */
function startFlip(dir) {
  if (flip) return null;
  const step = spread ? 2 : 1, nv = view + dir * step, n = pageCount();
  if (nv < 0 || nv > n - step) return null;
  const hingeR = spread && dir < 0;
  const host = hingeR ? pL : pR;
  const W = host.offsetWidth, H = host.offsetHeight, N = spread ? 8 : 6, w = W / N;
  let f, b, fc, bc, a0, a1;
  if (spread) {
    if (dir > 0) { f = view + 1; b = nv; fc = 'right'; bc = 'left'; a0 = 0; a1 = -180; renderPage(pR, nv + 1); }
    else { f = view; b = nv + 1; fc = 'left'; bc = 'right'; a0 = 0; a1 = 180; renderPage(pL, nv); }
  } else {
    fc = bc = 'right'; b = -1;
    if (dir > 0) { f = view; a0 = 0; a1 = -180; renderPage(pR, nv); }
    else { f = nv; a0 = -180; a1 = 0; }
  }
  const leaf = document.createElement('div');
  leaf.className = 'leaf';
  Object.assign(leaf.style, { left: host.offsetLeft + 'px', top: host.offsetTop + 'px', width: W + 'px', height: H + 'px', transform: 'translateZ(3px)' });
  const fH = pageHtml(f), bH = pageHtml(b), strips = [];
  let parent = leaf;
  for (let k = 0; k < N; k++) {
    const s = document.createElement('div');
    s.className = 'strip';
    const fo = hingeR ? -(N - 1 - k) * w : -k * w, bo = hingeR ? -k * w : -(N - 1 - k) * w;
    const at = k ? w : 0;
    s.style.cssText = `width:${w + 0.8}px;height:${H}px;${hingeR ? 'right' : 'left'}:${at}px;transform-origin:${hingeR ? 'right' : 'left'} center`;
    s.innerHTML = `<div class="sf front"><div class="page ${fc}${f < 0 ? ' blank' : ''}" style="left:${fo}px;width:${W}px;height:${H}px">${fH}</div><i></i></div>` +
      `<div class="sf back"><div class="page ${bc}${b < 0 ? ' blank' : ''}" style="left:${bo}px;width:${W}px;height:${H}px">${bH}</div><i></i></div>`;
    parent.appendChild(s);
    strips.push({ el: s, sh: s.querySelectorAll(':scope>.sf>i') });
    parent = s;
  }
  book.appendChild(leaf);

  const sgn = Math.sign(a1 - a0);
  let p = 0, v = 0, T = 0, dragging = false, raf = 0, last = 0, landed = false, endIt, settle;
  const draw = () => {
    const a = a0 + (a1 - a0) * p, arc = Math.sin(Math.PI * clamp(p));
    // arrastrando, el borde va adelante; suelta, el borde se queda atrás por el aire
    const bend = dragging ? sgn * arc * 34 : -sgn * (arc * 18 + clamp(v, -4, 4) * 9);
    const st = bend / (N - 1);
    strips.forEach((s, k) => {
      s.el.style.transform = `rotateY(${(k ? st : a).toFixed(2)}deg)`;
      const lit = Math.abs(Math.sin((a + st * k) * Math.PI / 180));
      s.sh[0].style.opacity = (0.04 + lit * 0.5).toFixed(3);
      s.sh[1].style.opacity = (0.04 + lit * 0.42).toFixed(3);
    });
    if (!spread) leaf.style.opacity = String(clamp(1 - (Math.abs(a) - 125) / 55));
  };
  const K = 110, D = 2 * Math.sqrt(K) * 0.72;
  const tick = now => {
    const dt = Math.min(0.033, last ? (now - last) / 1000 : 0.016); last = now;
    v += (K * (T - p) - D * v) * dt; p += v * dt;
    if (!dragging) {
      if (p > 1) { p = 1; v = -v * 0.22; if (!landed) { landed = true; sndLand(); } }
      if (p < 0) { p = 0; v = -v * 0.22; }
    }
    draw();
    if (!dragging && Math.abs(T - p) < 0.002 && Math.abs(v) < 0.03) { p = T; draw(); return settle(T === 1); }
    raf = requestAnimationFrame(tick);
  };
  const go = () => { if (!raf) { last = 0; raf = requestAnimationFrame(tick); } };
  settle = ok => { cancelAnimationFrame(raf); raf = 0; leaf.remove(); if (ok) view = nv; flip = null; render(); endIt(); };
  draw();
  flip = {
    dir, wait: new Promise(r => endIt = r),
    set(x) { dragging = true; T = clamp(x, 0, 0.94); go(); },
    release(ok) {
      dragging = false; T = ok ? 1 : 0;
      if (ok) { sndFlip(); v = Math.max(v, 0.8); }
      if (reduce) { p = T; settle(ok); } else go();
      return flip?.wait;
    },
    run() {
      const w8 = flip.wait;
      sndFlip(); dragging = false; T = 1; v = 1.6;
      if (reduce) { p = 1; settle(true); } else go();
      return w8;
    }
  };
  return flip;
}
const turn = dir => { const f = startFlip(dir); return f ? f.run() : Promise.resolve(); };
$('#prev').onclick = () => turn(-1);
$('#next').onclick = () => turn(1);

/* ---------- gestos: tocar, deslizar para pasar, arrastrar cartas ---------- */
let g = null, ghost = null, edge = 0, edgeTimer = 0, dragSrc = null; // dragSrc sobrevive a g al soltar
book.addEventListener('contextmenu', e => e.preventDefault());
book.addEventListener('pointerdown', e => {
  if (e.button > 0 || g || !onPage(e.target)) return;
  unhover();
  const cardEl = e.target.closest('.leaf') ? null : e.target.closest('.card');
  const pocket = e.target.closest('.leaf') ? null : e.target.closest('.pocket');
  g = { id: e.pointerId, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), cardEl,
        slot: pocket ? +pocket.dataset.slot : null, mouse: e.pointerType === 'mouse', mode: null };
  try { book.setPointerCapture(e.pointerId); } catch {}
  if (cardEl && !g.mouse && !flip) g.timer = setTimeout(() => { if (g && !g.mode) { navigator.vibrate?.(12); beginDrag(); } }, 300);
});
book.addEventListener('pointermove', e => {
  if (!g || e.pointerId !== g.id) return;
  g.x = e.clientX; g.y = e.clientY;
  const dx = g.x - g.x0, dy = g.y - g.y0;
  if (!g.mode) {
    if (g.mouse && g.cardEl && Math.hypot(dx, dy) > 6 && !flip) beginDrag();
    else if (Math.abs(dx) > 12 && Math.abs(dx) > Math.abs(dy)) beginSwipe(dx);
    else if (Math.abs(dy) > 14) { clearTimeout(g.timer); g.mode = 'none'; }
  }
  if (g.mode === 'card') moveDrag();
  else if (g.mode === 'swipe') g.flip.set((-dx * g.flip.dir) / (pR.offsetWidth * (spread ? 1.6 : 1.1)));
});
const endGesture = async (e, cancel) => {
  if (!g || e.pointerId !== g.id) return;
  const cur = g; g = null;
  clearTimeout(cur.timer);
  if (cur.mode === 'card') return dropDrag(cancel);
  if (cur.mode === 'swipe') {
    const dx = cur.x - cur.x0, dt = performance.now() - cur.t0;
    const p = (-dx * cur.flip.dir) / (pR.offsetWidth * (spread ? 1.6 : 1.1));
    return cur.flip.release(!cancel && (p > 0.3 || (p > 0.06 && dt < 260)));
  }
  if (cancel || cur.mode || Math.hypot(cur.x - cur.x0, cur.y - cur.y0) > 10 || cur.slot == null) return;
  if (state.cards[cur.slot]) openDetail(cur.slot); else openDrawer(cur.slot);
};
book.addEventListener('pointerup', e => endGesture(e, false));
book.addEventListener('pointercancel', e => endGesture(e, true));

function beginSwipe(dx) {
  clearTimeout(g.timer);
  const f = startFlip(dx < 0 ? 1 : -1);
  if (!f) { g.mode = 'none'; return; }
  g.mode = 'swipe'; g.flip = f;
}
function beginDrag() {
  const r = g.cardEl.getBoundingClientRect();
  g.mode = 'card'; g.src = dragSrc = g.slot; g.ox = g.x0 - r.left; g.oy = g.y0 - r.top;
  ghost = document.createElement('div');
  ghost.className = 'ghost-card';
  ghost.style.width = r.width + 'px'; ghost.style.height = r.height + 'px';
  ghost.innerHTML = `<img src="${esc(safeUrl(state.cards[g.src].img))}" alt="">`;
  document.body.appendChild(ghost);
  g.cardEl.classList.add('lifted');
  sndPick(); moveDrag();
}
const pocketAt = (x, y) => {
  const el = document.elementFromPoint(x, y)?.closest('.pocket');
  return el && !el.closest('.leaf') ? el : null;
};
function moveDrag() {
  ghost.style.left = (g.x - g.ox) + 'px'; ghost.style.top = (g.y - g.oy) + 'px';
  document.querySelectorAll('.pocket.over').forEach(p => p.classList.remove('over'));
  const p = pocketAt(g.x, g.y);
  if (p && +p.dataset.slot !== g.src) p.classList.add('over');
  // acercar la carta al borde del binder pasa la página
  const r = book.getBoundingClientRect(), zone = Math.max(28, r.width * 0.06);
  const e = g.x < r.left + zone ? -1 : g.x > r.right - zone ? 1 : 0;
  if (e !== edge) { edge = e; clearTimeout(edgeTimer); if (e) armEdge(); }
}
function armEdge() {
  edgeTimer = setTimeout(async () => {
    if (!g || g.mode !== 'card' || !edge) return;
    await turn(edge);
    if (g && g.mode === 'card') { moveDrag(); if (edge) armEdge(); }
  }, 650);
}
async function dropDrag(cancel) {
  clearTimeout(edgeTimer); edge = 0;
  if (flip) await flip.wait;
  const pt = ghost.getBoundingClientRect();
  const x = pt.left + pt.width / 2, y = pt.top + pt.height / 2;
  const target = cancel ? null : pocketAt(x, y);
  ghost.remove(); ghost = null;
  const src = dragSrc;
  if (target) {
    const t = +target.dataset.slot;
    if (t !== src) {
      const a = state.cards[src], b = state.cards[t];
      state.cards[t] = a;
      if (b) state.cards[src] = b; else delete state.cards[src];
      popSlot = t; save(); sndTuck();
    }
  }
  render();
}

/* ---------- girar el binder (arrastrando la tapa o el escritorio) ---------- */
const orb = { x: 0, y: 0, vx: 0, vy: 0 }, par = { x: 0, y: 0 }, parT = { x: 0, y: 0 };
let od = null, orbRaf = 0, homing = false;
const applyOrb = () => {
  book.style.setProperty('--orx', (orb.x + par.x).toFixed(2) + 'deg');
  book.style.setProperty('--ory', (orb.y + par.y).toFixed(2) + 'deg');
};
const limOrb = () => { orb.x = clamp(orb.x, -20, 26); orb.y = clamp(orb.y, -38, 38); };
function orbTick() {
  if (!od) {
    orb.x += orb.vx; orb.y += orb.vy; orb.vx *= 0.92; orb.vy *= 0.92;
    if (homing) { orb.x *= 0.86; orb.y *= 0.86; }
    limOrb();
  }
  par.x += (parT.x - par.x) * 0.07; par.y += (parT.y - par.y) * 0.07;
  applyOrb();
  const moving = od || Math.abs(orb.vx) + Math.abs(orb.vy) > 0.01 || Math.abs(parT.x - par.x) + Math.abs(parT.y - par.y) > 0.01 ||
    (homing && Math.abs(orb.x) + Math.abs(orb.y) > 0.05);
  if (!moving) homing = false;
  orbRaf = moving ? requestAnimationFrame(orbTick) : 0;
}
const kick = () => { if (!orbRaf) orbRaf = requestAnimationFrame(orbTick); };
const onPage = t => t.closest('.page') || t.closest('.leaf');
desk.addEventListener('pointerdown', e => {
  if (e.button > 0 || g || flip || onPage(e.target)) return;
  od = { id: e.pointerId, x: e.clientX, y: e.clientY };
  homing = false; orb.vx = orb.vy = 0;
  try { desk.setPointerCapture(e.pointerId); } catch {}
  kick();
});
desk.addEventListener('pointermove', e => {
  if (od && e.pointerId === od.id) {
    const dx = e.clientX - od.x, dy = e.clientY - od.y;
    od.x = e.clientX; od.y = e.clientY;
    orb.vy = dx * 0.28; orb.vx = -dy * 0.22;
    orb.y += orb.vy; orb.x += orb.vx; limOrb();
  }
});
const endOrb = e => { if (od && e.pointerId === od.id) { od = null; kick(); } };
desk.addEventListener('pointerup', endOrb);
desk.addEventListener('pointercancel', endOrb);
desk.addEventListener('dblclick', e => { if (!onPage(e.target)) { homing = true; orb.vx = orb.vy = 0; kick(); } });
// un leve balanceo siguiendo el mouse, para que el binder se sienta vivo; quieto mientras arrastrás
addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse' || reduce) return;
  if (g || flip || od) return;
  parT.y = (e.clientX / innerWidth - 0.5) * 4;
  parT.x = -(e.clientY / innerHeight - 0.5) * 3;
  kick();
});

/* ---------- la carta se levanta al pasar el mouse ---------- */
let hov = null;
const unhover = () => { if (hov) { hov.classList.remove('hov'); hov = null; } };
book.addEventListener('pointermove', e => {
  if (e.pointerType !== 'mouse') return;
  const c = g || flip ? null : e.target.closest('.card');
  if (c !== hov) { unhover(); if (c && !c.closest('.leaf')) { hov = c; c.classList.add('hov'); } }
  if (!hov) return;
  const r = hov.parentElement.getBoundingClientRect();
  const fx = clamp((e.clientX - r.left) / r.width), fy = clamp((e.clientY - r.top) / r.height);
  hov.style.setProperty('--ry', ((fx - 0.5) * 18).toFixed(1) + 'deg');
  hov.style.setProperty('--rx', (-(fy - 0.5) * 16).toFixed(1) + 'deg');
  hov.style.setProperty('--gx', (fx * 100).toFixed(0) + '%');
  hov.style.setProperty('--gy', (fy * 100).toFixed(0) + '%');
});
book.addEventListener('pointerleave', unhover);

/* ---------- Scryfall ---------- */
async function sf(path, init) {
  const r = await fetch(SF + path, Object.assign({ headers: { Accept: 'application/json' } }, init));
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('Scryfall ' + r.status);
  return r.json();
}
function toCard(s) {
  const face = s.image_uris ? s : (s.card_faces?.[0] || {});
  const text = s.oracle_text ?? (s.card_faces || []).map(f => f.oracle_text).filter(Boolean).join('\n—\n');
  return {
    id: s.id, name: s.name, set: s.set, setName: s.set_name, num: s.collector_number, rarity: s.rarity,
    year: (s.released_at || '').slice(0, 4), type: s.type_line ?? face.type_line ?? '', text: text || '',
    img: face.image_uris?.normal || '', large: face.image_uris?.large || face.image_uris?.normal || '',
    small: face.image_uris?.small || face.image_uris?.normal || '', uri: s.scryfall_uri || '',
    ckLink: s.purchase_uris?.cardkingdom || '', tcg: s.prices || {}, finishes: s.finishes || ['nonfoil']
  };
}
const pickFinish = (c, want) => {
  const hasN = c.finishes.includes('nonfoil'), hasF = c.finishes.includes('foil') || c.finishes.includes('etched');
  return want === 'f' ? (hasF ? 'f' : 'n') : (hasN ? 'n' : 'f');
};

/* ---------- precios de Card Kingdom ---------- */
const shards = new Map();
let meta = null;
const shard = k => {
  if (!shards.has(k)) shards.set(k, fetch(`prices/${k}.json`, { cache: 'no-cache' }).then(r => r.ok ? r.json() : {}).catch(() => ({})));
  return shards.get(k);
};
async function ckFor(c) {
  const rec = (await shard(c.id.slice(0, 2)))[c.id];
  const v = rec?.[c.finish];
  return v ? { p: v[0], q: v[1], u: v[2] } : null;
}
async function priceCard(c) {
  const v = await ckFor(c);
  c.p = v ? v.p : null; c.q = v ? v.q : null; c.u = v ? v.u : '';
}
async function loadMeta() {
  try { meta = await fetch('prices/meta.json', { cache: 'no-cache' }).then(r => r.ok ? r.json() : null); } catch { meta = null; }
  $('#priceDate').textContent = meta?.updated ? `Precios de Card Kingdom: ${meta.updated.slice(0, 16)}` : 'Precios de Card Kingdom: sin conexión';
}
async function syncPrices(manual) {
  const btn = $('#sync'); btn.classList.add('spin'); btn.disabled = true;
  if (manual) shards.clear();
  await loadMeta();
  await Promise.all(Object.values(state.cards).map(priceCard));
  save(); render();
  btn.classList.remove('spin'); btn.disabled = false;
  if (manual) toast(meta ? 'Precios al día con Card Kingdom' : 'Sin conexión: quedan los últimos precios');
}
$('#sync').onclick = () => syncPrices(true);

/* ---------- panel para agregar ---------- */
const drawer = $('#drawer'), q = $('#q'), sug = $('#suggest'), prints = $('#prints');
let printList = [], acTimer = 0, acSeq = 0;
function openDrawer(slot = null) {
  targetSlot = slot; render();
  drawer.hidden = false;
  $('#target').textContent = slot != null
    ? `Va a la página ${Math.floor(slot / 9) + 1}, bolsillo ${slot % 9 + 1}`
    : 'Va al primer bolsillo libre desde la página que estás viendo';
  setTimeout(() => q.focus(), 50);
}
function closeDrawer() { drawer.hidden = true; targetSlot = null; render(); }
$('#addBtn').onclick = () => openDrawer(null);
$('#closeDrawer').onclick = closeDrawer;
drawer.querySelectorAll('.seg button').forEach(b => b.onclick = () => {
  finish = b.dataset.finish;
  drawer.querySelectorAll('.seg button').forEach(x => x.classList.toggle('on', x === b));
});
q.addEventListener('input', () => {
  clearTimeout(acTimer);
  const v = q.value.trim();
  if (v.length < 2) { sug.innerHTML = ''; return; }
  acTimer = setTimeout(async () => {
    const my = ++acSeq;
    try {
      const r = await sf('/cards/autocomplete?q=' + encodeURIComponent(v));
      if (my !== acSeq) return;
      sug.innerHTML = (r?.data || []).slice(0, 8).map(n => `<li><button type="button" data-n="${esc(n)}">${esc(n)}</button></li>`).join('');
    } catch { sug.innerHTML = ''; }
  }, 220);
});
sug.onclick = e => { const b = e.target.closest('button'); if (b) { q.value = b.dataset.n; showPrints(b.dataset.n, true); } };
$('#searchForm').onsubmit = e => { e.preventDefault(); const v = q.value.trim(); if (v) showPrints(v, false); };
async function showPrints(name, exact) {
  sug.innerHTML = '';
  prints.innerHTML = '<p class="fine">Buscando en Scryfall…</p>';
  const query = exact ? `!"${name.replace(/"/g, '')}"` : name;
  try {
    const r = await sf(`/cards/search?unique=prints&order=released&dir=desc&q=${encodeURIComponent(query)}`);
    printList = (r?.data || []).slice(0, 60).map(toCard);
    if (!printList.length) { prints.innerHTML = '<p class="fine">No encontré esa carta. Probá con el nombre en inglés.</p>'; return; }
    prints.innerHTML = printList.map((c, i) => {
      const usd = c.tcg.usd ? ' · $' + c.tcg.usd : '';
      return `<button class="print" type="button" data-i="${i}"><img src="${esc(safeUrl(c.small))}" alt="${esc(c.name)}" loading="lazy">` +
        `<b>${esc(c.name)}</b>${esc(c.set.toUpperCase())} #${esc(c.num)} · ${esc(c.year)}${esc(usd)}</button>`;
    }).join('');
  } catch {
    prints.innerHTML = '<p class="fine">Scryfall no respondió. Revisá la conexión y probá de nuevo.</p>';
  }
}
prints.onclick = async e => {
  const b = e.target.closest('.print'); if (!b) return;
  const c = Object.assign({}, printList[+b.dataset.i]);
  c.finish = pickFinish(c, finish);
  const idx = targetSlot != null && !state.cards[targetSlot] ? targetSlot : firstEmpty(view * 9);
  targetSlot = null;
  $('#target').textContent = 'Va al primer bolsillo libre desde la página que estás viendo';
  state.cards[idx] = c;
  await priceCard(c);
  save();
  const pg = Math.floor(idx / 9);
  const visible = spread ? (pg === view || pg === view + 1) : pg === view;
  if (!visible) view = spread ? pg - (pg % 2) : pg;
  popSlot = idx; render(); sndTuck();
  toast(`${c.name} · página ${pg + 1}${c.p != null ? ' · ' + money(c.p) : ''}`);
};

/* ---------- ficha de la carta ---------- */
const modal = $('#modal');
function fillDetail() {
  const c = state.cards[detailSlot]; if (!c) return;
  $('#dImg').src = safeUrl(c.large || c.img); $('#dImg').alt = c.name;
  $('#dName').textContent = c.name;
  $('#dSet').textContent = `${c.setName} · ${c.set.toUpperCase()} #${c.num} · ${c.rarity || ''}`;
  $('#dType').textContent = c.type;
  $('#dText').textContent = c.text;
  $('#dCK').textContent = money(c.p);
  $('#dStock').textContent = c.p == null ? 'Card Kingdom no la tiene en esta versión'
    : c.q > 0 ? `${c.q} en stock` : 'Agotada ahora mismo';
  const t = c.finish === 'f' ? (c.tcg.usd_foil || c.tcg.usd_etched) : c.tcg.usd;
  $('#dTcg').textContent = t ? `TCGplayer (vía Scryfall): $${t}` : '';
  $('#dCKLink').href = c.u ? (meta?.base || 'https://www.cardkingdom.com/') + c.u : (safeUrl(c.ckLink) || 'https://www.cardkingdom.com/');
  $('#dSFLink').href = safeUrl(c.uri) || 'https://scryfall.com/';
  modal.querySelectorAll('#dFinish button').forEach(b => {
    b.classList.toggle('on', b.dataset.finish === c.finish);
    b.disabled = pickFinish(c, b.dataset.finish) !== b.dataset.finish;
  });
}
async function openDetail(slot) {
  detailSlot = slot; fillDetail(); modal.hidden = false; $('#closeModal').focus();
  const c = state.cards[slot];
  try {
    const s = await sf('/cards/' + encodeURIComponent(c.id));
    if (s && state.cards[slot] === c) {
      const f = toCard(s); Object.assign(c, f, { finish: pickFinish(f, c.finish) });
    }
  } catch {}
  await priceCard(c); save(); render();
  if (detailSlot === slot) fillDetail();
}
const closeDetail = () => { modal.hidden = true; detailSlot = null; };
$('#closeModal').onclick = closeDetail;
modal.onclick = e => { if (e.target === modal) closeDetail(); };
$('#dFinish').onclick = async e => {
  const b = e.target.closest('button'); const c = state.cards[detailSlot];
  if (!b || !c || b.disabled) return;
  c.finish = b.dataset.finish; await priceCard(c); save(); render(); fillDetail();
};
$('#dRemove').onclick = () => {
  const slot = detailSlot, c = state.cards[slot];
  delete state.cards[slot]; save(); closeDetail(); render();
  toast(`Quitaste ${c.name}`, 'Deshacer', () => { if (!state.cards[slot]) { state.cards[slot] = c; popSlot = slot; save(); render(); } });
};

/* ---------- menú ---------- */
const menu = $('#menu');
$('#menuBtn').onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; };
document.addEventListener('click', e => { if (!menu.hidden && !menu.contains(e.target) && e.target !== $('#menuBtn')) menu.hidden = true; });
$('#optPrices').checked = opts.prices; $('#optSound').checked = opts.sound;
$('#optPrices').onchange = e => { opts.prices = e.target.checked; saveOpts(); render(); };
$('#optSound').onchange = e => { opts.sound = e.target.checked; saveOpts(); };
$('#copyBackup').onclick = async () => {
  menu.hidden = true;
  try { await navigator.clipboard.writeText(JSON.stringify({ binder: 1, cards: state.cards })); toast('Respaldo copiado: pegalo en tu otro dispositivo'); }
  catch { toast('No pude copiar. Probá de nuevo.'); }
};
const paste = $('#paste');
$('#pasteBackup').onclick = () => { menu.hidden = true; paste.hidden = false; $('#pText').value = ''; $('#pText').focus(); };
$('#pCancel').onclick = () => paste.hidden = true;
$('#pOk').onclick = () => {
  try {
    const d = JSON.parse($('#pText').value);
    const cards = d && d.cards;
    if (!cards || typeof cards !== 'object') throw 0;
    const clean = {};
    for (const [k, c] of Object.entries(cards)) if (/^\d+$/.test(k) && c && typeof c.id === 'string' && typeof c.name === 'string') clean[k] = c;
    state.cards = clean; save(); paste.hidden = true; view = 0; render(); syncPrices(false);
    toast(`Binder cargado: ${Object.keys(clean).length} cartas`);
  } catch { toast('Ese texto no es un respaldo del binder'); }
};
let installEvt = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; $('#installBtn').hidden = false; });
$('#installBtn').onclick = async () => { menu.hidden = true; if (installEvt) { installEvt.prompt(); installEvt = null; $('#installBtn').hidden = true; } };

/* ---------- aviso ---------- */
let toastTimer = 0;
function toast(msg, label, fn) {
  const t = $('#toast');
  t.innerHTML = '';
  t.append(document.createTextNode(msg));
  if (label) {
    const b = document.createElement('button');
    b.type = 'button'; b.textContent = label;
    b.style.cssText = 'margin-left:12px;border:0;background:#f2b544;color:#3a2410;font-weight:900;border-radius:99px;min-height:32px;padding:0 12px';
    b.onclick = () => { fn(); t.classList.remove('on'); };
    t.append(b); t.style.pointerEvents = 'auto';
  } else t.style.pointerEvents = 'none';
  t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), label ? 5000 : 2600);
}

/* ---------- teclado y tamaño ---------- */
addEventListener('keydown', e => {
  if (e.key === 'Escape') { if (!paste.hidden) paste.hidden = true; else if (!modal.hidden) closeDetail(); else if (!drawer.hidden) closeDrawer(); else menu.hidden = true; return; }
  if (!modal.hidden || !drawer.hidden || !paste.hidden || /INPUT|TEXTAREA/.test(document.activeElement?.tagName)) return;
  if (e.key === 'ArrowRight') turn(1);
  if (e.key === 'ArrowLeft') turn(-1);
});
const ro = new ResizeObserver(() => { if (!flip && !g) render(); });
ro.observe(desk);

/* ---------- arranque ---------- */
async function seed() {
  // primera vez: unas cartas de ejemplo para que el binder no arranque vacío
  const names = ['Llanowar Elves', 'Birds of Paradise', 'Sol Ring', 'Counterspell', 'Lightning Bolt', 'Swords to Plowshares',
    'Brainstorm', 'Dark Ritual', 'Serra Angel', 'Shivan Dragon', 'Giant Growth', 'Cultivate'];
  try {
    const r = await sf('/cards/collection', { method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifiers: names.map(name => ({ name })) }) });
    (r?.data || []).forEach((s, i) => { const c = toCard(s); c.finish = pickFinish(c, 'n'); state.cards[i] = c; });
    save(); toast('Te dejé unas cartas de ejemplo. Tocá una para ver su precio.');
  } catch {}
}
(async () => {
  render();
  if (state.fresh) { delete state.fresh; await seed(); render(); }
  syncPrices(false);
})();
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
}
