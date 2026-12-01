// ============ KID SCHEDULE BUILDER ============
// Kids drag blocks into a Mon–Fri week, send it, and a parent approves it.
// An approved week becomes that kid's schedule everywhere (Today, Week, Family Board).
//
// Storage: rows in homeschool_rules (no new tables needed)
//   type 'sched_item'  label = block name, config = { icon, minutes, points, kid_ids[], resource, color, sort }
//   type 'sched_week'  config = { kid_id, start, days{0..4:[itemId]}, status, note, submitted_at, approved{start,days} }
// The Brain planner ignores every type starting with 'sched_'.

const SB = { items: [], weeks: {}, selDay: 0, saveTimer: null, drag: null, open: {}, bound: false };
const SB_DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const SB_DAYS_LONG = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'];
const SB_COLORS = ['#3b82f6', '#10b981', '#8b5cf6', '#f97316', '#06b6d4', '#ec4899', '#eab308', '#ef4444'];
const SB_DEFAULT_START = '09:15';   // same start as the regular daily schedule
const SB_RESOURCES = { computer: '🖥️ computer', basket: '🏀 basket' };

// ---------- data ----------
function sbNormWeek(cfg, kidId) {
  cfg = cfg || {};
  cfg.kid_id = cfg.kid_id || kidId;
  cfg.start = cfg.start || SB_DEFAULT_START;
  cfg.status = cfg.status || 'draft';
  cfg.note = cfg.note || '';
  cfg.days = cfg.days || {};
  for (let d = 0; d < 5; d++) { if (!Array.isArray(cfg.days[d])) cfg.days[d] = []; }
  if (cfg.approved) {
    cfg.approved.start = cfg.approved.start || cfg.start;
    cfg.approved.days = cfg.approved.days || {};
    for (let d = 0; d < 5; d++) { if (!Array.isArray(cfg.approved.days[d])) cfg.approved.days[d] = []; }
  }
  return cfg;
}
async function loadSched() {
  try {
    const { data, error } = await supa.from('homeschool_rules').select('*').like('type', 'sched_%').order('created_at');
    if (error) throw error;
    const items = [], weeks = {};
    (data || []).forEach(function (r) {
      r.config = r.config || {};
      if (r.type === 'sched_item') items.push(r);
      else if (r.type === 'sched_week' && r.config.kid_id) { r.config = sbNormWeek(r.config, r.config.kid_id); weeks[r.config.kid_id] = r; }
    });
    items.sort(function (a, b) { return (a.config.sort || 0) - (b.config.sort || 0); });
    SB.items = items; SB.weeks = weeks;
    return true;
  } catch (e) {
    console.error('loadSched failed', e);
    return false;
  }
}
function sbClone(o) { return JSON.parse(JSON.stringify(o)); }
function sbItem(id) { return SB.items.find(function (i) { return i.id === id; }); }
function sbItemColor(it) { return it.config.color || SB_COLORS[Math.max(0, SB.items.indexOf(it)) % SB_COLORS.length]; }
function sbItemsForKid(kidId) {
  return SB.items.filter(function (i) {
    const ids = i.config.kid_ids || [];
    return !ids.length || ids.indexOf(kidId) >= 0;
  });
}
function sbWeek(kidId) {
  if (!SB.weeks[kidId]) SB.weeks[kidId] = { id: null, type: 'sched_week', config: sbNormWeek({}, kidId) };
  return SB.weeks[kidId];
}
// Keep only block ids that still exist and belong to this kid (no repeats).
function sbClean(kidId, ids) {
  const ok = {}, out = [];
  sbItemsForKid(kidId).forEach(function (i) { ok[i.id] = true; });
  (ids || []).forEach(function (id) { if (ok[id] && out.indexOf(id) < 0) out.push(id); });
  return out;
}
function sbTimeline(start, ids) {
  let t = timeToMin(start || SB_DEFAULT_START);
  return ids.map(function (id) {
    const it = sbItem(id), m = parseInt(it.config.minutes, 10) || 0;
    const b = { item: it, start: t, end: t + m };
    t += m;
    return b;
  });
}
function sbFmt(min) {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return (((h + 11) % 12) + 1) + ':' + pad(m);
}
// Shared computer / basket: which of this kid's blocks overlap a sibling's on day d?
function sbClashes(kidId, d, plan) {
  const out = {};
  const mine = sbTimeline(plan.start, sbClean(kidId, plan.days[d])).filter(function (b) { return b.item.config.resource; });
  if (!mine.length) return out;
  state.kids.forEach(function (k) {
    if (k.id === kidId || !SB.weeks[k.id]) return;
    const c = SB.weeks[k.id].config;
    const p = c.status === 'submitted' ? c : c.approved;
    if (!p) return;
    sbTimeline(p.start, sbClean(k.id, (p.days || {})[d])).forEach(function (o) {
      if (!o.item.config.resource) return;
      mine.forEach(function (m) {
        if (m.item.config.resource === o.item.config.resource && m.start < o.end && o.start < m.end) {
          out[m.item.id] = k.name + ' has the ' + (SB_RESOURCES[m.item.config.resource] || m.item.config.resource);
        }
      });
    });
  });
  return out;
}

