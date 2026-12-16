// Rhythm notation and the three tapping games that use it: Silent Bar, Lock to the Click, Rhythm Echo.
// Level 1 shows the chart while you play (difficulty 10, 11, 12). Level 2 is ears only (0, 1, 2).
(function () {
  const A = NG.A, pick = NG.pick, rig = NG.rig, avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0;
  const SUB = ["", "e", "&", "a"], SAY = ["", "e", "and", "a"];
  const count = p => `${Math.floor(p / 4) + 1}${p % 4 ? " " + SAY[p % 4] : ""}`;
  const early = ms => Math.abs(ms) < 15 ? "right on it" : `${Math.abs(Math.round(ms))} ms ${ms < 0 ? "early" : "late"}`;
  const cls = ms => ms === null ? "miss" : Math.abs(ms) <= 25 ? "ok" : ms < 0 ? "early" : "late";

  // ---------- one bar of 4/4 as SVG. Positions run 0 to 15 in sixteenths. ----------
  const Y = 72, TOP = 24;
  const geo = o => { const W = o.compact ? 270 : 640, L = o.first ? 84 : 24, step = (W - L - 14) / 16; return { W, step, x: p => L + (p + 0.5) * step }; };
  function rest(x, len) {
    if (len === 4) return `<path class="rs" d="M${x - 5} ${Y - 21}L${x + 6} ${Y - 7}C${x} ${Y - 1} ${x} ${Y + 3} ${x + 8} ${Y + 11}C${x - 1} ${Y + 7} ${x - 6} ${Y + 12} ${x + 1} ${Y + 21}C${x - 13} ${Y + 14} ${x - 10} ${Y + 4} ${x} ${Y + 6}L${x - 8} ${Y - 6}C${x - 2} ${Y - 11} ${x - 1} ${Y - 15} ${x - 5} ${Y - 21}Z"/>`;
    const hook = y => `<circle class="rs" cx="${x - 5}" cy="${y}" r="3.6"/><path class="rl" d="M${x - 5} ${y + 1}Q${x + 2} ${y + 5} ${x + 7} ${y - 3}"/>`;
    return `${hook(Y - 10)}${len === 1 ? hook(Y) : ""}<path class="rl" d="M${x + 7} ${Y - 13}L${x - 1} ${Y + 16}"/>${len === 3 ? `<circle class="rs" cx="${x + 14}" cy="${Y - 6}" r="2.6"/>` : ""}`;
  }
  function bar(o) {
    const { W, x } = geo(o), on = o.notes || [], grid = o.grid || 1; let s = "", beams = "";
    if (o.whole) s += `<rect class="rs" x="${x(7.5) - 14}" y="${Y}" width="28" height="11"/>`;
    else for (let q = 0; q < 4; q++) {
      const at = on.filter(p => p >> 2 === q).map(p => p % 4);
      if (!at.length) { s += rest(x(q * 4), 4); continue; }
      if (at[0]) s += rest(x(q * 4), at[0]);
      const ns = at.map((a, i) => ({ p: q * 4 + a, len: (i + 1 < at.length ? at[i + 1] : 4) - a }));
      ns.forEach((n, i) => {
        const X = x(n.p), S = X + 9.3; let t = "";
        if (ns.length === 1 && n.len < 4) for (let k = 0; k < (n.len === 1 ? 2 : 1); k++) t += `<path class="hd" d="M${S} ${TOP + k * 13}c2 11 14 13 12 28c-2-9-6-13-12-15z"/>`;
        if (n.len === 3) t += `<circle class="hd" cx="${X + 18}" cy="${Y - 6}" r="2.8"/>`;
        s += `<g class="nt" data-p="${n.p}"><ellipse class="hd" cx="${X}" cy="${Y}" rx="10.5" ry="7.6" transform="rotate(-20 ${X} ${Y})"/><path class="st" d="M${S} ${Y - 3}V${TOP}"/>${t}</g>`;
        if (n.len === 1 && ns.length > 1) {
          const nx = ns[i + 1], joined = i && ns[i - 1].len === 1;
          if (nx && nx.len === 1) beams += `<rect x="${S - 1}" y="${TOP + 12}" width="${x(nx.p) - X + 2}" height="7"/>`;
          else if (!joined) beams += `<rect x="${i ? S - 12 : S - 1}" y="${TOP + 12}" width="13" height="7"/>`;
        }
      });
      if (ns.length > 1) beams += `<rect x="${x(ns[0].p) + 8.3}" y="${TOP}" width="${x(ns[ns.length - 1].p) - x(ns[0].p) + 2}" height="7"/>`;
    }
    const nums = []; for (let p = 0; p < 16; p += 4 / grid) nums.push(`<text class="ct ${on.includes(p) ? "hit" : ""}" x="${x(p)}" y="121" text-anchor="middle">${p % 4 ? SUB[p % 4] : p / 4 + 1}</text>`);
    const label = o.whole ? "One silent bar" : `Tap on ${on.map(count).join(", ")}`;
    return `<svg viewBox="0 0 ${W} 156" role="img" aria-label="${label}"><path class="sl" d="M0 ${Y}H${W}M${W - 1} ${Y - 24}V${Y + 24}${o.first ? `M1 ${Y - 24}V${Y + 24}` : ""}"/>${o.first ? `<path class="clef" d="M14 ${Y - 14}V${Y + 14}M22 ${Y - 14}V${Y + 14}"/><text class="ts" x="50" y="${Y - 2}" text-anchor="middle">4</text><text class="ts" x="50" y="${Y + 24}" text-anchor="middle">4</text>` : ""}${o.repeat ? `<path class="clef" d="M${W - 4} ${Y - 24}V${Y + 24}"/><circle class="rs" cx="${W - 13}" cy="${Y - 8}" r="3"/><circle class="rs" cx="${W - 13}" cy="${Y + 8}" r="3"/>` : ""}${s}<g class="bm">${beams}</g>${nums.join("")}<g class="marks"></g><path class="ph" d="M0 8V150" visibility="hidden"/></svg>`;
  }
  function chart(el, specs) {
    el.innerHTML = `<div class="chart ${specs[0].compact ? "compact" : ""}">${specs.map(s => `<figure><figcaption>${s.tag || ""}</figcaption>${bar(s)}</figure>`).join("")}</div>`;
    const figs = [...el.querySelectorAll("figure")], g = specs.map(geo);
    const where = P => { const b = NG.clamp(Math.floor((P + 0.5) / 16), 0, specs.length - 1); return [b, NG.clamp(P - b * 16, -0.9, 15.9)]; };
    return {
      // Positions count on across bars: 16 is beat one of the second bar.
      head(P) { const on = P !== null && P >= -0.9 && P < specs.length * 16, [b, p] = on ? where(P) : [-1]; figs.forEach((f, i) => { const h = f.querySelector(".ph"); f.classList.toggle("live", i === b); h.setAttribute("visibility", i === b ? "visible" : "hidden"); if (i === b) h.setAttribute("transform", `translate(${g[b].x(p)} 0)`); }); },
      mark(P, c) { const [b, p] = where(P), X = g[b].x(p); figs[b].querySelector(".marks").insertAdjacentHTML("beforeend", `<path class="${c}" d="M${X} 130V152"/>`); },
      note(P, c) { const [b, p] = where(P), n = figs[b].querySelector(`.nt[data-p="${p}"]`); if (n) n.classList.add(c); },
      clear() { el.querySelectorAll(".marks").forEach(m => { m.innerHTML = ""; }); el.querySelectorAll(".nt").forEach(n => n.classList.remove("ok", "early", "late", "miss")); },
    };
  }
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Moves the playhead with the sound. at(step) maps elapsed sixteenths to a chart position, or null to hide it.
  function follow(r, c, t0, b, at) {
    let id; const f = () => { const k = (A.now() - A.offset - t0) / (b / 4); c.head(at(calm() ? Math.floor(k / 4) * 4 : k)); id = requestAnimationFrame(f); };
    f(); const stop = () => { cancelAnimationFrame(id); c.head(null); }; r.cleanup(stop); return stop;
  }

  // ---------- the playing screen ----------
  function board(root, r, { specs, visual, bpm, total }) {
    root.innerHTML = `<div class="ghead"><span id="hr"></span><span>${bpm} BPM</span></div><div class="sheet ${visual ? "" : "veiled"}"><div id="ch"></div><div class="veil"><b>Ears only</b><span>The chart shows up after you tap.</span></div></div><div id="pad"></div>`;
    const ui = NG.tapUI(root.querySelector("#pad"), r), sheet = root.querySelector(".sheet");
    return Object.assign(ui, { bus: r.bus(), visual, c: chart(root.querySelector("#ch"), specs),
      draw(s) { ui.c = chart(root.querySelector("#ch"), s); }, round: n => { root.querySelector("#hr").textContent = `Round ${n} of ${total}`; },
      reveal: v => sheet.classList.toggle("show", v),
      // Level 1 only: the pad shows the count in big numbers.
      counts(t0, b, n) { if (visual) for (let k = 0; k < n; k++) r.at(t0 + k * b, () => { ui.btn.textContent = k % 4 + 1; ui.btn.classList.toggle("one", k % 4 === 0); ui.btn.classList.remove("beat"); void ui.btn.offsetWidth; ui.btn.classList.add("beat"); }); },
      idle: t => { ui.btn.textContent = t || "Tap"; ui.btn.classList.remove("one", "beat"); } });
  }
  const isVisual = d => d >= 10;

  const silentSpecs = bars => [{ notes: [0, 4, 8, 12], tag: "Click", first: 1, compact: 1 }, ...Array.from({ length: bars }, () => ({ whole: 1, tag: "Silent, keep counting", compact: 1 })), { notes: [0], tag: "Tap on 1", compact: 1 }];
  function silent(root, d, done) {
    const r = rig(), k = d % 10, bars = [1, 2, 4][k], bpm = [80, 80, 60][k], b = 60 / bpm, rounds = [], last = (bars + 1) * 16;
    const ui = board(root, r, { specs: silentSpecs(bars), visual: isVisual(d), bpm, total: 5 });
    (function round() {
      if (rounds.length >= 5) { r.stop(); return done(result(rounds, { unit: "Round", one: true })); }
      const t0 = A.now() + 0.9, target = t0 + last * b / 4; let got = null, judged = false; ui.ontap = null; ui.reveal(false); ui.c.clear(); ui.idle(ui.visual ? "" : "Wait"); ui.round(rounds.length + 1);
      ui.msg("Listen and count"); ui.info(`${bars === 1 ? "One bar goes" : bars + " bars go"} silent. Tap once on the next beat one.`);
      for (let i = 0; i < 4; i++) A.click(ui.bus, t0 + i * b, i === 0);
      ui.counts(t0, b, bars * 4 + 4); const still = ui.visual ? follow(r, ui.c, t0, b, p => p) : () => {};
      r.at(t0 + 3.6 * b, () => { ui.msg("Silence. Keep counting."); if (!ui.visual) ui.idle(); ui.ontap = t => { if (got === null && t > t0 + 4 * b) { got = t; judge(); } }; });
      r.at(target + 2 * b, () => { if (got === null) judge(); });
      function judge() {
        if (judged) return; judged = true; ui.ontap = null; const ms = got === null ? null : (got - target) * 1000, p = ms === null ? 0 : NG.timingPts(ms);
        rounds.push({ pairs: [{ pos: 0, ms }], extra: 0, score: p });
        A.click(ui.bus, Math.max(target, A.now()), true); // you hear where beat one really was
        r.at(Math.max(target, A.now()) + 0.05, () => {
          still(); ui.reveal(true); ui.idle(" "); ui.c.note(last, cls(ms)); if (ms !== null) ui.c.mark(last + ms / 1000 / (b / 4), cls(ms));
          ui.msg(ms === null ? "No tap that time" : `${p} points, ${early(ms)}`); ui.info(ms === null ? "Beat one was where you heard the click." : Math.abs(ms) <= 25 ? "That's the pocket." : ms < 0 ? "You counted a little fast." : "You counted a little slow."); r.after(2.3, round);
        });
      }
    })();
    return r.stop;
  }

  const GRID = [1, 2, 4], gridNotes = sub => Array.from({ length: 4 * sub }, (_, i) => i * 4 / sub);
  const tapSpecs = sub => [{ notes: gridNotes(sub), grid: sub, tag: "Play this bar 4 times", first: 1, repeat: 1 }];
  function tap(root, d, done) {
    const r = rig(), sub = GRID[d % 10], bpm = pick([72, 80, 88, 96]), b = 60 / bpm, notes = gridNotes(sub), st = b / 4, t0 = A.now() + 0.9, start = t0 + 4 * b, exp = [];
    const ui = board(root, r, { specs: tapSpecs(sub), visual: isVisual(d), bpm }), hr = root.querySelector("#hr");
    for (let k = 0; k < 20; k++) A.click(ui.bus, t0 + k * b, k % 4 === 0);
    for (let k = 0; k < 4; k++) notes.forEach(p => exp.push(start + (k * 16 + p) * st));
    ui.msg("Listen for one bar"); ui.info(`Then tap ${["on every beat", "twice per beat", "four times per beat"][d % 10]} until the click stops.`); hr.textContent = "Count in"; ui.idle(ui.visual ? "" : "Wait");
    ui.counts(t0, b, 20); if (ui.visual) follow(r, ui.c, t0, b, p => p < -0.5 || p >= 79.5 ? null : (p + 0.5) % 16 - 0.5);
    r.at(start - b * 0.6, () => {
      ui.taps.length = 0; ui.msg("Tap"); if (!ui.visual) return ui.idle();
      ui.ontap = t => { const e = exp.reduce((a, x) => Math.abs(x - t) < Math.abs(a - t) ? x : a), p = (t - start) / st; ui.c.mark((p + 16.5) % 16 - 0.5, cls((t - e) * 1000)); };
    });
    for (let k = 0; k < 4; k++) r.at(start + (k * 16 - 0.6) * st, () => { if (k) ui.c.clear(); hr.textContent = `Bar ${k + 1} of 4`; });
    r.at(start + 16 * b + 0.1, () => {
      const s = NG.scoreTaps(exp, ui.taps, Math.min(0.16, b / sub / 2)), all = s.pairs.map((ms, i) => ({ pos: notes[i % notes.length], ms }));
      const rows = [0, 1, 2, 3].map(k => ({ pairs: all.slice(k * notes.length, (k + 1) * notes.length), extra: 0 }));
      const usual = notes.map(p => { const h = all.filter(x => x.pos === p && x.ms !== null).map(x => x.ms); return { pos: p, ms: h.length >= 2 ? NG.median(h) : null }; });
      r.stop(); done(result([{ pairs: all, extra: s.extra, score: s.score }], { unit: "Bar", rows, specs: [tapSpecs(sub)], notes: [{ pairs: usual, marks: all, st }], caption: "Each note shows how you usually played it. The ticks underneath are your taps from all four bars." }));
    });
    return r.stop;
  }

  // Patterns are positions on a 16-step bar.
  const PAT = [[[0, 4, 8, 12], [0, 4, 6, 8, 12], [0, 2, 4, 8, 12], [0, 4, 8, 10, 12], [0, 8, 10, 12, 14], [0, 2, 4, 6, 8, 12]],
    [[0, 6, 8, 12], [0, 4, 10, 14], [2, 6, 8, 12], [0, 6, 12, 14], [0, 2, 6, 10, 12], [0, 4, 6, 10, 14]],
    [[0, 3, 6, 10, 12], [0, 3, 4, 7, 8, 12], [0, 2, 3, 6, 8, 11, 14], [0, 3, 6, 8, 11, 14], [0, 1, 2, 4, 8, 10, 11, 12], [2, 3, 6, 8, 11, 12]]];
  const echoSpecs = (p, k, tag = "") => [{ notes: p, grid: k === 2 ? 4 : 2, first: 1, tag }];
  function echo(root, d, done) {
    const r = rig(), k = d % 10, bpm = [80, 84, 76][k], b = 60 / bpm, st = b / 4, pats = NG.shuffle(PAT[k]).slice(0, 4), rounds = [];
    const ui = board(root, r, { specs: echoSpecs(pats[0], k), visual: isVisual(d), bpm, total: 4 }), soft = r.bus(0.35);
    (function round() {
      const n = rounds.length;
      if (n >= 4) { r.stop(); return done(result(rounds, { unit: "Rhythm", specs: pats.map((p, i) => echoSpecs(p, k, `Rhythm ${i + 1}: ${rounds[i].score} points`)), notes: rounds.map(x => ({ pairs: x.pairs, marks: x.pairs, extras: x.extras, st })), caption: "The ticks under the notes are your taps." })); }
      const t0 = A.now() + 0.9, you = t0 + 8 * b, pat = pats[n], exp = pat.map(x => you + x * st);
      ui.reveal(false); ui.draw(echoSpecs(pat, k, "Listen first, then tap")); ui.round(n + 1); ui.idle(ui.visual ? "" : "Wait");
      for (let i = 0; i < 12; i++) A.click(i < 4 ? ui.bus : soft, t0 + i * b, i % 4 === 0);
      pat.forEach(x => A.wood(ui.bus, t0 + 4 * b + x * st));
      ui.msg("Count in"); ui.info("You'll hear one bar, then it's your turn."); ui.ontap = null; ui.counts(t0, b, 12);
      const still = ui.visual ? follow(r, ui.c, t0, b, p => p < 15.5 || p >= 47.5 ? null : (p + 0.5) % 16 - 0.5) : () => {};
      r.at(t0 + 3.8 * b, () => ui.msg("Listen"));
      r.at(you - b * 0.4, () => {
        ui.taps.length = 0; ui.msg("Your turn. Tap it."); if (!ui.visual) return ui.idle();
        ui.ontap = t => { const e = exp.reduce((a, x) => Math.abs(x - t) < Math.abs(a - t) ? x : a), ms = (t - e) * 1000; ui.c.mark((t - you) / st, Math.abs(ms) > 160 ? "miss" : cls(ms)); };
      });
      r.at(you + 4 * b + 0.1, () => {
        const s = NG.scoreTaps(exp, ui.taps), pairs = s.pairs.map((ms, i) => ({ pos: pat[i], ms })); ui.ontap = null; still(); ui.idle(" ");
        const x = { pairs, extra: s.extra, score: s.score, extras: s.extras.map(t => (t - you) / st) }; rounds.push(x); paint(ui.c, { ...x, marks: pairs, st }); ui.reveal(true);
        const miss = pairs.filter(p => p.ms === null).map(p => count(p.pos));
        ui.msg(`${s.score} points`); ui.info(miss.length ? `Missed: ${miss.join(", ")}.${s.extra ? ` ${s.extra} extra.` : ""}` : s.extra ? `You got every note, plus ${s.extra} extra.` : `Every note, mostly ${early(NG.median(s.errs))}.`); r.after(2.8, round);
      });
    })();
    return r.stop;
  }
  // Color the notes by how they were played and draw the taps under them.
  function paint(c, n) {
    c.clear(); n.pairs.forEach(p => c.note(p.pos, cls(p.ms)));
    n.marks.filter(p => p.ms !== null).forEach(p => c.mark(p.pos + p.ms / 1000 / n.st, cls(p.ms))); (n.extras || []).forEach(p => c.mark(p, "miss"));
  }

  // ---------- the report after a game ----------
  function meter(errs) {
    const X = ms => 320 + NG.clamp(ms, -170, 170) * 1.8;
    return `<svg class="meter" viewBox="0 0 640 118" role="img" aria-label="Where your taps landed, from early to late"><rect class="zg" x="${X(-60)}" y="14" width="216" height="70" rx="6"/><rect class="zl" x="${X(-25)}" y="14" width="90" height="70" rx="6"/><path class="sl" d="M14 49H626M320 8V90"/>${errs.map((e, i) => `<circle class="${cls(e)}" cx="${X(e)}" cy="${28 + i * 17 % 43}" r="6.5"/>`).join("")}<text x="14" y="112">Early</text><text x="320" y="112" text-anchor="middle">On the beat</text><text x="626" y="112" text-anchor="end">Late</text></svg>`;
  }
  Object.assign(NG, { timingMeter: meter, noteChart: chart, followChart: follow });
  function result(rounds, o) {
    const R = NG.timingReport(rounds), rows = o.rows || rounds, tile = (n, t, c) => `<div class="tile ${c}"><b>${n}</b><span>${t}</span></div>`;
    const loss = [["Timing", R.loss.timing, "Taps that were early or late"], ["Missed notes", R.loss.missed, "A missed note earns nothing"], ...(o.one ? [] : [["Extra taps", R.loss.extra, "Each one costs a quarter of a note"]])];
    const line = (x, i) => {
      const h = x.pairs.filter(p => p.ms !== null), pts = Math.round(avg(x.pairs.map(p => p.ms === null ? 0 : NG.timingPts(p.ms))));
      return `<tr><td>${o.unit} ${i + 1}</td><td><strong>${x.score ?? pts}</strong></td><td>${h.length ? early(NG.median(h.map(p => p.ms))) : "no tap"}${o.one ? "" : `, ${h.length} of ${x.pairs.length} notes`}${x.extra ? `, ${x.extra} extra` : ""}</td></tr>`;
    };
    const html = `<section class="stack"><h2>Your taps</h2><div class="tiles">${tile(R.locked, "Locked in", "ok")}${tile(R.close, "Close", "near")}${tile(R.off, "Off the beat", "late")}${tile(R.missed, "Missed", "miss")}${o.one ? "" : tile(R.extra, "Extra", "miss")}</div>${R.hits ? meter(R.errs) : ""}<p class="small muted">Locked in means within 25 ms of the beat. Close means within 60 ms. A blink takes about 150 ms.</p></section>
      ${o.specs ? `<section class="stack"><h2>Note by note</h2><p class="small muted">${o.caption} <b class="k-ok">Green</b> is on the beat, <b class="k-early">violet</b> is early, <b class="k-late">amber</b> is late, and <b class="k-miss">red</b> is missed or extra.</p>${o.specs.map((_, i) => `<div class="sheet" data-sheet="${i}"></div>`).join("")}</section>` : ""}
      <section class="two"><div class="stack"><h2>Where your points went</h2><div class="loss"><div><span>You started with</span><b>100</b></div>${loss.map(([t, n, w]) => `<div class="${n ? "" : "none"}"><span>${t}<small>${w}</small></span><b>${n ? "−" + n : "0"}</b></div>`).join("")}<div class="sum"><span>Your score</span><b>${R.score}</b></div></div></div>
      <div class="stack"><h2>${o.unit} by ${o.unit.toLowerCase()}</h2><table><tbody>${rows.map(line).join("")}</tbody></table></div></section>`;
    return { score: R.score, good: R.good, tip: R.tip, setup: R.setup, report: html,
      detail: o.one ? (R.hits ? `Average miss ${Math.round(avg(R.errs.map(Math.abs)))} ms, usually ${early(R.lean)}` : "No taps") : `${R.hits} of ${R.total} notes${R.extra ? `, ${R.extra} extra` : ""}${R.hits ? `, usually ${early(R.lean)}` : ""}`,
      mount: el => (o.specs || []).forEach((s, i) => paint(chart(el.querySelector(`[data-sheet="${i}"]`), s), o.notes[i])) };
  }

  // ---------- "how to play" example: plays the sound and moves the playhead, with the taps done for you ----------
  const example = {
    silent: { specs: silentSpecs(1), bpm: 80, clicks: [0, 4, 8, 12], hits: [32], len: 38 },
    tap: { specs: tapSpecs(2), bpm: 80, clicks: [0, 4, 8, 12], hits: gridNotes(2), len: 16 },
    echo: { specs: echoSpecs([0, 4, 6, 8, 12], 0), bpm: 80, clicks: [0, 4, 8, 12], hits: [0, 4, 6, 8, 12], len: 16 },
  };
  NG.gameExample = (k, el) => {
    const x = example[k], c = chart(el, x.specs);
    return () => {
      const r = rig(), st = 15 / x.bpm, t0 = A.now() + 0.25, bus = r.bus(); c.clear();
      x.clicks.forEach(p => A.click(bus, t0 + p * st, p === 0)); x.hits.forEach(p => { A.wood(bus, t0 + p * st); r.at(t0 + p * st, () => { c.note(p, "ok"); c.mark(p, "ok"); }); });
      follow(r, c, t0, st * 4, p => p > x.len ? null : p); r.at(t0 + x.len * st + 0.5, r.stop); return r.stop;
    };
  };

  const G = NG.GAMES, read = "Each note is one tap. A rest (the mark with no note) means stay quiet. The numbers underneath are what you count out loud.";
  Object.assign(G.silent, { run: silent, two: 1, read: "The first bar has the click. In the silent bar you keep counting. Then tap on the last note.", how: ["You hear one bar of click. Count along: 1, 2, 3, 4.", "The click stops. Keep counting at the same speed.", "Tap once on the next beat one. Then you hear where it really was."], why: "Why it matters: bands speed up when the drums drop out. This trains the clock in your head." });
  Object.assign(G.tap, { run: tap, two: 1, read, how: ["The click counts you in for one bar.", "Tap along for four bars. Land so exactly that your tap hides the click.", "Quarter notes are 1, 2, 3, 4. Eighths add the &. Sixteenths are 1 e & a."], why: "Why it matters: on stage there's a click in your ears the whole set." });
  Object.assign(G.echo, { run: echo, two: 1, read, how: ["The click counts you in, then you hear a one-bar rhythm.", "In the very next bar, tap the same rhythm back.", "You get four rhythms. Don't fill the gaps, because extra taps cost points."], why: "Why it matters: this is how you pick up a part by ear at rehearsal." });
})();
