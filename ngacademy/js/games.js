// Every game has run(root, diff, done) and calls done({score 0-100, detail}) once. It returns a stop function.
var NG = globalThis.NG || (globalThis.NG = {});
(function () {
  const A = NG.A, { pick, show, mc } = NG;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  NG.esc = esc;
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;

  // Run helper: tracks timers, buses and listeners so leaving a game silences it.
  function rig() {
    const ts = new Set(), off = []; let dead = false;
    const r = {
      get dead() { return dead; },
      at(t, f) { const id = setTimeout(() => { ts.delete(id); if (!dead) f(); }, Math.max(0, (t - A.now()) * 1000)); ts.add(id); },
      after(s, f) { r.at(A.now() + s, f); },
      bus(v) { const b = A.bus(v); off.push(b.kill); return b; },
      on(el, ev, f) { el.addEventListener(ev, f); off.push(() => el.removeEventListener(ev, f)); },
      cleanup(f) { off.push(f); },
      stop() { if (dead) return; dead = true; ts.forEach(clearTimeout); off.forEach(f => { try { f(); } catch (e) {} }); },
    };
    return r;
  }

  // ---------- multiple choice engine: fixed count, or against the clock ----------
  function mcq(root, o, done) {
    const r = rig(), right = { n: 0, bad: 0 }; let i = 0, left = o.seconds || 0, cur, locked = false, bus = null;
    root.innerHTML = `<div class="ghead"><span id="gcount"></span><span id="gscore"></span></div><div id="gq"></div>`;
    const score = () => o.seconds ? NG.clamp(Math.round(right.n * 4 - right.bad * 4), 0, 100) : Math.round(right.n / o.count * 100);
    const head = () => { root.querySelector("#gcount").textContent = o.seconds ? `${left}s left` : `Question ${Math.min(i + 1, o.count)} of ${o.count}`; root.querySelector("#gscore").textContent = `${right.n} right`; };
    const end = () => { if (r.dead) return; const s = score(); r.stop(); done({ score: s, detail: `${right.n} right, ${right.bad} wrong` }); };
    const play = () => { if (!cur.play) return; if (bus) bus.kill(); bus = r.bus(); cur.play(bus, A.now() + 0.08); };
    function next() {
      if (!o.seconds && i >= o.count) return end();
      cur = o.next(i); locked = false; head();
      const q = root.querySelector("#gq");
      q.innerHTML = `<p class="gbig">${esc(cur.q)}</p>${cur.play ? `<button type="button" class="btn ghost" id="greplay">Play it again</button>` : ""}<div class="gopts">${cur.o.map((x, k) => `<button type="button" class="opt" data-k="${k}">${esc(x)}</button>`).join("")}</div><p class="gsay" role="status"></p>`;
      const rp = q.querySelector("#greplay"); if (rp) rp.onclick = play;
      q.querySelectorAll(".opt").forEach(b => b.onclick = () => {
        if (locked) return; locked = true; const ok = +b.dataset.k === cur.a; ok ? right.n++ : right.bad++; i++;
        b.classList.add(ok ? "ok" : "no"); if (!ok) q.querySelector(`[data-k="${cur.a}"]`).classList.add("ok");
        q.querySelector(".gsay").textContent = ok ? "Right." : `The answer is ${cur.o[cur.a]}.`; head();
        if (o.seconds) r.after(ok ? 0.25 : 1.1, next); else if (ok) r.after(0.8, next); else { const n = document.createElement("button"); n.type = "button"; n.className = "btn"; n.textContent = "Continue"; n.onclick = next; q.append(n); n.focus(); }
      });
      play();
    }
    if (o.seconds) { const tick = () => { left--; head(); left <= 0 ? end() : r.after(1, tick); }; r.after(1, tick); }
    next(); return r.stop;
  }

  // ---------- tap engine ----------
  function tapUI(root, r, label = "Tap") {
    root.innerHTML = `<p class="gbig" id="gmsg" role="status"></p><button type="button" class="tap" id="gtap">${label}</button><p class="gsay" id="ginfo"></p>`;
    const el = { msg: t => { root.querySelector("#gmsg").textContent = t; }, info: t => { root.querySelector("#ginfo").textContent = t; }, taps: [], ontap: null };
    const b = root.querySelector("#gtap"), hit = e => { e.preventDefault(); const t = A.tapTime(e); el.taps.push(t); b.classList.add("hit"); setTimeout(() => b.classList.remove("hit"), 90); if (el.ontap) el.ontap(t); };
    r.on(b, "pointerdown", hit);
    r.on(document, "keydown", e => { if ((e.code === "Space" || e.code === "Enter") && !e.repeat) hit(e); else if (e.code === "Space") e.preventDefault(); });
    b.focus(); return el;
  }
  const early = ms => Math.abs(ms) < 15 ? "right on it" : `${Math.abs(Math.round(ms))} ms ${ms < 0 ? "early" : "late"}`;

  function silent(root, diff, done) {
    const r = rig(), ui = tapUI(root, r), bars = [1, 2, 4][diff], bpm = [80, 80, 60][diff], b = 60 / bpm, res = [];
    const bus = r.bus(); let n = 0;
    (function round() {
      if (n >= 5) { const s = Math.round(avg(res.map(x => x.p))); r.stop(); return done({ score: s, detail: `Average miss: ${Math.round(avg(res.map(x => Math.abs(x.ms))))} ms` }); }
      const t0 = A.now() + 0.6, target = t0 + (4 + bars * 4) * b; let got = null; ui.ontap = null;
      ui.msg(`Round ${n + 1} of 5: listen`); ui.info(`One bar of click at ${bpm} BPM, then ${bars} silent. Tap the next beat one.`);
      for (let k = 0; k < 4; k++) A.click(bus, t0 + k * b, k === 0);
      r.at(t0 + 3.6 * b, () => { ui.msg("Silence. Keep counting."); ui.ontap = t => { if (got === null && t > t0 + 4 * b) { got = t; judge(); } }; });
      r.at(target + 2 * b, () => { if (got === null) judge(); });
      let judged = false;
      function judge() {
        if (judged) return; judged = true; ui.ontap = null; const ms = got === null ? 999 : (got - target) * 1000, p = got === null ? 0 : NG.timingPts(ms);
        res.push({ ms: Math.min(999, Math.abs(ms)), p }); n++;
        const reveal = Math.max(target, A.now()) + 0.05; A.click(bus, Math.max(target, A.now()), true); // you hear where beat one really was
        r.at(reveal, () => { ui.msg(got === null ? "No tap" : early(ms)); ui.info(`${p} points`); }); r.at(reveal + 1.6, round);
      }
    })();
    return r.stop;
  }

  function tap(root, diff, done) {
    const r = rig(), ui = tapUI(root, r), sub = [1, 2, 4][diff], bpm = pick([72, 80, 88, 96]), b = 60 / bpm, bus = r.bus(), t0 = A.now() + 0.6, start = t0 + 4 * b, exp = [];
    for (let k = 0; k < 20; k++) A.click(bus, t0 + k * b, k % 4 === 0);
    for (let k = 0; k < 16 * sub; k++) exp.push(start + k * b / sub);
    ui.msg("Listen for one bar"); ui.info(`${bpm} BPM. Then tap ${["every beat", "eighth notes", "sixteenth notes"][diff]} for four bars.`);
    r.at(start - b * 0.6, () => { ui.taps.length = 0; ui.msg("Tap"); });
    r.at(start + 16 * b + 0.1, () => { const s = NG.scoreTaps(exp, ui.taps, Math.min(0.16, b / sub / 2)); r.stop(); done({ score: s.score, detail: s.errs.length ? `You were mostly ${early(NG.median(s.errs))}` : "No taps landed" }); });
    return r.stop;
  }

  function keeper(root, diff, done) {
    const r = rig(), ui = tapUI(root, r), bars = [4, 8, 16][diff], bpm = pick([68, 76, 84, 92, 100]), b = 60 / bpm, bus = r.bus(), t0 = A.now() + 0.6, quiet = t0 + 8 * b, end = quiet + bars * 4 * b;
    for (let k = 0; k < 8; k++) A.click(bus, t0 + k * b, k % 4 === 0);
    ui.msg("Tap every beat with the click"); ui.info(`${bpm} BPM. The click leaves after two bars. Keep going for ${bars} more.`);
    r.at(quiet, () => ui.msg("Click is gone. Keep tapping."));
    r.at(end + 0.1, () => {
      const t = ui.taps.filter(x => x > quiet - b / 2), need = bars * 4; let score = 0, detail = "Too many missed beats to measure";
      if (t.length >= need * 0.85 && t.length <= need * 1.15) { const got = NG.tempoOf(t), d = got - bpm; score = NG.clamp(Math.round(100 - Math.max(0, Math.abs(d) - 0.3) * 14), 0, 100); detail = `${bpm} BPM became ${got.toFixed(1)}. ${Math.abs(d) < 0.5 ? "Rock solid" : d > 0 ? "You rushed" : "You dragged"}`; }
      r.stop(); done({ score, detail });
    });
    return r.stop;
  }

  // Patterns are positions on a 16-step bar.
  const PAT = [[[0, 4, 8, 12], [0, 4, 6, 8, 12], [0, 2, 4, 8, 12], [0, 4, 8, 10, 12], [0, 8, 10, 12, 14], [0, 2, 4, 6, 8, 12]],
    [[0, 6, 8, 12], [0, 4, 10, 14], [2, 6, 8, 12], [0, 6, 12, 14], [0, 2, 6, 10, 12], [0, 4, 6, 10, 14]],
    [[0, 3, 6, 10, 12], [0, 3, 4, 7, 8, 12], [0, 2, 3, 6, 8, 11, 14], [0, 3, 6, 8, 11, 14], [0, 1, 2, 4, 8, 10, 11, 12], [2, 3, 6, 8, 11, 12]]];
  function echo(root, diff, done) {
    const r = rig(), ui = tapUI(root, r), bpm = [80, 84, 76][diff], b = 60 / bpm, bus = r.bus(), pats = NG.shuffle(PAT[diff]).slice(0, 4), res = []; let n = 0;
    (function round() {
      if (n >= 4) { r.stop(); return done({ score: Math.round(avg(res)), detail: `Rhythms: ${res.join(", ")}` }); }
      const t0 = A.now() + 0.6, you = t0 + 8 * b, exp = pats[n].map(x => you + x * b / 4);
      for (let k = 0; k < 12; k++) A.click(k < 4 ? bus : soft, t0 + k * b, k % 4 === 0);
      pats[n].forEach(x => A.wood(bus, t0 + 4 * b + x * b / 4));
      ui.msg(`Rhythm ${n + 1} of 4: count in`); ui.info("Hear one bar, then tap it back in the next bar.");
      r.at(t0 + 3.8 * b, () => ui.msg("Listen")); r.at(you - b * 0.4, () => { ui.taps.length = 0; ui.msg("Your turn"); });
      r.at(you + 4 * b + 0.1, () => { const s = NG.scoreTaps(exp, ui.taps).score; res.push(s); n++; ui.msg(`${s} points`); r.after(1.3, round); });
    })();
    return r.stop;
  }
  let soft = null; // quiet click bus, made per run below
  const echoRun = (root, d, done) => { soft = A.bus(0.35); const s = echo(root, d, x => { soft.kill(); done(x); }); return () => { soft.kill(); s(); }; };

  function cue(root, diff, done) {
    const r = rig(), ui = tapUI(root, r, "Signal"), len = [4, 8, 16][diff], bpm = 96, b = 60 / bpm, res = []; let n = 0;
    (function round() {
      if (n >= 3) { r.stop(); return done({ score: Math.round(avg(res)), detail: `Cues: ${res.join(", ")}` }); }
      const bus = r.bus(), key = pick(["G", "D", "A", "E", "C"]), seq = pick([[1, 5, 6, 4], [1, 4, 6, 5], [6, 4, 1, 5]]), ch = d => A.voice(NG.scale(key)[d - 1], [2, 3, 6].includes(d) ? "m" : "");
      const lp = A.loop(bus, bpm, i => ch(seq[i % 4]), { drums: true }), target = lp.start + (len - 2) * 4 * b; r.cleanup(lp.stop); let judged = false;
      ui.msg(`Song ${n + 1} of 3`); ui.info(`This section is ${len} bars. Signal the repeat on beat one, two bars before the end.`);
      const judge = t => { if (judged) return; judged = true; ui.ontap = null; const d = t === null ? 99 : (t - target) / b, p = t === null ? 0 : NG.clamp(Math.round(100 - Math.max(0, Math.abs(d) - 0.3) * 25), 0, 100); res.push(p); n++; lp.stop(); bus.kill();
        ui.msg(t === null ? "You missed the cue" : Math.abs(d) < 0.5 ? "The band saw it in time" : `${Math.abs(d).toFixed(1)} beats ${d < 0 ? "early" : "late"}`); ui.info(`${p} points`); r.after(1.8, round); };
      ui.ontap = t => judge(t); r.at(lp.start + len * 4 * b, () => judge(null));
    })();
    return r.stop;
  }

  // ---------- piano ----------
  const NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];
  function piano(from, to, label) {
    let w = 0; const ks = []; for (let m = from; m <= to; m++) ks.push({ m, black: [1, 3, 6, 8, 10].includes(m % 12), x: 0 });
    const whites = ks.filter(k => !k.black).length; ks.forEach(k => { k.x = k.black ? w - 0.32 : w++; });
    return `<div class="piano">${ks.map(k => `<button type="button" class="key ${k.black ? "bk" : "wk"}" data-m="${k.m}" style="left:${k.x / whites * 100}%;width:${(k.black ? 0.64 : 1) / whites * 100}%" aria-label="${NAMES[k.m % 12]}">${label && !k.black ? NAMES[k.m % 12] : ""}</button>`).join("")}</div>`;
  }

  function builder(root, diff, done) {
    const r = rig(), bus = r.bus(), roots = diff ? ["C", "D", "E", "F", "G", "A", "B", "Bb", "Eb", "Ab", "F#", "C#"] : ["C", "D", "E", "F", "G", "A", "B"], qs = diff === 2 ? ["dim", "aug", "7", "maj7", "m7", "add9", "sus4", "sus2"] : ["", "m"];
    const QN = { "": "major", m: "minor", dim: "diminished", aug: "augmented", "7": "7", maj7: "major 7", m7: "minor 7", add9: "add9", sus4: "sus4", sus2: "sus2" };
    let left = 90, ok = 0, bad = 0, cur, sel, lock;
    root.innerHTML = `<div class="ghead"><span id="gcount"></span><span id="gscore"></span></div><p class="gbig" id="gq"></p>${piano(60, 83, true)}<p class="gsay" role="status"></p>`;
    const say = t => { root.querySelector(".gsay").textContent = t; }, head = () => { root.querySelector("#gcount").textContent = `${left}s left`; root.querySelector("#gscore").textContent = `${ok} built`; };
    const next = () => { let c; do c = { root: pick(roots), q: pick(qs) }; while (cur && c.root === cur.root && c.q === cur.q); cur = { ...c, notes: NG.chordNotes(c.root, c.q) }; sel = new Set(); lock = false; root.querySelectorAll(".key").forEach(k => k.classList.remove("on", "ok", "no")); root.querySelector("#gq").textContent = `${show(cur.root)} ${QN[cur.q]}`; head(); };
    root.querySelectorAll(".key").forEach(k => r.on(k, "pointerdown", () => {
      if (lock) return; const m = +k.dataset.m; if (sel.has(m)) { sel.delete(m); k.classList.remove("on"); return; }
      sel.add(m); k.classList.add("on"); A.tone(bus, m, A.now(), 0.5, 0.16);
      if (sel.size < cur.notes.length) return;
      lock = true; const want = cur.notes.map(NG.pc).sort().join(), got = [...sel].map(x => x % 12).sort().join(), win = want === got;
      win ? ok++ : bad++; root.querySelectorAll(".key.on").forEach(x => x.classList.add(win ? "ok" : "no"));
      if (win) A.chord(bus, [...sel], A.now() + 0.1, 0.7, 0.1);
      say(win ? `Yes: ${show(cur.notes.join(" "))}` : `It's ${show(cur.notes.join(" "))}`); head(); r.after(win ? 0.7 : 1.8, next);
    }));
    const tick = () => { left--; head(); if (left <= 0) { r.stop(); done({ score: NG.clamp(ok * 6 - bad * 3, 0, 100), detail: `${ok} built, ${bad} missed in 90 seconds` }); } else r.after(1, tick); };
    next(); r.after(1, tick); return r.stop;
  }

  function melody(root, diff, done) {
    const r = rig(), len = diff ? 5 : 3, sc = [60, 62, 64, 65, 67, 69, 71, 72], res = []; let n = 0, seq, got, open = false, bus;
    root.innerHTML = `<p class="gbig" id="gq"></p><button type="button" class="btn ghost" id="greplay">Play it again</button>${piano(60, 72, true)}<p class="gsay" role="status"></p>`;
    const msg = t => { root.querySelector("#gq").textContent = t; }, say = t => { root.querySelector(".gsay").textContent = t; }, rp = root.querySelector("#greplay");
    const play = () => { if (bus) bus.kill(); bus = r.bus(); const t = A.now() + 0.1; A.tone(bus, 48, t, 0.9, 0.18); seq.forEach((i, k) => A.tone(bus, sc[i], t + 1.1 + k * 0.6, 0.55, 0.22)); };
    rp.onclick = play; if (diff === 2) rp.hidden = true;
    function round() {
      if (n >= 5) { r.stop(); return done({ score: Math.round(avg(res)), detail: `Phrases: ${res.join(", ")}` }); }
      let p = pick([0, 2, 4]); seq = [p]; while (seq.length < len) { const st = diff === 2 ? pick([-5, -4, -3, -2, 2, 3, 4, 5, 1, -1]) : pick([-2, -1, 1, 2, 1, -1]); if (p + st >= 0 && p + st <= 7) { p += st; seq.push(p); } }
      got = []; open = true; msg(`Phrase ${n + 1} of 5`); say(`The low C comes first. Then play back ${len} notes.`); play();
    }
    root.querySelectorAll(".key").forEach(k => r.on(k, "pointerdown", () => {
      if (!open) return; const m = +k.dataset.m, good = m === sc[seq[got.length]]; got.push(good); A.tone(r.b || (r.b = r.bus()), m, A.now(), 0.45, 0.2); k.classList.add(good ? "ok" : "no"); setTimeout(() => k.classList.remove("ok", "no"), 300);
      if (got.length === len) { open = false; const s = Math.round(got.filter(Boolean).length / len * 100); res.push(s); n++; say(`It was ${seq.map(i => NAMES[sc[i] % 12]).join(" ")}. ${s} points`); r.after(2, round); }
    }));
    round(); return r.stop;
  }

  // ---------- singing ----------
  const LABEL = { 0: "root", 2: "2nd", 3: "minor 3rd", 4: "major 3rd", 5: "4th", 7: "5th", 9: "6th", 11: "7th" };
  async function openMic(root, r) {
    try { const m = await A.mic(); if (r.dead) { m.stop(); return null; } r.cleanup(m.stop); return m; }
    catch (e) { if (!r.dead) root.innerHTML = `<p class="gbig">We can't hear you yet</p><p>Allow the microphone for this site in your browser, then start again. Your voice is only used to read the pitch. It is never recorded or sent anywhere.</p>`; return null; }
  }
  function sing(root, diff, done) {
    const r = rig(), steps = [[0, 7], [0, 3, 4, 7], [2, 4, 5, 7, 9, 11]][diff], ROOTS = ["C", "D", "E", "F", "G", "A", "Bb"], res = []; let n = 0, mic;
    root.innerHTML = `<p class="gbig">Getting the microphone ready</p>`;
    (async () => {
      mic = await openMic(root, r); if (!mic) return; const bus = r.bus();
      root.innerHTML = `<p class="small" id="gcount"></p><p class="gbig" id="gq" role="status"></p><div class="needle" aria-hidden="true"><i id="gn"></i></div><p class="gsay" id="gs"></p>`;
      const $ = s => root.querySelector(s);
      (function round() {
        if (n >= 8) { r.stop(); return done({ score: Math.round(avg(res)), detail: `${res.filter(x => x > 0).length} of 8 notes found` }); }
        const rn = pick(ROOTS), iv = pick(steps), tgt = 48 + NG.pc(rn) + iv, st = { 0: 0, 2: 1, 3: 2, 4: 2, 5: 3, 7: 4, 9: 5, 11: 6 }[iv], t = A.now() + 0.2;
        $("#gcount").textContent = `Note ${n + 1} of 8`; $("#gq").textContent = `Root: ${show(rn)}. Sing the ${LABEL[iv]}${diff < 2 ? ` (${show(NG.above(rn, st, iv))})` : ""}`; $("#gs").textContent = "Listen to the root"; $("#gn").style.left = "50%"; $("#gn").className = "";
        A.tone(bus, 48 + NG.pc(rn), t, 1.3, 0.3); const open = t + 1.4; let held = 0, last = open;
        const finish = p => { res.push(p); n++; $("#gs").textContent = p ? `Found it. ${p} points` : `Out of time. It was ${show(NG.above(rn, st, iv))}`; A.tone(bus, tgt, A.now() + 0.1, 0.8, 0.22); r.after(1.7, round); };
        const listen = () => {
          const now = A.now(), hz = mic.pitch(), dt = now - last; last = now;
          if (hz) { const c = NG.centsOff(hz, tgt), good = Math.abs(c) <= 50; held = good ? held + dt : Math.max(0, held - dt * 2); $("#gn").style.left = 50 + NG.clamp(c, -300, 300) / 6 + "%"; $("#gn").className = good ? "ok" : ""; $("#gs").textContent = good ? "Hold it" : c < 0 ? "Go higher" : "Come down"; }
          else { held = Math.max(0, held - dt); $("#gs").textContent = "Sing now, in any octave"; }
          if (held >= 0.6) return finish(NG.clamp(Math.round(100 - Math.max(0, now - open - 2.5) * 10), 50, 100));
          if (now - open > 8) return finish(0);
          r.after(0.05, listen);
        };
        r.at(open, listen);
      })();
    })();
    return r.stop;
  }
  function harmony(root, diff, done) {
    const r = rig(); root.innerHTML = `<p class="gbig">Getting the microphone ready</p>`;
    (async () => {
      const mic = await openMic(root, r); if (!mic) return;
      const key = pick(["G", "F", "A", "D"]), sc = NG.scale(key), bpm = 66, b = 60 / bpm, bus = r.bus(), prog = [1, 5, 6, 4];
      // Degrees in the key. Melody 5 5 3 4 over 1 5 6m 4 is D D B C in G; the lower line 3 2 1 1 is B A G G.
      const mel = [5, 5, 3, 4], low = [3, 2, 1, 1], semis = [0, 0, 2, 4, 5, 7, 9, 11], base = 48 + NG.pc(key), m = d => base + semis[d];
      const t0 = A.now() + 0.8, start = t0 + 8 * b, hit = [0, 0, 0, 0, 0, 0, 0, 0], all = hit.slice();
      root.innerHTML = `<p class="gbig" id="gq" role="status">Listen to your line first</p><ol class="line">${[...prog, ...prog].map((p, i) => `<li data-i="${i}"><b>${show(sc[low[i % 4] - 1])}</b><span>${show(NG.degChord(key, p))}</span></li>`).join("")}</ol><div class="needle" aria-hidden="true"><i id="gn"></i></div><p class="gsay">Use headphones so the mic hears only you.</p>`;
      low.forEach((d, i) => A.tone(bus, m(d) + 12, t0 + i * 2 * b, 1.9 * b, 0.25));
      for (let i = 0; i < 8; i++) { const t = start + i * 4 * b, p = prog[i % 4]; A.chord(bus, A.voice(sc[p - 1], p === 6 ? "m" : ""), t, 3.9 * b, 0.06); for (let k = 0; k < 4; k++) A.click(soft2, t + k * b, k === 0); if (diff === 0) A.tone(bus, m(low[i % 4]) + 12, t, 3.8 * b, 0.1); if (diff === 2) A.tone(bus, m(mel[i % 4]) + 12, t, 3.8 * b, 0.24, "sawtooth"); }
      const soft3 = soft2; r.cleanup(() => soft3.kill());
      r.at(start - 0.2, () => { root.querySelector("#gq").textContent = "Sing your line"; });
      const listen = () => {
        const t = A.now() - start, i = Math.floor(t / (4 * b)); if (i >= 8) { const parts = hit.map((h, k) => all[k] ? h / all[k] : 0), s = Math.round(avg(parts) * 100); r.stop(); return done({ score: NG.clamp(Math.round(s * 1.1), 0, 100), detail: `In tune ${s}% of the time` }); }
        root.querySelectorAll(".line li").forEach((li, k) => li.classList.toggle("on", k === i));
        const into = t - i * 4 * b; // half a beat to move to each note
        if (into > b * 0.5 && into < b * 3.6) { const hz = mic.pitch(); all[i]++; if (hz) { const c = NG.centsOff(hz, m(low[i % 4])), ok = Math.abs(c) <= 50; if (ok) hit[i]++; const n = root.querySelector("#gn"); n.style.left = 50 + NG.clamp(c, -300, 300) / 6 + "%"; n.className = ok ? "ok" : ""; } }
        r.after(0.05, listen);
      };
      r.at(start, listen);
    })();
    const soft2 = A.bus(0.2);
    return r.stop;
  }

  // ---------- ear games on the multiple choice engine ----------
  const IV = ["", "Minor 2nd", "Major 2nd", "Minor 3rd", "Major 3rd", "Perfect 4th", "Tritone", "Perfect 5th", "Minor 6th", "Major 6th", "Minor 7th", "Major 7th", "Octave"];
  const interval = (root, d, done) => { const set = [[4, 7, 12], [3, 4, 5, 7, 12], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]][d]; return mcq(root, { count: 12, next() { const i = pick(set), lo = 50 + Math.floor(Math.random() * 12), o = set.length > 6 ? NG.shuffle([i, ...NG.shuffle(set.filter(x => x !== i)).slice(0, 4)]).sort((a, b) => a - b) : set; return { q: "How far apart are the two notes?", o: o.map(x => IV[x]), a: o.indexOf(i), play(b, t) { A.tone(b, lo, t, 0.7, 0.25); A.tone(b, lo + i, t + 0.75, 0.7, 0.25); A.chord(b, [lo, lo + i], t + 1.6, 1, 0.16); } }; } }, done); };
  const CE = [["", "m"], ["", "m", "dim", "aug"], ["", "m", "sus4", "7", "maj7", "m7"]], CN = { "": "Major", m: "Minor", dim: "Diminished", aug: "Augmented", sus4: "Sus4", "7": "Dominant 7", maj7: "Major 7", m7: "Minor 7" };
  const chordear = (root, d, done) => mcq(root, { count: 12, next() { const q = pick(CE[d]), n = pick(["C", "D", "E", "F", "G", "A", "Bb", "Eb"]); return { q: "What kind of chord is this?", o: CE[d].map(x => CN[x]), a: CE[d].indexOf(q), play(b, t) { const lo = 52 + (NG.pc(n) + 8) % 12, v = NG.chordNotes(n, q).map(x => lo + (NG.pc(x) - NG.pc(n) + 12) % 12); v.forEach((m, i) => A.tone(b, m, t + i * 0.22, 0.4, 0.18)); A.chord(b, v, t + 0.9, 1.5, 0.12); } }; } }, done);
  const lastchord = (root, d, done) => { const set = [[1, 6], [1, 4, 5, 6], [1, 2, 3, 4, 5, 6]][d], N = { 1: "1 (home)", 2: "2m", 3: "3m", 4: "4", 5: "5", 6: "6m" }; return mcq(root, { count: 10, next() { const key = pick(["C", "D", "E", "F", "G", "A"]), end = pick(set), lead = end === 5 ? [1, 6, 4] : end === 4 ? [1, 5, 6] : pick([[1, 4, 5], [1, 6, 5], [1, 2, 5]]), v = x => A.voice(NG.scale(key)[x - 1], [2, 3, 6].includes(x) ? "m" : ""); return { q: "The first chord is home. Where does the last chord land?", o: set.map(x => N[x]), a: set.indexOf(end), play(b, t) { [...lead, end].forEach((x, i) => A.chord(b, v(x), t + i * 0.85, i === 3 ? 1.9 : 0.82, 0.09)); } }; } }, done); };
  const number = (root, d, done) => mcq(root, { seconds: 60, next: () => NG.numberQ(d) }, done);
  const bank = list => { let q = []; return () => { if (!q.length) q = NG.shuffle(list); return NG.fromRow(q.pop()); }; };
  const brain = (root, d, done) => mcq(root, { seconds: 60, next: bank(d === 0 ? NG.BANKS.instruments : d === 1 ? NG.LEVELS.slice(0, 5).flatMap(l => l.quiz) : [...NG.BANKS.instruments, ...NG.LEVELS.flatMap(l => l.quiz)]) }, done);
  const techbrain = (root, d, done) => mcq(root, d === 2 ? { seconds: 60, next: bank(NG.BANKS.tech) } : { count: [10, 20][d], next: bank(NG.BANKS.tech) }, done);
  const freq = (root, d, done) => { const set = [[100, 1000, 8000], [100, 400, 1600, 6400], [63, 125, 250, 500, 1000, 2000, 4000, 8000]][d], f = x => x >= 1000 ? x / 1000 + " kHz" : x + " Hz"; return mcq(root, { count: 10, next() { const x = pick(set); return { q: "Plain sound first, then one range gets boosted. Which one?", o: set.map(f), a: set.indexOf(x), play(b, t) { const s = A.ctx.createBufferSource(), e = A.ctx.createBiquadFilter(), g = A.ctx.createGain(); s.buffer = A.noiseBuf(); s.loop = true; e.type = "peaking"; e.frequency.value = x; e.Q.value = 1.6; e.gain.setValueAtTime(0, t); e.gain.setValueAtTime([15, 13, 12][d], t + 1.4); g.gain.value = 0.16; s.connect(e); e.connect(g); g.connect(b); s.start(t); s.stop(t + 3.4); } }; } }, done); };

  NG.GAMES = {
    silent: { name: "Silent Bar", cat: "Rhythm", d: "The click disappears. Tap exactly where beat one comes back.", diffs: ["1 silent bar", "2 silent bars", "4 silent bars"], run: silent, tap: 1 },
    tap: { name: "Lock to the Click", cat: "Rhythm", d: "Tap with the metronome and see how tight you are.", diffs: ["Quarter notes", "Eighth notes", "Sixteenth notes"], run: tap, tap: 1 },
    echo: { name: "Rhythm Echo", cat: "Rhythm", d: "Hear a one-bar rhythm, then tap it back.", diffs: ["Straight", "Syncopated", "Sixteenths"], run: echoRun, tap: 1 },
    keeper: { name: "Tempo Keeper", cat: "Rhythm", d: "The click leaves and you hold the tempo alone. It measures your drift.", diffs: ["4 bars", "8 bars", "16 bars"], run: keeper, tap: 1 },
    sing: { name: "Sing the Note", cat: "Voice", d: "You hear the root. Sing the note on screen and hold it.", diffs: ["Root and 5th", "Chord notes", "Any scale note, no names"], run: sing, mic: 1 },
    harmony: { name: "Hold Your Line", cat: "Voice", d: "Sing the harmony while the chords move under you.", diffs: ["With a guide note", "Chords only", "Melody pulling at you"], run: harmony, mic: 1 },
    interval: { name: "Interval Ear", cat: "Ear", d: "Two notes. Name the distance.", diffs: ["3 intervals", "5 intervals", "All 12"], run: interval },
    chordear: { name: "Chord Ear", cat: "Ear", d: "Name the chord by its sound.", diffs: ["Major or minor", "4 triads", "With sus and 7ths"], run: chordear },
    melody: { name: "Melody Memory", cat: "Ear", d: "Hear a phrase and play it back on the keyboard.", diffs: ["3 notes", "5 notes", "5 notes, one listen"], run: melody },
    lastchord: { name: "Where Did It Land?", cat: "Ear", d: "Follow the chords and name the last one.", diffs: ["Home or 6m", "4 endings", "6 endings"], run: lastchord },
    number: { name: "Number Sprint", cat: "Theory", d: "Nashville numbers in any key, against 60 seconds.", diffs: ["Common keys", "All keys", "Whole progressions"], run: number },
    builder: { name: "Chord Builder", cat: "Theory", d: "Build the chord on the keys. 90 seconds.", diffs: ["Natural roots", "Every root", "Dim, aug, sus and 7ths"], run: builder },
    brain: { name: "Band Brain", cat: "Know your stuff", d: "60 seconds of questions on instruments and music.", diffs: ["Instruments", "Music, Levels 1-5", "Everything"], run: brain },
    techbrain: { name: "Booth Brain", cat: "Know your stuff", d: "Sound, mics, cables and slides.", diffs: ["10 questions", "20 questions", "60-second sprint"], run: techbrain },
    freq: { name: "Find the Frequency", cat: "Know your stuff", d: "Train your ears for EQ like a sound engineer.", diffs: ["3 ranges", "4 ranges", "8 ranges"], run: freq },
    cue: { name: "Call the Cue", cat: "Lead", d: "You're the music director. Signal the repeat at the right moment.", diffs: ["4-bar phrases", "8-bar phrases", "16-bar phrases"], run: cue, tap: 1 },
  };
  NG.runQuiz = (root, level, done) => { const qs = NG.makeQuiz(level); return mcq(root, { count: qs.length, next: i => qs[i] }, done); };

  // Measures this device's tap delay: tap along with 12 clicks, keep the median of the last 8.
  NG.calibrate = (root, done) => {
    const r = rig(), ui = tapUI(root, r), old = A.offset, bus = r.bus(), t0 = A.now() + 0.6, b = 0.7; A.offset = 0;
    for (let k = 0; k < 12; k++) A.click(bus, t0 + k * b, k % 4 === 0);
    ui.msg("Tap with every click"); ui.info("Don't chase it. Just settle in.");
    r.cleanup(() => { if (A.offset === 0) A.offset = old; });
    r.at(t0 + 12 * b, () => { const e = []; for (let k = 4; k < 12; k++) { const c = t0 + k * b, n = ui.taps.filter(t => Math.abs(t - c) < 0.3).map(t => t - c); if (n.length) e.push(n[0]); } const ok = e.length >= 5; A.offset = ok ? NG.clamp(NG.median(e), 0.001, 0.3) : old; r.stop(); done(ok ? Math.round(A.offset * 1000) : null); });
    return r.stop;
  };

  // ---------- unscored practice tools ----------
  NG.metronome = root => {
    const r = rig(); let on = false, t, beat, bpm = NG.local.get("ng-bpm", 80), sil = 0, play = 2, bus;
    root.innerHTML = `<div class="tool"><label for="mb">Tempo <output id="mo">${bpm}</output> BPM</label><input type="range" id="mb" min="40" max="200" value="${bpm}">
      <label for="ms">Silent bars after every 2 bars of click</label><select id="ms"><option value="0">None</option><option>1</option><option>2</option><option>4</option></select>
      <div class="row"><button type="button" class="btn" id="mg">Start</button><button type="button" class="btn ghost" id="mt">Tap tempo</button></div><p class="dots" id="md" aria-hidden="true"><i></i><i></i><i></i><i></i></p></div>`;
    const $ = s => root.querySelector(s), set = v => { bpm = NG.clamp(Math.round(v), 40, 200); $("#mb").value = bpm; $("#mo").textContent = bpm; NG.local.put("ng-bpm", bpm); };
    $("#mb").oninput = e => set(+e.target.value); $("#ms").onchange = e => { sil = +e.target.value; beat = 0; };
    const taps = []; $("#mt").onclick = () => { const n = performance.now(); if (taps.length && n - taps[taps.length - 1] > 2000) taps.length = 0; taps.push(n); if (taps.length > 8) taps.shift(); if (taps.length > 2) set(60000 * (taps.length - 1) / (taps[taps.length - 1] - taps[0])); };
    const tick = () => { if (!on) return; while (t < A.now() + 0.2) { const bar = Math.floor(beat / 4) % (play + sil), quiet = bar >= play, k = beat % 4; if (!quiet) A.click(bus, t, k === 0); r.at(t, () => { $("#md").querySelectorAll("i").forEach((d, i) => { d.className = !quiet && on && i === k ? "on" : ""; }); }); beat++; t += 60 / bpm; } r.after(0.05, tick); };
    $("#mg").onclick = async () => { await A.ready(); on = !on; $("#mg").textContent = on ? "Stop" : "Start"; NG.sounding = on; if (on) { bus = r.bus(); beat = 0; t = A.now() + 0.1; tick(); } else bus.kill(); };
    return () => { on = false; NG.sounding = false; r.stop(); };
  };
  NG.jam = root => {
    const r = rig(), P = { "1 5 6m 4": [1, 5, 6, 4], "6m 4 1 5": [6, 4, 1, 5], "1 4": [1, 4], "4 1 5 6m": [4, 1, 5, 6], "2m 5 1 6m": [2, 5, 1, 6] }; let lp, bus, kb;
    root.innerHTML = `<div class="tool"><div class="two"><div><label for="jk">Key</label><select id="jk">${NG.KEYS.map(k => `<option value="${k}" ${k === "G" ? "selected" : ""}>${show(k)}</option>`).join("")}</select></div><div><label for="jp">Chords</label><select id="jp">${Object.keys(P).map(k => `<option>${k}</option>`).join("")}</select></div></div>
      <label for="jb">Tempo <output id="jo">76</output> BPM</label><input type="range" id="jb" min="55" max="140" value="76"><label class="check"><input type="checkbox" id="jd" checked> Drums</label>
      <button type="button" class="btn" id="jg">Start the loop</button><p class="gsay" id="jn" role="status"></p><p>Play your own instrument, or use these keys. They only play the pentatonic scale, so nothing clashes.</p><div class="pads" id="jpads"></div></div>`;
    const $ = s => root.querySelector(s);
    const pads = () => { const k = $("#jk").value, s = NG.scale(k), five = [0, 1, 2, 4, 5], b = 60 + NG.pc(k), iv = [0, 2, 4, 7, 9]; $("#jpads").innerHTML = [...five.map((d, i) => [s[d], b + iv[i]]), ...five.slice(0, 3).map((d, i) => [s[d], b + 12 + iv[i]])].map(([n, m]) => `<button type="button" data-m="${m}">${show(n)}</button>`).join(""); $("#jpads").querySelectorAll("button").forEach(x => x.onpointerdown = async () => { await A.ready(); kb = kb || r.bus(); A.tone(kb, +x.dataset.m, A.now(), 0.8, 0.25); }); };
    const stop = () => { if (lp) { lp.stop(); bus.kill(); lp = null; } $("#jg").textContent = "Start the loop"; $("#jn").textContent = ""; NG.sounding = false; };
    $("#jg").onclick = async () => { if (lp) return stop(); await A.ready(); const k = $("#jk").value, p = P[$("#jp").value]; bus = r.bus(); lp = A.loop(bus, +$("#jb").value, i => { const d = p[i % p.length]; return A.voice(NG.scale(k)[d - 1], [2, 3, 6].includes(d) ? "m" : ""); }, { drums: $("#jd").checked }); NG.sounding = true; $("#jg").textContent = "Stop"; $("#jn").textContent = "Playing " + p.map(d => show(NG.degChord(k, d))).join("  "); };
    ["#jk", "#jp", "#jb", "#jd"].forEach(s => { $(s).onchange = () => { stop(); pads(); }; }); $("#jb").oninput = e => { $("#jo").textContent = e.target.value; };
    pads(); return () => { stop(); r.stop(); };
  };
})();
