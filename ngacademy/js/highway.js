// Highway: chords come down the road in time with a song. One part each for guitar, keys, bass and drums.
(function () {
  const A = NG.A, esc = NG.esc, HUE = { 1: "#4fe3ff", 2: "#86a8ff", 3: "#b9a2ff", 4: "#5dffb0", 5: "#ffc46b", 6: "#ff86c8", 7: "#ff8d6b" }, KEYCODES = ["KeyA", "KeyS", "KeyD", "KeyF", "KeyG", "KeyH", "KeyJ"];
  const INAME = { guitar: "Guitar", keys: "Keys", bass: "Bass", drums: "Drums" }, LV = ["Level 1", "Level 2"];
  const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ---------- the band ----------
  const pluckCache = new Map(); let hall = null;
  function pluckBuf(midi) { // Karplus-Strong string
    if (pluckCache.has(midi)) return pluckCache.get(midi);
    const sr = A.ctx.sampleRate, N = Math.round(sr / A.hz(midi)), len = Math.floor(sr * 1.8), b = A.ctx.createBuffer(1, len, sr), d = b.getChannelData(0);
    let p = 0; for (let i = 0; i < N; i++) { p = 0.5 * p + 0.5 * (Math.random() * 2 - 1); d[i] = p * 1.5; } for (let i = N; i < len; i++) d[i] = (d[i - N] + (i > N ? d[i - N - 1] : 0)) * 0.4985;
    pluckCache.set(midi, b); return b;
  }
  function band() {
    const c = A.ctx, out = c.createDynamicsCompressor(), g = v => { const n = c.createGain(); n.gain.value = v; return n; }, master = g(0.9), wet = g(0.22);
    if (!hall) { hall = c.createBuffer(2, c.sampleRate * 2, c.sampleRate); for (let ch = 0; ch < 2; ch++) { const d = hall.getChannelData(ch); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 2.6; } }
    const rev = c.createConvolver(); rev.buffer = hall; rev.connect(wet); wet.connect(master); master.connect(out); out.connect(c.destination);
    const bus = (v, send) => { const n = g(v); n.connect(master); if (send) { const s = g(send); n.connect(s); s.connect(rev); } return n; };
    const B = { part: bus(1, 0.35), rest: bus(0.62, 0.3), mel: bus(0.55, 0.8), lift: bus(0, 0.9), fx: bus(0.8),
      set(n, v, s = 0.02) { n.gain.setTargetAtTime(v, c.currentTime, s); },
      kill() { try { master.gain.value = 0; out.disconnect(); } catch (e) {} } };
    const osc = (to, type, f, t, end, det = 0) => { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.connect(to); o.start(t); o.stop(end); return o; };
    B.guitar = (to, n, t, spb) => { const f = NG.shapeMidi(NG.guitarShape(n.c)), up = n.t % 1 !== 0, v = n.change ? 0.42 : 0.3; (up ? f.slice(-4).reverse() : f).forEach((m, i) => { const s = c.createBufferSource(), e = g(v), x = t + i * (up ? 0.006 : 0.011); s.buffer = pluckBuf(m); e.gain.setValueAtTime(v, x); e.gain.setTargetAtTime(0.0001, x + Math.max(0.35, spb * 1.2), 0.18); s.connect(e); e.connect(to); s.start(x); s.stop(x + 1.8); }); };
    B.keys = (to, n, t, spb) => { const end = t + n.len * spb; if (A.hasPiano) { [NG.bassMidi(n.c) + 12, ...NG.keysMidi(n.c)].forEach((m, i) => A.piano(to, m, t, n.len * spb, i ? 0.13 : 0.15)); return; } [...NG.keysMidi(n.c), NG.bassMidi(n.c) + 12].forEach(m => { const e = g(0); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.13, t + 0.008); e.gain.setTargetAtTime(0.05, t + 0.02, 0.35); e.gain.setTargetAtTime(0.0001, end - 0.08, 0.05); e.connect(to); osc(e, "sine", A.hz(m), t, end + 0.3); const h = g(0.22); h.connect(e); osc(h, "triangle", A.hz(m) * 2, t, end + 0.3, 4); }); };
    B.bass = (to, n, t, spb) => { const end = t + n.len * spb * 0.92, e = g(0), f = c.createBiquadFilter(); f.type = "lowpass"; f.frequency.setValueAtTime(900, t); f.frequency.setTargetAtTime(260, t, 0.12); e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.5, t + 0.008); e.gain.setTargetAtTime(0.3, t + 0.02, 0.2); e.gain.setTargetAtTime(0.0001, end, 0.03); f.connect(e); e.connect(to); const m = NG.bassMidi(n.c); osc(f, "sawtooth", A.hz(m), t, end + 0.2); osc(f, "triangle", A.hz(m + 12), t, end + 0.2); };
    B.drums = (to, n, t) => { if (n.p === 0) A.kick(to, t); else if (n.p === 1) { A.hiss(to, t, 0.16, 1400, 0.5); osc((() => { const e = g(0.3); e.gain.setValueAtTime(0.3, t); e.gain.exponentialRampToValueAtTime(0.0001, t + 0.1); e.connect(to); return e; })(), "triangle", 190, t, t + 0.12); } else if (n.p === 2) A.hiss(to, t, n.t % 1 ? 0.04 : 0.06, 7500, n.t % 1 ? 0.12 : 0.18); else A.hiss(to, t, 1.3, 4200, 0.3); };
    B.pad = (to, ch, t, end, v) => { const f = c.createBiquadFilter(), e = g(0); f.type = "lowpass"; f.frequency.value = v > 0.05 ? 1500 : 800; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(v, t + 0.25); e.gain.setTargetAtTime(0.0001, end, 0.15); f.connect(e); e.connect(to); NG.keysMidi(ch).forEach(m => { osc(f, "sawtooth", A.hz(m), t, end + 0.6, -7); osc(f, "sawtooth", A.hz(m + (v > 0.05 ? 12 : 0)), t, end + 0.6, 7); }); };
    B.lead = (to, m, t, len) => { const e = g(0), f = c.createBiquadFilter(), vib = c.createOscillator(), vg = g(5), end = t + len; f.type = "lowpass"; f.frequency.value = 2400; e.gain.setValueAtTime(0, t); e.gain.linearRampToValueAtTime(0.24, t + 0.03); e.gain.setTargetAtTime(0.16, t + 0.05, 0.2); e.gain.setTargetAtTime(0.0001, end - 0.05, 0.04); f.connect(e); e.connect(to); const o = osc(f, "triangle", A.hz(m), t, end + 0.25), o2 = osc(f, "sawtooth", A.hz(m), t, end + 0.25, 6); vib.frequency.value = 5.2; vib.connect(vg); vg.connect(o.detune); vg.connect(o2.detune); vib.start(t); vib.stop(end + 0.25); };
    return B;
  }

  // ---------- chord pictures ----------
  function picture(inst, c) {
    if (!c) return "";
    if (inst === "guitar") {
      const f = NG.guitarShape(c), used = f.filter(x => x > 0), hi = Math.max(0, ...used), base = hi > 4 ? Math.min(...used) : 1, X = i => 14 + i * 13, Yf = k => 22 + k * 17;
      return `<svg viewBox="0 0 96 98" aria-hidden="true"><path class="gl" d="${f.map((_, i) => `M${X(i)} 22V90`).join("")}${[0, 1, 2, 3, 4].map(k => `M14 ${Yf(k)}H79`).join("")}"/>${base === 1 ? `<path class="nut" d="M13 21H80"/>` : `<text x="93" y="36" text-anchor="end">${base}</text>`}${f.map((x, i) => x > 0 ? `<circle class="dot" cx="${X(i)}" cy="${Yf(x - base) + 8.5}" r="5.4"/>` : `<text x="${X(i)}" y="14" text-anchor="middle">${x ? "×" : "○"}</text>`).join("")}</svg>`;
    }
    if (inst === "keys") {
      const on = NG.chordNotes(c.root, c.q), pcs = on.map(NG.pc), W = [0, 2, 4, 5, 7, 9, 11], BK = { 1: 0, 3: 1, 6: 3, 8: 4, 10: 5 };
      return `<svg viewBox="0 0 120 84" aria-hidden="true">${W.map((p, i) => `<rect class="${pcs.includes(p) ? "on" : "w"}" x="${4 + i * 16}" y="2" width="15" height="58" rx="3"/>`).join("")}${Object.entries(BK).map(([p, i]) => `<rect class="${pcs.includes(+p) ? "on b" : "b"}" x="${15 + i * 16}" y="2" width="10" height="35" rx="2"/>`).join("")}<text x="60" y="78" text-anchor="middle">${NG.show(on.join(" "))}</text></svg>`;
    }
    const m = NG.bassMidi(c), s = [[43, "G"], [38, "D"], [33, "A"], [28, "E"]].find(([o]) => m >= o && m - o <= 4) || [28, "E"];
    return `<p class="bs">${m === s[0] ? `Open ${s[1]} string` : `${s[1]} string, fret ${m - s[0]}`}</p>`;
  }

  // ---------- one run of a song ----------
  function play(stage, o, done) {
    const S = NG.compileSong(o.song, o.inst, o.key), spb = 60 / (S.bpm * o.speed), from = o.section ? o.section.t : 0, to = o.section ? o.section.end : S.total, inRange = x => x.t >= from - 1e-6 && x.t < to - 1e-6, M = S.meter, easy = o.level === 0;
    const sec = b => (b - from) * spb, sect = b => o.section || S.sections.find(s => b >= s.t - 0.51 && b < s.end - 0.51) || S.sections[S.sections.length - 1];
    const notes = S.notes.filter(inRange).map(n => ({ ...n, s: sec(n.t), d: n.len * spb, ms: undefined, pts: 0, sec: sect(n.t).name }));
    let prevC = null; notes.forEach(n => { if (n.change && n.chord) { n.from = prevC; n.to = n.label; prevC = n.label; } });
    const chords = S.chords.filter(inRange), L = S.lanes.length, r = NG.rig(), B = band(); r.cleanup(B.kill);
    stage.innerHTML = `<div class="hw" role="application" aria-label="${esc(o.song.title)}, ${INAME[o.inst]}"><canvas></canvas><div class="hwtop"><button type="button" class="btn sm ghost" id="hp">Pause</button><div class="hwt"><b>${esc(o.song.title)}</b><span id="hs"></span></div><div class="hwx"><b id="hc"></b><span id="hm"></span></div></div>
      ${easy && o.inst !== "drums" ? `<div class="hwnow"><span>Now</span><b id="cn"></b><div id="cnp"></div></div><div class="hwnext"><span>Next</span><b id="cx"></b><div id="cxp"></div></div>` : ""}<div class="hwbar"><i id="hb"></i></div><div class="hwpause" hidden><div class="stack"><h2>Paused</h2><button type="button" class="btn" id="pr">Keep going</button><button type="button" class="btn ghost" id="ps">Start over</button><button type="button" class="btn ghost" id="pq">Quit</button></div></div><div class="hwbig" id="big" role="status"></div></div>`;
    const $ = q => stage.querySelector(q), cv = $("canvas"), g = cv.getContext("2d"), box = $(".hw"); let W = 0, H = 0;
    const size = () => { const d = Math.min(2, devicePixelRatio || 1); W = box.clientWidth; H = box.clientHeight; cv.width = W * d; cv.height = H * d; g.setTransform(d, 0, 0, d, 0, 0); }; size(); r.on(window, "resize", size);

    // sound: everything is queued a moment ahead on the audio clock
    const t0 = A.now() + 0.5 + M * spb, ev = [], add = (b, f) => ev.push({ s: sec(b), f });
    for (let i = 0; i < M; i++) add(from - M + i, t => A.click(B.fx, t, i === 0));
    NG.HI.forEach(k => S.parts[k].filter(inRange).forEach(n => add(n.t, t => B[k](k === o.inst ? B.part : B.rest, n, t, spb))));
    S.mel.filter(m => m.t >= from - 1.01 && m.t < to - 1e-6).forEach(m => add(m.t, t => B.lead(B.mel, m.midi, t, m.len * spb)));
    chords.forEach(c => add(c.t, t => { B.pad(B.rest, c, t, t + (c.end - c.t) * spb, 0.03); B.pad(B.lift, c, t, t + (c.end - c.t) * spb, 0.07); }));
    ev.sort((a, b) => a.s - b.s); let ei = 0;
    const pump = setInterval(() => { if (A.ctx.state !== "running") return; const T = A.now() - t0 + 0.4; while (ei < ev.length && ev[ei].s < T) { ev[ei].f(Math.max(A.now() + 0.005, t0 + ev[ei].s)); ei++; } }, 60); r.cleanup(() => clearInterval(pump));

    // play
    const full = !!o.full, wrongs = []; let streak = 0, best = 0, wrong = 0, judged = 0, pts = 0, next = 0, over = false, raf, paused = false, shake = 0; const sparks = [], pops = [], flash = Array(L).fill(0), down = Array(L).fill(0), hold = Array(L).fill(null), end = sec(to);
    const mult = () => streak >= 30 ? 4 : streak >= 20 ? 3 : streak >= 10 ? 2 : 1, big = $("#big"); let bigT = 0;
    const shout = (t, c = "") => { big.textContent = t; big.className = "hwbig " + c; void big.offsetWidth; big.classList.add("go"); bigT = performance.now(); };
    const broke = () => { if (full) { streak = 0; return; } if (streak >= 10) shout("Streak lost", "bad"); streak = 0; B.set(B.lift, 0, 0.2); };
    const score = () => { $("#hc").textContent = streak ? `${streak}` : ""; $("#hm").textContent = streak ? (mult() > 1 ? `×${mult()} streak` : "streak") : ""; box.dataset.x = mult(); };
    const hud = () => { if (judged) $("#hs").textContent = `${curSec}, ${Math.round(NG.clamp((pts - wrong * 25) / judged, 0, 100))}`; };
    let curSec = sect(from).name, curCh = -1; $("#hs").textContent = curSec;
    function land(n, ms) {
      const [w, p] = NG.judgeTap(ms); n.ms = ms; n.pts = n.d ? p * 0.7 : p; pts += n.pts; judged++; streak++; best = Math.max(best, streak); B.set(B.part, 1, 0.005); flash[n.lane] = 1;
      if (n.d) hold[n.lane] = n; pops.push({ lane: n.lane, t: performance.now(), w, c: p === 100 ? "#5dffb0" : p === 85 ? "#4fe3ff" : "#ffc46b" });
      if (!calm()) for (let i = 0; i < (p === 100 ? 14 : 7); i++) sparks.push({ lane: n.lane, x: 0, y: 0, vx: (Math.random() - 0.5) * 320, vy: -120 - Math.random() * 300, life: 1 });
      if (full) { /* the band stays full, with no interruptions */ } else if ([10, 20, 30].includes(streak)) { shout(`×${mult()}`, "up"); B.set(B.lift, [0, 0, 0.35, 0.6, 0.85][mult()], 0.4); } else if (streak % 50 === 0) shout(`${streak} in a row`, "up"); score(); hud();
    }
    function press(lane, t) {
      if (over || paused || o.auto) return; down[lane] = 1; let hit = null;
      for (const n of notes) { if (n.s - t > NG.HWIN) break; if (n.ms === undefined && n.lane === lane && Math.abs(n.s - t) <= NG.HWIN && (!hit || Math.abs(n.s - t) < Math.abs(hit.s - t))) hit = n; }
      if (hit) return land(hit, (t - hit.s) * 1000);
      if (t < -0.2 || t > end) return; wrong++; wrongs.push({ t: from + t / spb, lane }); broke(); score(); hud(); flash[lane] = -1; if (!full) { A.wood(B.fx, A.now(), 0.18); B.set(B.part, 0.15); }
    }
    function lift(lane, t) { down[lane] = 0; const n = hold[lane]; if (!n) return; hold[lane] = null; const k = NG.clamp((t - n.s) / Math.max(0.1, n.d - 0.15), 0, 1), v = (n.pts / 0.7) * 0.3 * k; n.pts += v; pts += v; hud(); if (k < 0.8 && !o.auto) { n.early = true; if (!full) B.set(B.part, 0.3, 0.05); } }

    // input: many fingers at once, or the keyboard
    const roadW = () => Math.min(W * 0.96, 620), hitY = () => H - Math.max(96, H * 0.15), tapT = e => A.tapTime(e) - t0, ptr = new Map();
    const laneAt = x => NG.clamp(Math.floor(((x - box.getBoundingClientRect().left - W / 2) / roadW() + 0.5) * L), 0, L - 1);
    r.on(cv, "pointerdown", e => { e.preventDefault(); const l = laneAt(e.clientX); ptr.set(e.pointerId, l); press(l, tapT(e)); });
    const up = e => { if (ptr.has(e.pointerId)) { lift(ptr.get(e.pointerId), tapT(e)); ptr.delete(e.pointerId); } }; r.on(window, "pointerup", up); r.on(window, "pointercancel", up);
    const kl = e => { const i = KEYCODES.indexOf(e.code), d = /^Digit([1-7])$/.exec(e.code), l = i >= 0 ? i : d ? d[1] - 1 : -1; return l < L ? l : -1; };
    r.on(document, "keydown", e => { if (e.code === "Escape" || (e.code === "Space" && !paused)) { e.preventDefault(); return pause(); } const l = kl(e); if (l >= 0 && !e.repeat && !e.ctrlKey && !e.metaKey) { e.preventDefault(); press(l, tapT(e)); } });
    r.on(document, "keyup", e => { const l = kl(e); if (l >= 0) lift(l, tapT(e)); });
    r.on(cv, "contextmenu", e => e.preventDefault());

    // pause freezes the audio clock, so everything stays lined up
    const pz = $(".hwpause"); let cd = 0;
    function pause() { if (paused || over) return; paused = true; hold.forEach((n, i) => n && lift(i, A.now() - A.offset - t0)); ptr.clear(); A.ctx.suspend(); pz.hidden = false; $("#pr").focus({ preventScroll: true }); }
    const resume = () => { pz.hidden = true; let k = 3; const step = () => { if (r.dead) return; if (!k) { shout("Go"); A.ctx.resume().then(() => { paused = false; est = null; }); return; } shout(String(k--)); cd = setTimeout(step, 600); }; step(); };
    r.cleanup(() => { clearTimeout(cd); cancelAnimationFrame(raf); if (A.ctx.state === "suspended") A.ctx.resume(); });
    $("#hp").onclick = pause; $("#pr").onclick = resume; $("#ps").onclick = () => { r.stop(); done({ again: true }); }; $("#pq").onclick = () => { r.stop(); done(null); };
    r.on(document, "visibilitychange", () => { if (document.hidden) pause(); });

    // ---------- drawing ----------
    const AHEAD = NG.clamp(M * spb * 1.15, 1.9, 2.9), persp = z => 1 / (1 + 3.4 * Math.max(-0.14, z));
    const PX = (u, z) => W / 2 + (u - 0.5) * roadW() * persp(z), PY = z => { const vy = H * 0.13, p = persp(z); return vy + (hitY() - vy) * p; };
    const quad = (u1, u2, z1, z2) => { g.beginPath(); g.moveTo(PX(u1, z1), PY(z1)); g.lineTo(PX(u2, z1), PY(z1)); g.lineTo(PX(u2, z2), PY(z2)); g.lineTo(PX(u1, z2), PY(z2)); g.closePath(); };
    const hue = l => HUE[S.lanes[l].deg], keysHint = matchMedia("(pointer:fine)").matches; let est = null, lastP = 0;
    const clock = () => { const a = A.now() - A.offset - t0, p = performance.now() / 1000; if (est === null || paused || Math.abs(a - est) > 0.06) est = a; else { est += p - lastP; est += (a - est) * 0.08; } lastP = p; return est; };
    function frame() {
      raf = requestAnimationFrame(frame); const T = clock(), now = performance.now(), beat = T / spb + from, lv = sect(beat).level, x = mult(), still = calm(), pulse = still ? 0 : Math.max(0, 1 - (((beat % 1) + 1) % 1) * 2.2);
      // rules
      if (!paused) {
        if (o.auto) notes.forEach(n => { if (n.ms === undefined && T >= n.s) { land(n, 0); down[n.lane] = 1; if (!n.d) setTimeout(() => { down[n.lane] = 0; }, 90); } });
        while (next < notes.length && (notes[next].ms !== undefined || T - notes[next].s > NG.HWIN + 0.03)) { const n = notes[next++]; if (n.ms === undefined) { n.ms = null; judged++; broke(); score(); hud(); if (!full) B.set(B.part, 0.12); } }
        hold.forEach((n, i) => { if (n && T >= n.s + n.d) lift(i, T); });
        const s = sect(beat).name; if (s !== curSec && T > 0 && T < end) { curSec = s; $("#hs").textContent = s; hud(); shout(s, "sec"); }
        if (T < -0.05) { const k = Math.ceil(-T / spb - 0.05); if (k >= 1 && k <= M && k !== frame.k) { frame.k = k; shout(String(M - k + 1)); } }
        if ($("#cn")) { let i = -1; for (let k = 0; k < chords.length && chords[k].t <= beat + 0.02; k++) i = k; if (i !== curCh || !$("#cx").dataset.ok) { curCh = i; const c = chords[Math.max(0, i)], nx = chords.slice(Math.max(0, i) + 1).find(y => y.name !== c.name), nm = y => y ? NG.show(o.inst === "bass" ? y.bass || y.root : y.name) : "End"; $("#cn").textContent = nm(c); $("#cnp").innerHTML = picture(o.inst, c); $("#cx").textContent = nm(nx); $("#cxp").innerHTML = picture(o.inst, nx); $("#cx").dataset.ok = 1; } }
        $("#hb").style.width = NG.clamp(T / end * 100, 0, 100) + "%";
        if (!over && T > end + 0.9) { over = true; setTimeout(() => { if (r.dead) return; r.stop(); done({ notes, wrong, wrongs, best, S }); }, 300); }
      }
      // stage lights
      g.globalCompositeOperation = "source-over"; g.fillStyle = "#050716"; g.fillRect(0, 0, W, H); g.globalCompositeOperation = "lighter";
      const vy = PY(1), beams = 5; for (let i = 0; i < beams; i++) { const a = -0.9 + i * 0.45 + (still ? 0 : Math.sin(now / 1700 + i * 1.7) * 0.16 * lv), bx = W * (i + 0.5) / beams, len = H * 0.95, c = HUE[[6, 1, 3, 4, 5][(i + lv) % 5]], gr = g.createLinearGradient(bx, 0, bx + Math.sin(a) * len, len); const al = 0.05 + 0.035 * lv + 0.04 * (x - 1) + pulse * 0.05; gr.addColorStop(0, c + hex(al * 1.6)); gr.addColorStop(1, c + "00"); g.fillStyle = gr; g.beginPath(); g.moveTo(bx - 6, -10); g.lineTo(bx + 6, -10); g.lineTo(bx + Math.sin(a + 0.16) * len, len); g.lineTo(bx + Math.sin(a - 0.16) * len, len); g.fill(); }
      const hz = g.createRadialGradient(W / 2, vy, 0, W / 2, vy, W * 0.7); hz.addColorStop(0, (x > 2 ? "#ff86c8" : "#6b5cff") + hex(0.35 + pulse * 0.2)); hz.addColorStop(1, "#6b5cff00"); g.fillStyle = hz; g.fillRect(0, 0, W, H);
      // road
      g.globalCompositeOperation = "source-over"; const rd = g.createLinearGradient(0, vy, 0, hitY()); rd.addColorStop(0, "#0b0f2a00"); rd.addColorStop(0.25, "#0b0f2ae0"); rd.addColorStop(1, "#0d1233f4"); g.fillStyle = rd; quad(0, 1, 1.15, -0.14); g.fill();
      for (let l = 0; l < L; l++) { const a = down[l] ? 0.3 : 0.05, lg = g.createLinearGradient(0, vy, 0, hitY()); lg.addColorStop(0, hue(l) + "00"); lg.addColorStop(1, hue(l) + hex(a)); g.fillStyle = lg; quad(l / L, (l + 1) / L, 1, -0.14); g.fill(); }
      g.lineWidth = 1; g.strokeStyle = "#a6afd938"; for (let l = 0; l <= L; l++) { g.beginPath(); g.moveTo(PX(l / L, 1), PY(1)); g.lineTo(PX(l / L, -0.14), PY(-0.14)); g.stroke(); }
      for (let b = Math.ceil(beat - 0.3); sec(b) < T + AHEAD; b++) { const z = (sec(b) - T) / AHEAD, main = ((b - from) % M + M) % M === 0; if (z < -0.13 || b > to) continue; g.strokeStyle = `rgba(166,175,217,${(main ? 0.6 : 0.2) * (1 - z * 0.8)})`; g.lineWidth = main ? 2.5 : 1; g.beginPath(); g.moveTo(PX(0, z), PY(z)); g.lineTo(PX(1, z), PY(z)); g.stroke(); }
      // edge rails glow with the streak
      g.strokeStyle = ["#4fe3ff", "#4fe3ff", "#b9a2ff", "#ff86c8"][x - 1]; [0, 1].forEach(u => { [10, 3].forEach((w, i) => { g.globalAlpha = i ? 0.9 : 0.12 + x * 0.06 + pulse * 0.15; g.lineWidth = w; g.beginPath(); g.moveTo(PX(u, 1), PY(1)); g.lineTo(PX(u, -0.14), PY(-0.14)); g.stroke(); }); }); g.globalAlpha = 1;
      // pads
      const hy = hitY(), pw = roadW() / L, ph = Math.min(64, pw * 0.8);
      for (let l = 0; l < L; l++) {
        const cx = PX((l + 0.5) / L, 0), f = flash[l], c = f < 0 ? "#ff7b8a" : hue(l), on = down[l] || f > 0; flash[l] = Math.abs(f) < 0.05 ? 0 : f * 0.88;
        g.fillStyle = c + hex(on ? 0.55 : 0.12); rr(cx - pw * 0.44, hy - ph / 2, pw * 0.88, ph, 14); g.fill(); g.lineWidth = 2.5; g.strokeStyle = c; g.stroke(); if (f) { g.globalAlpha = Math.abs(f) * 0.5; g.lineWidth = 12; g.stroke(); g.globalAlpha = 1; }
        const t = easy || !S.lanes[l].num ? S.lanes[l].label : S.lanes[l].num; g.fillStyle = on ? "#fff" : c; text(t, cx, hy + (easy && S.lanes[l].num ? -5 : 0), Math.min(22, pw * 0.36), pw * 0.8, 700); if (easy && S.lanes[l].num) { g.fillStyle = "#a6afd9"; text(S.lanes[l].num, cx, hy + ph * 0.3, 12, pw * 0.8, 400, 1); } if (keysHint) { g.fillStyle = "#a6afd9"; text(KEYCODES[l].slice(3), cx, hy + ph / 2 + 16, 13, pw, 600, 1); }
      }
      // notes, far to near
      for (let i = notes.length - 1; i >= 0; i--) {
        const n = notes[i], z = (n.s - T) / AHEAD, ze = (n.s + n.d - T) / AHEAD, held = hold[n.lane] === n; if (z > 1 || (ze < -0.14 && z < -0.14)) continue; if (n.ms !== undefined && n.ms !== null && !held) continue;
        const a = (n.ms === null ? 0.25 : 1) * Math.min(1, (1 - z) * 5) * (easy ? 1 : NG.clamp((z - 0.22) * 5, 0, 1)); if (a <= 0 && !held) continue; const c = n.ms === null ? "#6b739c" : hue(n.lane), u = (n.lane + 0.5) / L; g.globalAlpha = held ? 1 : a;
        if (n.d && ze > -0.1) { const k = 0.2 / L; g.fillStyle = c + (held ? "cc" : "66"); quad(u - k, u + k, Math.min(1, ze), held ? 0 : Math.max(-0.14, z)); g.fill(); }
        if (!held && z > -0.14) { const s = persp(z), w = pw * (n.change || !n.chord ? 0.86 : 0.62) * s, h = (n.change ? 34 : 22) * s * Math.min(1.15, pw / 80 + 0.35), px = PX(u, z), py = PY(z); g.fillStyle = c + "40"; rr(px - w / 2 - 5 * s, py - h / 2 - 5 * s, w + 10 * s, h + 10 * s, 14 * s); g.fill(); const ng = g.createLinearGradient(0, py - h / 2, 0, py + h / 2); ng.addColorStop(0, "#fff"); ng.addColorStop(0.35, c); ng.addColorStop(1, c); g.fillStyle = ng; rr(px - w / 2, py - h / 2, w, h, 10 * s); g.fill(); if (n.label && easy) { g.fillStyle = "#050716"; text(n.label, px, py + 1, Math.min(22, pw * 0.34) * s, w * 0.92, 700); } }
        g.globalAlpha = 1;
      }
      // sparks and words
      g.globalCompositeOperation = "lighter"; for (let i = sparks.length - 1; i >= 0; i--) { const p = sparks[i]; p.life -= 0.035; if (p.life <= 0) { sparks.splice(i, 1); continue; } p.x += p.vx / 60; p.y += p.vy / 60; p.vy += 14; g.fillStyle = hue(p.lane) + hex(p.life); g.beginPath(); g.arc(PX((p.lane + 0.5) / L, 0) + p.x, hy + p.y, 2 + p.life * 3, 0, 7); g.fill(); }
      hold.forEach((n, l) => { if (n && !still && Math.random() < 0.6) sparks.push({ lane: l, x: (Math.random() - 0.5) * 20, y: 0, vx: (Math.random() - 0.5) * 120, vy: -160 * Math.random() - 60, life: 0.7 }); });
      g.globalCompositeOperation = "source-over"; for (let i = pops.length - 1; i >= 0; i--) { const p = pops[i], k = (now - p.t) / 600; if (k > 1) { pops.splice(i, 1); continue; } g.globalAlpha = 1 - k; g.fillStyle = p.c; text(p.w, PX((p.lane + 0.5) / L, 0), hy - ph / 2 - 16 - k * 26, 14, 90, 700); g.globalAlpha = 1; }
      if (now - bigT > 900) big.classList.remove("go");
    }
    const hex = a => Math.round(NG.clamp(a, 0, 1) * 255).toString(16).padStart(2, "0");
    function rr(x, y, w, h, q) { q = Math.min(q, w / 2, h / 2); g.beginPath(); g.moveTo(x + q, y); g.arcTo(x + w, y, x + w, y + h, q); g.arcTo(x + w, y + h, x, y + h, q); g.arcTo(x, y + h, x, y, q); g.arcTo(x, y, x + w, y, q); g.closePath(); }
    function text(t, x, y, px, max, wt, body) { g.font = `${wt} ${px}px ${body ? "Figtree" : "Unbounded"}, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(t, x, y, max); }
    if (full) B.set(B.lift, 0.5, 0.4); score(); frame(); return r.stop;
  }

  // ---------- results ----------
  const starRow = n => `<p class="stars" aria-label="${n} of 5 stars">${[1, 2, 3, 4, 5].map(i => `<svg viewBox="0 0 24 24" class="${i <= n ? "on" : ""}" aria-hidden="true"><path d="M12 2l3 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.8 5.7 21.4l1.5-7.1L1.800 9.400 9 8.600z"/></svg>`).join("")}</p>`;
  const bars = (a, unit) => `<div class="stack tight2">${a.map(x => `<div class="tight"><div class="row between"><span>${esc(x.k)}${unit ? ` <span class="small muted">${x.n} ${x.n === 1 ? "time" : "times"}</span>` : ""}</span><b>${x.pts}</b></div><div class="bar"><i style="width:${x.pts}%"></i></div></div>`).join("")}</div>`;

  // ---------- the Highway screen ----------
  const SK = "ng-highway", diffOf = (s, o) => NG.heroDiff(s.n, o.inst, o.level);
  NG.highwayView = () => {
    const st = () => NG.store.state, lead = st().role === "leader", songs = NG.allSongs(st().settings), mine = st().me && { Guitar: "guitar", Keys: "keys", Bass: "bass", Drums: "drums" }[st().me.instrument];
    const sel = { mode: 1, inst: mine || "guitar", level: 0, speed: 1, n: songs[0].n, key: null, ...NG.local.get(SK, {}) }; if (!songs.some(s => s.n === sel.n)) sel.n = songs[0].n;
    const bestOf = d => (NG.mine().best.find(b => b.game === "highway" && b.diff === d) || {}).best;
    return { html: `<section class="stack intro"><h1>Highway</h1><p>Chords come down the road in time with the song. Hit the right one as it reaches the line.</p></section><section id="stage"></section>`, mount(root) {
      const stage = root.querySelector("#stage"); let stop = null, gone = false; const song = () => songs.find(s => s.n === sel.n), save = () => NG.local.put(SK, sel);
      const seg = (nm, items, cur) => `<div class="segs" role="radiogroup" aria-label="${nm}">${items.map(([v, t, sub]) => `<button type="button" role="radio" aria-checked="${String(v) === String(cur)}" data-k="${nm}" data-v="${v}"><b>${t}</b>${sub ? `<span>${sub}</span>` : ""}</button>`).join("")}</div>`;
      function menu() {
        root.classList.remove("playing", "scored"); const s = song(), key = sel.key || s.key, c = NG.compileSong(s, sel.inst, key), hard = ["", "Easy", "Medium", "Hard"], top = x => { const b = NG.HI.flatMap(i => [0, 1].map(l => bestOf(NG.heroDiff(x.n, i, l)))).filter(v => v != null); return b.length ? Math.max(...b) : null; };
        stage.innerHTML = `<section class="stack"><h2>Pick a song</h2><div class="songs">${songs.map(x => `<button type="button" data-song="${x.n}" aria-pressed="${x.n === sel.n}"><b>${esc(x.title)}</b><span class="small muted">${esc(x.by || "Added by your leaders")}</span><span class="small">${x.hard ? hard[x.hard] + ", " : ""}${x.bpm} BPM, ${x.meter}/4${top(x) != null ? `, <strong>best ${top(x)}</strong>` : ""}</span></button>`).join("")}</div>${lead ? `<p><a class="btn ghost" href="#songs">Add your own songs</a></p>` : ""}</section>
          <section class="stack"><h2>Pick a mode</h2>${seg("mode", [[1, "Full song", "Plays to the end no matter what, then shows the parts you missed"], [0, "Streak game", "Your part cuts out when you miss. Build a streak to make the band bigger"]], sel.mode)}</section>
          <section class="stack"><h2>Pick your part</h2>${seg("inst", [["guitar", "Guitar", "Strum the chords"], ["keys", "Keys", "Press and hold"], ["bass", "Bass", "Play the roots"], ["drums", "Drums", "Hold it all together"]], sel.inst)}${seg("level", [[0, "Level 1", "Names and shapes showing"], [1, "Level 2", "From memory: numbers only, and the notes fade out"]], sel.level)}</section>
          <section class="two"><div class="stack"><h2>Speed and key</h2>${seg("speed", [[1, "Full speed"], [0.7, "Slow"]], sel.speed)}<div><label for="hk">Key</label><select id="hk">${["C", "D", "Eb", "E", "F", "G", "Ab", "A", "Bb", "B"].concat(["C", "D", "Eb", "E", "F", "G", "Ab", "A", "Bb", "B"].includes(s.key) ? [] : [s.key]).map(k => `<option value="${k}" ${k === key ? "selected" : ""}>${NG.show(k)}${k === s.key ? " (song key)" : ""}</option>`).join("")}</select></div></div>
          <div class="stack"><h2>The chords</h2><div class="chartlist">${c.sections.map(x => `<div><b>${esc(x.name)}</b><span>${c.chords.filter(y => y.t >= x.t - 0.5 && y.t < x.end - 0.5).map(y => NG.show(y.name)).filter((y, i, a) => y !== a[i - 1]).join("  ")}</span></div>`).join("")}</div></div></section>
          <div class="row"><button type="button" class="btn lg" id="go">Play</button><button type="button" class="btn ghost" id="watch">Watch it played</button></div>
          <section class="stack"><h2>How to play</h2><ol class="how"><li>Each lane is a chord. Tap the pad at the bottom when the note reaches it, or use the keys A, S, D and so on.</li><li>${{ guitar: "Big notes are chord changes. Small ones are the strums in between, so stay in the same lane.", keys: "Notes with a tail are held. Keep your finger down until the tail runs out.", bass: "You're playing the lowest note of each chord. Lock in with the kick drum.", drums: "Notes side by side are played together. Use two fingers or two hands." }[sel.inst]}</li><li>${sel.mode ? "If you get lost, keep going. The song never stops, and you'll see every part you missed at the end." : "Miss a note and your part drops out of the band. Land 10 in a row and the band gets bigger."}</li></ol><p class="small muted">Headphones add a delay. <a href="#calibrate">Set up tapping</a> once on each device. Slow speed is for practice and isn't saved.</p></section>`;
        stage.querySelectorAll("[data-song]").forEach(b => b.onclick = () => { sel.n = +b.dataset.song; sel.key = null; save(); redraw(); }); stage.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { const k = b.dataset.k; sel[k] = k === "inst" ? b.dataset.v : +b.dataset.v; save(); redraw(`[data-k="${k}"][data-v="${b.dataset.v}"]`); });
        stage.querySelector("#hk").onchange = e => { sel.key = e.target.value; save(); redraw("#hk"); }; stage.querySelector("#go").onclick = () => start({}); stage.querySelector("#watch").onclick = () => start({ auto: true });
      }
      const redraw = f => { const y = scrollY; menu(); scrollTo(0, y); const e = f ? stage.querySelector(f) : stage.querySelector(`[data-song="${sel.n}"]`); if (e) e.focus({ preventScroll: true }); };
      async function start(x) {
        if (stop) stop(); stop = null; try { await A.ready(); } catch (e) {} if (gone) return; const s = song(), o = { song: s, inst: sel.inst, level: sel.level, speed: sel.speed, full: !!sel.mode, key: sel.key || s.key, ...x };
        NG.playing = true; root.classList.remove("scored"); root.classList.add("playing"); stop = play(stage, o, res => { NG.playing = false; stop = null; if (gone) return; if (res && res.again) return start(x); if (!res || o.auto) return menu(); finish(o, res); });
      }
      function finish(o, res) {
        root.classList.remove("playing"); root.classList.add("scored"); scrollTo(0, 0);
        const names = res.S.lanes.map(l => l.label), R = NG.highwayReport(res.notes.map(n => ({ ms: n.ms ?? null, pts: n.pts, from: n.from, to: n.to, section: n.sec, lane: n.lane })), res.wrong, { drums: o.inst === "drums", lanes: names, level2: o.level === 1 });
        const all = NG.barReport(res.S, res.notes.map(n => ({ ...n, ms: n.ms ?? null })), res.wrongs, o.inst), weak = all.filter(b => b.pts < 80 && b.say.length).sort((a, b) => a.pts - b.pts).slice(0, 6).sort((a, b) => a.t - b.t);
        const drill = b => ({ section: { name: `${b.section}, bar ${b.bar}`, t: Math.max(0, b.t - res.S.meter), end: b.end, level: b.level }, speed: 0.7 }), secs = [...new Set(all.map(b => b.section))];
        const d = diffOf(o.song, o), keep = o.speed === 1 && !o.section && !lead, before = keep ? bestOf(d) : null, pb = before != null && R.score > before, ws = !o.section && res.S.sections.length > 1 && R.worst.pts < 90 ? res.S.sections.find(s => s.name === R.worst.k) : null, tile = (n, t, c) => `<div class="tile ${c}"><b>${n}</b><span>${t}</span></div>`;
        stage.innerHTML = `<div class="result ${pb ? "pb" : ""}" role="status">${NG.ring(R.score)}<div class="stack">${starRow(R.stars)}<p class="gbig">${!keep ? o.section ? `${esc(o.section.name)} practiced` : lead ? "Nice playing" : "Good practice run" : before == null ? "First score on this one" : pb ? `New best. You beat ${before} by ${R.score - before}` : R.score === before ? "You matched your best" : `${before - R.score + 1} more to beat your best of ${before}`}</p><p>${esc(o.song.title)}, ${INAME[o.inst].toLowerCase()}, ${LV[o.level]}. Longest streak: ${res.best}.</p></div></div>
          <div class="hard stack"><h3>Work on this next</h3><p>${esc(R.tip)}</p></div><div class="row"><button type="button" class="btn" id="again">Play again</button>${ws ? `<button type="button" class="btn ghost" id="fix">Practice ${esc(ws.name)} slowly</button>` : ""}<button type="button" class="btn ghost" id="menu">Songs and parts</button></div>
          <section class="stack"><h2>Parts to fix</h2>${weak.length ? `<div class="list">${weak.map(b => `<div class="item"><span class="grow"><b>${esc(b.section)}, bar ${b.bar}</b> <span class="muted">${esc(b.chords.join(", "))}</span><span class="fixes">${esc(b.say.join(" "))}</span></span><button type="button" class="btn sm ghost" data-bar="${all.indexOf(b)}" aria-label="Practice ${esc(b.section)}, bar ${b.bar}">Practice</button></div>`).join("")}</div>` : `<p>${R.missed ? "Only a few small slips. No bar needs its own practice." : "You didn't miss a single note."}</p>`}</section>
          <section class="stack"><h2>The whole song, bar by bar</h2>${secs.map(n => `<div class="stack tight2"><h3>${esc(n)}</h3><div class="barmap">${all.map((b, i) => b.section !== n ? "" : `<button type="button" data-bar="${i}" class="${b.pts >= 80 ? "ok" : b.pts >= 50 ? "mid" : "low"}" aria-label="Bar ${b.bar}, ${esc(b.chords.join(", "))}, ${b.pts} out of 100. Practice it"><span>${esc(b.chords.join(" "))}</span><b>${b.pts}</b></button>`).join("")}</div></div>`).join("")}<p class="small muted">Each box is one bar, scored out of 100. Tap one to practice it slowly, starting a bar earlier.</p></section>
          <section class="stack"><h2>Your notes</h2><div class="tiles">${tile(R.perfect, "Perfect", "ok")}${tile(R.great, "Great", "near")}${tile(R.good, "Good", "late")}${tile(R.missed, "Missed", "miss")}${tile(R.wrong, "Wrong press", "miss")}</div>${R.hits ? NG.timingMeter(R.errs) : ""}</section>
          <section class="two"><div class="stack"><h2>Section by section</h2>${bars(R.sections)}</div>${R.pieces.length ? `<div class="stack"><h2>Drum by drum</h2>${bars(R.pieces, 1)}</div>` : R.changes.length ? `<div class="stack"><h2>Your hardest changes</h2>${bars(R.changes.slice(0, 5), 1)}</div>` : ""}</section>
          <p class="small muted">Perfect is within 35 ms and earns 100. Great is within 70 ms and earns 85. Good earns 60. ${o.inst === "keys" ? "On held notes, 30% of the points come from holding to the end. " : ""}Each wrong press costs a quarter of a note.${keep ? "" : lead ? " Leader scores aren't saved." : " Slow and section practice isn't saved."}</p>`;
        stage.querySelectorAll("[data-bar]").forEach(b => b.onclick = () => start(drill(all[+b.dataset.bar]))); stage.querySelector("#again").onclick = () => start(o.section ? { section: o.section, speed: o.speed } : {}); if (ws) stage.querySelector("#fix").onclick = () => start({ section: ws, speed: 0.7 }); stage.querySelector("#menu").onclick = menu; stage.querySelector("#again").focus({ preventScroll: true });
        if (keep) NG.saveScore("highway", d, { score: R.score, detail: `${o.song.title}, ${INAME[o.inst].toLowerCase()}. ${R.hits} of ${R.total} notes, streak ${res.best}` });
      }
      menu(); return () => { gone = true; NG.playing = false; root.classList.remove("playing"); if (stop) stop(); };
    } };
  };

  NG.GAMES.highway = { name: "Highway", cat: "Songs", d: "Play real songs. Chords come down the road, and you hit them in time.", diffs: [], view: NG.highwayView,
    list: () => NG.allSongs(NG.store.state && NG.store.state.settings).flatMap(s => NG.HI.flatMap(i => [0, 1].map(l => [NG.heroDiff(s.n, i, l), `${s.title}, ${i}, ${LV[l]}`]))) };

  // ---------- leaders add songs ----------
  const EXAMPLE = "[Verse]\nG | D/F# | Em7 | C\n[Chorus]\nC | G | D | ^Em x2\n[Ending]\nG";
  NG.views.songs = () => {
    const D = NG.store.state, own = D.settings.songs || [], ed = own.find(s => s.n === NG.editSong), v = ed || { title: "", key: "G", bpm: 76, meter: 4, chart: "" }, keys = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
    return { html: `<section class="stack"><h1>Your songs</h1><p>Type in the chords your team uses and the song becomes playable on guitar, keys, bass and drums, in any key.</p></section>
      <section class="two"><form class="panel" data-form="song"><input type="hidden" name="n" value="${ed ? ed.n : ""}"><div><label for="st">Song title</label><input id="st" name="title" required maxlength="60" autocomplete="off" value="${esc(v.title)}"></div><div class="two"><div><label for="sk">Key</label><select id="sk" name="key">${keys.map(k => `<option value="${k}" ${k === v.key ? "selected" : ""}>${NG.show(k)}</option>`).join("")}</select></div><div><label for="sb">BPM</label><input id="sb" name="bpm" type="number" min="40" max="180" required value="${v.bpm}"></div><div><label for="sm">Beats in a bar</label><select id="sm" name="meter"><option value="4" ${v.meter === 4 ? "selected" : ""}>4 (4/4)</option><option value="3" ${v.meter === 3 ? "selected" : ""}>3 (3/4 or 6/8)</option></select></div></div>
        <div><label for="sc">Chords</label><textarea id="sc" name="chart" rows="12" required maxlength="4000" spellcheck="false" placeholder="${esc(EXAMPLE)}">${esc(v.chart)}</textarea></div><div id="sp" class="small" role="status"></div><div class="row"><button class="btn">${ed ? "Save changes" : "Add song"}</button>${ed ? `<button type="button" class="btn ghost" data-act="editSong">Cancel</button>` : ""}</div></form>
      <div class="stack"><h2>How to write the chords</h2><ul><li>Put the section name in brackets: <code>[Chorus]</code></li><li>Separate bars with a line: <code>G | D | Em | C</code></li><li>Two chords in a bar share it evenly: <code>G D</code></li><li>For exact beats, write every beat and use dots to hold: <code>G . . D</code></li><li>For a push, half a beat early: <code>^Em</code></li><li>Repeat a bar with <code>%</code>, or a whole line with <code>x2</code> at the end</li></ul><p class="small muted">Sections named chorus, bridge, refrain or tag get a fuller band. Add soft, hits or build to a section name to bring it down, like [Chorus soft]. Enter only chords, not lyrics.</p></div></section>
      <section class="stack"><h2>Added songs</h2>${own.length ? `<div class="list">${own.map(s => `<div class="item"><span class="grow"><b>${esc(s.title)}</b><span class="small muted">${NG.show(s.key)}, ${s.bpm} BPM, ${s.meter}/4</span></span><button class="btn sm ghost" data-act="editSong" data-id="${s.n}">Edit</button><button class="btn sm danger" data-act="delSong" data-id="${s.n}">Delete</button></div>`).join("")}</div>` : `<p class="muted">None yet. The built-in songs are always there.</p>`}</section>`,
      mount(root) { const c = root.querySelector("#sc"), m = root.querySelector("#sm"), p = root.querySelector("#sp"), chk = () => { if (!c.value.trim()) { p.innerHTML = `<span class="muted">We'll check the chart as you type.</span>`; return; } const r = NG.parseChart(c.value, +m.value); p.innerHTML = r.errors.length ? `<span class="k-miss">${esc(r.errors[0])}</span>` : `<span class="k-ok">Looks good.</span> ${r.sections.map(s => `${esc(s.name)}: ${s.bars.length} ${s.bars.length === 1 ? "bar" : "bars"}`).join(", ")}`; }; c.oninput = m.onchange = chk; chk(); } };
  };
})();
