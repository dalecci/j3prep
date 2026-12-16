// Data layer. With config.js filled in it talks to Supabase; empty, it runs as a demo saved in this browser only.
var NG = globalThis.NG || (globalThis.NG = {});
(function () {
  const cfg = globalThis.NG_CONFIG || {}, LIVE = !!(cfg.url && cfg.key);
  const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
  const put = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const uid = () => crypto.randomUUID();

  // ---------- live ----------
  async function rpc(fn, args) {
    const r = await fetch(`${cfg.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: cfg.key, Authorization: "Bearer " + cfg.key, "Content-Type": "application/json" }, body: JSON.stringify(args) });
    if (!r.ok) { const e = new Error("Server said " + r.status); e.status = r.status; throw e; }
    return r.json();
  }

  // ---------- demo: the same actions as supabase/schema.sql, in memory ----------
  const DK = "ng-demo-v2"; let db = null;
  function seed() {
    const now = Date.now(), D = 864e5, names = [["Ava (sample)", "Vocals", 4], ["Ben (sample)", "Drums", 3], ["Cora (sample)", "Keys", 3], ["Dan (sample)", "Guitar", 2], ["Eli (sample)", "Bass", 1]];
    const d = { settings: { teamLevel: 3 }, students: [], attempts: [], time: [], progress: [], videos: [], assignments: [], messages: [] };
    let r = 7; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
    names.forEach(([name, instrument, cur], i) => {
      const id = "demo-" + (i + 1); d.students.push({ id, name, instrument, code: "DEMO-000" + (i + 1), active: true, created_at: new Date(now - 60 * D).toISOString() });
      for (let n = 1; n <= cur; n++) {
        const past = n < cur;
        for (let l = 1; l <= (past ? 3 : 1 + i % 2); l++) d.progress.push({ student_id: id, key: `lesson:${n}.${l}`, value: true });
        if (past) d.progress.push({ student_id: id, key: "sign:" + n, value: n === 1 && i === 0 ? "mastery" : "pass" });
        for (let k = 0; k < (past ? 13 : 5 - i); k++) d.time.push({ student_id: id, level: n, day: NG.dayOf(now - ((cur - n) * 18 + k + (i === 4 ? 9 : 0)) * D), area: ["practice", "lessons", "videos"][k % 3], seconds: 620 + Math.floor(rnd() * 700) });
        if (past) d.attempts.push({ id: uid(), student_id: id, game: "quiz", diff: n, score: 80 + 10 * Math.floor(rnd() * 3), created_at: new Date(now - (cur - n) * 18 * D).toISOString() });
        NG.LEVELS[n - 1].games.filter(g => g !== "jam").forEach(g => { for (let k = 0; k < 4; k++) d.attempts.push({ id: uid(), student_id: id, game: g, diff: 0, score: Math.min(96, 38 + k * 9 + Math.floor(rnd() * 16)), created_at: new Date(now - ((cur - n) * 18 + 8 - k * 2 + (i === 4 ? 9 : 0)) * D).toISOString() }); });
      }
    });
    d.assignments.push({ id: uid(), kind: "game", ref: "silent", title: "Silent Bar: score 70 or more", target: 70, due: null, scope: "all", scope_value: null, created_at: new Date(now - D).toISOString() });
    d.messages.push({ id: uid(), from_student: null, scope: "all", scope_value: null, body: "This is a sample message. Real ones from your leaders will show up here.", created_at: new Date(now - D).toISOString() });
    return d;
  }
  const load = () => db || (db = get(DK, null) || seed()), persist = () => put(DK, db);
  const demo = {
    login(code) {
      const c = String(code).toUpperCase().replace(/[^A-Z0-9]/g, "");
      if (c === "LEADER" || (load().leaders || []).some(x => x.code.replace(/-/g, "") === c)) return { token: "leader", role: "leader" };
      const s = load().students.find(x => x.code.replace(/-/g, "") === c && x.active);
      return s ? { token: s.id, role: "student" } : { error: "code" };
    },
    state(tok) {
      const d = load(), lead = tok === "leader", me = d.students.find(s => s.id === tok && s.active); if (!lead && !me) return { error: "session" };
      const own = x => lead || x.student_id === tok, g = {};
      d.attempts.filter(own).forEach(a => { const k = a.student_id + a.game + a.diff, b = g[k] || (g[k] = { student_id: a.student_id, game: a.game, diff: a.diff, best: 0, plays: 0, last_at: "" }); b.best = Math.max(b.best, a.score); b.plays++; if (a.created_at > b.last_at) b.last_at = a.created_at; });
      return structuredClone({ role: lead ? "leader" : "student", leaders: lead ? d.leaders || [] : null, settings: d.settings, me: lead ? null : me, students: lead ? d.students : [me], best: Object.values(g),
        attempts: d.attempts.filter(own).sort((a, b) => b.created_at < a.created_at ? -1 : 1), time: d.time.filter(own), progress: d.progress.filter(own), videos: d.videos,
        assignments: d.assignments.filter(a => lead || NG.reaches(a, me)), messages: d.messages.filter(m => lead || m.from_student === tok || (!m.from_student && NG.reaches(m, me))) });
    },
    do(tok, action, p) {
      const d = load(), at = new Date().toISOString(), code = () => "DEMO-" + Math.random().toString(36).slice(2, 6).toUpperCase();
      const upsert = (sid, key, value) => { const o = d.progress.find(x => x.student_id === sid && x.key === key); if (o) o.value = value; else d.progress.push({ student_id: sid, key, value }); };
      if (tok !== "leader") {
        if (action === "attempt") d.attempts.push({ id: uid(), student_id: tok, created_at: at, ...p });
        else if (action === "time") { const o = d.time.find(t => t.student_id === tok && t.day === p.day && t.level === p.level && t.area === p.area); if (o) o.seconds += p.seconds; else d.time.push({ student_id: tok, ...p }); }
        else if (action === "progress") upsert(tok, p.key, p.value ?? true);
        else if (action === "message") d.messages.push({ id: uid(), from_student: tok, scope: "leaders", body: p.body, created_at: at });
        else return { error: "action" };
      } else if (action === "leader_save") (d.leaders ||= []).push({ id: uid(), name: p.name, code: code(), created_at: at });
      else if (action === "leader_code") d.leaders.find(s => s.id === p.id).code = code();
      else if (action === "leader_delete") d.leaders = d.leaders.filter(s => s.id !== p.id);
      else if (action === "student_save") { if (p.id) Object.assign(d.students.find(s => s.id === p.id), p); else d.students.push({ id: uid(), active: true, code: code(), created_at: at, name: p.name, instrument: p.instrument }); }
      else if (action === "student_code") d.students.find(s => s.id === p.id).code = code();
      else if (action === "student_delete") { d.students = d.students.filter(s => s.id !== p.id); ["attempts", "time", "progress"].forEach(k => { d[k] = d[k].filter(x => x.student_id !== p.id); }); d.messages = d.messages.filter(m => m.from_student !== p.id); }
      else if (action === "mark") { if (p.value == null) d.progress = d.progress.filter(x => !(x.student_id === p.student_id && x.key === p.key)); else upsert(p.student_id, p.key, p.value); }
      else if (action === "video_save") { if (p.id) Object.assign(d.videos.find(v => v.id === p.id), p); else d.videos.push({ ...p, id: uid(), created_at: at }); }
      else if (action === "video_delete") { d.videos = d.videos.filter(v => v.id !== p.id); d.assignments = d.assignments.filter(a => a.ref !== p.id); }
      else if (action === "assign") d.assignments.unshift({ ...p, id: uid(), created_at: at });
      else if (action === "assign_delete") d.assignments = d.assignments.filter(a => a.id !== p.id);
      else if (action === "message") d.messages.push({ ...p, id: uid(), from_student: null, created_at: at });
      else if (action === "settings") Object.assign(d.settings, p.vals);
      else return { error: "action" };
      persist(); return { ok: true };
    },
  };

  // ---------- shared front door ----------
  const SK = LIVE ? "ng-session" : "ng-demo-session", QK = "ng-unsent";
  const store = {
    live: LIVE, state: null, token: get(SK, null), unsent: get(QK, []).length, onchange: () => {},
    async login(code) { const r = LIVE ? await rpc("ng_login", { p_code: code }) : demo.login(code); if (r.error) return false; this.token = r.token; put(SK, r.token); return true; },
    logout() { this.token = this.state = null; try { localStorage.removeItem(SK); } catch (e) {} },
    async refresh() {
      const s = LIVE ? await rpc("ng_state", { p_token: this.token }) : demo.state(this.token);
      if (s.error) { this.logout(); return null; }
      return (this.state = s);
    },
    async send(action, p) { const r = LIVE ? await rpc("ng_do", { p_token: this.token, p_action: action, p }) : demo.do(this.token, action, p); if (r.error) throw Object.assign(new Error(r.error), { refused: true }); return r; },
    // For scores and time: if the network drops, keep the row on this device and retry, and say so on screen.
    async record(action, p) {
      const q = get(QK, []); q.push({ tok: this.token, action, p }); put(QK, q); await this.flush();
    },
    async flush() {
      if (this.flushing) return; this.flushing = true;
      try {
        for (;;) {
          const q = get(QK, []), i = q.findIndex(x => x.tok === this.token); if (i < 0) break;
          try { await this.send(q[i].action, q[i].p); } catch (e) { if (!e.refused && !(e.status >= 400 && e.status < 500)) break; console.error("Dropped a refused save", q[i], e); }
          const now = get(QK, []); now.splice(i, 1); put(QK, now);
        }
      } finally { this.flushing = false; this.unsent = get(QK, []).filter(x => x.tok === this.token).length; this.onchange(); }
    },
    resetDemo() { if (!LIVE) { db = seed(); persist(); } },
  };
  NG.store = store; NG.local = { get, put };
})();