// Used by tasksForDay() in app.js: the approved week wins for that kid.
function kidPlanForDay(kidId, dayKey) {
  const w = SB.weeks[kidId];
  if (!w || !w.config.approved) return null;
  const p = dayKey.split('-');
  const d = (new Date(+p[0], +p[1] - 1, +p[2]).getDay() + 6) % 7;
  if (d > 4) return null;
  const ids = sbClean(kidId, w.config.approved.days[d]);
  if (!ids.length) return null;
  return sbTimeline(w.config.approved.start, ids).map(function (b) {
    const c = b.item.config;
    return { id: b.item.id, title: b.item.label, icon: c.icon || '📌', start_time: minToTime(b.start),
      duration_min: parseInt(c.minutes, 10) || 0, target: null, points: parseInt(c.points, 10) || 0,
      category: null, source: 'planned', resource: c.resource ? (SB_RESOURCES[c.resource] || c.resource) : null };
  });
}

// Read the latest row, change only the fields `fn` touches, write it back.
// (Kid and parent may be on different devices, so never overwrite the whole row blindly.)
async function sbPatchWeek(kidId, fn) {
  const local = sbWeek(kidId);
  try {
    let q = supa.from('homeschool_rules').select('*').eq('type', 'sched_week');
    q = local.id ? q.eq('id', local.id) : q.eq('config->>kid_id', kidId);
    const got = await q.limit(1);
    if (got.error) throw got.error;
    const fresh = got.data && got.data[0];
    const cfg = sbNormWeek(fresh ? fresh.config : sbClone(local.config), kidId);
    fn(cfg);
    let res;
    if (fresh) res = await supa.from('homeschool_rules').update({ config: cfg }).eq('id', fresh.id).select();
    else {
      const kid = kidById(kidId);
      res = await supa.from('homeschool_rules')
        .insert({ label: 'Schedule: ' + (kid ? kid.name : kidId), type: 'sched_week', config: cfg, active: false }).select();
    }
    if (res.error) throw res.error;
    const row = res.data[0];
    row.config = sbNormWeek(row.config, kidId);
    const cur = SB.weeks[kidId];
    if (SB.saveTimer && cur) { row.config.days = cur.config.days; row.config.status = cur.config.status; } // newer edits are queued
    SB.weeks[kidId] = row;
    return true;
  } catch (e) {
    console.error('sbPatchWeek failed', e);
    toast('Could not save: ' + (e.message || e), 'error');
    return false;
  }
}

// ---------- KID: builder ----------
function sbKidTab(tab) {
  document.querySelectorAll('#kidTabs button').forEach(function (b) { b.classList.toggle('active', b.dataset.ktab === tab); });
  document.getElementById('kidTabDay').classList.toggle('hidden', tab !== 'day');
  document.getElementById('kidTabSched').classList.toggle('hidden', tab !== 'sched');
  if (tab !== 'sched') return;
  const dow = (new Date().getDay() + 6) % 7;
  SB.selDay = dow > 4 ? 0 : dow;
  sbBindKid();
  renderKidSched();
  const kidId = state.currentKidId;
  loadSched().then(function (ok) {   // pick up approvals made on another device
    if (ok && !SB.saveTimer && !SB.drag && state.currentKidId === kidId) renderKidSched();
  });
}
function sbSaveNote(txt) { const el = document.getElementById('sbSaveNote'); if (el) el.textContent = txt; }

