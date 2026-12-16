// Pure logic: music theory, scoring, ratings, level rules. No screen, sound or network here, so it can be tested in Node.
var NG = globalThis.NG || (globalThis.NG = {});
(function () {
  const LET = ["C", "D", "E", "F", "G", "A", "B"], NAT = [0, 2, 4, 5, 7, 9, 11];
  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  // ---- theory ----
  const pc = n => (NAT[LET.indexOf(n[0])] + (n.match(/#/g) || []).length - (n.match(/b/g) || []).length + 120) % 12;
  // Name the note `semis` above root, using the letter `steps` above it (so thirds are always spelled as thirds).
  function above(root, steps, semis) {
    const li = (LET.indexOf(root[0]) + steps) % 7, want = (pc(root) + semis) % 12;
    let d = (want - NAT[li] + 12) % 12; if (d > 6) d -= 12;
    return LET[li] + (d >= 0 ? "#".repeat(d) : "b".repeat(-d));
  }
  const scale = k => [0, 2, 4, 5, 7, 9, 11].map((s, i) => above(k, i, s));
  const Q = { // quality: [[letter steps, semitones], ...]
    "": [[0, 0], [2, 4], [4, 7]], m: [[0, 0], [2, 3], [4, 7]], dim: [[0, 0], [2, 3], [4, 6]], aug: [[0, 0], [2, 4], [4, 8]],
    sus2: [[0, 0], [1, 2], [4, 7]], sus4: [[0, 0], [3, 5], [4, 7]], "7": [[0, 0], [2, 4], [4, 7], [6, 10]],
    maj7: [[0, 0], [2, 4], [4, 7], [6, 11]], m7: [[0, 0], [2, 3], [4, 7], [6, 10]], add9: [[0, 0], [2, 4], [4, 7], [1, 2]],
    add4: [[0, 0], [2, 4], [3, 5], [4, 7]], m9: [[0, 0], [2, 3], [4, 7], [6, 10], [1, 2]], m711: [[0, 0], [2, 3], [4, 7], [6, 10], [3, 5]],
  };
  const chordNotes = (root, q) => Q[q].map(([st, se]) => above(root, st, se));
  const DEG = ["", "m", "m", "", "", "m", "dim"];
  const NUM = ["1", "2m", "3m", "4", "5", "6m", "7dim"];
  const degChord = (key, d) => scale(key)[d - 1] + DEG[d - 1];
  const show = s => String(s).replace(/#/g, "♯").replace(/([A-G])b/g, "$1♭");
  const KEYS = ["C", "G", "D", "A", "E", "F", "Bb", "Eb", "Ab"];

  // ---- question makers: {q, o:[options], a:index, w?:why} ----
  const mc = (q, right, wrong, w) => { const o = shuffle([right, ...wrong]); return { q, o, a: o.indexOf(right), w }; };
  const fromRow = r => mc(r[0], r[1], r.slice(2));
  function distinct(right, make, n) { const s = new Set(); let g = 0; while (s.size < n && g++ < 200) { const x = make(); if (x !== right) s.add(x); } return [...s]; }
  function numberQ(diff) {
    const key = pick(diff === 0 ? ["C", "G", "D", "A", "E"] : KEYS), K = show(key);
    const d = pick(diff === 0 ? [1, 4, 5, 6] : [1, 2, 3, 4, 5, 6]);
    if (diff === 2 && Math.random() < 0.5) {
      const p = pick([[1, 5, 6, 4], [6, 4, 1, 5], [1, 4, 6, 5], [4, 1, 5, 6], [2, 5, 1, 6], [1, 3, 4, 5]]);
      const s = ds => ds.map(x => show(degChord(key, x))).join(" ");
      return mc(`Key of ${K}: ${p.map(x => NUM[x - 1]).join(" ")}`, s(p), distinct(s(p), () => { const q = p.slice(); q[1 + Math.floor(Math.random() * 3)] = pick([1, 2, 3, 4, 5, 6]); return s(q); }, 2));
    }
    if (Math.random() < 0.3) return mc(`Key of ${K}: what number is ${show(degChord(key, d))}?`, NUM[d - 1], distinct(NUM[d - 1], () => pick(NUM.slice(0, 6)), 3));
    const r = show(degChord(key, d));
    return mc(`Key of ${K}: play the ${NUM[d - 1]}`, r, distinct(r, () => show(degChord(key, pick([1, 2, 3, 4, 5, 6]))), 3));
  }
  function triadQ() {
    const root = pick(["C", "D", "E", "F", "G", "A", "B", "Bb", "Eb", "Ab"]), q = pick(["", "m"]);
    const s = (r, x) => show(chordNotes(r, x).join(" ")), r = s(root, q);
    return mc(`Which notes make ${show(root)}${q ? " minor" : " major"}?`, r, [s(root, q ? "" : "m"), s(root, "sus4")]);
  }
  function makeQuiz(level) { // 10 questions. From Level 2 on, two come from earlier levels.
    const old = level > 1 ? shuffle(NG.LEVELS.slice(0, level - 1).flatMap(l => l.quiz)).slice(0, 2).map(fromRow) : [];
    let own = shuffle(NG.LEVELS[level - 1].quiz).map(fromRow);
    if (level === 3) own = [triadQ(), triadQ(), ...own];
    if (level === 4) own = [numberQ(1), numberQ(2), ...own];
    const out = [], seen = new Set();
    for (const x of own) { if (out.length < 10 - old.length && !seen.has(x.q)) { seen.add(x.q); out.push(x); } }
    return shuffle([...out, ...old]);
  }

  // ---- timing ----
  const timingPts = ms => clamp(Math.round(100 - (Math.abs(ms) - 15) * 0.7), 0, 100); // perfect inside 15 ms, nothing past about 160 ms
  // Match taps to expected onsets (seconds). Each tap is used once; extra taps cost points.
  function scoreTaps(expected, taps, win = 0.16) {
    const used = new Set(), pairs = [], errs = []; let sum = 0; // pairs: ms off for each expected note, or null if missed
    for (const e of expected) {
      let bi = -1, bd = win;
      taps.forEach((t, i) => { const d = Math.abs(t - e); if (!used.has(i) && d <= bd) { bd = d; bi = i; } });
      if (bi >= 0) { used.add(bi); const ms = (taps[bi] - e) * 1000; errs.push(ms); pairs.push(ms); sum += timingPts(ms); } else pairs.push(null);
    }
    const extra = taps.length - used.size;
    return { score: clamp(Math.round((sum - extra * 25) / expected.length), 0, 100), errs, pairs, hits: used.size, extra, extras: taps.filter((_, i) => !used.has(i)) };
  }
  // Turns rounds of taps into feedback. Each round: { pairs: [{ pos, ms or null }], extra, score }.
  function timingReport(rounds) {
    const all = rounds.flatMap(r => r.pairs), hit = all.filter(p => p.ms !== null), errs = hit.map(p => p.ms), mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
    const total = all.length, hits = hit.length, missed = total - hits, extra = rounds.reduce((a, r) => a + r.extra, 0), score = Math.round(mean(rounds.map(r => r.score)));
    const locked = errs.filter(e => Math.abs(e) <= 25).length, close = errs.filter(e => Math.abs(e) > 25 && Math.abs(e) <= 60).length, off = hits - locked - close;
    const lean = median(errs), spread = mean(errs.map(e => Math.abs(e - lean)));
    // What each round lost, in whole numbers that add up to exactly 100 - score.
    const lost = rounds.map(r => { const n = r.pairs.length, m = r.pairs.filter(p => p.ms === null).length * 100 / n, t = r.pairs.reduce((a, p) => a + (p.ms === null ? 0 : 100 - timingPts(p.ms)), 0) / n; return { m, x: Math.min(r.extra * 25 / n, 100 - m - t) }; });
    const loss = { missed: Math.round(mean(lost.map(l => l.m))), extra: Math.round(mean(lost.map(l => l.x))) }; loss.timing = 100 - score - loss.missed - loss.extra;
    if (loss.timing < 0) { loss[loss.missed ? "missed" : "extra"] += loss.timing; loss.timing = 0; }
    const size = f => mean(hit.filter(f).map(p => Math.abs(p.ms))), onB = hit.filter(p => p.pos % 4 === 0), offB = hit.filter(p => p.pos % 4), weak = onB.length > 2 && offB.length > 2 ? size(p => p.pos % 4) - size(p => p.pos % 4 === 0) : 0, by = Math.round(Math.abs(lean));
    let tip, setup = false;
    if (!hits) tip = "None of your taps landed near a note. Say 1, 2, 3, 4 out loud with the click first, then tap while you say it.";
    else if (missed / total >= 0.25) tip = `You missed ${missed} of ${total} notes. Count out loud the whole time and tap right as you say each note.`;
    else if (extra > 2) tip = `You added ${extra} extra taps. Leave the rests empty. It helps to breathe in on each rest.`;
    else if (by >= 25 && spread < 30) { setup = true; tip = `You're steady, but about ${by} ms ${lean < 0 ? "early" : "late"} almost every time. ${lean < 0 ? "That's rushing. Relax and let the beat come to you." : "That's dragging. Aim for the front of the beat."} If it happens in every game, set up tapping again on this device.`; }
    else if (weak > 15) tip = "Your beats are tighter than the notes between them. Count the & out loud, and keep it exactly halfway.";
    else if (spread >= 35) tip = "Your taps land on both sides of the beat. Tap your foot on every beat and keep it going the whole time.";
    else if (by >= 15) tip = `You lean ${by} ms ${lean < 0 ? "early. Sit back a little." : "late. Lean in a little."}`;
    else if (score >= 90) tip = "That's tight enough to play with a band. Move up to something harder.";
    else tip = "You're centered on the beat. Now make each tap as even as the last one.";
    const good = !hits ? "You finished it. Now you know how it goes." : !missed && !extra && rounds[0].pairs.length > 1 ? "You hit every note with no extras." : locked >= total / 2 ? `${locked} of ${total} taps were locked in.` : by < 15 && hits > 2 ? "Overall you don't rush or drag." : spread < 30 && hits > 2 ? "Your taps are consistent." : `You landed ${hits} of ${total} notes.`;
    return { score, total, hits, missed, extra, locked, close, off, errs, lean, spread, loss, tip, good, setup };
  }
  const median = a => { const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length ? (s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2) : 0; };
  // Tempo of a run of taps, by least squares, so one bad tap doesn't decide it.
  function tempoOf(t) {
    const n = t.length; if (n < 3) return 0;
    const mx = (n - 1) / 2, my = t.reduce((a, b) => a + b, 0) / n; let a = 0, b = 0;
    t.forEach((y, x) => { a += (x - mx) * (y - my); b += (x - mx) ** 2; });
    return 60 / (a / b);
  }

  // ---- pitch: normalized difference search (YIN style). Returns Hz or 0. ----
  function detectPitch(buf, sr) {
    let rms = 0; for (const v of buf) rms += v * v; rms = Math.sqrt(rms / buf.length);
    if (rms < 0.008) return 0;
    const maxLag = Math.min(Math.floor(sr / 70), buf.length >> 1), minLag = Math.floor(sr / 1100), n = buf.length - maxLag;
    const d = new Float32Array(maxLag + 1); let run = 0;
    for (let lag = 1; lag <= maxLag; lag++) {
      let s = 0; for (let i = 0; i < n; i++) { const x = buf[i] - buf[i + lag]; s += x * x; }
      run += s; d[lag] = run ? s * lag / run : 1;
    }
    for (let lag = minLag; lag < maxLag; lag++) {
      if (d[lag] < 0.15) {
        while (lag + 1 < maxLag && d[lag + 1] < d[lag]) lag++;
        const a = d[lag - 1], b = d[lag], c = d[lag + 1], den = a + c - 2 * b;
        return sr / (lag + (den ? (a - c) / (2 * den) : 0));
      }
    }
    return 0;
  }
  // Cents from the target pitch class, ignoring the octave, from -600 to 600.
  const centsOff = (hz, target) => { const m = 69 + 12 * Math.log2(hz / 440); let d = (m - target) % 12; if (d > 6) d -= 12; if (d < -6) d += 12; return Math.round(d * 100); };

  // ---- ratings and level rules ----
  const ATTRS = [
    { k: "Timing", g: ["silent", "tap", "echo", "keeper"] }, { k: "Ear", g: ["interval", "chordear", "melody", "lastchord"] },
    { k: "Theory", g: ["number", "builder", "quiz"] }, { k: "Voice", g: ["sing", "harmony"] },
    { k: "Band", g: ["brain", "cue"], plus: "highway" }, { k: "Tech", g: ["techbrain", "freq"] },
  ];
  const DW = { 0: 0.75, 1: 0.9, 2: 1, 10: 0.5, 11: 0.6, 12: 0.7 }; // 10 to 12 are Level 1 rhythm games, played with the chart showing
  // 40 = not started. 99 needs a perfect best at the hardest setting of every game in the group.
  function ratings(best) {
    const a = ATTRS.map(at => {
      const v = at.g.map(g => {
        const rows = best.filter(b => b.game === g); if (!rows.length) return 0;
        if (g === "quiz") return rows.reduce((s, r) => s + r.best, 0) / 10;
        return Math.max(...rows.map(r => r.best * DW[r.diff]));
      });
      // Highway can stand in for the weaker Band game, so playing it never lowers a rating.
      if (at.plus) { const h = Math.max(0, ...best.filter(b => b.game === at.plus).map(r => r.best * (r.diff % 10 ? 1 : 0.8))), i = v.indexOf(Math.min(...v)); if (h > v[i]) v[i] = h; }
      return { k: at.k, v: Math.round(40 + 0.59 * v.reduce((x, y) => x + y, 0) / v.length), started: v.some(x => x > 0) };
    });
    return { attrs: a, ovr: Math.round(a.reduce((s, x) => s + x.v, 0) / a.length) };
  }
  const RULES = { teamLevel: 1, quizPass: 80, daysNeeded: 12, dayMinutes: 10 };
  // Everything about one student's standing, from raw rows that belong to that student.
  function standing(sid, S) {
    const rules = { ...RULES, ...(S.settings || {}) }, own = r => r.student_id === sid;
    const prog = {}; S.progress.filter(own).forEach(p => { prog[p.key] = p.value; });
    const best = S.best.filter(own), time = S.time.filter(own), levels = [];
    for (let n = 1; n <= 10; n++) {
      const byDay = {}; time.filter(t => t.level === n).forEach(t => { byDay[t.day] = (byDay[t.day] || 0) + t.seconds; });
      const days = Object.values(byDay).filter(s => s >= rules.dayMinutes * 60).length;
      const quiz = (best.find(b => b.game === "quiz" && b.diff === n) || {}).best || 0;
      const lessons = [1, 2, 3].filter(i => prog[`lesson:${n}.${i}`]).length;
      const sign = prog[`sign:${n}`] || null;
      const ready = lessons === 3 && days >= rules.daysNeeded && quiz >= rules.quizPass;
      levels.push({ n, days, quiz, lessons, sign, ready, barnabas: !!prog[`barnabas:${n}`] });
    }
    const open = levels.find(l => !l.sign), current = open ? open.n : 10;
    return { prog, best, levels, current, done: levels.filter(l => l.sign).length, reach: Math.max(rules.teamLevel, current),
      stages: NG.STAGES.map(s => ({ ...s, done: s.levels.every(n => levels[n - 1].sign) })),
      seconds: time.reduce((a, t) => a + t.seconds, 0), rating: ratings(best), rules };
  }
  const pad = n => String(n).padStart(2, "0");
  const dayOf = d => { d = new Date(d); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  function weekStart(d = new Date()) { d = new Date(d); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return dayOf(d); } // Monday
  const fmtTime = s => s < 60 ? "0m" : s < 3600 ? Math.floor(s / 60) + "m" : Math.floor(s / 3600) + "h " + Math.floor(s % 3600 / 60) + "m";
  const reaches = (item, st) => item.scope === "all" || (item.scope === "instrument" && item.scope_value === st.instrument) || (item.scope === "student" && item.scope_value === st.id);
  // Is an assignment finished? Videos finish when watched, games when the target score is reached after it was assigned.
  function taskDone(a, sid, S) {
    const has = k => S.progress.some(p => p.student_id === sid && p.key === k);
    if (a.kind === "video") return has("watched:" + a.ref);
    if (a.kind === "game") return S.attempts.some(x => x.student_id === sid && x.game === a.ref && x.score >= (a.target || 0) && x.created_at >= a.created_at) || has("task:" + a.id);
    return has("task:" + a.id);
  }
  function ytId(u) { const m = String(u).match(/(?:youtu\.be\/|[?&]v=|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/); return m ? m[1] : null; }

  Object.assign(NG, { clamp, pick, shuffle, pc, above, scale, chordNotes, degChord, NUM, KEYS, show, mc, fromRow, numberQ, makeQuiz, timingPts, scoreTaps, timingReport, median, tempoOf, detectPitch, centsOff, ATTRS, ratings, RULES, standing, dayOf, weekStart, fmtTime, reaches, taskDone, ytId });
})();
