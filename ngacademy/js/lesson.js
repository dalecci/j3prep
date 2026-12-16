// The parts of a lesson: playable examples, the practice plan and the check questions.
(function () {
  const A = NG.A, esc = NG.esc, ROW = { c: "Click", h: "Hat", s: "Snare", k: "Kick", w: "Clap", m: "Note" };
  const midi = s => { const m = s.match(/^([A-G][#b]?)(\d)$/); return m ? 12 * (+m[2] + 1) + NG.pc(m[1]) + (m[1] === "Cb" ? -12 : 0) : NaN; };
  const notesOf = s => s.trim().split(/\s+/).map(x => { const [n, l] = x.split(":"); return { name: n, len: +l, midis: n === "r" ? [] : n.split("+").map(midi) }; });
  const chordsOf = (s, beats) => s.trim().split(/\s+/).map(x => { const [n, l] = x.split(":"), c = NG.parseChord(n), up = c && NG.chordNotes(c.root, c.q), b = c && NG.pc(c.bass || c.root); return c && { name: n, len: +l || beats || 4, notes: up, midis: [36 + b + (b < 4 ? 12 : 0), ...up.map(u => 55 + (NG.pc(u) - 7 + 12) % 12)] }; });
  Object.assign(NG, { exNotes: notesOf, exChords: chordsOf });

  const BLACK = [1, 3, 6, 8, 10];
  function keyboard(all) {
    const lo = Math.floor(Math.min(...all) / 12) * 12, hi = Math.ceil((Math.max(...all) + 1) / 12) * 12; let w = 0, wh = "", bl = "";
    for (let m = lo; m < hi; m++) if (BLACK.includes(m % 12)) bl += `<rect class="b" data-m="${m}" x="${w * 14 - 4}" y="0" width="8" height="30" rx="1.5"/>`; else { wh += `<rect class="w" data-m="${m}" x="${w * 14 + .5}" y="0" width="13" height="48" rx="2"/>`; w++; }
    return `<svg class="kb" viewBox="0 0 ${w * 14} 49" style="max-width:${w * 1.7}rem" aria-hidden="true">${wh}${bl}</svg>`;
  }
  const nice = n => NG.show(n.replace(/\d/g, "").replace(/\+/g, " "));

  function exampleHTML(x, i) {
    let body = "";
    if (x.c) body += `<div class="chips">${chordsOf(x.c, x.beats).map((c, k) => `<button type="button" data-c="${k}"><b>${NG.show(c.name)}</b><span>${NG.show(c.notes.join(" "))}</span></button>`).join("")}</div>`;
    if (x.n) body += `<div class="chips nts">${notesOf(x.n).map((n, k) => n.midis.length ? `<span data-n="${k}">${nice(n.name)}</span>` : `<span class="rst" data-n="${k}">rest</span>`).join("")}</div>`;
    if (x.n || x.c) body += keyboard([...(x.n ? notesOf(x.n) : []), ...(x.c && !x.n ? chordsOf(x.c, x.beats) : [])].flatMap(y => y.midis));
    if (x.r) body += `<div class="nota"></div>`;
    if (x.cells) { const cs = x.cells.split(" "), n = cs.length, per = n > 12 ? n / 2 : n; for (let a = 0; a < n; a += per) body += `<div class="beats" style="--n:${per}"><i></i>${cs.slice(a, a + per).map((c, k) => `<span class="${(a + k) % x.sub ? "" : "dn"}" data-x="${a + k}">${c}</span>`).join("")}${Object.entries(x.rows).map(([r, s]) => `<i>${ROW[r]}</i>${[...s.slice(a, a + per)].map((h, k) => `<span class="cell ${h === "x" ? "hit " + r : h === "-" ? "hold " + r : ""}" data-x="${a + k}"></span>`).join("")}`).join("")}</div>`; }
    return `<figure class="ex" data-ex="${i}"><div class="exh"><button type="button" class="btn sm" aria-pressed="false">Play</button><figcaption>${x.cap}</figcaption></div>${body}</figure>`;
  }

  let current = null;
  async function play(fig, x, only) {
    if (current) { const same = current.fig === fig; current.stop(); if (same && only === undefined) return; }
    try { await A.ready(); } catch (e) { return; } if (!fig.isConnected) return; if (current) current.stop();
    const out = A.bus(0.9), b = 60 / (x.bpm || 80), t0 = A.now() + 0.12, ev = [], btn = fig.querySelector(".exh .btn"), kb = fig.querySelector(".kb"), r = NG.rig(); let end = 0, raf;
    const light = (t, d, els, ms = []) => { const keys = kb ? ms.map(m => kb.querySelector(`[data-m="${m}"]`)).filter(Boolean) : []; ev.push({ t, on: true, els: [...els, ...keys] }, { t: t + d - 0.03, on: false, els: [...els, ...keys] }); };
    if (only !== undefined) { const c = chordsOf(x.c, x.beats)[only]; A.chord(out, c.midis, t0, 1.8, 0.11); light(0, 1.8, [fig.querySelector(`[data-c="${only}"]`)], c.midis); end = 1.8; }
    else {
      if (x.c) { let t = 0; chordsOf(x.c, x.beats).forEach((c, i) => { const d = c.len * b; A.chord(out, c.midis, t0 + t, d * 0.97, x.n ? 0.05 : 0.11); light(t, d, [fig.querySelector(`[data-c="${i}"]`)], x.n ? [] : c.midis); t += d; }); end = t; }
      if (x.n) { let t = 0; notesOf(x.n).forEach((n, i) => { const d = n.len * b; n.midis.forEach(m => A.tone(out, m, t0 + t, d * 0.96, n.midis.length > 2 ? 0.12 : 0.2)); light(t, d, [fig.querySelector(`[data-n="${i}"]`)], n.midis); t += d; }); end = Math.max(end, t); }
      if (x.r) { x.r.forEach((bar, i) => { for (let q = 0; q < 4; q++) A.click(out, t0 + (i * 4 + q) * b, q === 0); bar.forEach(p => A.wood(out, t0 + (i * 4 + p / 4) * b)); }); end = x.r.length * 4 * b; fig._chart && NG.followChart(r, fig._chart, t0, b, k => k < x.r.length * 16 ? k : null); }
      if (x.cells) {
        const n = x.cells.split(" ").length, s = b / x.sub, reps = n * s < 5 ? 2 : 1, at = k => (x.swing && k % 2 ? k + 1 / 3 : k) * s; end = n * s * reps;
        for (let z = 0; z < reps; z++) for (let k = 0; k < n; k++) { const t = z * n * s + at(k), T = t0 + t; light(t, s * 0.9, [...fig.querySelectorAll(`[data-x="${k}"]`)]);
          for (const [row, str] of Object.entries(x.rows)) { if (str[k] !== "x") continue; if (row === "k") A.kick(out, T); else if (row === "s") A.hiss(out, T, 0.14, 1500, 0.4); else if (row === "h") A.hiss(out, T, 0.05, 7000, 0.15); else if (row === "c") A.click(out, T, k === 0 || x.cells.split(" ")[k] === "1"); else if (row === "w") A.wood(out, T); else { let l = 1; while (str[k + l] === "-") l++; A.tone(out, x.rows.k ? 43 : 60, T, l * s * 0.95, x.rows.k ? 0.4 : 0.22); } } }
      }
    }
    ev.sort((p, q) => p.t - q.t || p.on - q.on); let i = 0, dead = false;
    const stop = () => { if (dead) return; dead = true; cancelAnimationFrame(raf); r.stop(); out.kill(); fig.querySelectorAll(".lit").forEach(e => e.classList.remove("lit")); btn.textContent = "Play"; btn.setAttribute("aria-pressed", "false"); if (current && current.stop === stop) current = null; };
    const tick = () => { if (dead) return; const t = A.now() - t0 - A.offset; while (i < ev.length && ev[i].t <= t) { ev[i].els.forEach(e => e && e.classList.toggle("lit", ev[i].on)); i++; } if (t > end + 0.15) return stop(); raf = requestAnimationFrame(tick); };
    current = { fig, stop }; btn.textContent = "Stop"; btn.setAttribute("aria-pressed", "true"); tick();
  }

  // Everything between the video and the games. inst is the student's instrument, or null for leaders.
  NG.lessonHTML = (k, x, inst) => {
    const m = NG.MORE[k], mins = m.plan.reduce((a, p) => a + p[0], 0), T = NG.INSTRUMENTS;
    return `<section class="lesson stack">${m.read.map(([h, t, e], i) => `<section class="stack"><h2>${h}</h2><p>${t.split("<br><br>").join("</p><p>")}</p>${e ? exampleHTML(e, i) : ""}</section>`).join("")}</section>
      <section class="stack"><h2>The short version</h2><ul>${x.pts.map(p => `<li>${p}</li>`).join("")}</ul></section>
      <section class="stack"><h2>${inst ? `For you on ${inst === "Tech" ? "tech" : inst.toLowerCase()}` : "For each instrument"}</h2>${inst ? `<p class="mine">${m.inst[T.indexOf(inst)]}</p><details><summary>What the rest of the band is working on</summary><dl class="insts">${T.map((n, i) => n === inst ? "" : `<div><dt>${n}</dt><dd>${m.inst[i]}</dd></div>`).join("")}</dl></details>` : `<dl class="insts">${T.map((n, i) => `<div><dt>${n}</dt><dd>${m.inst[i]}</dd></div>`).join("")}</dl>`}</section>
      <section class="stack"><h2>If it's not working</h2><dl class="fixl">${m.fix.map(([a, b]) => `<div><dt>${a}</dt><dd>${b}</dd></div>`).join("")}</dl></section>
      <section class="stack"><h2>Your ${mins}-minute practice</h2><ol class="plan">${m.plan.map(([n, t], i) => `<li><label><input type="checkbox" id="pl${i}"><span class="mn">${n} min</span><span>${t}</span></label></li>`).join("")}</ol></section>
      <section class="hard stack"><h3>Try it with the team</h3><p>${x.try}</p></section>
      <section class="stack"><h2>Check yourself</h2><p class="muted">These aren't scored. Pick an answer to see why it's right.</p>${m.check.map((c, i) => `<fieldset class="chk" data-q="${i}"><legend>${c[0]}</legend><div class="opts">${NG.shuffle([0, 1, 2]).map(o => `<button type="button" data-o="${o}">${c[o + 1]}</button>`).join("")}</div><p class="why" role="status"></p></fieldset>`).join("")}</section>`;
  };
  NG.lessonMount = (root, k) => {
    const m = NG.MORE[k];
    root.querySelectorAll("[data-ex]").forEach(f => { const x = m.read[+f.dataset.ex][2], n = f.querySelector(".nota"); if (n) f._chart = NG.noteChart(n, x.r.map((notes, i) => ({ notes, grid: Math.max(...x.r.map(b => b.length)) > 8 ? 4 : 2, first: i === 0 }))); f.querySelector(".exh .btn").onclick = () => play(f, x); f.querySelectorAll("[data-c]").forEach(b => b.onclick = () => play(f, x, +b.dataset.c)); });
    root.querySelectorAll(".chk").forEach(q => q.querySelectorAll("button").forEach(b => b.onclick = () => { const c = m.check[+q.dataset.q], ok = b.dataset.o === "0"; q.querySelectorAll("button").forEach(o => { o.disabled = true; o.classList.toggle("ok", o.dataset.o === "0"); o.classList.toggle("no", o === b && !ok); }); q.querySelector(".why").innerHTML = `<b>${ok ? "Yes." : "Not quite."}</b> ${c[4]}`; }));
    // Checked steps stay checked for the day, so a trip to a game doesn't clear them.
    const day = NG.dayOf(new Date()), got = NG.local.get("ng-plan", {}), ticks = got.day === day ? got : { day }, boxes = [...root.querySelectorAll(".plan input")];
    boxes.forEach((b, i) => { b.checked = (ticks[k] || []).includes(i); b.onchange = () => { ticks[k] = boxes.flatMap((x, j) => x.checked ? [j] : []); NG.local.put("ng-plan", ticks); }; });
    return () => { if (current) current.stop(); };
  };
})();