function sbChipHtml(it, opts) {
  opts = opts || {};
  const c = it.config;
  let h = '<div class="sb-chip' + (opts.cls ? ' ' + opts.cls : '') + '" data-item="' + it.id + '"' +
    (opts.day != null ? ' data-day="' + opts.day + '"' : '') + ' style="--c:' + sbItemColor(it) + '">' +
    '<div class="sb-chip-top"><span class="sb-ico">' + escapeHtml(c.icon || '📌') + '</span>' +
    '<span class="sb-name">' + escapeHtml(it.label) + '</span>';
  if (opts.removable) h += '<button class="sb-x" data-act="rm" data-day="' + opts.day + '" data-item="' + it.id + '" aria-label="Remove">✕</button>';
  else if (opts.tray) h += '<span class="sb-min">' + (opts.placed ? '✓ ' : '') + (parseInt(c.minutes, 10) || 0) + ' min</span>';
  h += '</div>';
  if (opts.meta) h += '<div class="sb-chip-meta">' + opts.meta + '</div>';
  if (opts.warn) h += '<div class="sb-warn">⚠ ' + escapeHtml(opts.warn) + '</div>';
  return h + '</div>';
}
function sbDayHtml(kidId, d, plan, total, editable) {
  const ids = sbClean(kidId, plan.days[d]);
  const tl = sbTimeline(plan.start, ids);
  const clashes = sbClashes(kidId, d, plan);
  const full = total > 0 && ids.length === total;
  let h = '<div class="sb-day' + (editable && d === SB.selDay ? ' sel' : '') + (full ? ' full' : '') + '" data-day="' + d + '">' +
    '<' + (editable ? 'button data-act="sel" data-day="' + d + '"' : 'div') + ' class="sb-day-head"><span>' + SB_DAYS_LONG[d] + '</span>' +
    '<span class="sb-count">' + (full ? '✓' : ids.length + '/' + total) + '</span></' + (editable ? 'button' : 'div') + '><div class="sb-blocks">';
  tl.forEach(function (b) {
    h += sbChipHtml(b.item, { day: d, removable: editable, cls: editable ? '' : 'sb-ro',
      meta: sbFmt(b.start) + ' · ' + (b.end - b.start) + ' min', warn: clashes[b.item.id] });
  });
  if (!tl.length) h += '<div class="sb-hint">' + (editable ? 'Drop blocks here' : 'Empty') + '</div>';
  h += '</div><div class="sb-day-foot">' + (tl.length ? sbFmt(tl[0].start) + ' – ' + sbFmt(tl[tl.length - 1].end) : 'Starts ' + sbFmt(timeToMin(plan.start))) + '</div></div>';
  return h;
}
function sbSameDays(a, b) {
  for (let d = 0; d < 5; d++) { if ((a[d] || []).join() !== (b[d] || []).join()) return false; }
  return true;
}
function sbMissingDays(kidId, plan) {
  const total = sbItemsForKid(kidId).length, out = [];
  for (let d = 0; d < 5; d++) { if (sbClean(kidId, plan.days[d]).length < total) out.push(d); }
  return out;
}
function sbKidBanner(kidId, c) {
  const missing = sbMissingDays(kidId, c);
  if (c.status === 'submitted') return { cls: 'wait', icon: '⏳', title: 'Sent! Waiting for approval', sub: 'You can still change it — then send it again.' };
  if (c.status === 'approved' && missing.length) return { cls: 'draft', icon: '🆕', title: 'A block changed', sub: 'Fix ' + missing.map(function (d) { return SB_DAYS[d]; }).join(', ') + ' and send it again.' };
  if (c.status === 'approved') return { cls: 'ok', icon: '✅', title: 'Approved! This is your schedule', sub: 'Want to change it? Move things around and send it again.' };
  if (c.status === 'returned' || c.note) return { cls: 'back', icon: '↩️', title: 'Sent back to fix', sub: c.note ? '“' + c.note + '”' : 'Make changes and send it again.' };
  if (c.approved) return { cls: 'draft', icon: '✏️', title: 'You are making changes', sub: 'Your approved schedule stays on until the new one is approved.' };
  return { cls: 'draft', icon: '🛠️', title: 'Build your week', sub: 'Put every block in every day, then send it for approval.' };
}
function renderKidSched() {
  const el = document.getElementById('kidSched');
  const kidId = state.currentKidId;
  if (!el || !kidById(kidId)) return;
  const items = sbItemsForKid(kidId);
  if (!items.length) {
    el.innerHTML = '<div class="card"><div class="empty">No blocks yet. A parent adds them in Parent / Coach → Kid schedules.</div></div>';
    return;
  }
  const c = sbWeek(kidId).config;
  const bn = sbKidBanner(kidId, c);
  const sel = sbClean(kidId, c.days[SB.selDay]);
  let h = '<div class="sb-banner ' + bn.cls + '"><div class="sb-banner-ico">' + bn.icon + '</div><div><div class="sb-banner-title">' +
    escapeHtml(bn.title) + '</div><div class="sb-banner-sub">' + escapeHtml(bn.sub) + '</div></div></div>';

  h += '<div class="card"><h3>My blocks <span class="h3-right sb-savenote" id="sbSaveNote"></span></h3>' +
    '<div class="sb-tray" id="sbTray">';
  items.forEach(function (it) {
    const placed = sel.indexOf(it.id) >= 0;
    h += sbChipHtml(it, { tray: true, placed: placed, cls: 'in-tray' + (placed ? ' placed' : '') });
  });
  h += '</div><div class="sb-tip">Tap a block to add it to ' + SB_DAYS_LONG[SB.selDay] + ', or drag it into any day. Drag up and down to change the order.</div></div>';

  h += '<div class="sb-pills">';
  for (let d = 0; d < 5; d++) {
    const n = sbClean(kidId, c.days[d]).length;
    h += '<button data-act="sel" data-day="' + d + '" class="' + (d === SB.selDay ? 'active' : '') + (n === items.length ? ' full' : '') + '">' +
      SB_DAYS[d] + '<span>' + (n === items.length ? '✓' : n + '/' + items.length) + '</span></button>';
  }
  h += '</div><div class="sb-grid" id="sbGrid">';
  for (let d = 0; d < 5; d++) h += sbDayHtml(kidId, d, c, items.length, true);
  h += '</div>';

  h += '<div class="sb-actions">' +
    '<button class="btn-secondary" data-act="same">📋 Make every day like ' + SB_DAYS_LONG[SB.selDay] + '</button>' +
    '<button class="btn-secondary" data-act="clearday">Clear ' + SB_DAYS_LONG[SB.selDay] + '</button>' +
    '<button class="btn-secondary" data-act="clearall">Start over</button>' +
    '<button class="btn-primary sb-send" data-act="submit"' + (c.status === 'submitted' || (c.status === 'approved' && !sbMissingDays(kidId, c).length) ? ' disabled' : '') + '>' +
      (c.status === 'submitted' ? '⏳ Sent' : c.status === 'approved' && !sbMissingDays(kidId, c).length ? '✅ Approved' : '🚀 Send for approval') + '</button>' +
    '</div><div class="sb-err" id="sbErr"></div>';
  el.innerHTML = h;
}

