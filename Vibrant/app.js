/* Vibrant Command Center. No clinic data lives in this file: everything is read from
   Supabase after sign-in, and row level security decides who may see it. */
(function () {
  'use strict';
  const CFG = window.VIBRANT_CONFIG || {};
  const PREVIEW = window.VIBRANT_PREVIEW || null; // local preview only; never present on the live site
  const sb = !PREVIEW && window.supabase && CFG.SUPABASE_URL
    ? window.supabase.createClient(CFG.SUPABASE_URL, CFG.SUPABASE_ANON_KEY) : null;

  const S = { user: null, me: null, snapshot: null, followups: [], playbook: [], chat: [], members: [], requests: [],
              year: null, asking: false, requested: false, gateMsg: '' };
  const $ = (id) => document.getElementById(id);
  const view = $('view');
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const money = (v) => (v < 0 ? '-' : '') + '$' + Math.abs(Math.round(v)).toLocaleString('en-US');
  const pct = (v) => (Math.round(v * 10) / 10).toFixed(1) + '%';
  const when = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

  function toast(msg, isErr) {
    document.querySelectorAll('.toast').forEach((t) => t.remove());
    const t = document.createElement('div');
    t.className = 'toast' + (isErr ? ' err' : ''); t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), isErr ? 6000 : 2600);
  }
  // Every write goes through here so a failed save is always shown, never swallowed.
  async function run(promise, okMsg) {
    try {
      const { data, error } = await promise;
      if (error) throw error;
      if (okMsg) toast(okMsg);
      return data ?? true;
    } catch (e) { console.error(e); toast('That did not save: ' + (e.message || e), true); return null; }
  }

  /* ---------- data ---------- */
  async function loadAll() {
    if (PREVIEW) { Object.assign(S, JSON.parse(JSON.stringify(PREVIEW))); return true; }
    // Two-step sign-in: once an authenticator is set up, the database only answers after the code is entered.
    const aal = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
    S.mfaOn = !!(aal.data && aal.data.nextLevel === 'aal2');
    S.needCode = S.mfaOn && aal.data.currentLevel !== 'aal2';
    if (S.needCode) {
      const f = await sb.auth.mfa.listFactors();
      S.factorId = f.data && f.data.totp && f.data.totp[0] ? f.data.totp[0].id : null;
      S.me = null; return false;
    }
    const mine = await sb.from('vibrant_members').select('user_id,email,name,role').eq('user_id', S.user.id).maybeSingle();
    S.me = mine.data || null;
    if (!S.me) {
      const req = await sb.from('vibrant_requests').select('user_id').eq('user_id', S.user.id).maybeSingle();
      S.requested = !!req.data; return false;
    }
    const lock = await sb.from('vibrant_snapshot').select('data').eq('id', 'lock').maybeSingle();
    if (lock.error) { toast('Could not check the passcode: ' + lock.error.message, true); S.lock = { salt: '', hash: '' }; } else S.lock = lock.data ? lock.data.data : null;
    const [snap, fu, pb, chat, members, reqs] = await Promise.all([
      sb.from('vibrant_snapshot').select('data,updated_at').eq('id', 'current').maybeSingle(),
      sb.from('vibrant_followups').select('*').order('created_at', { ascending: false }),
      sb.from('vibrant_playbook').select('*').order('created_at'),
      sb.from('vibrant_chat').select('*').order('created_at').limit(200),
      sb.from('vibrant_members').select('user_id,email,name,role').order('created_at'),
      sb.from('vibrant_requests').select('user_id,email,name,created_at').order('created_at'),
    ]);
    const failed = [snap, fu, pb, chat, members].find((r) => r.error);
    if (failed) toast('Could not load everything: ' + failed.error.message, true);
    S.snapshot = snap.data ? snap.data.data : null;
    S.followups = fu.data || []; S.playbook = pb.data || []; S.chat = chat.data || [];
    S.members = members.data || []; S.requests = (reqs.data || []).filter((r) => r.user_id !== S.user.id);
    return true;
  }
  const myName = () => (S.me && (S.me.name || S.me.email)) || 'Me';

  /* ---------- numbers ---------- */
  function calc(p, y) {
    const d = p.y[y]; if (!d) return null;
    const pay = d.wages + d.taxes, net = d.collected - pay - (d.laundry || 0);
    const D = S.snapshot.detail, x = D && String(D.year) === String(y) && D.p[p.id];
    const jane = x ? { products: x.m.reduce((s, r) => s + r[2], 0), appts: x.m.reduce((s, r) => s + r[3], 0), patients: x.uniq } : {};
    return { ...d, ...jane, pay, net, share: d.collected ? (pay / d.collected) * 100 : 0 };
  }
  function status(p, c) {
    if (!p.target) return { cls: 'info', text: 'Owner' };
    if (c.share <= p.target[1]) return { cls: 'good', text: 'In range' };
    if (c.share <= p.target[1] + 15) return { cls: 'warn', text: 'Above range' };
    return { cls: 'bad', text: 'Far above range' };
  }
  function totals(y) {
    let collected = 0, net = 0, pay = 0, products = 0, appts = null;
    S.snapshot.providers.forEach((p) => { const c = calc(p, y); if (c) { collected += c.collected; net += c.net; pay += c.pay; products += c.products || 0; if (c.appts != null) appts = (appts || 0) + c.appts; } });
    return { collected, net, pay, products, appts, patients: uniq('all', y) };
  }
  const count = (v) => Math.round(v || 0).toLocaleString('en-US');
  // Extra rows from Jane: products vs appointments, visits and individual patients.
  function janeRows(o) {
    if (o.appts == null) return '';
    return `<dt>Products sold</dt><dd>${money(o.products || 0)}</dd><dt>Appointments and services</dt><dd>${money(o.collected - (o.products || 0))}</dd>
      <dt>Appointments seen</dt><dd>${count(o.appts)}</dd>${o.patients != null ? `<dt>Individual patients</dt><dd>${count(o.patients)}</dd><dt>Visits per patient</dt><dd>${o.patients ? (o.appts / o.patients).toFixed(1) : '0'}</dd>` : ''}`;
  }
  const janeText = (o) => (o.appts == null ? '' : `\nProducts sold ${money(o.products || 0)}\nAppointments and services ${money(o.collected - (o.products || 0))}\nAppointments seen ${count(o.appts)}${o.patients != null ? `\nIndividual patients ${count(o.patients)}` : ''}`);
  const uniq = (name, y) => { const u = S.snapshot.unique; return u && u[name] && u[name][y] != null ? u[name][y] : null; };
  function groupTotals(y) {
    const map = new Map();
    S.snapshot.providers.forEach((p) => {
      const c = calc(p, y); if (!c || !p.group) return;
      const g = map.get(p.group) || { name: p.group, names: [], collected: 0, pay: 0, laundry: 0, net: 0, products: 0, appts: null };
      g.names.push(p.name); g.collected += c.collected; g.pay += c.pay; g.laundry += c.laundry || 0; g.net += c.net; g.products += c.products || 0; if (c.appts != null) g.appts = (g.appts || 0) + c.appts;
      map.set(p.group, g);
    });
    return [...map.values()].map((g) => ({ ...g, patients: uniq(g.name, y), share: g.collected ? (g.pay / g.collected) * 100 : 0 }));
  }
  const prevYear = (y) => { const i = S.snapshot.years.indexOf(y); return i > 0 ? S.snapshot.years[i - 1] : null; };
  function delta(now, before, lowerIsBetter) {
    if (before == null || !before) return '<span class="delta flat">no earlier year</span>';
    if (before < 0) return `<span class="delta ${now > before ? 'up' : 'down'} num">${now > before ? 'up' : 'down'} from ${money(before)} in ${prevYear(S.year)}</span>`;
    const ch = ((now - before) / Math.abs(before)) * 100, good = lowerIsBetter ? ch < 0 : ch > 0;
    return `<span class="delta ${Math.abs(ch) < 1 ? 'flat' : good ? 'up' : 'down'} num">${ch > 0 ? '+' : ''}${Math.round(ch)}% vs ${prevYear(S.year)}</span>`;
  }
  const ytd = (y) => (String(y) === S.snapshot.asOf.slice(0, 4) ? ` (to ${when(S.snapshot.asOf + 'T12:00:00')})` : '');
  const flagBtn = (subject, detail) =>
    `<button class="flag" type="button" data-flag="${esc(subject)}" data-detail="${esc(detail)}" aria-label="Send ${esc(subject)} to someone">Send</button>`;

  function insights(y) {
    const out = [], py = prevYear(y);
    S.snapshot.providers.forEach((p) => {
      const c = calc(p, y); if (!c) return;
      const b = py ? calc(p, py) : null, st = status(p, c);
      if (p.target && st.cls !== 'good')
        out.push({ cls: st.cls, text: `${p.name} keeps ${pct(c.share)} of what they collect in pay and payroll taxes. The range for ${p.role.toLowerCase()} is ${p.target[0]}–${p.target[1]}%.`, sub: `${p.name}: pay share ${y}` });
      if (b && b.net > 5000 && c.net < b.net * 0.75)
        out.push({ cls: 'warn', text: `${p.name}'s net fell from ${money(b.net)} in ${py} to ${money(c.net)} in ${y}${ytd(y)}. Collected went from ${money(b.collected)} to ${money(c.collected)}.`, sub: `${p.name}: net drop ${y}` });
      if (c.balance > 5000)
        out.push({ cls: 'warn', text: `${p.name} has ${money(c.balance)} of ${y} invoices still unpaid.`, sub: `${p.name}: unpaid invoices ${y}` });
      if (p.target && st.cls === 'good')
        out.push({ cls: 'good', text: `${p.name} is in range at ${pct(c.share)} and left the clinic ${money(c.net)}.`, sub: `${p.name}: in range ${y}` });
      else if (b && c.net > b.net * 1.5 && c.net - b.net > 5000)
        out.push({ cls: 'good', text: `${p.name}'s net grew from ${money(b.net)} to ${money(c.net)}.`, sub: `${p.name}: net growth ${y}` });
    });
    const order = { bad: 0, warn: 1, good: 2 };
    return out.sort((a, b) => order[a.cls] - order[b.cls]);
  }

  /* ---------- views ---------- */
  function vPulse() {
    const y = S.year, py = prevYear(y), t = totals(y), tp = py ? totals(py) : null;
    const cl = S.snapshot.clinic[y] || {}, clp = py ? S.snapshot.clinic[py] || {} : {};
    const tile = (label, val, d, detail) => `<div class="card"><div class="label"><span>${label}</span>${flagBtn(label + ' ' + y, detail)}</div><div class="big num">${money(val)}</div>${d}</div>`;
    const ntile = (label, shown, d, detail) => `<div class="card"><div class="label"><span>${label}</span>${flagBtn(label + ' ' + y, detail)}</div><div class="big num">${shown}</div>${d}</div>`;
    const groups = groupTotals(y), groupsPrev = py ? groupTotals(py) : [];
    const groupCards = groups.map((g) => {
      const b = groupsPrev.find((x) => x.name === g.name);
      const detail = `${g.name} (${g.names.join(', ')}), ${y}${ytd(y)}\nCollected ${money(g.collected)}\nWages + payroll taxes ${money(g.pay)} (${pct(g.share)} of collected)${g.laundry ? `\nLaundry ${money(g.laundry)}` : ''}\nLeft for clinic ${money(g.net)}${janeText(g)}`;
      return `<article class="card"><div class="label"><span><h3>${esc(g.name)}</h3>${esc(g.names.join(', '))}</span>${flagBtn(g.name + ' total ' + y, detail)}</div>
        <div class="big num">${money(g.net)}</div><span class="note">Left for clinic</span>${delta(g.net, b && b.net)}
        <dl class="kv num"><dt>Collected</dt><dd>${money(g.collected)}</dd><dt>Wages + payroll taxes</dt><dd>${money(g.pay)}</dd>
          ${g.laundry ? `<dt>Laundry</dt><dd>${money(g.laundry)}</dd>` : ''}<dt>Pay as share of collected</dt><dd>${pct(g.share)}</dd>${janeRows(g)}</dl></article>`;
    }).join('');
    const ins = insights(y), max = Math.max(...S.snapshot.providers.map((p) => { const c = calc(p, y); return c ? Math.abs(c.net) : 0; }), 1);
    const rows = S.snapshot.providers.map((p) => ({ p, c: calc(p, y) })).filter((r) => r.c).sort((a, b) => b.c.net - a.c.net);
    return `
    <div class="grid">
      ${tile('Collected by these providers', t.collected, delta(t.collected, tp && tp.collected), `${money(t.collected)} collected in ${y}${ytd(y)} by the tracked providers.`)}
      ${tile('Left after provider pay', t.net, delta(t.net, tp && tp.net), `${money(t.net)} left after wages, payroll taxes and laundry in ${y}${ytd(y)}.`)}
      ${tile('Clinic sales (QuickBooks)', cl.sales || 0, delta(cl.sales, clp.sales), `Clinic sales ${money(cl.sales || 0)} in ${y}${ytd(y)}.`)}
      ${tile('Clinic net income (QuickBooks)', cl.netIncome || 0, delta(cl.netIncome, clp.netIncome), `Clinic net income ${money(cl.netIncome || 0)} in ${y}${ytd(y)}.`)}
      ${t.appts != null ? `${ntile('Products sold', money(t.products), delta(t.products, tp && tp.products), `${money(t.products)} of products sold and ${money(t.collected - t.products)} from appointments and services in ${y}${ytd(y)}.`)}
      ${ntile('Appointments seen', count(t.appts), delta(t.appts, tp && tp.appts), `${count(t.appts)} appointments seen in ${y}${ytd(y)} by the tracked providers.`)}
      ${t.patients != null ? ntile('Individual patients', count(t.patients), delta(t.patients, tp && tp.patients), `${count(t.patients)} individual patients across ${count(t.appts)} appointments in ${y}${ytd(y)}.`) : ''}` : ''}
    </div>
    ${groupCards ? `<h2>Totals by category</h2><div class="grid">${groupCards}</div>` : ''}
    <section class="card"><div class="row"><h2>What needs attention</h2><span class="note">${y}${ytd(y)}</span></div>
      ${ins.length ? ins.map((i) => `<div class="item"><span class="stripe ${i.cls}"></span><div class="body">${esc(i.text)}</div>${flagBtn(i.sub, i.text)}</div>`).join('') : '<p class="muted">Nothing flagged for this year.</p>'}
    </section>
    <section class="card"><div class="row"><h2>Net profit by provider</h2>${flagBtn('Net profit by provider ' + y, rows.map((r) => `${r.p.name}: ${money(r.c.net)}`).join('\n'))}</div>
      <div class="bars">${rows.map((r) => `<div class="bar"><span class="name">${esc(r.p.name)}</span><span class="track"><span class="fill${r.c.net < 0 ? ' neg' : ''}" style="width:${Math.max(1, (Math.abs(r.c.net) / max) * 100)}%"></span></span><span class="num">${money(r.c.net)}</span></div>`).join('')}</div>
      <p class="note">Collected minus wages, payroll taxes and laundry. Before rent, front desk, supplies and owner draws.</p>
    </section>
    <p class="note">${esc(S.snapshot.sources || '')}</p>`;
  }

  function vProviders() {
    const y = S.year, years = S.snapshot.years;
    const rows = S.snapshot.providers.map((p) => ({ p, c: calc(p, y) })).filter((r) => r.c).sort((a, b) => b.c.share - a.c.share);
    const cards = rows.map(({ p, c }) => {
      const st = status(p, c), hist = years.map((yy) => ({ yy, c: calc(p, yy) }));
      const maxNet = Math.max(...hist.map((h) => (h.c ? Math.abs(h.c.net) : 0)), 1);
      const detail = `${p.name}, ${y}${ytd(y)}\nCollected ${money(c.collected)}\nWages + payroll taxes ${money(c.pay)} (${pct(c.share)} of collected)${c.laundry ? `\nLaundry ${money(c.laundry)}` : ''}\nLeft for clinic ${money(c.net)}${janeText(c)}`;
      return `<article class="card">
        <div class="label"><span><h3>${esc(p.name)}</h3>${esc(p.role)}</span>${flagBtn(p.name + ' ' + y, detail)}</div>
        <div class="row"><span class="big num">${pct(c.share)}</span><span class="pill ${st.cls}">${st.text}</span></div>
        <div class="bar" style="grid-template-columns:1fr"><span class="track" title="Pay as a share of collected">
          ${p.target ? `<span class="band" style="left:${p.target[0]}%;width:${p.target[1] - p.target[0]}%"></span>` : ''}
          <span class="fill" style="width:${Math.min(100, c.share)}%;opacity:.85"></span></span></div>
        <span class="note">Pay as a share of collected${p.target ? `. Green band is the ${p.target[0]}–${p.target[1]}% range` : ''}${c.share > 100 ? '. Bar is capped at 100%' : ''}.</span>
        <dl class="kv num"><dt>Collected</dt><dd>${money(c.collected)}</dd><dt>Wages + payroll taxes</dt><dd>${money(c.pay)}</dd>
          ${c.laundry ? `<dt>Laundry</dt><dd>${money(c.laundry)}</dd>` : ''}<dt>Left for clinic</dt><dd>${money(c.net)}</dd>
          <dt>Invoices</dt><dd>${(c.invoices || 0).toLocaleString('en-US')}</dd>${janeRows(c)}</dl>
        <div><span class="note">Left for clinic, ${years[0]}–${years[years.length - 1]}</span>
          <div class="mini" role="img" aria-label="${esc(hist.map((h) => h.yy + ': ' + (h.c ? money(h.c.net) : 'not here')).join(', '))}">
          ${hist.map((h) => `<span class="${h.yy === y ? 'now' : ''}${h.c && h.c.net < 0 ? ' neg' : ''}" style="height:${h.c ? Math.max(6, (Math.abs(h.c.net) / maxNet) * 100) : 0}%" title="${h.yy}: ${h.c ? money(h.c.net) : 'not here'}"></span>`).join('')}</div></div>
        ${S.snapshot.detail && S.snapshot.detail.p[p.id] ? `<a class="btn ghost" href="#review-${p.id}">Open ${S.snapshot.detail.year} review</a>` : ''}
      </article>`;
    }).join('');
    return `<div class="row"><h2>Providers, most expensive first</h2><span class="note">${y}${ytd(y)}</span></div><div class="grid">${cards}</div>
      <p class="note">Ranges are general industry rules of thumb, not figures verified for this clinic.</p>`;
  }

  function fuRow(f) {
    const done = f.status === 'done';
    return `<div class="fu${done ? ' done' : ''}">
      <input type="checkbox" id="fu-${esc(f.id)}" data-done="${esc(f.id)}" ${done ? 'checked' : ''} aria-label="Mark ${esc(f.subject)} ${done ? 'pending' : 'done'}">
      <div class="body" style="flex:1;min-width:0"><strong>${esc(f.subject)}</strong> <span class="pill ${done ? 'good' : 'warn'}">${done ? 'Done' : 'Pending'}</span>
        <div class="meta">${esc(f.assignee)} · sent ${when(f.created_at)} by ${esc(f.created_by_name || 'someone')}${done && f.done_at ? ` · checked off ${when(f.done_at)} by ${esc(f.done_by_name || 'someone')}` : ''}</div>
        ${f.detail ? `<div class="quote">${esc(f.detail)}</div>` : ''}${f.note ? `<div style="margin-top:6px">${esc(f.note)}</div>` : ''}
        <div class="tools"><button class="btn ghost small" type="button" data-copy="${esc(f.id)}">Copy as message</button><button class="btn ghost small" type="button" data-del-fu="${esc(f.id)}">Delete</button></div></div></div>`;
  }
  function vFollowups() {
    const pend = S.followups.filter((f) => f.status !== 'done'), done = S.followups.filter((f) => f.status === 'done');
    return `<section class="card"><div class="row"><h2>Pending</h2><span class="pill warn">${pend.length}</span></div>
        ${pend.length ? pend.map(fuRow).join('') : '<p class="muted">Nothing pending. Tap Send on any number or chart to ask someone to look into it.</p>'}</section>
      <section class="card"><div class="row"><h2>Done</h2><span class="pill good">${done.length}</span></div>
        ${done.length ? done.map(fuRow).join('') : '<p class="muted">Nothing checked off yet.</p>'}</section>
      <p class="note">The person you name sees the item here once they have a login. Nothing is emailed or texted for you: use Copy as message to send it yourself.</p>`;
  }

  const STARTERS = ['Brief me: what are the three things I should act on this month?', 'Which provider should I worry about most, and why?', 'What would it take to get everyone above range back into range?', 'What data are we missing to make better decisions?'];
  function vAdvisor() {
    const msgs = S.chat.map((m) => `<div class="msg ${m.role === 'user' ? 'user' : 'assistant'}"><span class="who">${m.role === 'user' ? esc(m.author || 'You') : 'Advisor'} · ${when(m.created_at)}</span>${esc(m.content)}
      ${m.role === 'assistant' ? `<div class="tools"><button class="btn ghost small" type="button" data-pin="${esc(m.id)}">Add to playbook</button><button class="flag" type="button" data-flag="Advisor suggestion" data-detail="${esc(m.content.slice(0, 1200))}">Send</button></div>` : ''}</div>`).join('');
    return `<section class="card"><div class="row"><h2>Playbook</h2><span class="note">What we have agreed. The advisor reads this before every answer.</span></div>
        ${S.playbook.length ? S.playbook.map((p) => `<div class="item"><div class="body">${esc(p.body)}<div class="note">${esc(p.created_by_name || '')} · ${when(p.created_at)}</div></div><button class="flag" type="button" data-del-pb="${esc(p.id)}">Remove</button></div>`).join('') : '<p class="muted">Nothing agreed yet. Add a decision below, or pin an advisor answer.</p>'}
        <form class="ask" id="pb-form"><label class="field" style="flex:1">Add a decision<input id="pb-input" maxlength="600" placeholder="e.g. Massage pay share target is 50% by June" autocomplete="off"></label><button class="btn ghost" type="submit">Add</button></form></section>
      <section class="card"><h2>Advisor</h2>
        <div class="chat" id="chat">${msgs || '<p class="muted">Ask about the numbers. The advisor sees the clinic data, the playbook and the open follow-ups.</p>'}${S.asking ? '<div class="msg assistant"><span class="who">Advisor</span>Thinking…</div>' : ''}</div>
        <div class="chips">${STARTERS.map((s) => `<button class="chip" type="button" data-starter="${esc(s)}">${esc(s)}</button>`).join('')}</div>
        <form class="ask" id="ask-form"><label class="field" style="flex:1">Your question<textarea id="ask-input" maxlength="4000" placeholder="Ask anything about the business"></textarea></label><button class="btn" type="submit" ${S.asking ? 'disabled' : ''}>Ask</button></form>
        <p class="note">Questions and the clinic numbers are sent to Claude to get an answer. Everyone with access sees this conversation.</p></section>`;
  }

  function vTeam() {
    const owner = S.me && S.me.role === 'owner';
    return `<section class="card"><h2>Who has access</h2><p class="note">Everyone listed here sees every number in the Command Center, including pay.</p>
        ${S.members.map((m) => `<div class="item"><div class="body"><strong>${esc(m.name || m.email)}</strong> <span class="pill ${m.role === 'owner' ? 'info' : 'good'}">${m.role === 'owner' ? 'Owner' : 'Member'}</span><div class="note">${esc(m.email)}</div></div>${owner && m.role !== 'owner' ? `<button class="flag" type="button" data-remove="${esc(m.user_id)}">Remove</button>` : ''}</div>`).join('')}</section>
      ${owner ? `<section class="card"><h2>Waiting for approval</h2>${S.requests.length ? S.requests.map((r) => `<div class="item"><div class="body"><strong>${esc(r.name || r.email)}</strong><div class="note">${esc(r.email)} · asked ${when(r.created_at)}</div></div><button class="btn small" type="button" data-approve="${esc(r.user_id)}">Approve</button><button class="flag" type="button" data-deny="${esc(r.user_id)}">Decline</button></div>`).join('') : '<p class="muted">Nobody is waiting. To add someone, have them open this page, create a login and tap Ask for access.</p>'}</section>` : ''}
      <section class="card"><div class="row"><h2>Two-step sign-in</h2><span class="pill ${S.mfaOn ? 'good' : 'warn'}">${S.mfaOn ? 'On' : 'Off'}</span></div>
        ${S.mfaOn ? '<p class="muted">This login needs a code from your authenticator app each time you sign in.</p>'
          : S.enroll ? `<p class="muted">Scan this with an authenticator app (Google Authenticator, Microsoft Authenticator, 1Password), then enter the 6-digit code it shows.</p>
            <img src="${S.enroll.qr}" alt="QR code for your authenticator app" width="180" height="180" style="background:#fff;border-radius:8px;padding:6px">
            <p class="note">Can’t scan? Type this key into the app instead: <span class="num">${esc(S.enroll.secret)}</span></p>
            <form id="mfa-enroll-form"><label class="field">Code<input id="mfa-enroll-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required></label><button class="btn" type="submit">Turn on</button></form>`
          : '<p class="muted">Adds a 6-digit code from an authenticator app on top of your password. Each person turns it on for their own login.</p><button class="btn" type="button" id="mfa-start">Turn on two-step sign-in</button>'}
      </section>
      <button class="btn ghost" type="button" id="signout">Sign out</button>`;
  }

  // Asked on every open, on top of the login. The code itself is never in this file.
  function vLock() {
    $('nav').classList.add('hidden'); $('years').innerHTML = ''; $('asof').textContent = 'Locked';
    return `<form class="gate card" id="lock-form"><h2>Enter passcode</h2>
        <label class="field">Passcode<input id="lock-code" type="password" inputmode="numeric" autocomplete="off" required autofocus></label>
        <button class="btn" type="submit">Unlock</button><button class="btn ghost" type="button" id="signout">Sign out</button>
        <p class="note" id="lock-msg"></p></form>`;
  }
  async function sha(text) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  /* ---------- in-depth review, one tab per person ---------- */
  const sum = (arr) => arr.reduce((s, v) => s + (v || 0), 0);
  function svgBars(labels, a, b, fmt, nameA, nameB) {
    const W = 640, H = 200, L = 44, B = 22, T = 8, n = labels.length, max = Math.max(...a.map((v, i) => v + (b ? b[i] : 0)), 1), bw = (W - L) / n;
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const ticks = [0, 0.5, 1].map((f) => '<line x1="' + L + '" x2="' + W + '" y1="' + y(max * f) + '" y2="' + y(max * f) + '" stroke="var(--line)"/><text x="' + (L - 6) + '" y="' + (y(max * f) + 4) + '" text-anchor="end">' + fmt(max * f) + '</text>').join('');
    const bars = labels.map((l, i) => {
      const x = L + i * bw + bw * 0.16, w = bw * 0.68, ha = y(0) - y(a[i]), hb = b ? y(0) - y(b[i]) : 0;
      return '<rect x="' + x + '" y="' + y(a[i]) + '" width="' + w + '" height="' + ha + '" rx="2" fill="var(--accent)"><title>' + l + ': ' + nameA + ' ' + fmt(a[i]) + '</title></rect>' +
        (b ? '<rect x="' + x + '" y="' + (y(a[i]) - hb - (hb ? 1 : 0)) + '" width="' + w + '" height="' + hb + '" rx="2" fill="var(--accent-2)"><title>' + l + ': ' + nameB + ' ' + fmt(b[i]) + '</title></rect>' : '') +
        '<text x="' + (x + w / 2) + '" y="' + (H - 6) + '" text-anchor="middle">' + l.slice(0, 3) + '</text>';
    }).join('');
    const desc = labels.map((l, i) => l + ': ' + nameA + ' ' + fmt(a[i]) + (b ? ', ' + nameB + ' ' + fmt(b[i]) : '')).join('; ');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(desc) + '">' + ticks + bars + '</svg>' +
      '<div class="legend"><span><i style="background:var(--accent)"></i>' + nameA + '</span>' + (b ? '<span><i style="background:var(--accent-2)"></i>' + nameB + '</span>' : '') + '</div>';
  }
  function svgLines(labels, series, target, maxV) {
    const W = 640, H = 200, L = 44, B = 22, T = 8, n = labels.length, max = maxV || Math.max(...series.flatMap((s) => s.v.filter((v) => v != null)), target || 0, 1) * 1.1;
    const x = (i) => L + (W - L) * (i + 0.5) / n, y = (v) => T + (H - T - B) * (1 - Math.min(v, max) / max);
    const ticks = [0, 0.5, 1].map((f) => '<line x1="' + L + '" x2="' + W + '" y1="' + y(max * f) + '" y2="' + y(max * f) + '" stroke="var(--line)"/><text x="' + (L - 6) + '" y="' + (y(max * f) + 4) + '" text-anchor="end">' + Math.round(max * f) + '%</text>').join('');
    const lines = series.map((s) => '<polyline fill="none" stroke="' + s.c + '" stroke-width="2" points="' + s.v.map((v, i) => (v == null ? '' : x(i) + ',' + y(v))).join(' ') + '"/>' +
      s.v.map((v, i) => (v == null ? '' : '<circle cx="' + x(i) + '" cy="' + y(v) + '" r="3" fill="' + s.c + '"><title>' + labels[i] + ': ' + s.name + ' ' + pct(v) + '</title></circle>')).join('')).join('');
    const tl = target ? '<line x1="' + L + '" x2="' + W + '" y1="' + y(target) + '" y2="' + y(target) + '" stroke="var(--warn)" stroke-dasharray="5 4"/>' : '';
    const xl = labels.map((l, i) => '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle">' + l.slice(0, 3) + '</text>').join('');
    const desc = series.map((s) => s.name + ': ' + labels.map((l, i) => l + ' ' + (s.v[i] == null ? 'none' : pct(s.v[i]))).join(', ')).join('; ');
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(desc) + '">' + ticks + tl + lines + xl + '</svg>' +
      '<div class="legend">' + series.map((s) => '<span><i style="background:' + s.c + '"></i>' + s.name + '</span>').join('') + (target ? '<span><i style="background:var(--warn)"></i>' + target + '% target</span>' : '') + '</div>';
  }
  function vReview() {
    const D = S.snapshot.detail, id = location.hash.slice(8);
    if (!D) return '<div class="card"><h2>No in-depth reviews loaded yet</h2></div>';
    const people = S.snapshot.providers.filter((p) => D.p[p.id]);
    const p = people.find((x) => x.id === id) || people[0], d = D.p[p.id], y = D.year, c = calc(p, y), M = D.months;
    const col = (i) => d.m.map((r) => r[i]);
    const inv = col(0), coll = col(1), prod = col(2), arr = col(3), can = col(4), ns = col(5), uq = col(6), nw = col(7), sch = col(8), bk = col(9);
    const tArr = sum(arr), tCan = sum(can), tNs = sum(ns), den = tArr + tCan + tNs || 1, canRate = (tCan / den) * 100, nsRate = (tNs / den) * 100;
    const util = sum(sch) ? (sum(bk) / sum(sch)) * 100 : null, clinicAvg = sum(D.clinicUtil) / D.clinicUtil.filter((v) => v != null).length;
    const half = (v, from, to) => { const s = v.slice(from, to); return sum(s) / s.length; };
    const revCh = half(inv, 0, 6) ? ((half(inv, 6, 11) - half(inv, 0, 6)) / half(inv, 0, 6)) * 100 : 0;
    const rate = (cls, text) => '<span class="pill ' + cls + '">' + text + '</span>';
    const rUtil = util == null ? rate('info', 'No schedule set') : util >= 80 ? rate('good', 'Successful') : util >= 65 ? rate('warn', 'Needs improvement') : rate('bad', 'Below expectations');
    const rCan = canRate < 10 ? rate('good', 'Successful') : canRate <= 15 ? rate('warn', 'Needs improvement') : rate('bad', 'Below expectations');
    const rRev = revCh >= 0 ? rate('good', 'Growing') : revCh > -10 ? rate('warn', 'Easing') : rate('bad', 'Needs improvement');
    const st = status(p, c);
    const stats = [
      ['Net contribution', money(c.net), 'Collected ' + money(c.collected) + ' vs pay and payroll taxes ' + money(c.pay) + (c.laundry ? ' and laundry ' + money(c.laundry) : '') + '. Pay is ' + pct(c.share) + ' of collections. Before rent, staff and supplies.', rate(st.cls, st.text)],
      ['Revenue invoiced', money(sum(inv)), 'Appointments and services ' + money(sum(inv) - sum(prod)) + ', products ' + money(sum(prod)) + '. Average month Jul–Nov vs Jan–Jun: ' + (revCh > 0 ? '+' : '') + pct(revCh) + '.', rRev],
      ['Schedule utilization', util == null ? 'n/a' : pct(util), 'Target 80%. Clinic average ' + pct(clinicAvg) + '. Booked ' + count(sum(bk)) + ' of ' + count(sum(sch)) + ' scheduled hours.', rUtil],
      ['New-patient retention', d.ret.cohort ? d.ret.four + ' of ' + d.ret.cohort : 'n/a', 'Patients first seen Jan–Sep who reached 4 or more visits. ' + d.ret.back + ' came back at least once; median ' + d.ret.median + ' visits.', d.ret.cohort ? rate(d.ret.four / d.ret.cohort >= 0.6 ? 'good' : d.ret.four / d.ret.cohort >= 0.4 ? 'warn' : 'bad', Math.round((d.ret.four / d.ret.cohort) * 100) + '% reach 4+') : ''],
      ['New patients / month', half(nw, 6, 11).toFixed(1), 'Jul–Nov average vs ' + half(nw, 0, 6).toFixed(1) + ' in Jan–Jun. ' + count(sum(nw)) + ' new this year.', rate(half(nw, 6, 11) >= half(nw, 0, 6) ? 'good' : 'warn', half(nw, 6, 11) >= half(nw, 0, 6) ? 'Holding or growing' : 'Slowing')],
      ['Cancellations / no-shows', pct(canRate) + ' / ' + pct(nsRate), 'Targets: cancellations under 10%, no-shows under 5%. ' + count(tCan) + ' cancelled and ' + count(tNs) + ' no-shows against ' + count(tArr) + ' arrived.', rCan],
    ];
    const detail = p.name + ' review, ' + y + ytd(y) + '\n' + stats.map((s) => s[0] + ': ' + s[1]).join('\n');
    const row = (cells, tag) => '<tr>' + cells.map((v, i) => '<' + (tag || (i ? 'td' : 'th')) + (i ? ' class="num"' : ' scope="row"') + '>' + v + '</' + (tag || (i ? 'td' : 'th')) + '>').join('') + '</tr>';
    const k = (v) => count(v);
    return '<div class="chips" role="group" aria-label="Person">' + people.map((x) => '<a class="chip" href="#review-' + x.id + '"' + (x.id === p.id ? ' aria-current="true"' : '') + '>' + esc(x.name) + '</a>').join('') + '</div>' +
      '<div class="row"><h2>' + esc(p.name) + ' — ' + y + ' review</h2>' + flagBtn(p.name + ' review ' + y, detail) + '</div>' +
      '<p class="muted">' + esc(p.role) + ' · Jan 1 – ' + when(S.snapshot.asOf + 'T12:00:00') + ', ' + y + ' · Revenue and visits from Jane; pay from QuickBooks payroll</p>' +
      '<div class="grid">' + stats.map((s, i) => '<div class="card"><div class="label"><span>' + (i + 1) + '. ' + s[0] + '</span>' + flagBtn(p.name + ': ' + s[0] + ' ' + y, s[0] + ': ' + s[1] + '\n' + s[2]) + '</div><div class="big num">' + s[1] + '</div><div>' + s[3] + '</div><span class="note">' + s[2] + '</span></div>').join('') + '</div>' +
      '<section class="card"><h2>What they cost vs what they brought in</h2><dl class="kv num"><dt>Wages</dt><dd>' + money(c.wages) + '</dd><dt>Employer payroll taxes</dt><dd>' + money(c.taxes) + '</dd>' + (c.laundry ? '<dt>Laundry</dt><dd>' + money(c.laundry) + '</dd>' : '') + '<dt>Total cost to Vibrant</dt><dd>' + money(c.pay + (c.laundry || 0)) + '</dd><dt>Collected from their patients</dt><dd>' + money(c.collected) + '</dd><dt><strong>Net contribution before overhead</strong></dt><dd><strong>' + money(c.net) + '</strong></dd></dl></section>' +
      '<section class="card"><h2>Revenue by month</h2>' + svgBars(M, inv.map((v, i) => v - prod[i]), prod, money, 'Appointments and services', 'Products') + '</section>' +
      (util == null ? '' : '<section class="card"><h2>Schedule utilization</h2>' + svgLines(M, [{ name: p.name, c: 'var(--accent)', v: sch.map((s, i) => (s ? (bk[i] / s) * 100 : null)) }, { name: 'Clinic average', c: 'var(--muted)', v: D.clinicUtil }], 80, 110) + '<span class="note">Booked hours ÷ scheduled hours.</span></section>') +
      '<section class="card"><h2>New patients by month</h2>' + svgBars(M, nw, null, k, 'New patients') + '</section>' +
      '<section class="card"><h2>Cancellation rate by month</h2>' + svgLines(M, [{ name: 'Cancelled', c: 'var(--bad)', v: can.map((v, i) => { const t = arr[i] + v + ns[i]; return t ? (v / t) * 100 : null; }) }], 10) + '</section>' +
      '<section class="card"><h2>Patient totals</h2><dl class="kv num"><dt>Individual patients seen</dt><dd>' + k(d.uniq) + '</dd><dt>Appointments seen</dt><dd>' + k(tArr) + '</dd><dt>Visits per patient</dt><dd>' + (d.uniq ? (tArr / d.uniq).toFixed(1) : '0') + '</dd><dt>Patients seen only once by ' + esc(p.name) + '</dt><dd>' + k(d.once) + '</dd>' + (d.onceSplit ? '<dt class="sub">Kept coming to other providers, or booked again</dt><dd>' + k(d.onceSplit[0]) + '</dd><dt class="sub">Already another provider\u2019s patient, not back since</dt><dd>' + k(d.onceSplit[1]) + '</dd><dt class="sub">Too recent to tell (last 60 days)</dt><dd>' + k(d.onceSplit[2]) + '</dd><dt class="sub"><strong>Never came back to the clinic</strong></dt><dd><strong>' + k(d.onceSplit[3]) + '</strong></dd>' : '') + '<dt>New patients this year</dt><dd>' + k(sum(nw)) + '</dd></dl></section>' +
      (d.onceSplit && d.once ? '<p class="note">Of the ' + k(d.once) + ' patients ' + esc(p.name) + ' saw only once, ' + k(d.onceSplit[0] + d.onceSplit[1]) + ' are patients of other providers here and ' + k(d.onceSplit[3]) + ' (' + Math.round((d.onceSplit[3] / d.once) * 100) + '%) never came back to anyone at the clinic. Looks at ' + y + ' visits only.</p>' : '') + '<section class="card"><h2>Flags to raise</h2><p><strong>Charting.</strong> Of the arrived visits in Jane, ' + k(d.charts[0]) + ' charts are signed, ' + k(d.charts[1]) + ' are still drafts and ' + k(d.charts[2]) + ' have no chart. Check whether this is clinic-wide practice before treating it as theirs.</p>' +
        (revCh < -5 ? '<p><strong>Second-half slowdown.</strong> Average monthly revenue in Jul–Nov ran ' + pct(revCh) + ' against Jan–Jun. Worth asking what changed.</p>' : '') +
        (canRate > 10 ? '<p><strong>Cancellations.</strong> ' + pct(canRate) + ' of appointments were cancelled, against a 10% target.</p>' : '') + '</section>' +
      '<section class="card"><h2>Most common visit types</h2><dl class="kv num">' + d.top.map((t) => '<dt>' + esc(t[0]) + '</dt><dd>' + k(t[1]) + '</dd>').join('') + '</dl></section>' +
      '<section class="card"><h2>Monthly data</h2><div class="scroll"><table class="tbl"><thead>' + row(['Month', 'Invoiced', 'Collected', 'Products', 'Arrived', 'Cancelled', 'No-show', 'Patients', 'New', 'Sched hrs', 'Booked hrs', 'Util %'], 'th') + '</thead><tbody>' +
        M.map((m, i) => row([m, money(inv[i]), money(coll[i]), money(prod[i]), k(arr[i]), k(can[i]), k(ns[i]), k(uq[i]), k(nw[i]), sch[i].toFixed(1), bk[i].toFixed(1), sch[i] ? pct((bk[i] / sch[i]) * 100) : '–'])).join('') +
        row(['Total', money(sum(inv)), money(sum(coll)), money(sum(prod)), k(tArr), k(tCan), k(tNs), k(d.uniq), k(sum(nw)), sum(sch).toFixed(1), sum(bk).toFixed(1), util == null ? '–' : pct(util)]) + '</tbody></table></div>' +
        '<span class="note">The last month covers Dec 1–11 only.</span></section>' +
      '<section class="card"><h2>How each number is worked out</h2><ul class="note"><li>Revenue is Jane’s invoiced total with this person as the staff member, by invoice month. Collected is what has been paid on those invoices.</li><li>Cost is QuickBooks payroll wages for the year plus calculated employer payroll taxes' + (c.laundry ? ', plus a share of laundry' : '') + '.</li><li>Utilization is Jane’s Hours Scheduled / Booked report. Cancellation and no-show rates are cancelled or no-show appointments ÷ (arrived + cancelled + no-show); rescheduled appointments are left out.</li><li>A new patient is someone who arrived for a new-patient, initial or first-appointment visit type with this person, counted in the month of that visit. Retention follows those first seen Jan to Sep and counts their arrived visits this year.</li><li>Targets are Vibrant’s proposed ones: utilization 80%+, cancellations under 10% (10–15% needs improvement), no-shows under 5%.</li></ul></section>';
  }

  /* ---------- client retention: a monthly record with a year total ---------- */
  function vRetention() {
    const R = S.snapshot.retention;
    if (!R) return '<div class="card"><h2>No retention record loaded yet</h2></div>';
    const who = location.hash.slice(11) || 'clinic', people = S.snapshot.providers.filter((p) => R.p[p.id]);
    const p = people.find((x) => x.id === who), d = p ? R.p[p.id] : R.clinic, name = p ? p.name : 'Whole clinic';
    const MN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], last = +R.asOf.slice(5, 7);
    const rows = d.m.slice(0, last), tot = [0, 1, 2, 3, 4, 5, 6].map((i) => (i ? sum(rows.map((r) => r[i])) : null));
    const kept = (r) => { const base = r[1] - r[5]; return base > 0 ? ((r[2] + r[3]) / base) * 100 : null; };
    const lostPct = (r) => { const base = r[1] - r[5]; return base > 0 ? (r[6] / base) * 100 : null; };
    const cells = (label, r, seen) => '<tr><th scope="row">' + label + '</th>' + [seen, count(r[1]), count(r[2]), count(r[3])].concat(p ? [count(r[4])] : [], [count(r[5]), count(r[6]), kept(r) == null ? '–' : pct(kept(r))]).map((v) => '<td class="num">' + v + '</td>').join('') + '</tr>';
    const head = ['Month', 'Patients seen', 'First seen', p ? 'Came back to ' + esc(name) : 'Came back', p ? 'Stayed with clinic' : 'Booked again', ...(p ? ['Other provider’s patient, not back'] : []), 'Too recent', 'Never came back', 'Kept %'];
    const detail = name + ' client retention, ' + R.year + ' to ' + when(R.asOf + 'T12:00:00') + '\nFirst seen ' + count(tot[1]) + '\nCame back ' + count(tot[2]) + '\n' + (p ? 'Stayed with clinic ' : 'Booked again ') + count(tot[3]) + (p ? '\nOther provider’s patient, not back ' + count(tot[4]) : '') + '\nToo recent to tell ' + count(tot[5]) + '\nNever came back ' + count(tot[6]) + '\nKept ' + (kept(tot) == null ? 'n/a' : pct(kept(tot)));
    const tile = (label, v, note, cls) => '<div class="card"><div class="label"><span>' + label + '</span></div><div class="big num' + (cls ? ' ' + cls : '') + '">' + v + '</div><span class="note">' + note + '</span></div>';
    return '<div class="chips" role="group" aria-label="Who">' + [{ id: 'clinic', name: 'Whole clinic' }].concat(people).map((x) => '<a class="chip" href="#retention-' + x.id + '"' + ((p ? p.id : 'clinic') === x.id ? ' aria-current="true"' : '') + '>' + esc(x.name) + '</a>').join('') + '</div>' +
      '<div class="row"><h2>Client retention — ' + esc(name) + '</h2>' + flagBtn(name + ' client retention ' + R.year, detail) + '</div>' +
      '<p class="muted">' + R.year + ', Jan 1 – ' + when(R.asOf + 'T12:00:00') + ' · From Jane appointments · Updated monthly</p>' +
      '<div class="grid">' + tile('Kept', kept(tot) == null ? 'n/a' : pct(kept(tot)), 'Of ' + count(tot[1] - tot[5]) + ' patients first seen more than 60 days ago, the share who came back' + (p ? ' or stayed with the clinic.' : ' or booked again.')) +
        tile('Never came back', count(tot[6]), (lostPct(tot) == null ? '' : pct(lostPct(tot)) + ' of those patients. ') + 'One visit, nobody else at the clinic since, nothing booked.', 'down') +
        tile('Came back' + (p ? ' to ' + esc(name) : ''), count(tot[2]), 'Two or more visits this year.') +
        tile('Too recent to tell', count(tot[5]), 'One visit in the last 60 days.') + '</div>' +
      '<section class="card"><h2>Share kept, by month first seen</h2>' + svgLines(MN.slice(0, last), [{ name: 'Kept', c: 'var(--good)', v: rows.map(kept) }, { name: 'Never came back', c: 'var(--bad)', v: rows.map(lostPct) }], null, 100) + '</section>' +
      '<section class="card"><h2>Monthly record</h2><div class="scroll"><table class="tbl"><thead><tr>' + head.map((h) => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' +
        rows.map((r, i) => cells(MN[i] + (i + 1 === last && +R.asOf.slice(8) < 28 ? ' 1–' + +R.asOf.slice(8) : ''), r, count(r[0]))).join('') + cells(R.year + ' total', tot, '–') + '</tbody></table></div>' +
        '<span class="note">Each patient is counted once, in the month of their first visit' + (p ? ' with ' + esc(name) : '') + ' this year. January is large because it includes everyone already coming before ' + R.year + '.</span></section>' +
      '<section class="card"><h2>How to read it</h2><ul class="note"><li><strong>Came back:</strong> two or more arrived visits' + (p ? ' with ' + esc(name) : '') + ' this year.</li>' + (p ? '<li><strong>Stayed with clinic:</strong> one visit with ' + esc(name) + ', then seen by someone else here, or has a future booking.</li><li><strong>Other provider’s patient, not back:</strong> had seen someone else earlier this year, tried ' + esc(name) + ' once, and has not been in since.</li>' : '<li><strong>Booked again:</strong> one visit so far and a future appointment on the books.</li>') + '<li><strong>Too recent:</strong> the one visit was in the last 60 days.</li><li><strong>Never came back:</strong> one visit, no one else since, nothing booked. The names are in the printed contact list, not on this page.</li><li><strong>Kept %:</strong> came back plus stayed, out of everyone first seen more than 60 days ago.</li></ul></section>';
  }

  function vGate() {
    $('nav').classList.add('hidden'); $('years').innerHTML = ''; $('asof').textContent = 'Sign in to continue';
    if (!sb) return `<div class="gate card"><h2>Not connected</h2><p class="muted">This page is missing its connection settings.</p></div>`;
    if (S.user && S.needCode) return `<form class="gate card" id="mfa-form"><h2>Enter your 6-digit code</h2>
        <p class="muted">Open your authenticator app and enter the code for Vibrant Command Center.</p>
        <label class="field">Code<input id="mfa-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required autofocus></label>
        <button class="btn" type="submit">Continue</button><button class="btn ghost" type="button" id="signout">Sign out</button>
        <p class="note" id="mfa-msg"></p></form>`;
    if (S.user) return `<div class="gate card"><h2>${S.requested ? 'Waiting for approval' : 'You are signed in'}</h2>
        <p class="muted">${esc(S.user.email)} ${S.requested ? 'has asked for access. The owner approves it from the Team screen.' : 'does not have access to the Command Center yet.'}</p>
        ${S.requested ? '' : '<label class="field">Your name<input id="req-name" maxlength="80" autocomplete="name"></label><button class="btn" type="button" id="req-access">Ask for access</button>'}
        <button class="btn ghost" type="button" id="recheck">Check again</button><button class="btn ghost" type="button" id="signout">Sign out</button></div>`;
    return `<form class="gate card" id="gate-form"><h2>Sign in</h2>
        <label class="field">Email<input id="gate-email" type="email" autocomplete="username" required></label>
        <label class="field">Password<input id="gate-pass" type="password" autocomplete="current-password" minlength="8" required></label>
        <button class="btn" type="submit" data-mode="in">Sign in</button><button class="btn ghost" type="submit" data-mode="up">Create a login</button>
        <p class="note" id="gate-msg">${esc(S.gateMsg)}</p></form>`;
  }

  /* ---------- render + routing ---------- */
  const VIEWS = { pulse: vPulse, providers: vProviders, review: vReview, retention: vRetention, 'follow-ups': vFollowups, advisor: vAdvisor, team: vTeam };
  const route = () => (location.hash.startsWith('#review') ? 'review' : location.hash.startsWith('#retention') ? 'retention' : VIEWS[location.hash.slice(1)] ? location.hash.slice(1) : 'pulse');
  function render() {
    if (!S.me) { view.innerHTML = vGate(); return; }
    if (S.lock && !S.unlocked && !PREVIEW) { if (!$('lock-form')) view.innerHTML = vLock(); return; }
    $('nav').classList.remove('hidden');
    if (!S.snapshot) { $('asof').textContent = 'No numbers loaded yet'; view.innerHTML = '<div class="card"><h2>No numbers loaded yet</h2><p class="muted">The clinic numbers have not been loaded into the Command Center.</p></div>'; return; }
    if (!S.year) S.year = S.snapshot.years[S.snapshot.years.length - 1];
    const r = route();
    $('asof').textContent = 'Numbers as of ' + new Date(S.snapshot.asOf + 'T12:00:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    $('years').innerHTML = r === 'pulse' || r === 'providers' ? S.snapshot.years.map((y) => `<button class="chip" type="button" data-year="${y}" aria-pressed="${y === S.year}">${y}</button>`).join('') : '';
    document.querySelectorAll('#nav a').forEach((a) => a.getAttribute('href') === '#' + (r === 'review' ? 'providers' : r) ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
    const n = S.followups.filter((f) => f.status !== 'done').length, badge = $('pending-count');
    badge.textContent = n; badge.classList.toggle('hidden', !n);
    view.innerHTML = VIEWS[r]();
    if (r === 'advisor') { const c = $('chat'); if (c && c.lastElementChild) c.lastElementChild.scrollIntoView({ block: 'nearest' }); }
  }
  async function refresh() { if (S.user || PREVIEW) { await loadAll(); render(); } }

  /* ---------- send to someone ---------- */
  function openSheet(subject, detail) {
    const names = S.members.map((m) => m.name || m.email);
    const wrap = document.createElement('div'); wrap.className = 'sheet-wrap'; wrap.id = 'sheet';
    wrap.innerHTML = `<form class="sheet" id="sheet-form" role="dialog" aria-modal="true" aria-labelledby="sheet-title">
      <h2 id="sheet-title">Ask someone to look into this</h2><div class="quote"><strong>${esc(subject)}</strong>\n${esc(detail)}</div>
      <label class="field">Who should look into it?<input id="sheet-who" list="sheet-names" required maxlength="80" autocomplete="off" placeholder="Name"><datalist id="sheet-names">${names.map((n) => `<option value="${esc(n)}">`).join('')}</datalist></label>
      <label class="field">What do you want to know?<textarea id="sheet-note" maxlength="1000" placeholder="Look into this and tell me why."></textarea></label>
      <div class="row"><button class="btn ghost" type="button" id="sheet-cancel">Cancel</button><button class="btn" type="submit">Send, mark pending</button></div></form>`;
    wrap.dataset.subject = subject; wrap.dataset.detail = detail;
    document.body.appendChild(wrap); $('sheet-who').focus();
  }
  const closeSheet = () => { const s = $('sheet'); if (s) s.remove(); };

  async function addFollowup(row) {
    if (PREVIEW) { S.followups.unshift({ id: 'p' + Date.now(), created_at: new Date().toISOString(), status: 'pending', ...row }); toast('Sent. Marked pending.'); return true; }
    return run(sb.from('vibrant_followups').insert(row), 'Sent. Marked pending.');
  }
  async function ask(text) {
    if (S.asking || !text.trim()) return;
    const mine = { role: 'user', author: myName(), content: text.trim() };
    S.asking = true;
    S.chat.push({ id: 'tmp' + Date.now(), created_at: new Date().toISOString(), ...mine }); render();
    let answer = null;
    if (PREVIEW) { answer = 'Preview only: on the live page the advisor answers here using the clinic numbers, the playbook and the open follow-ups.'; }
    else {
      await run(sb.from('vibrant_chat').insert(mine));
      const history = S.chat.slice(-24).map((m) => ({ role: m.role, content: m.content }));
      try {
        const { data, error } = await sb.functions.invoke('vibrant-advisor', { body: { messages: history } });
        if (error) { let msg = error.message; try { msg = (await error.context.json()).error || msg; } catch (_) {} throw new Error(msg); }
        answer = data.text + (data.truncated ? '\n\n(Answer was cut short. Ask me to continue.)' : '');
        await run(sb.from('vibrant_chat').insert({ role: 'assistant', author: 'Advisor', content: answer }));
      } catch (e) { console.error(e); toast('The advisor could not answer: ' + e.message, true); }
    }
    S.asking = false;
    if (PREVIEW && answer) S.chat.push({ id: 'a' + Date.now(), created_at: new Date().toISOString(), role: 'assistant', content: answer });
    if (PREVIEW) render(); else await refresh();
  }

  /* ---------- events ---------- */
  document.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) { if (e.target.id === 'sheet') closeSheet(); return; }
    const d = t.dataset;
    if (d.year) { S.year = Number(d.year); render(); }
    else if (d.flag) openSheet(d.flag, d.detail || '');
    else if (t.id === 'sheet-cancel') closeSheet();
    else if (d.starter) ask(d.starter);
    else if (d.copy) {
      const f = S.followups.find((x) => String(x.id) === d.copy); if (!f) return;
      const text = `${f.assignee}, please look into this:\n${f.subject}\n${f.detail || ''}\n${f.note || ''}`.trim();
      try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into a text or email.'); } catch (_) { toast('Could not copy on this device.', true); }
    }
    else if (d.delFu) { if (PREVIEW) S.followups = S.followups.filter((x) => String(x.id) !== d.delFu); else await run(sb.from('vibrant_followups').delete().eq('id', d.delFu), 'Deleted.'); await refresh(); }
    else if (d.delPb) { if (PREVIEW) S.playbook = S.playbook.filter((x) => String(x.id) !== d.delPb); else await run(sb.from('vibrant_playbook').delete().eq('id', d.delPb), 'Removed.'); await refresh(); }
    else if (d.pin) {
      const m = S.chat.find((x) => String(x.id) === d.pin); if (!m) return;
      const row = { body: m.content.slice(0, 1500), created_by_name: myName() };
      if (PREVIEW) { S.playbook.push({ id: 'pb' + Date.now(), created_at: new Date().toISOString(), ...row }); toast('Added to the playbook.'); } else await run(sb.from('vibrant_playbook').insert(row), 'Added to the playbook.');
      await refresh();
    }
    else if (d.approve) {
      const r = S.requests.find((x) => x.user_id === d.approve); if (!r) return;
      if (await run(sb.from('vibrant_members').insert({ user_id: r.user_id, email: r.email, name: r.name, role: 'member' }), 'Approved.')) await run(sb.from('vibrant_requests').delete().eq('user_id', r.user_id));
      await refresh();
    }
    else if (d.deny) { await run(sb.from('vibrant_requests').delete().eq('user_id', d.deny), 'Declined.'); await refresh(); }
    else if (d.remove) { await run(sb.from('vibrant_members').delete().eq('user_id', d.remove), 'Removed.'); await refresh(); }
    else if (t.id === 'signout') { if (sb) await sb.auth.signOut(); }
    else if (t.id === 'recheck') { await refresh(); }
    else if (t.id === 'mfa-start') {
      const data = await run(sb.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Command Center ' + Date.now() }));
      if (data && data.totp) { S.enroll = { id: data.id, qr: data.totp.qr_code, secret: data.totp.secret }; render(); }
    }
    else if (t.id === 'req-access') {
      const name = ($('req-name').value || '').trim();
      if (await run(sb.from('vibrant_requests').insert({ name: name || null }), 'Asked for access.')) { S.requested = true; render(); }
    }
  });
  document.addEventListener('change', async (e) => {
    const id = e.target.dataset && e.target.dataset.done; if (!id) return;
    const done = e.target.checked, patch = { status: done ? 'done' : 'pending', done_at: done ? new Date().toISOString() : null, done_by_name: done ? myName() : null };
    if (PREVIEW) Object.assign(S.followups.find((x) => String(x.id) === id), patch);
    else await run(sb.from('vibrant_followups').update(patch).eq('id', id), done ? 'Checked off.' : 'Back to pending.');
    await refresh();
  });
  document.addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = e.target.id;
    if (id === 'sheet-form') {
      const s = $('sheet'), ok = await addFollowup({ assignee: $('sheet-who').value.trim(), subject: s.dataset.subject, detail: s.dataset.detail, note: $('sheet-note').value.trim() || null, created_by_name: myName() });
      if (ok) { closeSheet(); await refresh(); }
    } else if (id === 'ask-form') { const v = $('ask-input').value; $('ask-input').value = ''; ask(v); }
    else if (id === 'pb-form') {
      const v = $('pb-input').value.trim(); if (!v) return;
      const row = { body: v, created_by_name: myName() };
      if (PREVIEW) S.playbook.push({ id: 'pb' + Date.now(), created_at: new Date().toISOString(), ...row }); else await run(sb.from('vibrant_playbook').insert(row), 'Added to the playbook.');
      await refresh();
    } else if (id === 'mfa-form') {
      const r = await sb.auth.mfa.challengeAndVerify({ factorId: S.factorId, code: $('mfa-code').value.trim() });
      if (r.error) { $('mfa-code').value = ''; $('mfa-msg').textContent = 'That code did not work. Try the newest code.'; }
      else { S.needCode = false; await refresh(); }
    } else if (id === 'mfa-enroll-form') {
      const ok = await run(sb.auth.mfa.challengeAndVerify({ factorId: S.enroll.id, code: $('mfa-enroll-code').value.trim() }), 'Two-step sign-in is on.');
      if (ok) { S.enroll = null; S.mfaOn = true; render(); }
    } else if (id === 'lock-form') {
      if (S.lock.hash && (await sha(S.lock.salt + $('lock-code').value.trim())) === S.lock.hash) { S.unlocked = true; render(); }
      else { $('lock-code').value = ''; $('lock-msg').textContent = 'That passcode is not right.'; }
    } else if (id === 'gate-form') {
      const mode = e.submitter && e.submitter.dataset.mode, email = $('gate-email').value.trim(), password = $('gate-pass').value;
      const res = mode === 'up' ? await sb.auth.signUp({ email, password }) : await sb.auth.signInWithPassword({ email, password });
      if (res.error) { S.gateMsg = res.error.message; render(); }
      else if (mode === 'up' && !res.data.session) { S.gateMsg = 'Check your email for a confirmation link, then come back and sign in.'; render(); }
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });
  window.addEventListener('hashchange', render);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.me && !S.asking && !$('sheet')) refresh(); });

  /* ---------- start ---------- */
  if (PREVIEW) { loadAll().then(render); }
  else if (!sb) { render(); }
  else {
    sb.auth.onAuthStateChange((_evt, session) => {
      const u = session ? session.user : null;
      if ((u && u.id) === (S.user && S.user.id) && S.me) return; // token refresh, nothing changed
      S.user = u; S.me = null; S.gateMsg = '';
      if (!u) { render(); return; }
      setTimeout(refresh, 0); // never await Supabase calls inside the auth callback
    });
  }
})();
