// Songs for Highway: reads chord charts, transposes them, and writes a part for each instrument. No screen or sound here.
var NG = globalThis.NG || (globalThis.NG = {});
(function () {
  const LET = "CDEFGAB", INST = ["guitar", "keys", "bass", "drums"], mod = n => ((n % 12) + 12) % 12;

  // ---------- chords ----------
  const QMAP = { "": "", maj: "", M: "", m: "m", min: "m", "-": "m", dim: "dim", "°": "dim", aug: "aug", "+": "aug", sus: "sus4", sus4: "sus4", sus2: "sus2", "2": "add9", add2: "add9", add9: "add9", "7": "7", maj7: "maj7", M7: "maj7", m7: "m7", min7: "m7", m9: "m9", min9: "m9", "9": "add9", add4: "add4", add11: "add4", m711: "m711", m7add11: "m711", m11: "m711" };
  function chord(s) {
    // Planning Center style: D(add4), G(9), Em7/11. A bare G9 is a different chord (it has a 7th), so it isn't accepted.
    if (/^[A-G][#b♯♭]?9$/.test(s)) return null;
    const m = String(s).replace(/♯/g, "#").replace(/♭/g, "b").replace(/[()]/g, "").replace(/m7\/11$/, "m711").match(/^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/);
    return m && Object.hasOwn(QMAP, m[2]) ? { root: m[1], q: QMAP[m[2]], bass: m[3] || null } : null;
  }
  const QN = { add9: "2", sus4: "sus", add4: "(add4)", m711: "m7/11" };
  const name = c => c.root + (QN[c.q] ?? c.q) + (c.bass ? "/" + c.bass : "");
  const move = (n, from, to) => NG.above(to, (LET.indexOf(n[0]) - LET.indexOf(from[0]) + 7) % 7, mod(NG.pc(n) - NG.pc(from)));
  const DEG = [1, 1, 2, 3, 3, 4, 4, 5, 6, 6, 7, 7], FLAT = { 1: "♭2", 3: "♭3", 6: "♯4", 8: "♭6", 10: "♭7" };

  // ---------- charts. Bars split by |, chords share the bar evenly, a dot holds one more beat, ^ comes in half a beat early, % repeats the bar ----------
  function parseChart(text, meter) {
    const out = [], errors = []; let cur = null, prev = null;
    String(text).split(/\r?\n/).forEach((raw, i) => {
      let line = raw.trim(); if (!line) return;
      const h = line.match(/^\[(.+?)\]\s*$/); if (h) { out.push(cur = { name: h[1].trim().slice(0, 24), bars: [] }); return; }
      let times = 1; line = line.replace(/\s+x(\d)$/i, (_, n) => { times = +n || 1; return ""; });
      if (!cur) out.push(cur = { name: "Song", bars: [] });
      const bars = [];
      for (const b of line.replace(/^\||\|$/g, "").split("|")) {
        const tk = b.trim().split(/\s+/).filter(Boolean);
        if (tk.length === 1 && tk[0] === "%") { if (prev) bars.push(prev); else errors.push(`Line ${i + 1}: % needs a bar before it.`); continue; }
        if (!tk.length) { errors.push(`Line ${i + 1}: there's an empty bar.`); continue; }
        const n = tk.length; let at = null;
        if (n === meter) at = tk.map((_, k) => k); else if (n === 1) at = [0]; else if (n === 2) at = [0, 2];
        if (!at) { errors.push(`Line ${i + 1}: "${b.trim()}" has ${n} marks. Use 1, 2 or ${meter}, with a dot for each beat you hold.`); continue; }
        const bar = [];
        tk.forEach((t, k) => { if (/^[.\/]$/.test(t)) return; const push = t[0] === "^", c = chord(push ? t.slice(1) : t); if (!c) errors.push(`Line ${i + 1}: I can't read the chord "${t}".`); else bar.push({ b: at[k] - (push ? 0.5 : 0), c }); });
        bars.push(prev = bar);
      }
      for (let k = 0; k < times; k++) cur.bars.push(...bars);
    });
    const sections = out.filter(s => s.bars.length), seen = {}; // a section played again gets a number, so feedback points at the right one
    sections.forEach(s => { const k = seen[s.name] = (seen[s.name] || 0) + 1; if (k > 1) s.name += `, time ${k}`; });
    if (!sections.length && !errors.length) errors.push("Add at least one bar of chords.");
    if (sections.length && !(sections[0].bars[0][0] && sections[0].bars[0][0].b <= 0)) errors.push("The first bar needs a chord on beat one.");
    return { sections, errors };
  }
  const energy = n => /soft|cymbals|hits|breakdown/i.test(n) ? 1 : /build/i.test(n) ? 2 : /chorus|refrain|bridge|tag/i.test(n) ? 3 : /intro|verse 1\b/i.test(n) ? 1 : 2;

  function melody(str, start, key, oct = 0) {
    const tonic = NG.pc(key) + (NG.pc(key) > 6 ? 48 : 60) + 12 * oct, SC = [0, 2, 4, 5, 7, 9, 11], out = []; let t = start;
    for (const x of String(str).split(/\s+/)) {
      const m = x.match(/^([1-7r])([,']*):([\d.]+)$/); if (!m) continue;
      if (m[1] !== "r") out.push({ t, len: +m[3], midi: tonic + SC[m[1] - 1] + 12 * [...m[2]].reduce((a, c) => a + (c === "'" ? 1 : -1), 0) });
      t += +m[3];
    }
    return out;
  }

  // ---------- a part for every player ----------
  const STRUM = { 4: [[0, 2], [0, 1, 2, 3], [0, 1, 1.5, 2.5, 3, 3.5]], 3: [[0], [0, 1, 2], [0, 1, 1.5, 2, 2.5]] };
  const BASS = { 4: [[0], [0, 2], [0, 1, 2, 3]], 3: [[0], [0, 2], [0, 1, 2]] };
  const DRUM = { // lanes: kick, snare, hat, crash
    4: [[[0], [2], [0, 1, 2, 3]], [[0, 2], [1, 3], [0, 1, 2, 3]], [[0, 1.5, 2], [1, 3], [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]]],
    3: [[[0], [], [0, 1, 2]], [[0], [2], [0, 1, 2]], [[0, 1.5], [2], [0, 0.5, 1, 1.5, 2, 2.5]]] };

  // Everything is in beats. Beat 0 is the first bar, and the count-in sits before it.
  function compile(song, inst, key = song.key) {
    const M = song.meter, P = song.sections ? { sections: song.sections.map(s => ({ ...s, bars: parseChart(s.chart, M).sections[0].bars })) } : parseChart(song.chart, M);
    const sections = [], chords = [], mel = [], bars = []; let t = 0;
    for (const s of P.sections) {
      const lv = s.level || energy(s.name); sections.push({ name: s.name, t, end: t + s.bars.length * M, level: lv });
      if (s.mel) mel.push(...melody(s.mel, t + (s.start || 0), key, song.oct));
      for (const b of s.bars) { bars.push({ t, lv }); b.forEach(x => { const c = { root: move(x.c.root, song.key, key), q: x.c.q, bass: x.c.bass && move(x.c.bass, song.key, key) }, d = mod(NG.pc(c.root) - NG.pc(key)), k = DEG[d]; chords.push({ ...c, name: name(c), deg: k, num: (FLAT[d] || String(k)) + (c.q[0] === "m" && c.q !== "maj7" ? "m" : c.q === "dim" ? "°" : ""), t: Math.max(0, t + x.b), lv }); }); t += M; }
    }
    chords.forEach((c, i) => { c.end = i + 1 < chords.length ? chords[i + 1].t : t; });
    const at = x => { let c = chords[0]; for (const y of chords) { if (y.t <= x + 1e-6) c = y; else break; } return c; }, last = bars[bars.length - 1].t;
    // Pattern beats plus every chord change, so a change is never skipped.
    const pattern = P2 => {
      const hits = new Map(); chords.forEach(c => hits.set(c.t, c));
      bars.forEach(b => { if (b.t === last) return; P2[M][b.lv - 1].forEach(x => { const u = b.t + x, c = at(u); if (u - c.t < (b.lv === 3 ? 0.5 : 0.75) && u !== c.t) return; if (c.end - u < 0.5 && u !== c.t) return; hits.set(u, c); }); });
      return [...hits].sort((a, b) => a[0] - b[0]).map(([u, c]) => ({ t: u, c, change: u === c.t }));
    };
    const parts = {
      guitar: pattern(STRUM), bass: pattern(BASS).map((n, i, a) => ({ ...n, len: Math.min(2, (a[i + 1] ? a[i + 1].t : t) - n.t) })),
      keys: chords.map(c => ({ t: c.t, c, change: true, len: c.end - c.t })),
      drums: bars.flatMap(b => { if (b.t === last) return [{ t: b.t, p: 0 }, { t: b.t, p: 3 }]; const crash = sections.some(s => s.t === b.t && s.level === 3); return [...DRUM[M][b.lv - 1].flatMap((l, p) => l.filter(x => !(crash && p === 2 && x === 0)).map(x => ({ t: b.t + x, p }))), ...(crash ? [{ t: b.t, p: 3 }] : [])]; }).sort((a, b) => a.t - b.t || a.p - b.p),
    };
    let lanes, notes;
    if (inst === "drums") {
      lanes = ["Kick", "Snare", "Hi-hat", "Crash"].map((label, i) => ({ label, num: "", deg: [2, 4, 1, 3][i] }));
      notes = parts.drums.map(n => ({ t: n.t, lane: n.p, len: 0, label: "", change: false }));
    } else {
      const degs = [...new Set(chords.map(c => c.deg))].sort((a, b) => a - b);
      lanes = degs.map(d => { const n = {}; chords.filter(c => c.deg === d).forEach(c => { const k = inst === "bass" ? c.root : c.root + (QN[c.q] ?? c.q); (n[k] ||= { k, n: 0, num: c.num }).n++; }); const top = Object.values(n).sort((a, b) => b.n - a.n)[0]; return { label: NG.show(top.k), num: top.num, deg: d }; });
      notes = parts[inst].map(n => ({ t: n.t, lane: degs.indexOf(n.c.deg), len: inst === "keys" && n.len >= 1.5 ? n.len - 0.5 : 0, label: n.change ? NG.show(inst === "bass" ? n.c.bass || n.c.root : n.c.name) : "", change: n.change, chord: n.c }));
    }
    return { key, meter: M, bpm: song.bpm, total: t, sections, chords, mel, parts, lanes, notes };
  }

  // ---------- how to play each chord ----------
  const OPEN = { Dadd4: "xx0032", Am9: "x05500", Em711: "002030", C: "x32010", D: "xx0232", E: "022100", G: "320003", A: "x02220", F: "133211", Em: "022000", Am: "x02210", Dm: "xx0231", D7: "xx0212", G7: "320001", A7: "x02020", E7: "020100", B7: "x21202", C7: "x32310", Dsus4: "xx0233", Dsus2: "xx0230", Gsus4: "3x0013", Cmaj7: "x32000", Gmaj7: "320002", Fmaj7: "xx3210", Cadd9: "x32030", Gadd9: "320203", Em7: "022030", Dm7: "xx0211", Dmaj7: "xx0222",
    "D/F#": "2x0232", "G/B": "x20003", "C/E": "032010", "A/C#": "x4222x", "E/G#": "4x2400", "C/G": "332010", "G/D": "xx0003", "D/A": "x00232", "F/A": "x03211", "Am/G": "3x2210", "Em/D": "xx0000" };
  const ES = { "": "022100", m: "022000", "7": "020100", m7: "020000", sus4: "022200", maj7: "021100", add4: "002100", m9: "020002", m711: "000000" }, AS = { "": "x02220", m: "x02210", "7": "x02020", m7: "x02010", sus4: "x02230", sus2: "x02200", maj7: "x02120", dim: "x0121x", aug: "x03221", add9: "x02420", add4: "x00220", m711: "x00010" };
  function guitarShape(c) { // frets from low E to high E, -1 is muted
    const read = (s, f) => [...s].map(x => x === "x" ? -1 : +x + f), open = OPEN[c.root + c.q + (c.bass ? "/" + c.bass : "")] || OPEN[c.root + c.q]; if (open) return read(open, 0);
    const e = mod(NG.pc(c.root) - 4), a = mod(NG.pc(c.root) - 9); return ES[c.q] && (e <= a || !AS[c.q]) ? read(ES[c.q], e) : read(AS[c.q], a);
  }
  const TUNE = [40, 45, 50, 55, 59, 64], shapeMidi = f => f.flatMap((x, i) => x < 0 ? [] : [TUNE[i] + x]);
  const keysMidi = c => { const p = NG.chordNotes(c.root, c.q).map(NG.pc); return p.map(x => 55 + mod(x - 7)); };
  const bassMidi = c => { const p = NG.pc(c.bass || c.root); return 28 + mod(p - 4); };

  // ---------- songs that are free to use, with their melodies ----------
  const AG = "G | G | C | G\nG | G | D | D\nG | G7 | C | G\nEm | G . D | G | G", AGm = "5,:1 | 1:2 3:.5 1:.5 | 3:2 2:1 | 1:2 6,:1 | 5,:2 5,:1 | 1:2 3:.5 1:.5 | 3:2 2:1 | 5:5 3:1 | 5:2 3:.5 1:.5 | 3:2 2:1 | 1:2 6,:1 | 5,:2 5,:1 | 1:2 3:.5 1:.5 | 3:2 2:1 | 1:5";
  const JA = "3:1 3:1 4:1 5:1 | 5:1 4:1 3:1 2:1 | 1:1 1:1 2:1 3:1", JJ = `${JA} | 3:1.5 2:.5 2:2 | ${JA} | 2:1.5 1:.5 1:2`, JB = `2:1 2:1 3:1 1:1 | 2:1 3:.5 4:.5 3:1 1:1 | 2:1 3:.5 4:.5 3:1 2:1 | 1:1 2:1 5,:2 | ${JA} | 2:1.5 1:.5 1:2`;
  const SONGS = [
    { n: 1, title: "Silent Night", by: "Gruber, 1818", key: "G", bpm: 92, meter: 3, hard: 1, sections: [
      { name: "Silent night", level: 1, chart: "G | G | G | G\nD | D | G | G", mel: "5:1.5 6:.5 5:1 | 3:3 | 5:1.5 6:.5 5:1 | 3:3 | 2':2 2':1 | 7:3 | 1':2 1':1 | 5:3" },
      { name: "Round yon virgin", level: 2, chart: "C | C | G | G\nC | C | G | G", mel: "6:2 6:1 | 1':1.5 7:.5 6:1 | 5:1.5 6:.5 5:1 | 3:3 | 6:2 6:1 | 1':1.5 7:.5 6:1 | 5:1.5 6:.5 5:1 | 3:3" },
      { name: "Heavenly peace", level: 2, chart: "D | D | G | Em\nG | D | G | G", mel: "2':2 2':1 | 4':1.5 2':.5 7:1 | 1':3 | 3':3 | 1':1.5 5:.5 3:1 | 5:1.5 4:.5 2:1 | 1:6" }] },
    { n: 2, title: "Amazing Grace", by: "Newton, 1779", key: "G", bpm: 88, meter: 3, oct: 1, hard: 1, sections: [{ name: "Verse 1", level: 1, chart: AG, mel: AGm, start: -1 }, { name: "Verse 2", level: 3, chart: AG, mel: AGm, start: -1 }] },
    { n: 3, title: "Joyful, Joyful", by: "Beethoven, 1824", key: "G", bpm: 108, meter: 4, oct: 1, hard: 2, sections: [
      { name: "Verse 1", level: 2, chart: "G | D | G | G D\nG | D | G | D G", mel: JJ }, { name: "Lift", level: 2, chart: "D G | D G | D B7 | Em A7 D .\nG | D | G | D G", mel: JB },
      { name: "Verse 2", level: 3, chart: "G | D | Em | G D\nG | D | Em | D G", mel: JJ }, { name: "Big finish", level: 3, chart: "D G | D G | D B7 | Em A7 D .\nG | D | G | D G", mel: JB }] },
    { n: 4, title: "City Lights", by: "NextGen original, modern feel", key: "D", bpm: 112, meter: 4, hard: 2, sections: [
      { name: "Intro", level: 1, chart: "D | D | G | G" }, { name: "Verse", level: 2, chart: "D | ^Bm | G | A\nD | ^Bm | G | A" },
      { name: "Chorus", level: 3, chart: "G | ^D | A | ^Bm\nG | ^D | A | ^Bm", mel: "1:1.5 2:1.5 3:1 | 3:1.5 2:.5 1:2 | 2:1.5 1:1.5 7,:1 | 1:3 r:1 | 1:1.5 2:1.5 3:1 | 5:1.5 3:.5 1:2 | 2:1.5 1:1.5 7,:1 | 1:3 r:1" },
      { name: "Bridge", level: 2, chart: "Bm | A/C# | D | G\nBm | A/C# | D | A" }, { name: "Last chorus", level: 3, chart: "G | ^D | A | ^Bm\nG | ^D | A | A | D", mel: "1:1.5 2:1.5 3:1 | 3:1.5 2:.5 1:2 | 2:1.5 1:1.5 7,:1 | 1:3 r:1 | 1:1.5 2:1.5 3:1 | 5:1.5 3:.5 1:2 | 2:1.5 1:1.5 7,:1 | 2:4 | 1:4" }] },
    { n: 5, title: "O Come, All Ye Faithful", by: "Wade, 1743", key: "G", bpm: 100, meter: 4, oct: 1, hard: 3, sections: [
      { name: "Verse", level: 2, start: -1, chart: "G | D | G D G C | G D\nEm D | D | D A7 | D\nG | C G | D G Em D | D . . G", mel: "1:1 | 1:2 5,:1 1:1 | 2:2 5,:2 | 3:1 2:1 3:1 4:1 | 3:2 2:1 1:1 | 1:2 7,:1 6,:1 | 7,:1 1:1 2:1 3:1 | 7,:2 6,:1.5 5,:.5 | 5,:4 | 5:2 4:1 3:1 | 4:2 3:2 | 2:1 3:1 1:1 2:1 | 7,:1.5 6,:.5 5,:1" },
      { name: "O come let us adore", level: 3, start: -1, chart: "G . . D | G | G . . C | G D\nC G D Em | D . G C | G D | G", mel: "1:1 | 1:1 7,:1 1:1 2:1 | 1:2 5,:1 3:1 | 3:1 2:1 3:1 4:1 | 3:2 2:1 3:1 | 4:1 3:1 2:1 1:1 | 7,:2 1:1 4:1 | 3:2 2:1.5 1:.5 | 1:4" }] },
  ];
  const allSongs = settings => [...SONGS, ...((settings && settings.songs) || [])];

  // ---------- judging ----------
  const WIN = 0.13, judge = ms => Math.abs(ms) <= 35 ? ["Perfect", 100] : Math.abs(ms) <= 70 ? ["Great", 85] : ["Good", 60];
  // notes: [{ ms: number or null, pts, change, from, to, section, lane }], wrong: presses that hit nothing
  function highwayReport(notes, wrong, o) {
    const n = notes.length || 1, hit = notes.filter(x => x.ms !== null), sum = notes.reduce((a, x) => a + x.pts, 0), score = NG.clamp(Math.round((sum - wrong * 25) / n), 0, 100), pct = a => Math.round(a.reduce((s, x) => s + x.pts, 0) / a.length);
    const group = f => { const g = {}; notes.forEach(x => { const k = f(x); if (k) (g[k] ||= []).push(x); }); return Object.entries(g).map(([k, a]) => ({ k, pts: pct(a), n: a.length })); };
    const sections = group(x => x.section), changes = group(x => x.from && x.from !== x.to ? `${x.from} to ${x.to}` : null).sort((a, b) => a.pts - b.pts), pieces = o.drums ? group(x => o.lanes[x.lane]).sort((a, b) => a.pts - b.pts) : [];
    const lean = NG.median(hit.map(x => x.ms)), count = w => hit.filter(x => judge(x.ms)[0] === w).length, missed = n - hit.length, hard = changes.find(c => c.n > 1 && c.pts < 70), by = Math.round(Math.abs(lean));
    const worst = sections.slice().sort((a, b) => a.pts - b.pts)[0];
    const tip = !hit.length ? "Nothing landed yet. Watch it played once, then try the slow speed." : missed / n > 0.35 ? "Too many got past you. Use the slow speed until you can stay with it, then bring it back up."
      : hard ? `Your hardest change is ${hard.k}. Play just those two chords back and forth for a minute on your real instrument, then come back.` : o.drums && pieces[0].pts < 70 ? `The ${pieces[0].k.toLowerCase()} gave you the most trouble. Listen for it on its own, then add it in.`
      : wrong > n * 0.15 ? `You pressed ${wrong} extra times. Wait for each note to reach the line.` : by >= 25 ? `You're about ${by} ms ${lean < 0 ? "early. Let the beat come to you." : "late. Look further up the road so you see changes sooner."}` : score >= 85 && !o.level2 ? "You know this one. Try it from memory on Level 2." : score >= 85 ? "That's ready for the band. Pick a harder song or another instrument." : "You're right on the beat. Now go for a longer streak.";
    return { score, stars: [30, 50, 70, 85, 95].filter(x => score >= x).length, perfect: count("Perfect"), great: count("Great"), good: count("Good"), missed, wrong, hits: hit.length, total: notes.length, errs: hit.map(x => x.ms), lean, sections, changes, pieces, worst, tip };
  }

  // What went wrong in each bar, in words. notes: [{ t, lane, ms, pts, change, from, to, early }], wrongs: [{ t, lane }], both in song beats.
  function barReport(S, notes, wrongs, inst) {
    const M = S.meter, drums = inst === "drums", what = { guitar: "strum", bass: "note", keys: "chord" }[inst], list = a => a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
    const beat = t => { const b = t - Math.floor(t / M + 1e-6) * M, w = Math.floor(b + 1e-6) + 1; return b % 1 > 0.1 ? `the "and" of ${w}` : String(w); }, on = ts => { const b = [...new Set(ts.map(beat))], plain = b.filter(x => !x.startsWith("the")), off = b.filter(x => x.startsWith("the")); return list([...(plain.length ? [`beat${plain.length > 1 ? "s" : ""} ${list(plain)}`] : []), ...off]); };
    const out = [];
    S.sections.forEach(s => { for (let t = s.t, k = 1; t < s.end; t += M, k++) {
      const inBar = x => x.t >= t - 1e-6 && x.t < t + M - 1e-6, ns = notes.filter(inBar), ws = wrongs.filter(inBar); if (!ns.length) continue;
      const miss = ns.filter(n => n.ms === null), hit = ns.filter(n => n.ms !== null), say = [], chords = S.chords.filter(inBar).map(c => NG.show(c.name)), held = S.chords.filter(c => c.t <= t).pop();
      if (miss.length === ns.length) say.push(ns.length === 1 ? (ns[0].from && ns[0].from !== ns[0].to ? `Missed the change from ${ns[0].from} to ${ns[0].to}.` : drums ? `Missed the ${S.lanes[ns[0].lane].label.toLowerCase()} on ${on([ns[0].t])}.` : `Missed the ${what} on ${on([ns[0].t])}.`) : `Missed all ${ns.length} notes.`);
      else if (drums) S.lanes.forEach((l, i) => { const m = miss.filter(n => n.lane === i); if (m.length) say.push(`Missed the ${l.label.toLowerCase()} on ${on(m.map(n => n.t))}.`); });
      else { miss.filter(n => n.from && n.from !== n.to).forEach(n => say.push(`Missed the change from ${n.from} to ${n.to} on ${on([n.t])}.`)); const m = miss.filter(n => !(n.from && n.from !== n.to)); if (m.length) say.push(`Missed the ${what}${m.length > 1 ? "s" : ""} on ${on(m.map(n => n.t))}.`); }
      const swaps = new Set(); let extra = 0; ws.forEach(w => { const near = notes.filter(n => Math.abs(n.t - w.t) <= 0.5).sort((a, b) => Math.abs(a.t - w.t) - Math.abs(b.t - w.t))[0]; if (near && near.ms === null && near.lane !== w.lane) swaps.add(`Hit ${S.lanes[w.lane].label} when it was ${S.lanes[near.lane].label}.`); else extra++; });
      say.push(...swaps); if (extra) say.push(`${extra} extra ${extra === 1 ? "press" : "presses"}.`);
      const lean = NG.median(hit.map(n => n.ms)); if (hit.length && Math.abs(lean) > 35) say.push(`${Math.round(Math.abs(lean))} ms ${lean < 0 ? "early" : "late"}.`);
      const cut = hit.filter(n => n.early); if (cut.length) say.push(`Let go of ${list([...new Set(cut.map(n => n.to || S.lanes[n.lane].label))])} too soon.`);
      out.push({ section: s.name, bar: k, t, end: t + M, level: s.level, chords: chords.length ? chords : [NG.show(held.name)], pts: NG.clamp(Math.round((ns.reduce((a, n) => a + n.pts, 0) - ws.length * 25) / ns.length), 0, 100), missed: miss.length, total: ns.length, say });
    } });
    return out;
  }

  Object.assign(NG, { barReport, SONGS, allSongs, parseChart, parseChord: chord, compileSong: compile, guitarShape, shapeMidi, keysMidi, bassMidi, HI: INST, judgeTap: judge, HWIN: WIN, highwayReport,
    heroDiff: (n, inst, lv) => n * 100 + INST.indexOf(inst) * 10 + lv });
})();