// Apply a change to the kid's draft, redraw, and autosave.
function sbEdit(fn) {
  const kidId = state.currentKidId, c = sbWeek(kidId).config;
  fn(c);
  if (c.status !== 'draft') c.status = 'draft';
  renderKidSched();
  sbQueueSave(kidId);
}
function sbQueueSave(kidId) {
  clearTimeout(SB.saveTimer);
  sbSaveNote('Saving…');
  SB.saveTimer = setTimeout(function () { sbPushKid(kidId); }, 500);
}
async function sbPushKid(kidId) {
  clearTimeout(SB.saveTimer); SB.saveTimer = null;
  const c = sbWeek(kidId).config;
  const days = sbClone(c.days), status = c.status, at = c.submitted_at || null;
  const ok = await sbPatchWeek(kidId, function (cfg) {
    cfg.days = days; cfg.status = status;
    if (status === 'submitted') { cfg.submitted_at = at; cfg.note = ''; }
  });
  if (!SB.saveTimer) sbSaveNote(ok ? 'Saved ✓' : 'Not saved');
  return ok;
}
async function sbSubmit() {
  const kidId = state.currentKidId, c = sbWeek(kidId).config;
  const missing = sbMissingDays(kidId, c);
  if (missing.length) {
    SB.selDay = missing[0];             // jump to the first day that needs work
    renderKidSched();
    document.getElementById('sbErr').textContent = missing.map(function (d) { return SB_DAYS_LONG[d]; }).join(', ') +
      (missing.length > 1 ? ' still need' : ' still needs') + ' blocks. Every day needs all ' + sbItemsForKid(kidId).length + '.';
    return;
  }
  const prev = c.status;
  c.status = 'submitted'; c.submitted_at = new Date().toISOString();
  renderKidSched();
  const ok = await sbPushKid(kidId);
  if (ok) { sbConfetti(); toast('Sent! A parent will check it.', 'success'); }
  else { sbWeek(kidId).config.status = prev; }
  renderKidSched();
}
function sbConfetti() {
  const box = document.createElement('div');
  box.className = 'sb-confetti';
  for (let i = 0; i < 28; i++) {
    const s = document.createElement('span');
    s.style.left = (Math.random() * 100) + '%';
    s.style.background = SB_COLORS[i % SB_COLORS.length];
    s.style.animationDelay = (Math.random() * 0.35) + 's';
    s.style.transform = 'rotate(' + Math.round(Math.random() * 360) + 'deg)';
    box.appendChild(s);
  }
  document.body.appendChild(box);
  setTimeout(function () { box.remove(); }, 2200);
}

