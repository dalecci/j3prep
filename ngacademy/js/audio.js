// All sound comes from here. The piano is a recording (see piano/CREDITS.txt); everything else is generated.
var NG = globalThis.NG || (globalThis.NG = {});
(function () {
  let ctx = null, noise = null;
  const hz = m => 440 * 2 ** ((m - 69) / 12);
  // ---------- the piano: a real grand, recorded every three notes. The notes in between are shifted by one. ----------
  const FILES = { C2: 36, Ds2: 39, Fs2: 42, A2: 45, C3: 48, Ds3: 51, Fs3: 54, A3: 57, C4: 60, Ds4: 63, Fs4: 66, A4: 69, C5: 72, Ds5: 75, Fs5: 78, A5: 81, C6: 84 }, RATE = 44100;
  let keys = null, loading = null, room = null, waited = false;
  // Cut the gap before the hammer lands, so a note sounds exactly when it's asked to. Keep only what's needed, and even out the loudness.
  function trim(dec, raw, midi) {
    const a = raw.getChannelData(0); let pk = 0, i = 0, e = 0; for (const x of a) pk = Math.max(pk, Math.abs(x)); while (Math.abs(a[i]) < pk * 0.5) i++;
    const from = Math.max(0, i - Math.round(RATE * 0.005)), len = Math.min(raw.length - from, Math.round(RATE * (midi < 60 ? 7 : 5))), b = dec.createBuffer(2, len, RATE), half = RATE / 2;
    for (let c = 0; c < 2; c++) { const s = raw.getChannelData(Math.min(c, raw.numberOfChannels - 1)), d = b.getChannelData(c); for (let k = 0; k < len; k++) d[k] = s[from + k] * Math.min(1, k / 60, (len - k) / RATE); }
    for (let k = 0; k < half; k++) e += a[from + k] ** 2;
    return { midi, b, level: (0.1 / Math.sqrt(e / half)) ** 0.8 * 4.6 };
  }
  // Safe to call often. If it fails (offline), the next call tries again.
  function loadPiano() {
    if (keys) return Promise.resolve(true);
    return loading || (loading = (async () => {
      const dec = new (globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext)(2, 1, RATE);
      const got = await Promise.all(Object.entries(FILES).map(async ([n, m]) => { const r = await fetch(`piano/${n}.mp3`); if (!r.ok) throw new Error("piano " + r.status); return [m, await r.arrayBuffer()]; })), all = [];
      for (const [m, data] of got) all.push(trim(dec, await new Promise((ok, no) => { const p = dec.decodeAudioData(data, ok, no); if (p && p.catch) p.catch(no); }), m));
      keys = all; return true;
    })().catch(e => { console.warn("Using the simple piano sound.", e); loading = null; return false; }));
  }
  // A little room around the piano, shared by every screen.
  function roomFor(out) {
    if (out.room) return out.room;
    if (!room) { const n = Math.round(ctx.sampleRate * 1.4), b = ctx.createBuffer(2, n, ctx.sampleRate), w = ctx.createGain(); for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { y += 0.35 * ((Math.random() * 2 - 1) - y); d[i] = y * (1 - i / n) ** 3; } } room = ctx.createConvolver(); room.buffer = b; w.gain.value = 0.5; room.connect(w); w.connect(ctx.destination); }
    out.room = ctx.createGain(); out.room.gain.value = 0.3 * out.gain.value; out.room.connect(room); return out.room;
  }

  const A = {
    loadPiano, get hasPiano() { return !!keys; },
    // One piano note. Returns false if the recordings aren't loaded, so the caller can use something else.
    piano(out, midi, t, dur, vol) {
      if (!keys) return false;
      const k = keys.reduce((a, b) => Math.abs(b.midi - midi) < Math.abs(a.midi - midi) ? b : a), s = ctx.createBufferSource(), g = ctx.createGain(), x = Math.max(t, ctx.currentTime), end = x + dur;
      s.buffer = k.b; s.playbackRate.value = 2 ** ((midi - k.midi) / 12); g.gain.setValueAtTime(vol * k.level, x); g.gain.setTargetAtTime(0.0001, end, 0.09); // the damper comes down
      s.connect(g); g.connect(out); if (out.kill) g.connect(roomFor(out)); s.start(x); s.stop(end + 0.7); return true;
    },
    async ready() { // call from a tap: browsers only allow sound after one
      if (!ctx) ctx = new (globalThis.AudioContext || globalThis.webkitAudioContext)({ latencyHint: "interactive" });
      if (ctx.state !== "running") await ctx.resume();
      if (!keys && waited) loadPiano(); else if (!keys) await Promise.race([loadPiano(), new Promise(r => setTimeout(r, 2500))]); // a slow connection gets the simple sound instead of a long wait
      waited = true;
      return ctx;
    },
    get ctx() { return ctx; }, now: () => ctx.currentTime, hz,
    // The audio-clock time of a tap, corrected for this device's measured delay.
    tapTime(e) { const age = e && e.timeStamp ? Math.max(0, performance.now() - e.timeStamp) / 1000 : 0; return ctx.currentTime - Math.min(age, 0.2) - A.offset; },
    get offset() { return NG.local.get("ng-tap-offset", 0.04); }, set offset(s) { NG.local.put("ng-tap-offset", s); },
    bus(vol = 1) { const g = ctx.createGain(); g.gain.value = vol; g.connect(ctx.destination); g.kill = () => { try { g.gain.value = 0; g.disconnect(); if (g.room) { g.room.gain.value = 0; g.room.disconnect(); } } catch (e) {} }; return g; },
    tone(out, midi, t, dur, vol = 0.2, type) {
      if (!type && A.piano(out, midi, t, dur, vol)) return; type = type || "triangle";
      const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(), h = ctx.createGain();
      o.type = type; o.frequency.value = hz(midi); o2.type = "sine"; o2.frequency.value = hz(midi) * 2; h.gain.value = 0.25;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.012); g.gain.exponentialRampToValueAtTime(vol * 0.45, t + Math.min(0.35, dur * 0.6)); g.gain.setValueAtTime(vol * 0.45, t + dur * 0.85); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); o2.connect(h); h.connect(g); g.connect(out); o.start(t); o2.start(t); o.stop(t + dur + 0.03); o2.stop(t + dur + 0.03);
    },
    chord(out, midis, t, dur, vol = 0.11) { midis.forEach(m => A.tone(out, m, t, dur, vol)); },
    click(out, t, accent) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = accent ? 1760 : 1175; g.gain.setValueAtTime(accent ? 0.4 : 0.25, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.06); },
    wood(out, t, vol = 0.45) { const o = ctx.createOscillator(), g = ctx.createGain(); o.type = "square"; o.frequency.setValueAtTime(620, t); o.frequency.exponentialRampToValueAtTime(380, t + 0.04); g.gain.setValueAtTime(vol * 0.5, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.1); },
    noiseBuf() { if (!noise) { noise = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate); const d = noise.getChannelData(0); let b = 0; for (let i = 0; i < d.length; i++) { b = 0.97 * b + 0.12 * (Math.random() * 2 - 1); d[i] = b + 0.08 * (Math.random() * 2 - 1); } } return noise; },
    kick(out, t) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.12); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.24); },
    hiss(out, t, dur, freq, vol) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = A.noiseBuf(); f.type = "highpass"; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(f); f.connect(g); g.connect(out); s.start(t, Math.random() * 2); s.stop(t + dur + 0.02); },
    // Bass note plus a close voicing near middle C, so chords don't jump around.
    voice(root, q) { const pcs = NG.chordNotes(root, q).map(NG.pc); return [36 + pcs[0] + (pcs[0] < 4 ? 12 : 0), ...pcs.map(p => 55 + ((p - 55 % 12) + 12) % 12)]; },
    // A looping groove. bar(i) returns the midi notes for bar i.
    loop(out, bpm, bar, opts = {}) {
      const b = 60 / bpm; let i = 0, t = ctx.currentTime + 0.1, dead = false;
      const start = t, tick = () => { if (dead) return; while (t < ctx.currentTime + 1) { A.chord(out, bar(i), t, b * 3.9, 0.08); if (opts.drums) for (let k = 0; k < 8; k++) { const x = t + k * b / 2; A.hiss(out, x, 0.04, 7000, 0.12); if (k % 8 === 0 || k === 5) A.kick(out, x); if (k === 2 || k === 6) A.hiss(out, x, 0.13, 1500, 0.35); } i++; t += b * 4; } setTimeout(tick, 200); };
      tick(); return { start, stop() { dead = true; } };
    },
    // Microphone as a pitch reader. Audio is analyzed on the device and never recorded or sent.
    async mic() {
      const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
      const src = ctx.createMediaStreamSource(s), an = ctx.createAnalyser(); an.fftSize = 2048; src.connect(an); const buf = new Float32Array(2048);
      return { pitch() { an.getFloatTimeDomainData(buf); return NG.detectPitch(buf, ctx.sampleRate); }, stop() { src.disconnect(); s.getTracks().forEach(t => t.stop()); } };
    },
  };
  NG.A = A;
  // Fetch the piano quietly once the page is up, so it's there before the first tap.
  if (globalThis.document && globalThis.fetch) { const go = () => setTimeout(loadPiano, 600); document.readyState === "complete" ? go() : addEventListener("load", go); }
})();
