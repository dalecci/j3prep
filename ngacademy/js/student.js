// Student screens. Each view returns {html, mount?(root) -> cleanup?, wide?}.
var NG = globalThis.NG || (globalThis.NG = {});
(function () {
  const V = NG.views = {}, esc = NG.esc, S = () => NG.store.state, L = NG.LEVELS;
  const link = (h, t, c = "btn") => `<a class="${c}" href="#${h}">${t}</a>`;
  const tick = on => `<span class="tick ${on ? "on" : ""}" aria-label="${on ? "Done" : "Not done"}">${on ? "✓" : ""}</span>`;
  const when = t => new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric" });
  // Leaders can open every student screen. They see the course fully open and nothing they do is scored.
  NG.mine = () => { const s = S(); if (s.me) return NG.standing(s.me.id, s); const x = NG.standing("", s); return { ...x, current: x.rules.teamLevel, reach: 10 }; };
  const isLead = () => S().role === "leader";
  const bestOf = (st, g, d) => (st.best.find(b => b.game === g && b.diff === d) || {}).best;
  const topOf = (st, g) => { const r = st.best.filter(b => b.game === g); return r.length ? Math.max(...r.map(b => b.best)) : null; };

  NG.staffHTML = (st, href = n => "level-" + n) => `<div><div class="staff">${[48, 72, 96, 120, 144].map(b => `<div class="rule" style="bottom:${b}px"></div>`).join("")}${L.map((l, i) => {
    const v = st.levels[i], n = i + 1, open = n <= st.reach, label = `Level ${n}: ${l.t}. ${v.sign === "mastery" ? "Mastered" : v.sign ? "Passed" : open ? "Open" : "Locked"}`;
    return `<a class="note ${v.sign || (open ? "open" : "")} ${n === st.current && !v.sign ? "now" : ""}" href="#${href(n)}" aria-label="${label}">${i ? "" : `<span class="ledger" style="bottom:24px"></span>`}<span class="head" style="bottom:${13 + 12 * i}px">${n}</span></a>`;
  }).join("")}</div><div class="stages">${st.stages.map(s => `<span class="${s.done ? "on" : ""}">${s.name}${s.done ? " ✓" : ""}</span>`).join("")}</div></div>`;

  NG.cardHTML = (s, st) => `<section class="card" aria-label="Player card"><div class="row between"><div><h2>${esc(s.name)}</h2><p>${esc(s.instrument)}, Level ${st.current}</p></div><div class="ovr" aria-label="Overall ${st.rating.ovr}">${st.rating.ovr}</div></div>
    ${st.rating.attrs.map(a => `<div class="at"><span>${a.k}</span><div class="bar"><i style="width:${a.started ? a.v : 0}%"></i></div><span>${a.started ? a.v : "–"}</span></div>`).join("")}
    <p class="small">${st.done} of 10 levels passed. ${NG.fmtTime(st.seconds)} in the app.</p></section>`;

  const openTasks = () => S().me ? S().assignments.filter(a => !NG.taskDone(a, S().me.id, S())) : [];
  NG.unread = () => { const s = S(); if (isLead()) { const seen = NG.local.get("ng-leader-seen", ""); return s.messages.filter(m => m.from_student && m.created_at > seen).length; } const seen = NG.mine().prog.seen || ""; return s.messages.filter(m => !m.from_student && m.created_at > seen).length; };
  const taskHref = a => a.kind === "video" ? "video-" + a.ref : a.kind === "game" ? "game-" + a.ref : null;
  const taskRow = a => { const h = taskHref(a), due = a.due ? `Due ${when(a.due + "T12:00")}` : "", body = `<span class="grow"><b>${esc(a.title)}</b><span class="small muted">${due}</span></span>`; return h ? `<a class="item" href="#${h}">${tick(false)}${body}</a>` : `<div class="item">${tick(false)}${body}<button class="btn sm ghost" data-act="taskDone" data-id="${a.id}">Mark done</button></div>`; };

  V.home = () => {
    const s = S(), st = NG.mine(), l = L[st.current - 1], today = NG.dayOf(new Date()), n = Math.floor(Date.now() / 864e5);
    const did = g => s.attempts.some(a => g.includes(a.game) && NG.dayOf(a.created_at) === today);
    const ear = ["interval", "chordear", "melody", "lastchord"][n % 4], gs = l.games.filter(g => g !== "jam"), skill = gs[n % gs.length], brain = n % 2 ? "brain" : "techbrain";
    const plan = [["level-" + st.current, `Word: ${l.ref}`, "2 min", st.prog.word === today], ["game-" + ear, `Ear: ${NG.GAMES[ear].name}`, "3 min", did([ear])], ["game-" + skill, `Skill: ${NG.GAMES[skill].name}`, "8 min", did([skill])], ["game-" + brain, `Quick check: ${NG.GAMES[brain].name}`, "2 min", did([brain])]];
    const ws = NG.weekStart(), per = {}; s.time.filter(t => t.day >= ws).forEach(t => { per[t.day] = (per[t.day] || 0) + t.seconds; });
    const days = [0, 1, 2, 3, 4, 5, 6].map(i => { const d = new Date(ws + "T12:00"); d.setDate(d.getDate() + i); return (per[NG.dayOf(d)] || 0) >= st.rules.dayMinutes * 60; });
    const tasks = openTasks(), msg = s.messages.filter(m => !m.from_student).slice(-1)[0], v = st.levels[st.current - 1];
    return { html: `<section class="stack"><h1>Hi ${esc(s.me.name.split(" ")[0])}</h1><p>You're on <a href="#level-${st.current}">Level ${st.current}, ${l.t}</a>. ${v.ready ? "You've done the work. Ask a leader for your live challenge." : ""}</p></section>
      <section class="stack"><h2>Today, 15 minutes</h2><div class="list">${plan.map(p => `<a class="item" href="#${p[0]}">${tick(p[3])}<span class="grow"><b>${p[1]}</b></span><span class="muted small">${p[2]}</span></a>`).join("")}</div></section>
      <section class="stack"><div class="row between"><h2>This week</h2><span class="muted">${days.filter(Boolean).length} of 5 days</span></div><div class="days">${"MTWTFSS".split("").map((d, i) => `<span class="${days[i] ? "on" : ""}">${d}</span>`).join("")}</div><p class="small muted">A day counts after ${st.rules.dayMinutes} minutes. Today: ${NG.fmtTime(per[today] || 0)}.</p></section>
      ${tasks.length ? `<section class="stack"><h2>From your leaders</h2><div class="list">${tasks.map(taskRow).join("")}</div></section>` : ""}
      ${msg ? `<section class="stack"><h2>Latest message</h2><p class="msg">${esc(msg.body)}</p><p>${link("messages", "Messages" + (NG.unread() ? ` (${NG.unread()} new)` : ""), "btn ghost")}</p></section>` : `<p>${link("messages", "Message your leaders", "btn ghost")}</p>`}` };
  };

  V.path = () => {
    const st = NG.mine();
    const rows = L.flatMap((l, i) => l.lessons.map((x, k) => { const n = i + 1, open = n <= st.reach; return `<tr><td class="n">${i * 3 + k + 1}</td><td>${open ? `<a href="#lesson-${n}-${k + 1}">${x.t}</a>` : x.t}</td><td>${n}. ${l.t}</td><td>${["Learn", "Apply", "Prove"][k]}</td><td>${l.ref}</td><td>${st.prog[`lesson:${n}.${k + 1}`] ? `<span class="chip good">Done</span>` : open ? "Open" : `<span class="muted">Locked</span>`}</td></tr>`; })).join("");
    return { html: `<section class="stack"><h1>The path</h1><p>Ten levels, four stages. Pass every level in a stage and you graduate from it.</p>${NG.staffHTML(st)}</section>
      <section class="stack"><h2>Graduations</h2><div class="list">${st.stages.map((s, i) => `<div class="item">${tick(s.done)}<span class="grow"><b>${s.name}</b><span class="small muted">${s.levels.filter(n => st.levels[n - 1].sign).length} of ${s.levels.length} levels passed</span></span>${s.done ? link("cert-" + i, "Certificate", "btn sm ghost") : ""}</div>`).join("")}</div></section>
      <section class="stack"><h2>Syllabus</h2><div class="scroll"><table><thead><tr><th>Week</th><th>Lesson</th><th>Level</th><th>Focus</th><th>Scripture</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></section>` };
  };

  const locked = n => ({ html: `<section class="stack"><h1>Level ${n} is locked</h1><p>It opens when the team gets there, or when you pass the level before it.</p><p>${link("path", "Back to the path")}</p></section>` });
  // Tile art: a row of light bars, different for every game.
  NG.art = k => { let h = 7; for (const c of k) h = (h * 31 + c.charCodeAt(0)) % 9973; return `<svg class="art" viewBox="0 0 192 48" preserveAspectRatio="none" aria-hidden="true">${Array.from({ length: 24 }, (_, i) => { h = (h * 137 + 41) % 9973; const y = 6 + (h % 40) * (0.4 + 0.6 * Math.sin((i + 1) / 25 * Math.PI)); return `<rect x="${i * 8 + 1.5}" y="${(24 - y / 2).toFixed(1)}" width="5" height="${y.toFixed(1)}" rx="2.5"/>`; }).join("")}</svg>`; };
  const gameLinks = gs => `<div class="games">${gs.map(g => g === "jam" ? `<a href="#jam"><b>Jam Loops</b><span class="small muted">Improvise over a loop in any key.</span></a>` : gameTile(g)).join("")}</div>`;
  const gameTile = g => { const x = NG.GAMES[g], b = topOf(NG.mine(), g); return `<a href="#game-${g}" data-cat="${x.cat}">${NG.art(g)}<b>${x.name}</b><span class="small muted">${x.d}</span><span class="small"><strong>${b === null ? "Not played yet" : `Your best: ${b}`}</strong></span></a>`; };

  V.level = n => {
    n = +n; const st = NG.mine(); if (n > st.reach) return locked(n); const l = L[n - 1], v = st.levels[n - 1], R = st.rules, inst = S().me ? S().me.instrument : "Vocals", today = NG.dayOf(new Date());
    const need = [[v.lessons === 3, `Finish the lessons: ${v.lessons} of 3`], [v.days >= R.daysNeeded, `Practice ${R.daysNeeded} days: ${v.days} so far`], [v.quiz >= R.quizPass, `Score ${R.quizPass} on the quiz: best ${v.quiz}`], [!!v.sign, v.sign ? "Live challenge passed" : "Pass the live challenge at rehearsal"]];
    return { html: `<section class="stack"><p class="small muted">Level ${n}, rehearsals ${n * 3 - 2} to ${n * 3}</p><h1>${l.t}</h1><p>${l.s}</p>${v.sign ? `<p><span class="chip ${v.sign === "mastery" ? "warn" : "good"}">${v.sign === "mastery" ? "Mastered" : "Passed"}</span> ${v.barnabas ? `<span class="chip">Barnabas mark</span>` : ""}</p>` : ""}</section>
      <section class="word stack"><h2>The Word: ${l.ref}</h2><p>${l.word}</p><p class="muted">${l.ask}</p>${isLead() ? "" : `<p>${st.prog.word === today ? `<span class="chip good">Read today</span>` : `<button class="btn ghost sm" data-act="word">I read it today</button>`}</p><p class="small muted">This part is never scored.</p>`}</section>
      <section class="stack"><h2>Lessons</h2><div class="list">${l.lessons.map((x, i) => `<a class="item" href="#lesson-${n}-${i + 1}">${tick(st.prog[`lesson:${n}.${i + 1}`])}<span class="grow"><b>${x.t}</b><span class="small muted">${x.idea}</span></span></a>`).join("")}</div></section>
      <section class="stack"><h2>Practice for ${inst.toLowerCase()}</h2><p>${l.inst[inst]}</p>${gameLinks(l.games)}</section>
      <section class="stack"><h2>To pass this level</h2><div class="list">${need.map(x => `<div class="item">${tick(x[0])}<span class="grow">${x[1]}</span></div>`).join("")}</div><p>${link("quiz-" + n, v.quiz ? "Beat your quiz score" : "Take the quiz")}</p></section>
      <section class="two"><div class="stack"><h3>Live challenge</h3><p>${l.pass}</p><p class="small muted">It earns you this: ${l.reward}</p></div><div class="hard stack"><h3>Mastery challenge</h3><p>${l.hard}</p><p class="small">Two leaders must agree.</p></div></section>` };
  };

  const thumb = v => { const y = NG.ytId(v.url); return y ? `<img loading="lazy" alt="" src="https://i.ytimg.com/vi/${y}/mqdefault.jpg">` : `<span class="ph">Video</span>`; };
  const vidCard = v => `<a href="#video-${v.id}">${thumb(v)}<b>${esc(v.title)}</b><span class="small muted">${v.level ? "Level " + v.level : "Any level"}${v.instrument ? ", " + esc(v.instrument) : ""}${NG.mine().prog["watched:" + v.id] ? ` <span class="chip good">Watched</span>` : ""}</span></a>`;
  const forMe = v => isLead() || !v.instrument || v.instrument === S().me.instrument;

  V.lesson = (n, i) => {
    n = +n; i = +i; const st = NG.mine(); if (n > st.reach) return locked(n); const l = L[n - 1], x = l.lessons[i - 1], vs = S().videos.filter(v => v.level === n && v.lesson === i && forMe(v)), done = st.prog[`lesson:${n}.${i}`], next = i < 3 ? `lesson-${n}-${i + 1}` : `quiz-${n}`, k = `${n}.${i}`;
    return { html: `<section class="stack"><p class="small"><a href="#level-${n}">Level ${n}, ${l.t}</a></p><h1>${x.t}</h1><p>${x.idea}</p><p class="goal"><b>By the end you can:</b> ${NG.MORE[k].goal[0].toLowerCase() + NG.MORE[k].goal.slice(1)}</p><p class="small muted">About 20 minutes with your instrument. Turn your sound on.</p></section>
      <section class="stack"><h2>Watch</h2>${vs.length ? `<div class="vids">${vs.map(vidCard).join("")}</div>` : `<p class="muted">No video here yet.${isLead() ? ` <a href="#videos">Add one</a>` : " You can still do the rest of the lesson."}</p>`}</section>
      ${NG.lessonHTML(k, x, isLead() ? null : S().me.instrument)}
      <section class="stack"><h2>Play the games</h2>${gameLinks(l.games)}</section>
      <p class="row">${done || isLead() ? (done ? `<span class="chip good">Lesson done</span>` : "") + link(next, i < 3 ? "Next lesson" : "Take the quiz") : `<button class="btn" data-act="lessonDone" data-key="lesson:${n}.${i}" data-next="${next}">I did this lesson</button>`}</p>`, mount: root => NG.lessonMount(root, k) };
  };

  V.practice = () => {
    const cats = [...new Set(Object.values(NG.GAMES).map(g => g.cat))].filter(c => c !== "Songs"), hb = topOf(NG.mine(), "highway");
    return { html: `<section class="stack"><h1>Practice</h1><p>Every score is out of 100. The only person you need to beat is you.</p></section>
      <a class="feature" href="#game-highway"><span class="road" aria-hidden="true">${[1, 5, 6, 4].map(d => `<i class="d${d}"></i>`).join("")}</span><span class="stack"><b>Highway</b><span>Play real worship songs on guitar, keys, bass or drums. Chords come down the road, and you hit them in time.</span><strong>${hb === null ? "Play your first song" : `Your best: ${hb}`}</strong></span></a>
      ${cats.map(c => `<section class="stack"><h2>${c}</h2><div class="games">${Object.keys(NG.GAMES).filter(k => NG.GAMES[k].cat === c).map(gameTile).join("")}</div></section>`).join("")}
      <section class="stack"><h2>Free practice</h2><div class="games"><a href="#metronome"><b>Metronome</b><span class="small muted">With bars that go silent.</span></a><a href="#jam"><b>Jam Loops</b><span class="small muted">Improvise over a loop in any key.</span></a><a href="#calibrate"><b>Set up tapping</b><span class="small muted">Do this once on each phone so rhythm scores are fair.</span></a></div></section>
      <p class="small muted">Piano: <a href="https://github.com/sfzinstruments/SalamanderGrandPiano" target="_blank" rel="noopener">Salamander Grand Piano</a> by Alexander Holm, <a href="https://creativecommons.org/licenses/by/3.0/" target="_blank" rel="noopener">CC BY 3.0</a>, adapted for this app.</p>` };
  };
  const spark = v => { if (v.length < 2) return ""; const w = 300, h = 70, x = i => 6 + i * (w - 12) / (v.length - 1), y = s => h - 6 - s / 100 * (h - 12), pts = v.map((s, i) => `${x(i)},${y(s)}`).join(" "); return `<svg viewBox="0 0 ${w} ${h}" width="100%" style="max-width:24rem" role="img" aria-label="Last ${v.length} scores: ${v.join(", ")}"><path d="M6 ${y(0)}H${w - 6}M6 ${y(100)}H${w - 6}" stroke="var(--line)"/><polyline points="${pts}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/><circle cx="${x(v.length - 1)}" cy="${y(v[v.length - 1])}" r="4.5" fill="var(--brass)"/></svg>`; };
  NG.spark = spark;
  const scoresFor = (sid, g, d) => S().attempts.filter(a => a.student_id === sid && a.game === g && a.diff === d).slice(0, 15).reverse().map(a => a.score);

  // Shared by games and quizzes: start screen, run, result against your own best, save.
  const ring = n => `<div class="ring"><svg viewBox="0 0 160 160" aria-hidden="true"><circle cx="80" cy="80" r="70"/><circle class="v" cx="80" cy="80" r="70" pathLength="100" stroke-dasharray="${n} 100"/></svg><div class="score">${n}</div></div>`;
  NG.ring = ring;
  const grade = n => n >= 90 ? "Locked in" : n >= 75 ? "Tight" : n >= 55 ? "Getting there" : n >= 30 ? "Warming up" : "Give it another go";
  function playable({ game, diffs, title, intro, run, back, note, g = {} }) {
    return { html: `<section class="stack intro"><h1>${title}</h1><p>${intro}</p>${note || ""}</section><section id="stage"></section>`, mount(root) {
      const stage = root.querySelector("#stage"); let stop = null, gone = false;
      const halt = () => { if (stop) stop(); stop = null; };
      const start = async d => { halt(); try { await NG.A.ready(); } catch (e) {} if (gone) return; stage.innerHTML = ""; NG.playing = true; root.classList.remove("scored"); root.classList.add("playing"); scrollTo(0, 0); stop = run(stage, d, r => { NG.playing = false; stop = null; if (!gone) finish(d, r); }); };
      const btn = ([d, label]) => { const b = bestOf(NG.mine(), game, d); return `<button type="button" data-d="${d}"><span><b>${label}</b></span><span class="${b == null ? "muted" : "best"}">${b == null ? "Start" : "Best " + b}</span></button>`; };
      const menu = () => {
        root.classList.remove("playing", "scored");
        stage.innerHTML = g.two ? `<section class="stack"><h2>How to play</h2><ol class="how">${g.how.map(x => `<li>${x}</li>`).join("")}</ol><div class="sheet" id="ex"></div><div class="row"><button type="button" class="btn ghost" id="hear">Hear an example</button></div><p class="small muted">${g.read}</p><p class="small muted">${g.why}</p></section>
          <div class="two levels"><section class="panel stack"><div><p class="lv">Level 1</p><h2>With the chart</h2></div><p class="small muted">See the notes, the count and a moving line while you tap.</p><div class="diffs">${g.diffs.map((x, i) => btn([10 + i, x])).join("")}</div></section><section class="panel stack"><div><p class="lv">Level 2</p><h2>Ears only</h2></div><p class="small muted">No chart and no count. It's worth more on your card.</p><div class="diffs">${g.diffs.map((x, i) => btn([i, x])).join("")}</div></section></div>
          <p class="small muted">Scoring: a tap within 15 ms of the beat earns 100. It loses about 7 points for every 10 ms after that. A missed note earns 0.</p>` : `<div class="diffs">${diffs.map(btn).join("")}</div>`;
        stage.querySelectorAll("[data-d]").forEach(b => b.onclick = () => start(+b.dataset.d));
        if (g.two) { const play = NG.gameExample(game, stage.querySelector("#ex")); stage.querySelector("#hear").onclick = async () => { halt(); await NG.A.ready(); if (!gone && !NG.playing) stop = play(); }; }
      };
      const finish = (d, r) => {
        root.classList.remove("playing"); root.classList.add("scored"); scrollTo(0, 0);
        const before = bestOf(NG.mine(), game, d), hist = S().me ? scoresFor(S().me.id, game, d) : [], pb = before == null || r.score > before, label = diffs.find(x => x[0] === d)[1], up = g.two && d >= 10 && r.score >= 80;
        stage.innerHTML = `<div class="result ${pb && before != null ? "pb" : ""}" role="status">${ring(r.score)}<div class="stack"><p class="lv">${grade(r.score)}</p><p class="gbig">${before == null ? "First score on the board" : pb ? `New best. You beat ${before} by ${r.score - before}` : r.score === before ? "You matched your best" : `${before - r.score + 1} more to beat your best of ${before}`}</p><p>${esc(r.good || r.detail)}</p></div></div>${r.tip ? `<div class="hard stack"><h3>Work on this next</h3><p>${esc(r.tip)}</p>${r.setup ? `<p class="small"><a href="#calibrate">Set up tapping</a></p>` : ""}</div>` : ""}<div class="row"><button type="button" class="btn" id="again">Play again</button>${up ? `<button type="button" class="btn ghost" id="up">Try it ears only</button>` : ""}<button type="button" class="btn ghost" id="other">${diffs.length > 1 ? g.two ? "Change level" : "Change difficulty" : "Done"}</button></div>${r.report || ""}${hist.length ? `<section class="stack"><h2>Your last scores</h2>${spark([...hist, r.score])}</section>` : ""}<p class="small muted">${label}${isLead() ? ". Leader scores aren't saved." : ""}</p>`;
        if (r.mount) r.mount(stage);
        stage.querySelector("#again").onclick = () => start(d); if (up) stage.querySelector("#up").onclick = () => start(d - 10); stage.querySelector("#other").onclick = () => diffs.length > 1 ? menu() : (location.hash = back[0]); stage.querySelector("#again").focus({ preventScroll: true });
        if (!isLead()) NG.saveScore(game, d, { score: r.score, detail: r.detail });
      };
      menu(); return () => { gone = true; NG.playing = false; root.classList.remove("playing"); halt(); };
    } };
  }
  V.game = k => { const g = NG.GAMES[k]; if (!g) return V.practice(); if (g.view) return g.view(); return playable({ game: k, title: g.name, intro: g.d, diffs: NG.diffsOf(g), g, run: g.run, back: ["practice", "All practice"], note: g.tap ? `<p class="small muted">Tap the pad or press the space bar. First time on this phone? <a href="#calibrate">Set up tapping</a>.</p>` : g.mic ? `<p class="small muted">This uses your microphone to read your pitch. Nothing is recorded.</p>` : "" }); };
  V.quiz = n => { n = +n; const st = NG.mine(); if (n > st.reach) return locked(n); return playable({ game: "quiz", title: `Level ${n} quiz`, intro: `Ten questions. ${st.rules.quizPass} passes.${n > 1 ? " Two of them come from earlier levels." : ""}`, diffs: [[n, L[n - 1].t]], run: (r, d, done) => NG.runQuiz(r, d, done), back: ["level-" + n, "Level " + n] }); };
  V.metronome = () => ({ html: `<section class="stack"><h1>Metronome</h1></section><section id="stage"></section>`, mount: r => NG.metronome(r.querySelector("#stage")) });
  V.jam = () => ({ html: `<section class="stack"><h1>Jam Loops</h1></section><section id="stage"></section>`, mount: r => NG.jam(r.querySelector("#stage")) });
  V.calibrate = () => ({ html: `<section class="stack"><h1>Set up tapping</h1><p>Phones and Bluetooth headphones add a small delay. Tap along with 12 clicks and we'll correct for it. Do it again if you change headphones.</p></section><section id="stage"><p><button type="button" class="btn" id="cal">Start</button></p></section>`, mount(r) { let stop; const st = r.querySelector("#stage"); r.querySelector("#cal").onclick = async () => { await NG.A.ready(); st.innerHTML = ""; stop = NG.calibrate(st, ms => { st.innerHTML = `<p class="gbig">${ms === null ? "Not enough taps to measure" : `Done. Your delay is ${ms} ms`}</p><p>${ms === null ? "Try again and tap with every click." : "Rhythm scores now take it into account."}</p><p>${link(ms === null ? "practice" : "game-silent", ms === null ? "Back to practice" : "Try Silent Bar")}</p>`; }); }; return () => stop && stop(); } });

  V.videos = () => {
    if (isLead()) return NG.leaderVideos();
    const st = NG.mine(), vs = S().videos.filter(forMe), todo = new Set(openTasks().filter(a => a.kind === "video").map(a => a.ref)), a = vs.filter(v => todo.has(v.id)), groups = [...new Set(vs.map(v => v.level || 0))].sort((x, y) => x - y);
    return { html: `<section class="stack"><h1>Videos</h1>${vs.length ? `<p>${vs.filter(v => st.prog["watched:" + v.id]).length} of ${vs.length} watched.</p>` : `<p>Your leaders haven't added videos yet. They'll show up here and inside each lesson.</p>`}</section>
      ${a.length ? `<section class="stack"><h2>Assigned to you</h2><div class="vids">${a.map(vidCard).join("")}</div></section>` : ""}
      ${groups.map(g => `<section class="stack"><h2>${g ? `Level ${g}, ${L[g - 1].t}` : "For any level"}</h2><div class="vids">${vs.filter(v => (v.level || 0) === g).map(vidCard).join("")}</div></section>`).join("")}` };
  };
  V.video = id => {
    const v = S().videos.find(x => x.id === id); if (!v) return { html: `<h1>That video was removed</h1><p>${link("videos", "All videos")}</p>` };
    const y = NG.ytId(v.url), seen = NG.mine().prog["watched:" + id];
    return { html: `<section class="stack">${v.level && v.lesson ? `<p class="small"><a href="#lesson-${v.level}-${v.lesson}">Go to its lesson</a></p>` : ""}<h1>${esc(v.title)}</h1><div class="ratio">${y ? `<div id="yt"></div>` : `<video controls playsinline src="${esc(v.url)}"></video>`}</div>${v.note ? `<p>${esc(v.note)}</p>` : ""}${isLead() ? "" : `<p id="wst">${seen ? `<span class="chip good">Watched</span>` : `<button class="btn ghost" data-act="watched" data-id="${esc(id)}">I watched it</button>`}</p>`}</section>`,
      mount(root) {
        let marked = !!seen || isLead(), poll, player; const mark = () => { if (marked) return; marked = true; NG.act.watched({ id }); const w = root.querySelector("#wst"); if (w) w.innerHTML = `<span class="chip good">Watched</span>`; };
        if (!y) { const el = root.querySelector("video"); el.onplay = () => { NG.sounding = true; }; el.onpause = () => { NG.sounding = false; }; el.ontimeupdate = () => { if (el.duration && el.currentTime / el.duration > 0.9) mark(); }; return () => { NG.sounding = false; }; }
        let gone = false; NG.youtube().then(YT => { if (gone) return; player = new YT.Player("yt", { videoId: y, host: "https://www.youtube-nocookie.com", playerVars: { rel: 0, playsinline: 1 }, events: { onStateChange: e => { NG.sounding = e.data === 1; if (e.data === 0) mark(); } } }); poll = setInterval(() => { try { const d = player.getDuration(); if (d && player.getCurrentTime() / d > 0.9) mark(); } catch (e) {} }, 2000); }, () => { const b = root.querySelector("#yt"); if (b) b.outerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${y}" allowfullscreen title="${esc(v.title)}"></iframe>`; });
        return () => { gone = true; clearInterval(poll); NG.sounding = false; };
      } };
  };

  V.card = () => {
    const s = S(), st = NG.mine(), rows = Object.keys(NG.GAMES).flatMap(g => NG.diffsOf(NG.GAMES[g]).map(([i, d]) => ({ g, i, d, b: st.best.find(b => b.game === g && b.diff === i) }))).filter(x => x.b), marks = st.levels.filter(l => l.barnabas).length, mas = st.levels.filter(l => l.sign === "mastery").length;
    return { html: `<h1>My card</h1>${NG.cardHTML(s.me, st)}<section class="stack"><h2>Earned</h2><p>${mas} mastery ${mas === 1 ? "mark" : "marks"}, ${marks} Barnabas ${marks === 1 ? "mark" : "marks"}, ${st.stages.filter(x => x.done).length} of 4 graduations.</p></section>
      <section class="stack"><h2>Scores to beat</h2>${rows.length ? `<div class="scroll"><table><thead><tr><th>Game</th><th>Best</th><th>Plays</th><th>Last scores</th></tr></thead><tbody>${rows.map(x => `<tr><td><a href="#game-${x.g}">${NG.GAMES[x.g].name}</a><br><span class="small muted">${x.d}</span></td><td><strong>${x.b.best}</strong></td><td>${x.b.plays}</td><td style="min-width:9rem">${spark(scoresFor(s.me.id, x.g, x.i)) || "One so far"}</td></tr>`).join("")}</tbody></table></div>` : `<p>Play a game and your scores will show up here.</p><p>${link("practice", "Go to practice")}</p>`}</section>
      <p class="small muted">Ratings start at 40 and come only from your own scores. Harder settings count for more.</p>` };
  };
  V.cert = i => { const st = NG.mine(), g = st.stages[+i]; if (!g || !g.done || !S().me) return V.path(); return { html: `<section class="cert"><p>NextGen Worship Music Academy</p><h1>${esc(S().me.name)}</h1><p>has graduated from</p><h2>${g.name}</h2><p>${g.levels.map(n => L[n - 1].t).join(", ")}</p><p class="small muted">Play skillfully. Psalm 33:3</p></section><p class="noprint row"><button class="btn" data-act="print">Print</button>${link("path", "Back to the path", "btn ghost")}</p>` }; };
  V.messages = () => {
    if (isLead()) return NG.leaderMessages(); const s = S();
    return { html: `<section class="stack"><h1>Messages</h1><p class="small muted">All leaders can read what you write here. Students can't see each other's messages.</p>${s.messages.length ? s.messages.slice(-60).map(m => `<div class="msg ${m.from_student ? "mine" : ""}"><span class="small muted">${m.from_student ? "You" : "Leaders"}, ${when(m.created_at)}</span><br>${esc(m.body)}</div>`).join("") : "<p>No messages yet.</p>"}</section><form data-form="reply"><label for="mbody">Write to your leaders</label><textarea id="mbody" name="body" required maxlength="2000"></textarea><div><button class="btn">Send</button></div></form>`, mount() { if (NG.unread()) NG.act.seen(); } };
  };
  NG.ui = { link, tick, when, thumb, scoresFor, topOf };
})();
