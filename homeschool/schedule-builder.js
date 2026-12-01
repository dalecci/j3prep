// ============ KID SCHEDULE BUILDER ============
// Kids drag blocks into a Mon–Fri week and send days for approval (one day or all of them).
// A parent approves days one at a time or all together. An approved day becomes that kid's
// schedule for that weekday everywhere (Today, Week, Family Board); other days keep the regular one.
//
// Storage: rows in homeschool_rules (no new tables needed)
//   type 'sched_item'  label = block name, config = { icon, minutes, points, kid_ids[], resource, color, sort, repeat }
//                      repeat = a break: optional, and can be used several times in one day
//   type 'sched_week'  config = { kid_id, start, rev, days{0..4:[itemId]}, st{0..4:status}, notes{0..4:text},
//                                 submitted_at, approved{days{0..4:[itemId]}} }   status = draft|submitted|approved|returned
// The Brain planner ignores every type starting with 'sched_'.

const SB = { items: [], weeks: {}, selDay: 0, saveTimer: null, drag: null, open: {}, bound: false,
  dirty: {}, seq: 0, chain: Promise.resolve(), saved: false, failed: false, polling: false };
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
  cfg.rev = parseInt(cfg.rev, 10) || 0;
  cfg.days = cfg.days || {};
  const hadSt = !!cfg.st;
  cfg.st = cfg.st || {};
  cfg.notes = cfg.notes || {};
  const old = cfg.status;              // older rows had one status for the whole week
  for (let d = 0; d < 5; d++) {
    if (!Array.isArray(cfg.days[d])) cfg.days[d] = [];
    if (!cfg.st[d]) cfg.st[d] = old || 'draft';
    if (cfg.notes[d] == null) cfg.notes[d] = (old === 'returned' && cfg.note) || '';
  }
  // A page still open from before this update sends the whole week at once: count that for every day.
  if (hadSt && old === 'submitted') {
    for (let d = 0; d < 5; d++) {
      const same = cfg.approved && cfg.approved.days && (cfg.approved.days[d] || []).join() === cfg.days[d].join();
      if (cfg.days[d].length && !(cfg.st[d] === 'approved' && same)) cfg.st[d] = 'submitted';
    }
  }
  delete cfg.status; delete cfg.note;
  if (cfg.approved) {
    cfg.approved.days = cfg.approved.days || {};
    for (let d = 0; d < 5; d++) { if (!Array.isArray(cfg.approved.days[d])) cfg.approved.days[d] = []; }
  }
  return cfg;
}
function sbHasDirty(kidId) {
  if (kidId) return !!(SB.dirty[kidId] && Object.keys(SB.dirty[kidId]).length);
  return Object.keys(SB.dirty).some(function (k) { return Object.keys(SB.dirty[k]).length; });
}
// Take a fresh row from the server, but keep any days this device has changed and not saved yet.
function sbAdopt(kidId, row) {
  row.config = sbNormWeek(row.config, kidId);
  const cur = SB.weeks[kidId];
  if (cur && sbHasDirty(kidId)) {
    Object.keys(SB.dirty[kidId]).forEach(function (d) { row.config.days[d] = cur.config.days[d]; row.config.st[d] = cur.config.st[d]; });
  }
  SB.weeks[kidId] = row;
}
async function loadSched() {
  try {
    const { data, error } = await supa.from('homeschool_rules').select('*').like('type', 'sched_%').order('created_at');
    if (error) throw error;
    const items = [], seen = {};
    (data || []).forEach(function (r) {
      r.config = r.config || {};
      if (r.type === 'sched_item') items.push(r);
      else if (r.type === 'sched_week' && r.config.kid_id && !seen[r.config.kid_id]) { seen[r.config.kid_id] = r; }
    });
    items.sort(function (a, b) { return (a.config.sort || 0) - (b.config.sort || 0); });
    SB.items = items;
    Object.keys(SB.weeks).forEach(function (k) { if (!seen[k] && !sbHasDirty(k)) delete SB.weeks[k]; });
    Object.keys(seen).forEach(function (k) { sbAdopt(k, seen[k]); });
    return true;
  } catch (e) {
    console.error('loadSched failed', e);
    return false;
  }
}
function sbSig() {
  return JSON.stringify([SB.items.map(function (i) { return [i.id, i.label, i.config]; }),
    Object.keys(SB.weeks).sort().map(function (k) { return SB.weeks[k].config; })],
    function (k, v) { return k === 'rev' || k === 'submitted_at' ? undefined : v; });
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
// The blocks a day must contain (breaks are optional).
function sbRequired(kidId) { return sbItemsForKid(kidId).filter(function (i) { return !i.config.repeat; }); }
function sbWeek(kidId) {
  if (!SB.weeks[kidId]) SB.weeks[kidId] = { id: null, type: 'sched_week', config: sbNormWeek({}, kidId) };
  return SB.weeks[kidId];
}
// Keep only block ids that still exist and belong to this kid. Only breaks may repeat.
function sbClean(kidId, ids) {
  const ok = {}, out = [];
  sbItemsForKid(kidId).forEach(function (i) { ok[i.id] = i.config.repeat ? 2 : 1; });
  (ids || []).forEach(function (id) { if (ok[id] === 2 || (ok[id] === 1 && out.indexOf(id) < 0)) out.push(id); });
  return out;
}
function sbPlaced(kidId, ids) {       // how many of the required blocks are in this day
  const have = sbClean(kidId, ids);
  return sbRequired(kidId).filter(function (i) { return have.indexOf(i.id) >= 0; }).length;
}
function sbFull(kidId, ids) { const n = sbRequired(kidId).length; return n > 0 && sbPlaced(kidId, ids) === n; }
function sbLive(c, d) { return !!(c.approved && c.approved.days[d] && c.approved.days[d].length); }
function sbTimeline(start, ids) {
  let t = timeToMin(start || SB_DEFAULT_START);
  return ids.map(function (id, idx) {
    const it = sbItem(id), m = parseInt(it.config.minutes, 10) || 0;
    const b = { item: it, idx: idx, start: t, end: t + m };
    t += m;
    return b;
  });
}
function sbFmt(min) {
  const h = Math.floor(min / 60) % 24, m = min % 60;
  return (((h + 11) % 12) + 1) + ':' + pad(m);
}
// Shared computer / basket: which of this kid's blocks overlap a sibling's on day d?
function sbClashes(kidId, d, start, ids) {
  const out = {};
  const mine = sbTimeline(start, sbClean(kidId, ids)).filter(function (b) { return b.item.config.resource; });
  if (!mine.length) return out;
  state.kids.forEach(function (k) {
    if (k.id === kidId || !SB.weeks[k.id]) return;
    const c = SB.weeks[k.id].config;
    const theirs = c.st[d] === 'submitted' ? c.days[d] : (sbLive(c, d) ? c.approved.days[d] : null);
    if (!theirs) return;
    sbTimeline(c.start, sbClean(k.id, theirs)).forEach(function (o) {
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
// A break used more than once in a day needs its own id each time so each one can be ticked off.
function sbOccId(id, n) {
  if (!n) return id;
  return id.slice(0, -2) + ('0' + ((parseInt(id.slice(-2), 16) + n) % 256).toString(16)).slice(-2);
}

// Used by tasksForDay() in app.js: an approved day wins for that kid on that weekday.
function kidPlanForDay(kidId, dayKey) {
  const w = SB.weeks[kidId];
  if (!w || !w.config.approved) return null;
  const p = dayKey.split('-');
  const d = (new Date(+p[0], +p[1] - 1, +p[2]).getDay() + 6) % 7;
  if (d > 4) return null;
  const ids = sbClean(kidId, w.config.approved.days[d]);
  if (!ids.length) return null;
  const used = {};
  return sbTimeline(w.config.start, ids).map(function (b) {
    const c = b.item.config, n = used[b.item.id] || 0;
    used[b.item.id] = n + 1;
    return { id: sbOccId(b.item.id, n), title: b.item.label, icon: c.icon || '📌', start_time: minToTime(b.start),
      duration_min: parseInt(c.minutes, 10) || 0, target: null, points: parseInt(c.points, 10) || 0,
      category: null, source: 'planned', resource: c.resource ? (SB_RESOURCES[c.resource] || c.resource) : null };
  });
}

// Read the latest row, change only what `fn` touches, write it back.
// Kid and parent may be on different devices, so: saves from this device run one at a time, and the
// write only goes through if nobody else saved in between (rev check) — otherwise read again and retry.
// `fn` may return false to cancel (the row is not what the caller expected). Returns true | false | 'stale'.
function sbPatchWeek(kidId, fn, quiet) {
  const run = function () { return sbPatchWeekNow(kidId, fn, quiet); };
  SB.chain = SB.chain.then(run, run);
  return SB.chain;
}
async function sbPatchWeekNow(kidId, fn, quiet) {
  try {
    for (let attempt = 0; attempt < 6; attempt++) {
      const local = sbWeek(kidId);
      let q = supa.from('homeschool_rules').select('*').eq('type', 'sched_week');
      q = local.id ? q.eq('id', local.id) : q.eq('config->>kid_id', kidId);
      const got = await q.order('created_at').limit(1);
      if (got.error) throw got.error;
      const fresh = got.data && got.data[0];
      const oldRev = fresh && fresh.config ? fresh.config.rev : null;
      const cfg = sbNormWeek(fresh ? sbClone(fresh.config) : {}, kidId);
      if (fn(cfg) === false) { if (fresh) sbAdopt(kidId, fresh); return 'stale'; }
      cfg.rev = (parseInt(oldRev, 10) || 0) + 1;
      let res;
      if (fresh) {
        let u = supa.from('homeschool_rules').update({ config: cfg }).eq('id', fresh.id);
        u = oldRev == null ? u.is('config->>rev', null) : u.eq('config->>rev', String(oldRev));
        res = await u.select();
        if (res.error) throw res.error;
        if (!res.data || !res.data.length) continue;   // another device saved first: read again
      } else {
        const kid = kidById(kidId);
        res = await supa.from('homeschool_rules')
          .insert({ label: 'Schedule: ' + (kid ? kid.name : kidId), type: 'sched_week', config: cfg, active: false }).select();
        if (res.error) throw res.error;
      }
      sbAdopt(kidId, res.data[0]);
      return true;
    }
    throw new Error('busy, try again');
  } catch (e) {
    console.error('sbPatchWeek failed', e);
    if (!quiet) toast('Could not save: ' + (e.message || e), 'error');
    return false;
  }
}

// ---------- saving the kid's changes ----------
function sbMark(kidId, d) { (SB.dirty[kidId] = SB.dirty[kidId] || {})[d] = ++SB.seq; }
// Unsaved days are also kept on this device, so a closed tab or lost connection does not lose them.
function sbStorePending(kidId) {
  try {
    const key = 'sb_pending_' + kidId;
    if (!sbHasDirty(kidId)) { localStorage.removeItem(key); return; }
    const c = sbWeek(kidId).config, o = { t: Date.now(), days: {} };
    Object.keys(SB.dirty[kidId]).forEach(function (d) { o.days[d] = { ids: c.days[d], st: c.st[d] }; });
    localStorage.setItem(key, JSON.stringify(o));
  } catch (e) { /* private mode etc. */ }
}
function sbRestorePending(kidId) {
  try {
    const key = 'sb_pending_' + kidId, raw = localStorage.getItem(key);
    if (!raw || sbHasDirty(kidId)) return;
    const o = JSON.parse(raw);
    if (!o || !o.days || Date.now() - o.t > 3 * 864e5) { localStorage.removeItem(key); return; }
    const c = sbWeek(kidId).config;
    Object.keys(o.days).forEach(function (d) {
      if (!(+d >= 0 && +d < 5) || !Array.isArray(o.days[d].ids)) return;
      c.days[d] = o.days[d].ids; c.st[d] = o.days[d].st === 'submitted' ? 'submitted' : 'draft';
      sbMark(kidId, d);
    });
    if (sbHasDirty(kidId)) sbQueueSave();
  } catch (e) { /* ignore */ }
}
function sbSaveNote(txt) { const el = document.getElementById('sbSaveNote'); if (el) el.textContent = txt; }
function sbSaveText() {
  if (sbHasDirty()) return SB.failed ? 'Not saved yet — trying again…' : 'Saving…';
  return SB.saved ? 'Saved ✓' : '';
}
function sbQueueSave() {
  clearTimeout(SB.saveTimer);
  sbSaveNote(sbSaveText());
  SB.saveTimer = setTimeout(sbFlush, 500);
}
async function sbPushKid(kidId) {
  if (!sbHasDirty(kidId)) return true;
  const c = sbWeek(kidId).config, send = {}, seqs = {};
  Object.keys(SB.dirty[kidId]).forEach(function (d) { send[d] = { ids: c.days[d].slice(), st: c.st[d] }; seqs[d] = SB.dirty[kidId][d]; });
  const ok = await sbPatchWeek(kidId, function (cfg) {
    Object.keys(send).forEach(function (d) {
      cfg.days[d] = send[d].ids; cfg.st[d] = send[d].st;
      if (send[d].st === 'submitted') { cfg.notes[d] = ''; cfg.submitted_at = new Date().toISOString(); }
    });
  }, true);
  if (ok === true && SB.dirty[kidId]) {     // days changed again while saving stay marked
    Object.keys(seqs).forEach(function (d) { if (SB.dirty[kidId][d] === seqs[d]) delete SB.dirty[kidId][d]; });
  }
  sbStorePending(kidId);
  return ok === true;
}
// Save everything that is waiting. Keeps retrying on its own if the connection is down.
async function sbFlush() {
  clearTimeout(SB.saveTimer); SB.saveTimer = null;
  if (!sbHasDirty()) return true;
  let ok = true;
  const sig = sbSig();
  const kids = Object.keys(SB.dirty);
  for (let i = 0; i < kids.length; i++) { if (!(await sbPushKid(kids[i]))) ok = false; }
  SB.failed = !ok;
  if (ok) SB.saved = true;
  if (sbHasDirty() && !SB.saveTimer) SB.saveTimer = setTimeout(sbFlush, ok ? 300 : 5000);
  const tab = document.getElementById('kidTabSched');   // the save brought back news from another device
  if (sbSig() !== sig && !SB.drag && tab && !tab.classList.contains('hidden')) renderKidSched();
  sbSaveNote(sbSaveText());
  return ok;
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
  const kidId = state.currentKidId;
  sbRestorePending(kidId);
  renderKidSched();
  loadSched().then(function (ok) {   // pick up approvals made on another device
    if (ok && !SB.drag && state.currentKidId === kidId) renderKidSched();
  });
}

function sbChipHtml(it, opts) {
  opts = opts || {};
  const c = it.config;
  let h = '<div class="sb-chip' + (opts.cls ? ' ' + opts.cls : '') + (c.repeat ? ' sb-break' : '') + '" data-item="' + it.id + '"' +
    (opts.day != null ? ' data-day="' + opts.day + '" data-idx="' + opts.idx + '"' : '') + ' style="--c:' + sbItemColor(it) + '">' +
    '<div class="sb-chip-top"><span class="sb-ico">' + escapeHtml(c.icon || '📌') + '</span>' +
    '<span class="sb-name">' + escapeHtml(it.label) + '</span>';
  if (opts.removable) h += '<button class="sb-x" data-act="rm" data-day="' + opts.day + '" data-idx="' + opts.idx + '" aria-label="Remove">✕</button>';
  else if (opts.tray) h += '<span class="sb-min">' + (opts.tag ? opts.tag + ' ' : '') + (parseInt(c.minutes, 10) || 0) + ' min</span>';
  h += '</div>';
  if (opts.meta) h += '<div class="sb-chip-meta">' + opts.meta + '</div>';
  if (opts.warn) h += '<div class="sb-warn">⚠ ' + escapeHtml(opts.warn) + '</div>';
  return h + '</div>';
}
// One day column. mode 'kid' = editable builder, 'parent' = read-only with approve buttons.
function sbDayHtml(kidId, d, c, mode) {
  const kid = mode === 'kid', st = c.st[d], live = sbLive(c, d);
  const showLive = !kid && st !== 'submitted' && st !== 'approved' && live;   // parent sees what is in use
  const ids = sbClean(kidId, showLive ? c.approved.days[d] : c.days[d]);
  const tl = sbTimeline(c.start, ids);
  const clashes = sbClashes(kidId, d, c.start, ids);
  const need = sbRequired(kidId).length, have = sbPlaced(kidId, ids), full = need > 0 && have === need;
  let tag = '', tagCls = '';
  if (st === 'submitted') { tag = kid ? '⏳ Sent — waiting' : '⏳ Waiting for you'; tagCls = 'wait'; }
  else if (st === 'approved' && full) { tag = kid ? '✅ Approved' : '✅ Approved · in use'; tagCls = 'ok'; }
  else if (st === 'approved') { tag = '🆕 A block changed'; tagCls = 'back'; }
  else if (st === 'returned') { tag = '↩ Sent back' + (c.notes[d] ? ': “' + c.notes[d] + '”' : ''); tagCls = 'back'; }
  else if (live) { tag = kid ? '✏️ Changing (old one still on)' : '✅ In use · kid is changing it'; tagCls = kid ? '' : 'ok'; }
  else if (!kid) tag = ids.length ? '🛠️ Still building' : '';

  let h = '<div class="sb-day' + (kid && d === SB.selDay ? ' sel' : '') + (full ? ' full' : '') + '" data-day="' + d + '">' +
    '<' + (kid ? 'button data-act="sel" data-day="' + d + '"' : 'div') + ' class="sb-day-head"><span>' + SB_DAYS_LONG[d] + '</span>' +
    '<span class="sb-count">' + (full ? '✓' : have + '/' + need) + '</span></' + (kid ? 'button' : 'div') + '>' +
    (tag ? '<div class="sb-st ' + tagCls + '">' + escapeHtml(tag) + '</div>' : '');
  if (!kid && st === 'submitted') {
    h += '<div class="sb-day-acts"><button class="btn-primary" data-act="approve" data-day="' + d + '">✓ Approve</button>' +
      '<button class="btn-secondary" data-act="sendback" data-day="' + d + '" title="Send back">↩ Back</button></div>';
  }
  h += '<div class="sb-blocks">';
  tl.forEach(function (b) {
    h += sbChipHtml(b.item, { day: d, idx: b.idx, removable: kid, cls: kid ? '' : 'sb-ro',
      meta: sbFmt(b.start) + ' · ' + (b.end - b.start) + ' min', warn: clashes[b.item.id] });
  });
  if (!tl.length) h += '<div class="sb-hint">' + (kid ? 'Drop blocks here' : 'Nothing yet') + '</div>';
  h += '</div><div class="sb-day-foot">' + (tl.length ? sbFmt(tl[0].start) + ' – ' + sbFmt(tl[tl.length - 1].end) : 'Starts ' + sbFmt(timeToMin(c.start))) + '</div>';
  return h + '</div>';
}
// Which days could be sent right now (finished, and not already sent or approved)?
function sbSendable(kidId, c) {
  const out = [];
  for (let d = 0; d < 5; d++) { if (sbFull(kidId, c.days[d]) && c.st[d] !== 'submitted' && c.st[d] !== 'approved') out.push(d); }
  return out;
}
function sbNames(days) { return days.map(function (d) { return SB_DAYS[d]; }).join(', '); }
function sbKidBanner(kidId, c) {
  const by = { submitted: [], approved: [], returned: [] };
  for (let d = 0; d < 5; d++) { if (by[c.st[d]]) by[c.st[d]].push(d); }
  const parts = [];
  if (by.approved.length) parts.push('✅ Approved: ' + sbNames(by.approved));
  if (by.submitted.length) parts.push('⏳ Waiting: ' + sbNames(by.submitted));
  if (by.returned.length) parts.push('↩ Fix: ' + sbNames(by.returned));
  const sub = parts.join('  ·  ');
  if (by.returned.length) return { cls: 'back', icon: '↩️', title: 'Sent back to fix', sub: sub };
  if (by.approved.length === 5) return { cls: 'ok', icon: '✅', title: 'Approved! This is your week', sub: 'Want to change a day? Move things around and send that day again.' };
  if (by.submitted.length) return { cls: 'wait', icon: '⏳', title: 'Sent! Waiting for approval', sub: sub };
  if (by.approved.length) return { cls: 'ok', icon: '✅', title: by.approved.length + ' of 5 days approved', sub: sub };
  return { cls: 'draft', icon: '🛠️', title: 'Build your week', sub: 'Put every block in a day, then send it. Send one day at a time or all of them together.' };
}
function renderKidSched() {
  const el = document.getElementById('kidSched');
  const kidId = state.currentKidId;
  if (!el || !kidById(kidId)) return;
  const items = sbItemsForKid(kidId);
  if (!sbRequired(kidId).length) {
    el.innerHTML = '<div class="card"><div class="empty">No blocks yet. A parent adds them in Parent / Coach → Kid schedules.</div></div>';
    return;
  }
  const c = sbWeek(kidId).config, sd = SB.selDay, dayName = SB_DAYS_LONG[sd];
  const bn = sbKidBanner(kidId, c);
  const sel = sbClean(kidId, c.days[sd]);
  let h = '<div class="sb-banner ' + bn.cls + '"><div class="sb-banner-ico">' + bn.icon + '</div><div><div class="sb-banner-title">' +
    escapeHtml(bn.title) + '</div><div class="sb-banner-sub">' + escapeHtml(bn.sub) + '</div></div></div>';

  h += '<div class="card"><h3>My blocks <span class="h3-right sb-savenote" id="sbSaveNote">' + sbSaveText() + '</span></h3>' +
    '<div class="sb-tray" id="sbTray">';
  items.forEach(function (it) {
    const n = sel.filter(function (x) { return x === it.id; }).length;
    if (it.config.repeat) h += sbChipHtml(it, { tray: true, tag: n ? '×' + n : '🔁', cls: 'in-tray' });
    else h += sbChipHtml(it, { tray: true, tag: n ? '✓' : '', cls: 'in-tray' + (n ? ' placed' : '') });
  });
  h += '</div><div class="sb-tip">Tap a block to add it to ' + dayName + ', or drag it into any day. Drag up and down to change the order.' +
    (items.some(function (i) { return i.config.repeat; }) ? ' 🔁 Breaks can be used as many times as you like.' : '') + '</div></div>';

  h += '<div class="sb-pills">';
  for (let d = 0; d < 5; d++) {
    const full = sbFull(kidId, c.days[d]);
    const mark = c.st[d] === 'submitted' ? '⏳' : c.st[d] === 'approved' && full ? '✅' : c.st[d] === 'returned' ? '↩' : full ? '✓' :
      sbPlaced(kidId, c.days[d]) + '/' + sbRequired(kidId).length;
    h += '<button data-act="sel" data-day="' + d + '" class="' + (d === sd ? 'active' : '') + (full ? ' full' : '') + '">' + SB_DAYS[d] + '<span>' + mark + '</span></button>';
  }
  h += '</div><div class="sb-grid" id="sbGrid">';
  for (let d = 0; d < 5; d++) h += sbDayHtml(kidId, d, c, 'kid');
  h += '</div>';

  const can = sbSendable(kidId, c), st = c.st[sd], full = sbFull(kidId, c.days[sd]);
  const dayDone = st === 'submitted' || (st === 'approved' && full);
  h += '<div class="sb-actions">' +
    '<button class="btn-secondary" data-act="same">📋 Make every day like ' + dayName + '</button>' +
    '<button class="btn-secondary" data-act="clearday">Clear ' + dayName + '</button>' +
    '<button class="btn-secondary" data-act="clearall">Start over</button>' +
    '<span class="sb-sendgroup">' +
    '<button class="btn-primary sb-send" data-act="submit"' + (dayDone ? ' disabled' : '') + '>' +
      (st === 'submitted' ? '⏳ ' + dayName + ' sent' : dayDone ? '✅ ' + dayName + ' approved' : '🚀 Send ' + dayName) + '</button>' +
    '<button class="btn-primary sb-send" data-act="submitall"' + (can.length ? '' : ' disabled') + '>' +
      (can.length === 5 ? '🚀 Send whole week' : can.length ? '🚀 Send all finished days (' + can.length + ')' : '🚀 Send all finished days') + '</button>' +
    '</span></div><div class="sb-err" id="sbErr"></div>';
  el.innerHTML = h;
}

// Apply a change to the kid's plan, redraw, and autosave. Only the days that changed go back to draft.
function sbEdit(fn) {
  const kidId = state.currentKidId, c = sbWeek(kidId).config;
  const before = sbClone(c.days);
  fn(c);
  for (let d = 0; d < 5; d++) {
    if (before[d].join() !== c.days[d].join()) { c.st[d] = 'draft'; sbMark(kidId, d); }
  }
  renderKidSched();
  sbStorePending(kidId);
  sbQueueSave();
}
function sbShowErr(txt) { const el = document.getElementById('sbErr'); if (el) el.textContent = txt; }
async function sbSubmit(all) {
  const kidId = state.currentKidId, c = sbWeek(kidId).config;
  const need = sbRequired(kidId).length;
  let list;
  if (all) {
    list = sbSendable(kidId, c);
    if (!list.length) { sbShowErr('No finished days to send yet. A day needs all ' + need + ' blocks.'); return; }
  } else {
    const d = SB.selDay, left = need - sbPlaced(kidId, c.days[d]);
    if (left > 0) { sbShowErr(SB_DAYS_LONG[d] + ' still needs ' + left + ' more block' + (left > 1 ? 's' : '') + '.'); return; }
    list = [d];
  }
  list.forEach(function (d) { c.st[d] = 'submitted'; sbMark(kidId, d); });
  sbStorePending(kidId);
  renderKidSched();
  const ok = await sbFlush();
  renderKidSched();
  if (ok) { sbConfetti(); toast('Sent ' + sbNames(list) + '! A parent will check it.', 'success'); }
  else sbShowErr('No connection right now. It is kept on this device and will send by itself when the internet is back.');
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
    else if (a === 'rm') sbEdit(function (c) { const d = +b.dataset.day, l = sbClean(kidId, c.days[d]); l.splice(+b.dataset.idx, 1); c.days[d] = l; });
    else if (a === 'same') sbEdit(function (c) { const src = sbClean(kidId, c.days[SB.selDay]); for (let d = 0; d < 5; d++) c.days[d] = src.slice(); });
    else if (a === 'clearday') sbEdit(function (c) { c.days[SB.selDay] = []; });
    else if (a === 'clearall') { if (confirm('Clear all five days and start over?')) sbEdit(function (c) { for (let d = 0; d < 5; d++) c.days[d] = []; }); }
    else if (a === 'submit') sbSubmit(false);
    else if (a === 'submitall') sbSubmit(true);
  });

  // Drag and drop with pointer events (works with mouse, touch and pen).
  root.addEventListener('pointerdown', function (e) {
    if (e.button > 0 || e.target.closest('button')) return;
    const chip = e.target.closest('.sb-chip');
    if (!chip) return;
    const inDay = chip.hasAttribute('data-day');
    SB.drag = { chip: chip, itemId: chip.dataset.item, fromDay: inDay ? +chip.dataset.day : null, fromIdx: inDay ? +chip.dataset.idx : null,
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
    const chips = Array.prototype.filter.call(blocks.querySelectorAll('.sb-chip'), function (c) { return c !== g.chip; });
    let before = null;
    for (let i = 0; i < chips.length; i++) {
      const cr = chips[i].getBoundingClientRect();
      if (e.clientY < cr.top + cr.height / 2) { before = chips[i]; break; }
    }
    const ins = document.createElement('div'); ins.className = 'sb-ins';
    blocks.insertBefore(ins, before);
    g.target = { day: +day.dataset.day, before: before ? +before.dataset.idx : null };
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
  const it = sbItem(g.itemId), rep = !!(it && it.config.repeat);
  sbDragCleanup();
  if (!g.moved) {                       // a tap: add a tray block to the selected day
    if (g.fromDay !== null) return;
    if (!rep && sbClean(kidId, sbWeek(kidId).config.days[SB.selDay]).indexOf(g.itemId) >= 0) {
      toast('Already in ' + SB_DAYS_LONG[SB.selDay]);
      return;
    }
    sbEdit(function (c) { c.days[SB.selDay] = sbClean(kidId, c.days[SB.selDay]).concat([g.itemId]); });
    return;
  }
  const t = g.target;
  if (!t) { renderKidSched(); return; }
  if (t.tray) {                         // dragged back to the tray: take it out of that day
    sbEdit(function (c) { const l = sbClean(kidId, c.days[g.fromDay]); l.splice(g.fromIdx, 1); c.days[g.fromDay] = l; });
    return;
  }
  SB.selDay = t.day;
  sbEdit(function (c) {                 // drop into a day (a block from another day is copied)
    const list = sbClean(kidId, c.days[t.day]);
    let at = t.before == null ? list.length : t.before;
    let gone = -1;
    if (g.fromDay === t.day) gone = g.fromIdx;            // same day: it moves
    else if (!rep) gone = list.indexOf(g.itemId);         // a normal block is only in a day once
    if (gone >= 0) { list.splice(gone, 1); if (gone < at) at--; }
    list.splice(at, 0, g.itemId);
    c.days[t.day] = list;
  });
}

// ---------- PARENT: blocks + approvals ----------
function sbPendingCount() {      // days waiting for a parent, across all kids
  let n = 0;
  state.kids.forEach(function (k) {
    if (!SB.weeks[k.id]) return;
    for (let d = 0; d < 5; d++) { if (SB.weeks[k.id].config.st[d] === 'submitted') n++; }
  });
  return n;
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
function renderAdminSched() {
  const el = document.getElementById('adminSched');
  if (!el) return;
  sbUpdateBadge();
  let h = '<div class="card"><h3>Kids’ schedules <button class="btn-edit" data-act="refresh">↻ Refresh</button></h3>';
  state.kids.forEach(function (k) {
    const c = sbWeek(k.id).config;
    let waiting = 0, live = 0, back = 0, built = 0;
    for (let d = 0; d < 5; d++) {
      if (c.st[d] === 'submitted') waiting++;
      if (c.st[d] === 'returned') back++;
      if (sbLive(c, d)) live++;
      if (sbFull(k.id, c.days[d])) built++;
    }
    let pill = '';
    if (waiting) pill += '<span class="pill ontrack">' + waiting + ' day' + (waiting > 1 ? 's' : '') + ' waiting for you</span> ';
    if (live) pill += '<span class="pill ahead">' + live + '/5 approved</span> ';
    if (back) pill += '<span class="pill behind">' + back + ' sent back</span> ';
    if (!pill) pill = '<span class="pill sb-muted">' + (sbRequired(k.id).length ? 'Building · ' + built + '/5 days ready' : 'No blocks yet') + '</span>';
    const open = waiting > 0 || SB.open[k.id];
    let body = '<div class="sb-approve">';
    if (waiting > 1) body += '<button class="btn-primary" data-act="approve">✓ Approve all ' + waiting + ' days</button>';
    if (!waiting) body += '<button class="btn-edit" data-act="toggle">' + (open ? 'Hide' : 'Show') + ' week</button>';
    if (live) body += '<button class="btn-edit" data-act="stop">Stop using approved days</button>';
    body += '</div>';
    if (open) {
      body += '<div class="sb-grid ro">';
      for (let d = 0; d < 5; d++) body += sbDayHtml(k.id, d, c, 'parent');
      body += '</div>';
    }
    h += '<div class="sb-kidcard" data-kid="' + k.id + '"><div class="sb-kidcard-head">' +
      '<b style="color:' + (k.color || '#3b82f6') + '">' + escapeHtml(k.name) + '</b>' + pill +
      '<label class="sb-start">Starts <input type="time" data-f="start" value="' + escapeHtml(c.start) + '" /></label></div>' + body + '</div>';
  });
  h += '</div>';

  h += '<div class="card"><h3>Blocks the kids schedule</h3>' +
    '<p class="empty" style="text-align:left;padding:0 0 10px;">You set the blocks and how long each one takes. Kids only choose the order. Turn on 🔁 for breaks: kids can use those as many times a day as they like, or not at all. Changes apply right away.</p>';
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
      '<button class="sb-rep' + (c.repeat ? ' on' : '') + '" data-act="repeat" title="Break: can be used many times a day">🔁</button>' +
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
  else if (a === 'approve') {           // one day (data-day) or every waiting day
    const one = b.dataset.day != null ? +b.dataset.day : null;
    const seen = sbClone(sbWeek(kidId).config.days);     // approve exactly what is on screen
    let done = [], skipped = 0;
    const ok = await sbPatchWeek(kidId, function (cfg) {
      done = []; skipped = 0;
      (one != null ? [one] : [0, 1, 2, 3, 4]).forEach(function (d) {
        if (cfg.st[d] !== 'submitted') return;
        if (cfg.days[d].join() !== seen[d].join()) { skipped++; return; }
        done.push(d);
      });
      if (!done.length) return false;
      if (!cfg.approved) cfg.approved = { days: {} };
      done.forEach(function (d) { cfg.approved.days[d] = cfg.days[d].slice(); cfg.st[d] = 'approved'; cfg.notes[d] = ''; });
    });
    if (ok === true) toast('Approved ' + sbNames(done) + (skipped ? ' — ' + skipped + ' changed, look again' : ' — in use now'), 'success');
    else if (ok === 'stale') toast('That day changed — take another look.', 'error');
    sbAfterAdminChange();
  }
  else if (a === 'sendback') {
    const d = +b.dataset.day, kid = kidById(kidId);
    const note = prompt('Send ' + SB_DAYS_LONG[d] + ' back to ' + (kid ? kid.name : 'them') + '. Add a note (optional):', '');
    if (note === null) return;
    const ok = await sbPatchWeek(kidId, function (cfg) {
      if (cfg.st[d] !== 'submitted') return false;
      cfg.st[d] = 'returned'; cfg.notes[d] = note.trim();
    });
    if (ok === true) toast(SB_DAYS_LONG[d] + ' sent back', 'success');
    else if (ok === 'stale') toast('That day changed — take another look.', 'error');
    sbAfterAdminChange();
  }
  else if (a === 'stop') {
    if (!confirm('Stop using the approved days? The regular schedule comes back until days are approved again.')) return;
    await sbPatchWeek(kidId, function (cfg) {
      cfg.approved = null;
      for (let d = 0; d < 5; d++) { if (cfg.st[d] === 'approved') cfg.st[d] = 'draft'; }
    });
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
  else if (a === 'repeat' && it) { await sbSaveItem(it, { repeat: !it.config.repeat }); }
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
    await sbPatchWeek(kc.dataset.kid, function (cfg) { cfg.start = v; });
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
  b.onclick = function () {
    sbKidTab(b.dataset.ktab);
    if (b.dataset.ktab !== 'day') return;
    renderKid();
    const sig = sbSig();
    sbFlush().then(loadSched).then(function (ok) { if (ok && sbSig() !== sig) renderKid(); });
  };
});

// ---------- keeping devices in sync ----------
// Every 20 seconds (and whenever the page comes back into view) pull the latest schedules, so a kid
// sees an approval and a parent sees a newly sent day without reloading.
async function sbPoll() {
  if (document.hidden || SB.drag || SB.polling) return;
  const kidScr = document.getElementById('kidScreen'), admScr = document.getElementById('adminScreen');
  const kidOn = kidScr && !kidScr.classList.contains('hidden');
  const admOn = admScr && !admScr.classList.contains('hidden');
  if (!kidOn && !admOn) return;
  const before = sbSig();
  SB.polling = true;
  const ok = await loadSched();
  SB.polling = false;
  if (!ok || SB.drag || sbSig() === before) return;
  if (kidOn) {
    if (!document.getElementById('kidTabSched').classList.contains('hidden')) renderKidSched();
    else if (typeof renderKid === 'function') renderKid();
    return;
  }
  const tab = document.querySelector('#adminScreen .tab-content[data-tab="kidsched"]');
  const a = document.activeElement;
  const typing = a && a.closest && a.closest('#adminSched') && /INPUT|SELECT/.test(a.tagName);
  if (tab && !tab.classList.contains('hidden') && !typing) sbAfterAdminChange();
  else sbUpdateBadge();
}
setInterval(sbPoll, 20000);
document.addEventListener('visibilitychange', function () { if (document.hidden) sbFlush(); else sbPoll(); });
window.addEventListener('pagehide', function () { sbFlush(); });
window.addEventListener('online', function () { sbFlush(); });