function sbBindKid() {
  if (SB.bound) return;
  SB.bound = true;
  const root = document.getElementById('kidSched');
  root.addEventListener('click', function (e) {
    const b = e.target.closest('[data-act]');
    if (!b || b.disabled) return;
    const a = b.dataset.act, kidId = state.currentKidId;
    if (a === 'sel') { SB.selDay = +b.dataset.day; renderKidSched(); }
    else if (a === 'rm') sbEdit(function (c) { const d = +b.dataset.day; c.days[d] = sbClean(kidId, c.days[d]).filter(function (x) { return x !== b.dataset.item; }); });
    else if (a === 'same') sbEdit(function (c) { const src = sbClean(kidId, c.days[SB.selDay]); for (let d = 0; d < 5; d++) c.days[d] = src.slice(); });
    else if (a === 'clearday') sbEdit(function (c) { c.days[SB.selDay] = []; });
    else if (a === 'clearall') { if (confirm('Clear all five days and start over?')) sbEdit(function (c) { for (let d = 0; d < 5; d++) c.days[d] = []; }); }
    else if (a === 'submit') sbSubmit();
  });

  // Drag and drop with pointer events (works with mouse, touch and pen).
  root.addEventListener('pointerdown', function (e) {
    if (e.button > 0 || e.target.closest('button')) return;
    const chip = e.target.closest('.sb-chip');
    if (!chip) return;
    SB.drag = { chip: chip, itemId: chip.dataset.item, fromDay: chip.hasAttribute('data-day') ? +chip.dataset.day : null,
      x0: e.clientX, y0: e.clientY, pid: e.pointerId, moved: false, ghost: null, target: null };
  });
  document.addEventListener('pointermove', sbDragMove, { passive: false });
  document.addEventListener('pointerup', sbDragEnd);
  document.addEventListener('pointercancel', function () { sbDragCleanup(); renderKidSched(); });
}
function sbDragMarkers() {
  document.querySelectorAll('.sb-day.over').forEach(function (x) { x.classList.remove('over'); });
  document.querySelectorAll('.sb-ins').forEach(function (x) { x.remove(); });
  const tray = document.getElementById('sbTray'); if (tray) tray.classList.remove('over');
}
function sbDragMove(e) {
  const g = SB.drag;
  if (!g || e.pointerId !== g.pid) return;
  if (!g.moved) {
    if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 8) return;
    g.moved = true;
    const r = g.chip.getBoundingClientRect();
    g.ox = g.x0 - r.left; g.oy = g.y0 - r.top;
    g.ghost = g.chip.cloneNode(true);
    g.ghost.classList.add('sb-ghost');
    g.ghost.style.width = r.width + 'px';
    document.body.appendChild(g.ghost);
    g.chip.classList.add('sb-lifting');
  }
  e.preventDefault();
  g.ghost.style.left = (e.clientX - g.ox) + 'px';
  g.ghost.style.top = (e.clientY - g.oy) + 'px';
  if (e.clientY > window.innerHeight - 56) window.scrollBy(0, 14);
  else if (e.clientY < 56) window.scrollBy(0, -14);

  sbDragMarkers();
  g.target = null;
  const under = document.elementFromPoint(e.clientX, e.clientY);
  if (!under) return;
  const day = under.closest('#sbGrid .sb-day');
  if (day) {
    day.classList.add('over');
    const blocks = day.querySelector('.sb-blocks');
    const chips = Array.prototype.filter.call(blocks.querySelectorAll('.sb-chip'), function (c) { return c.dataset.item !== g.itemId; });
    let before = null;
    for (let i = 0; i < chips.length; i++) {
      const cr = chips[i].getBoundingClientRect();
      if (e.clientY < cr.top + cr.height / 2) { before = chips[i]; break; }
    }
    const ins = document.createElement('div'); ins.className = 'sb-ins';
    blocks.insertBefore(ins, before);
    g.target = { day: +day.dataset.day, before: before ? before.dataset.item : null };
  } else if (under.closest('#sbTray') && g.fromDay !== null) {
    document.getElementById('sbTray').classList.add('over');
    g.target = { tray: true };
  }
}
function sbDragCleanup() {
  const g = SB.drag;
  if (g && g.ghost) g.ghost.remove();
  if (g && g.chip) g.chip.classList.remove('sb-lifting');
  sbDragMarkers();
  SB.drag = null;
}
function sbDragEnd(e) {
  const g = SB.drag;
  if (!g || e.pointerId !== g.pid) return;
  const kidId = state.currentKidId;
  sbDragCleanup();
  if (!g.moved) {                       // a tap: add a tray block to the selected day
    if (g.fromDay !== null) return;
    if (sbClean(kidId, sbWeek(kidId).config.days[SB.selDay]).indexOf(g.itemId) >= 0) {
      toast('Already in ' + SB_DAYS_LONG[SB.selDay]);
      return;
    }
    sbEdit(function (c) { c.days[SB.selDay] = sbClean(kidId, c.days[SB.selDay]).concat([g.itemId]); });
    return;
  }
  const t = g.target;
  if (!t) { renderKidSched(); return; }
  if (t.tray) {                         // dragged back to the tray: take it out of that day
    sbEdit(function (c) { c.days[g.fromDay] = sbClean(kidId, c.days[g.fromDay]).filter(function (x) { return x !== g.itemId; }); });
    return;
  }
  SB.selDay = t.day;
  sbEdit(function (c) {                 // drop into a day (a block from another day is copied)
    const list = sbClean(kidId, c.days[t.day]).filter(function (x) { return x !== g.itemId; });
    const at = t.before ? list.indexOf(t.before) : -1;
    if (at < 0) list.push(g.itemId); else list.splice(at, 0, g.itemId);
    c.days[t.day] = list;
  });
}

