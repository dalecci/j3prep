// Shell: sign-in, navigation, actions, saving and the time tracker.
(function () {
  const app = document.getElementById("app"), store = NG.store, esc = NG.esc; let cleanup = null, route = "";
  const toast = t => { document.querySelectorAll(".toast").forEach(x => x.remove()); const d = document.createElement("div"); d.className = "toast"; d.setAttribute("role", "status"); d.textContent = t; document.body.append(d); setTimeout(() => d.remove(), 3500); };
  const lead = () => store.state && store.state.role === "leader";
  const NAV = { student: [["home", "Home"], ["path", "Path"], ["practice", "Practice"], ["videos", "Videos"], ["card", "My card"]], leader: [["team", "Team"], ["rehearsal", "Rehearsal"], ["assign", "Assign"], ["videos", "Videos"], ["messages", "Messages"], ["path", "Course"], ["practice", "Games"], ["settings", "Settings"]] };
  const LEADER_ONLY = ["songs", "team", "student", "rehearsal", "assign", "settings"], STUDENT_ONLY = ["home", "card", "cert"];
  const TAB = { songs: "practice", level: "path", lesson: "path", quiz: "path", cert: "path", game: "practice", metronome: "practice", jam: "practice", calibrate: "practice", video: "videos", student: "team" };

  // ---------- sign-in ----------
  function login(err) {
    if (cleanup) { cleanup(); cleanup = null; }
    app.innerHTML = `<div class="login"><img src="icon.svg" alt="" width="64"><div><h1>NextGen Worship Music Academy</h1><p>Learn it, practice it, beat your best.</p></div><form id="lf"><label for="lc">Your sign-in code</label><input id="lc" autocomplete="off" autocapitalize="characters" spellcheck="false" required>${err ? `<p role="alert" class="chip bad" style="white-space:normal">${esc(err)}</p>` : ""}<button class="btn">Sign in</button></form>${store.live ? `<p class="small muted">Lost your code? Ask a leader for a new one.</p>` : `<div class="panel stack"><h2>Try the demo</h2><p class="small">Sample students, saved only in this browser.</p><div class="row"><button class="btn ghost" data-demo="LEADER">Open as a leader</button><button class="btn ghost" data-demo="DEMO-0001">Open as a student</button></div></div>`}</div>`;
    const go = async c => { try { if (!(await store.login(c))) return login("That code didn't work. Check it and try again."); await store.refresh(); trail = []; location.hash = ""; render(); } catch (e) { login("We couldn't reach the server. Check your connection and try again."); } };
    document.getElementById("lf").onsubmit = e => { e.preventDefault(); go(document.getElementById("lc").value); };
    app.querySelectorAll("[data-demo]").forEach(b => b.onclick = () => go(b.dataset.demo));
  }

  // ---------- where you came from. Each stop is { h: address, t: title, y: scroll position }. Kept for this visit, so a refresh doesn't lose it. ----------
  const TK = "ng-trail", PARENT = { level: () => "path", lesson: a => "level-" + a[0], quiz: a => "level-" + a[0], game: () => "practice", metronome: () => "practice", jam: () => "practice", calibrate: () => "practice", songs: () => "game-highway", video: () => "videos", student: () => "team" };
  let trail = []; try { trail = JSON.parse(sessionStorage.getItem(TK)) || []; } catch (e) {}
  const keepTrail = () => { try { sessionStorage.setItem(TK, JSON.stringify(trail)); } catch (e) {} };
  // Call before the screen is replaced. Returns the scroll position to go back to, or null for a new screen.
  function step(h) {
    const top = trail[trail.length - 1], under = trail[trail.length - 2]; if (top && top.h === h) return null;
    if (top) top.y = scrollY; if (under && under.h === h) { trail.pop(); return under.y || 0; }
    trail.push({ h, t: "", y: 0 }); if (trail.length > 40) trail.shift(); return null;
  }
  const behind = (name, args) => { const u = trail[trail.length - 2]; if (u) return u; const p = PARENT[name] ? PARENT[name](args) : lead() ? "team" : "home"; return trail[trail.length - 1].h === p ? null : { h: p, t: "" }; };
  const goBack = () => {
    if (document.querySelector("main.playing")) return render(); // stops the game and shows its start screen
    const [name, ...args] = parse(), b = behind(name, args); if (!b) return; if (trail.length < 2) trail.unshift({ h: b.h, t: b.t, y: 0 });
    location.replace("#" + b.h);
  };

  // ---------- drawing ----------
  function parse() {
    const h = decodeURIComponent(location.hash.slice(1)), home = lead() ? "team" : "home", m = h.match(/^([a-z]+)(?:-(.+))?$/);
    if (!m || !Object.hasOwn(NG.views, m[1]) || (lead() ? STUDENT_ONLY : LEADER_ONLY).includes(m[1])) return [home];
    return [m[1], ...(m[1] === "lesson" ? (m[2] || "1-1").split("-") : m[2] ? [m[2]] : [])];
  }
  function render(keep) {
    if (!store.state) return login();
    if (cleanup) { cleanup(); cleanup = null; } NG.sounding = false;
    const [name, ...args] = parse();
    if (["level", "quiz", "lesson"].includes(name) && !(args[0] >= 1 && args[0] <= 10 && (name !== "lesson" || (args[1] >= 1 && args[1] <= 3)))) { location.hash = "path"; return; }
    const home = lead() ? "team" : "home", returnTo = step(name === home ? home : location.hash.slice(1)); route = name; const v = NG.views[name](...args), un = NG.unread(), y = scrollY, nav = NAV[lead() ? "leader" : "student"], tab = TAB[name] || name, back = behind(name, args);
    app.innerHTML = `${store.live ? "" : `<div class="banner">Demo with sample students. Nothing here is shared. <button class="btn sm ghost" data-act="resetDemo">Reset</button></div>`}<div class="banner" id="unsent" hidden></div>
      <header class="top"><img src="icon.svg" alt=""><b>NextGen</b>${lead() ? "" : `<a href="#messages">Messages${un ? ` (${un})` : ""}</a>`}<button class="btn sm ghost" data-act="logout">Sign out</button></header>
      ${back ? `<div class="backbar"><button type="button" class="back" data-act="back"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg><span class="to">Back${back.t ? " to " + esc(back.t) : ""}</span><span class="halt">Stop</span></button></div>` : ""}
      <main class="${v.wide ? "wide" : ""}" tabindex="-1">${v.html}</main><nav class="tabs ${lead() ? "many" : ""}" aria-label="Main">${nav.map(([h, t]) => `<a href="#${h}" ${tab === h ? `aria-current="page"` : ""}>${t}${h === "messages" && un ? `<i>${un}</i>` : ""}</a>`).join("")}</nav>`;
    const main = app.querySelector("main"); if (v.mount) cleanup = v.mount(main) || null;
    const here = trail[trail.length - 1], own = nav.find(x => x[0] === name), h1 = main.querySelector("h1"); here.t = own ? own[1] : h1 ? h1.textContent.trim() : ""; keepTrail();
    if (keep) scrollTo(0, y); else if (returnTo !== null) { main.focus({ preventScroll: true }); scrollTo(0, returnTo); } else { scrollTo(0, 0); main.focus({ preventScroll: true }); }
    const cur = app.querySelector("nav [aria-current]"); if (cur && lead()) cur.scrollIntoView({ block: "nearest", inline: "center" });
    unsent();
  }
  const unsent = () => { const u = document.getElementById("unsent"); if (u) { u.hidden = !store.unsent; u.textContent = `${store.unsent} ${store.unsent === 1 ? "result is" : "results are"} waiting to save. We'll keep trying while you're offline.`; } };
  store.onchange = unsent;
  const sync = async () => { try { if (!(await store.refresh())) login("You've been signed out. Enter your code again."); return true; } catch (e) { return false; } };
  // Leader changes wait for the server and say so if they fail.
  async function change(action, p, ok) { try { await store.send(action, p); await sync(); render(true); if (ok) toast(ok); return true; } catch (e) { console.error(action, e); toast("That didn't save. Check your connection and try again."); return false; } }
  // Student progress updates on screen at once and is queued if offline.
  const setProg = async (key, value) => { const s = store.state, o = s.progress.find(p => p.key === key); if (o) o.value = value; else s.progress.push({ student_id: s.me.id, key, value }); await store.record("progress", { key, value }); };
  NG.saveScore = async (game, diff, r) => {
    const s = store.state, at = new Date().toISOString(), b = s.best.find(x => x.game === game && x.diff === diff);
    if (b) { b.best = Math.max(b.best, r.score); b.plays++; b.last_at = at; } else s.best.push({ student_id: s.me.id, game, diff, best: r.score, plays: 1, last_at: at });
    s.attempts.unshift({ student_id: s.me.id, game, diff, score: r.score, detail: r.detail, created_at: at });
    await store.record("attempt", { game, diff, score: r.score, detail: r.detail });
  };
  let ytP; NG.youtube = () => ytP || (ytP = new Promise((res, rej) => { if (window.YT && YT.Player) return res(YT); window.onYouTubeIframeAPIReady = () => res(YT); const s = document.createElement("script"); s.src = "https://www.youtube.com/iframe_api"; s.onerror = () => { ytP = null; rej(new Error("YouTube blocked")); }; document.head.append(s); }));

  // ---------- actions ----------
  const stu = id => store.state.students.find(s => s.id === id);
  NG.act = {
    back: goBack,
    logout: async () => { await flushTime(); store.logout(); trail = []; keepTrail(); location.hash = ""; login(); },
    resetDemo: async () => { store.resetDemo(); await sync(); render(); }, print: () => print(),
    word: async () => { await setProg("word", NG.dayOf(new Date())); render(true); },
    lessonDone: async d => { await setProg(d.key, true); toast("Lesson done"); location.hash = d.next; },
    watched: async d => { await setProg("watched:" + d.id, true); if (d.el) render(true); },
    taskDone: async d => { await setProg("task:" + d.id, true); render(true); },
    seen: () => setProg("seen", new Date().toISOString()),
    unassign: d => change("assign_delete", { id: d.id }, "Removed"),
    editVideo: d => { NG.editVideo = d.id || null; render(); },
    delVideo: d => { const v = store.state.videos.find(x => x.id === d.id); if (confirm(`Remove "${v.title}" from the library? Assignments for it go too.`)) change("video_delete", { id: d.id }, "Removed"); },
    newCode: d => { if (confirm(`Give ${stu(d.id).name} a new code? The old one stops working and they'll be signed out.`)) change("student_code", { id: d.id }, "New code ready"); },
    newLeaderCode: d => { if (confirm(`Give ${d.name} a new code? The old one stops working and they'll be signed out.`)) change("leader_code", { id: d.id }, "New code ready"); },
    delLeader: d => { if (confirm(`Remove ${d.name} as a leader? Their code stops working and they'll be signed out.`)) change("leader_delete", { id: d.id }, "Removed"); },
    pause: d => { const s = stu(d.id); change("student_save", { id: s.id, name: s.name, instrument: s.instrument, active: !s.active }, s.active ? "Paused. Their progress is kept." : "Welcome back"); },
    delStudent: d => { if (confirm(`Delete ${stu(d.id).name} and all their scores, time and messages? This can't be undone. Use Pause to keep their progress.`)) change("student_delete", { id: d.id }, "Deleted"); },
    editSong: d => { NG.editSong = +d.id || null; render(); },
    delSong: d => { const all = store.state.settings.songs || [], s = all.find(x => x.n === +d.id); if (s && confirm(`Delete "${s.title}"? Students won't be able to play it anymore.`)) { if (NG.editSong === s.n) NG.editSong = null; change("settings", { vals: { songs: all.filter(x => x !== s) } }, "Deleted"); } },
    csv: () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["﻿" + NG.csv()], { type: "text/csv" })); a.download = `nextgen-${NG.dayOf(new Date())}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); },
  };
  const CHANGE = {
    sign: e => change("mark", { student_id: e.dataset.id, key: "sign:" + e.dataset.n, value: e.value || null }, "Saved"),
    barnabas: e => change("mark", { student_id: e.dataset.id, key: "barnabas:" + e.dataset.n, value: e.checked || null }, "Saved"),
    instrument: e => { const s = stu(e.dataset.id); change("student_save", { id: s.id, name: s.name, instrument: e.value, active: s.active }, "Saved"); },
  };
  const who = w => { const [scope, ...v] = w.split("|"); return { scope, scope_value: v.join("|") || null }; };
  const FORM = {
    reply: f => change("message", { body: f.body.trim() }, "Sent"),
    message: f => change("message", { ...who(f.who), body: f.body.trim() }, "Sent"),
    student: f => change("student_save", { name: f.name.trim(), instrument: f.instrument }, "Added. Their code is in the table."),
    leader: f => change("leader_save", { name: f.name.trim() }, "Added. Their code is in the table."),
    song: async f => {
      const meter = +f.meter, bpm = Math.max(40, Math.min(180, +f.bpm || 76)), bad = NG.parseChart(f.chart, meter).errors[0]; if (bad) return toast(bad);
      await sync(); if (!store.state) return; const all = store.state.settings.songs || [], s = { n: +f.n || Math.max(100, ...all.map(x => x.n), store.state.settings.songN || 0) + 1, title: f.title.trim(), key: f.key, bpm, meter, chart: f.chart.trim() }; // numbers are never reused, so old scores stay with the right song
      const was = NG.editSong; NG.editSong = null; if (!(await change("settings", { vals: { songN: Math.max(s.n, store.state.settings.songN || 0), songs: f.n ? all.map(x => x.n === s.n ? s : x) : [...all, s] } }, f.n ? "Saved" : "Added. It's in Highway now."))) NG.editSong = was;
    },
    rules: f => change("settings", { vals: { teamLevel: +f.teamLevel, daysNeeded: +f.daysNeeded, dayMinutes: +f.dayMinutes, quizPass: +f.quizPass } }, "Saved"),
    video: async f => { if (!/^https:\/\//i.test(f.url)) return toast("Use a link that starts with https://"); const [l, i] = f.spot ? f.spot.split(".").map(Number) : [null, null], p = { title: f.title.trim(), url: f.url.trim(), level: l, lesson: i, instrument: f.instrument || null, note: f.note.trim() }; if (f.id) p.id = f.id; const was = NG.editVideo; NG.editVideo = null; if (!(await change("video_save", p, "Saved"))) NG.editVideo = was; },
    assign: f => { const [kind, ref] = f.what.split("|"), g = NG.GAMES[ref], v = store.state.videos.find(x => x.id === ref), t = +f.target || 0; if (kind === "text" && !f.title.trim()) return toast("Write what you want them to do"); const base = kind === "game" ? `${g.name}: score ${t} or more` : kind === "video" ? `Watch: ${v.title}` : ""; change("assign", { kind, ref: ref || null, title: f.title.trim() || base, target: kind === "game" ? t : null, due: f.due || null, ...who(f.who) }, "Assigned"); },
  };
  document.addEventListener("click", e => { const b = e.target.closest("[data-act]"); if (b && NG.act[b.dataset.act]) NG.act[b.dataset.act]({ ...b.dataset, el: b }); });
  document.addEventListener("change", e => { const k = e.target.dataset && e.target.dataset.change; if (k) CHANGE[k](e.target); });
  document.addEventListener("submit", e => { const k = e.target.dataset.form; if (!k) return; e.preventDefault(); FORM[k](Object.fromEntries(new FormData(e.target))); });

  // ---------- time tracking: counts only while the page is visible and being used ----------
  const AREA = { practice: "practice", game: "practice", metronome: "practice", jam: "practice", quiz: "practice", calibrate: "practice", videos: "videos", video: "videos", path: "lessons", level: "lessons", lesson: "lessons" };
  let lastUse = Date.now(), acc = {}, lastTick = Date.now();
  ["pointerdown", "keydown", "scroll", "touchstart"].forEach(ev => addEventListener(ev, () => { lastUse = Date.now(); }, { passive: true }));
  setInterval(() => {
    const now = Date.now(), dt = Math.min(5, (now - lastTick) / 1000); lastTick = now;
    if (!store.state || lead() || document.visibilityState !== "visible") return;
    if (now - lastUse > 90000 && !NG.sounding && !NG.playing) return;
    const a = AREA[route] || "other"; acc[a] = (acc[a] || 0) + dt; if (Object.values(acc).reduce((x, y) => x + y, 0) >= 30) flushTime();
  }, 1000);
  async function flushTime() {
    const s = store.state, send = acc; acc = {}; if (!s || !s.me) return; const day = NG.dayOf(new Date()), level = NG.mine().current;
    for (const [area, v] of Object.entries(send)) { const seconds = Math.round(v); if (!seconds) continue; const o = s.time.find(t => t.day === day && t.level === level && t.area === area); if (o) o.seconds += seconds; else s.time.push({ student_id: s.me.id, day, level, area, seconds }); await store.record("time", { day, level, area, seconds }); }
  }
  NG.flushTime = flushTime;
  document.addEventListener("visibilitychange", async () => { if (document.visibilityState === "hidden") flushTime(); else if (store.state && !NG.playing) { lastTick = Date.now(); await store.flush(); } });
  setInterval(() => store.token && store.unsent && store.flush(), 20000);

  addEventListener("hashchange", async () => { if (!store.state) return; await flushTime(); if (store.live && !store.unsent && ["home", "team", "messages", "assign"].includes(parse()[0])) await sync(); if (store.state) render(); });
  (async () => {
    if (!store.token) return login();
    app.innerHTML = `<div class="login"><p>Loading</p></div>`;
    if (await sync()) { if (store.state) { render(); store.flush(); } } else { app.innerHTML = `<div class="login"><h1>We can't reach the server</h1><p>Check your connection.</p><button class="btn" onclick="location.reload()">Try again</button></div>`; }
  })();
})();