// ---------- PARENT: blocks + approvals ----------
function sbPendingCount() {
  return state.kids.filter(function (k) { return SB.weeks[k.id] && SB.weeks[k.id].config.status === 'submitted'; }).length;
}
function sbUpdateBadge() {
  const b = document.querySelector('#adminScreen .tabs button[data-tab="kidsched"]');
  if (!b) return;
  const n = sbPendingCount();
  b.innerHTML = 'Kid schedules' + (n ? ' <span class="sb-badge">' + n + '</span>' : '');
}
async function openKidSched() {
  renderAdminSched();
  if (await loadSched()) { renderAdminSched(); renderAdminToday(); renderAdminWeek(); renderOverview(); }
}
function sbPreviewHtml(kidId, plan) {
  const total = sbItemsForKid(kidId).length;
  let h = '<div class="sb-grid ro">';
  for (let d = 0; d < 5; d++) h += sbDayHtml(kidId, d, plan, total, false);
  return h + '</div>';
}
function renderAdminSched() {
  const el = document.getElementById('adminSched');
  if (!el) return;
  sbUpdateBadge();
  let h = '<div class="card"><h3>Kids’ schedules <button class="btn-edit" data-act="refresh">↻ Refresh</button></h3>';
  state.kids.forEach(function (k) {
    const c = sbWeek(k.id).config;
    const total = sbItemsForKid(k.id).length;
    const done = 5 - sbMissingDays(k.id, c).length;
    let pill, body = '';
    if (c.status === 'submitted') {
      pill = '<span class="pill ontrack">Waiting for you</span>';
      body = sbPreviewHtml(k.id, c) +
        '<div class="sb-approve"><input data-f="note" placeholder="Note if sending back (optional)" />' +
        '<button class="btn-primary" data-act="approve">✓ Approve</button>' +
        '<button class="btn-secondary" data-act="sendback">↩ Send back</button></div>';
    } else {
      if (c.status === 'approved') pill = '<span class="pill ahead">Approved · live</span>';
      else if (c.status === 'returned') pill = '<span class="pill behind">Sent back</span>';
      else if (c.approved) pill = '<span class="pill ahead">Approved · live</span> <span class="pill sb-muted">editing a new one</span>';
      else pill = '<span class="pill sb-muted">' + (total ? 'Building · ' + done + '/5 days' : 'No blocks yet') + '</span>';
      if (c.approved) {
        body = '<div class="sb-approve"><button class="btn-edit" data-act="toggle">' + (SB.open[k.id] ? 'Hide' : 'Show') + ' approved week</button>' +
          '<button class="btn-edit" data-act="stop">Stop using it</button></div>' +
          (SB.open[k.id] ? sbPreviewHtml(k.id, c.approved) : '');
      }
    }
    h += '<div class="sb-kidcard" data-kid="' + k.id + '"><div class="sb-kidcard-head">' +
      '<b style="color:' + (k.color || '#3b82f6') + '">' + escapeHtml(k.name) + '</b>' + pill +
      '<label class="sb-start">Starts <input type="time" data-f="start" value="' + escapeHtml(c.start) + '" /></label></div>' + body + '</div>';
  });
  h += '</div>';

  h += '<div class="card"><h3>Blocks the kids schedule</h3>' +
    '<p class="empty" style="text-align:left;padding:0 0 10px;">You set the blocks and how long each one takes. Kids only choose the order. Changes apply right away.</p>';
  if (!SB.items.length) {
    h += '<div class="empty">No blocks yet.</div>' +
      (state.tasks.length ? '<button class="btn-secondary" style="width:100%;margin-bottom:12px;" data-act="seed">Start with the ' + state.tasks.length + ' blocks from the daily schedule</button>' : '');
  }
  SB.items.forEach(function (it) {
    const c = it.config, ids = c.kid_ids || [];
    h += '<div class="sb-item-row" data-item="' + it.id + '">' +
      '<button class="sb-dot" data-act="color" title="Change color" style="background:' + sbItemColor(it) + '"></button>' +
      '<input class="sb-f-icon" data-f="icon" value="' + escapeHtml(c.icon || '📌') + '" aria-label="Icon" />' +
      '<input class="sb-f-name" data-f="name" value="' + escapeHtml(it.label) + '" aria-label="Name" />' +
      '<label class="sb-f-num"><input type="number" data-f="minutes" min="5" step="5" value="' + (parseInt(c.minutes, 10) || 0) + '" /><span>min</span></label>' +
      '<label class="sb-f-num"><input type="number" data-f="points" min="0" value="' + (parseInt(c.points, 10) || 0) + '" /><span>pts</span></label>' +
      '<select class="sb-f-res" data-f="resource" aria-label="Shared equipment">' +
        '<option value="">Not shared</option>' +
        '<option value="computer"' + (c.resource === 'computer' ? ' selected' : '') + '>🖥️ Computer</option>' +
        '<option value="basket"' + (c.resource === 'basket' ? ' selected' : '') + '>🏀 Basket</option></select>' +
      '<div class="sb-who">' + state.kids.map(function (k) {
        const on = !ids.length || ids.indexOf(k.id) >= 0;
        return '<button data-act="who" data-kid="' + k.id + '" class="' + (on ? 'on' : '') + '"' + (on ? ' style="background:' + (k.color || '#3b82f6') + '"' : '') + '>' + escapeHtml(k.name) + '</button>';
      }).join('') + '</div>' +
      '<button class="btn-danger" data-act="delitem" aria-label="Delete block">✕</button></div>';
  });
  h += '<div class="sb-add"><input class="sb-f-icon" id="sbNewIcon" value="📌" aria-label="Icon" />' +
    '<input class="sb-f-name" id="sbNewName" placeholder="New block, e.g. Piano practice" />' +
    '<label class="sb-f-num"><input type="number" id="sbNewMin" min="5" step="5" value="30" /><span>min</span></label>' +
    '<button class="btn-primary" data-act="additem">+ Add block</button></div></div>';
  el.innerHTML = h;

  if (!el._bound) {
    el._bound = true;
    el.addEventListener('click', sbAdminClick);
    el.addEventListener('change', sbAdminChange);
  }
}
function sbAfterAdminChange() {
  renderAdminSched(); renderAdminToday(); renderAdminWeek(); renderOverview();
}
async function sbAdminClick(e) {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  const a = b.dataset.act;
  const kc = b.closest('.sb-kidcard'), kidId = kc ? kc.dataset.kid : null;
  const ir = b.closest('.sb-item-row'), it = ir ? sbItem(ir.dataset.item) : null;

  if (a === 'refresh') { if (await loadSched()) { sbAfterAdminChange(); toast('Up to date', 'success'); } }
  else if (a === 'toggle') { SB.open[kidId] = !SB.open[kidId]; renderAdminSched(); }
  else if (a === 'approve' || a === 'sendback') {
    const note = (kc.querySelector('[data-f="note"]').value || '').trim();
    await loadSched();
    if (sbWeek(kidId).config.status !== 'submitted') { toast('That schedule changed — take another look.', 'error'); sbAfterAdminChange(); return; }
    const ok = await sbPatchWeek(kidId, function (cfg) {
      if (a === 'approve') { cfg.approved = { start: cfg.start, days: sbClone(cfg.days) }; cfg.status = 'approved'; cfg.note = ''; }
      else { cfg.status = 'returned'; cfg.note = note; }
    });
    if (ok) toast(a === 'approve' ? 'Approved — it is live now' : 'Sent back', 'success');
    sbAfterAdminChange();
  }
  else if (a === 'stop') {
    if (!confirm('Stop using this approved schedule? The regular schedule comes back until a new one is approved.')) return;
    await sbPatchWeek(kidId, function (cfg) { cfg.approved = null; if (cfg.status === 'approved') cfg.status = 'draft'; });
    sbAfterAdminChange();
  }
  else if (a === 'seed') { await sbSeedFromTasks(); }
  else if (a === 'additem') {
    const name = document.getElementById('sbNewName').value.trim();
    const mins = parseInt(document.getElementById('sbNewMin').value, 10);
    if (!name || !(mins > 0)) { toast('Enter a name and minutes', 'error'); return; }
    const row = { label: name, type: 'sched_item', active: false, config: {
      icon: document.getElementById('sbNewIcon').value.trim() || '📌', minutes: mins, points: 5, kid_ids: [], resource: '',
      color: SB_COLORS[SB.items.length % SB_COLORS.length],
      sort: SB.items.reduce(function (m, i) { return Math.max(m, i.config.sort || 0); }, 0) + 1 } };
    try {
      const { data, error } = await supa.from('homeschool_rules').insert(row).select();
      if (error) throw error;
      SB.items.push(data[0]);
      toast('Block added', 'success');
      sbAfterAdminChange();
    } catch (err) { console.error(err); toast('Save failed: ' + (err.message || err), 'error'); }
  }
  else if (a === 'delitem' && it) {
    if (!confirm('Delete "' + it.label + '"? It disappears from every kid’s schedule.')) return;
    try {
      const { error } = await supa.from('homeschool_rules').delete().eq('id', it.id);
      if (error) throw error;
      SB.items = SB.items.filter(function (x) { return x.id !== it.id; });
      sbAfterAdminChange();
    } catch (err) { console.error(err); toast('Delete failed: ' + (err.message || err), 'error'); }
  }
  else if (a === 'color' && it) {
    const i = SB_COLORS.indexOf(sbItemColor(it));
    await sbSaveItem(it, { color: SB_COLORS[(i + 1) % SB_COLORS.length] });
  }
  else if (a === 'who' && it) {
    const all = state.kids.map(function (k) { return k.id; });
    let ids = (it.config.kid_ids || []).length ? it.config.kid_ids.slice() : all.slice();
    const k = b.dataset.kid;
    ids = ids.indexOf(k) >= 0 ? ids.filter(function (x) { return x !== k; }) : ids.concat([k]);
    ids = all.filter(function (x) { return ids.indexOf(x) >= 0; });
    if (!ids.length) { toast('A block needs at least one kid', 'error'); return; }
    await sbSaveItem(it, { kid_ids: ids.length === all.length ? [] : ids });
  }
}
async function sbAdminChange(e) {
  const f = e.target.dataset.f;
  if (!f || f === 'note') return;
  const kc = e.target.closest('.sb-kidcard');
  if (kc && f === 'start') {
    const v = e.target.value;
    if (!/^\d{2}:\d{2}$/.test(v)) return;
    await sbPatchWeek(kc.dataset.kid, function (cfg) { cfg.start = v; if (cfg.approved) cfg.approved.start = v; });
    sbAfterAdminChange();
    return;
  }
  const ir = e.target.closest('.sb-item-row'), it = ir ? sbItem(ir.dataset.item) : null;
  if (!it) return;
  const v = e.target.value;
  if (f === 'name') { if (!v.trim()) { renderAdminSched(); return; } await sbSaveItem(it, {}, v.trim()); }
  else if (f === 'icon') await sbSaveItem(it, { icon: v.trim() || '📌' });
  else if (f === 'minutes') { const n = parseInt(v, 10); if (!(n > 0)) { renderAdminSched(); return; } await sbSaveItem(it, { minutes: n }); }
  else if (f === 'points') await sbSaveItem(it, { points: Math.max(0, parseInt(v, 10) || 0) });
  else if (f === 'resource') await sbSaveItem(it, { resource: v });
}
async function sbSaveItem(it, patch, label) {
  const cfg = Object.assign({}, it.config, patch);
  const upd = { config: cfg };
  if (label) upd.label = label;
  try {
    const { error } = await supa.from('homeschool_rules').update(upd).eq('id', it.id);
    if (error) throw error;
    it.config = cfg;
    if (label) it.label = label;
  } catch (err) { console.error(err); toast('Save failed: ' + (err.message || err), 'error'); }
  sbAfterAdminChange();
}
// One-tap starter: copy the fixed daily blocks into the block list.
async function sbSeedFromTasks() {
  const tasks = state.tasks.slice().sort(function (a, b) {
    const at = a.start_time || '99:99', bt = b.start_time || '99:99'; return at < bt ? -1 : at > bt ? 1 : 0;
  });
  const rows = tasks.map(function (t, i) {
    const who = state.kids.filter(function (k) { return !taskExcludedForKid(t.title, k); }).map(function (k) { return k.id; });
    return { label: t.title, type: 'sched_item', active: false, config: {
      icon: t.icon || '📌', minutes: t.duration_min || 30, points: t.points || 0,
      kid_ids: who.length === state.kids.length ? [] : who,
      resource: /^Math/i.test(t.title) ? 'computer' : (t.title === '200 shots' ? 'basket' : ''),
      color: SB_COLORS[i % SB_COLORS.length], sort: i + 1 } };
  });
  try {
    const { data, error } = await supa.from('homeschool_rules').insert(rows).select();
    if (error) throw error;
    SB.items = (data || []).sort(function (a, b) { return (a.config.sort || 0) - (b.config.sort || 0); });
    toast('Blocks added', 'success');
  } catch (err) { console.error(err); toast('Save failed: ' + (err.message || err), 'error'); }
  sbAfterAdminChange();
}

// ---------- boot ----------
document.querySelectorAll('#kidTabs button').forEach(function (b) {
  b.onclick = function () { sbKidTab(b.dataset.ktab); if (b.dataset.ktab === 'day') renderKid(); };
});
