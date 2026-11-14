/* nightowl console — vanilla, fetch + 3s live refresh */
const $ = (s, el = document) => el.querySelector(s);
const api = (p, opts) => fetch("/api/v0" + p, opts).then(r => r.json());
const post = (p, body) => api(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });

const state = { view: "queue", groups: [], policies: [], schedules: [], oncall: [], sel: 0, filter: "open" };

const USER_HUES = [285, 240, 200, 320, 160, 20];
const userColor = u => {
  let h = 0; for (const c of u) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `oklch(55% 0.14 ${USER_HUES[h % USER_HUES.length]})`;
};

const age = t => {
  const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000 | 0);
  if (s < 60) return s + "s";
  if (s < 3600) return (s / 60 | 0) + "m " + (s % 60 | 0) + "s";
  if (s < 86400) return (s / 3600 | 0) + "h " + (s / 60 % 60 | 0) + "m";
  return (s / 86400 | 0) + "d";
};
const until = t => {
  const ms = new Date(t).getTime() - Date.now();
  if (!t || ms <= 0) return "";
  const s = ms / 1000 | 0;
  return s < 60 ? s + "s" : s < 3600 ? (s / 60 | 0) + "m" : (s / 3600 | 0) + "h " + (s / 60 % 60 | 0) + "m";
};
const esc = (m, cls = "") => `<div class="${cls}" style="height:100%"></div>`;

async function refresh() {
  [state.groups, state.policies, state.schedules, state.oncall] = await Promise.all([
    api("/groups"), api("/policies"), api("/schedules"), api("/oncall"),
  ]);
  render();
}

/* ---------- queue ---------- */

function queueView() {
  const open = state.groups.filter(g => g.status !== "resolved");
  const firing = state.groups.filter(g => g.status === "firing");
  const acked = state.groups.filter(g => g.status === "acked");
  const silenced = open.filter(g => g.silenced_until && new Date(g.silenced_until) > new Date());
  const list = state.filter === "all" ? state.groups
    : state.filter === "silenced" ? silenced
    : open.filter(g => !silenced.includes(g));

  const chip = (k, n, cls, label) =>
    `<div class="chip ${state.filter === k ? "active" : ""}" data-filter="${k}">
       <span class="dot ${cls}"></span><span class="num">${n}</span>${label}</div>`;

  let html = `<div class="stats">
    ${chip("open", firing.length, "firing", "firing")}
    ${chip("open", acked.length, "acked", "acked")}
    ${chip("silenced", silenced.length, "muted", "silenced")}
    ${chip("all", state.groups.length, "info", "all")}
  </div>`;

  if (!list.length) {
    return html + `<div class="empty">queue is clear — nothing is paging right now<span class="kbd">fire test alert</span></div>`;
  }
  const rows = list.map((g, i) => {
    const pol = state.policies.find(p => p.id === g.policy_id);
    const sil = g.silenced_until && new Date(g.silenced_until) > new Date();
    let escTxt;
    if (g.status === "resolved") escTxt = `<span class="muted">resolved ${age(g.resolved_at)} ago</span>`;
    else if (sil) escTxt = `<span class="muted">silenced ${until(g.silenced_until)}</span>`;
    else if (g.status === "acked") escTxt = `acked by <b>${g.acked_by || "?"}</b> ${age(g.acked_at)} ago`;
    else if (!pol || !pol.steps.length) escTxt = `<span class="muted">no escalation policy</span>`;
    else if (!g.step_due_at || g.step_due_at.startsWith("0001")) escTxt = `step <b>${g.step_index}/${pol.steps.length}</b> — exhausted, awaiting human`;
    else escTxt = `step <b>${g.step_index + 1}/${pol.steps.length}</b> · next in ${until(g.step_due_at) || "now"}`;
    const acting = g.status === "firing" || g.status === "acked";
    return `<tr class="row ${i === state.sel ? "sel" : ""}" data-id="${g.id}">
      <td><span class="dot ${g.status === "firing" ? "firing" : g.status === "acked" ? "acked" : "muted"}"></span></td>
      <td class="sev ${g.severity}">${g.severity}</td>
      <td>${g.title}${sil ? ' <span class="muted">(silenced)</span>' : ""}</td>
      <td class="svc">${g.service || "—"}</td>
      <td class="num mono">${g.alert_count > 1 ? "×" + g.alert_count : ""}</td>
      <td class="age mono">${age(g.last_alert_at)}</td>
      <td class="esc">${escTxt}</td>
      <td><div class="row-actions">
        ${acting ? `<button class="btn xs" data-act="ack" data-id="${g.id}">ack</button>` : ""}
        ${g.status !== "resolved" ? `<button class="btn xs" data-act="silence" data-id="${g.id}">silence</button>
        <button class="btn xs accent" data-act="resolve" data-id="${g.id}">resolve</button>` : ""}
      </div></td>
    </tr>`;
  }).join("");

  return html + `<table>
    <thead><tr><th></th><th>sev</th><th>alert</th><th>service</th><th class="num"></th><th>age</th><th>escalation</th><th></th></tr></thead>
    <tbody>${rows}</tbody></table>`;
}

/* ---------- on-call ---------- */

async function oncallView() {
  const cards = state.oncall.map(o => `
    <div class="card">
      <h3>${o.schedule_name}</h3>
      <div class="who">${o.user ? o.user.replace(/^usr_/, "") : '<span class="none">— nobody on call</span>'}</div>
      <div class="next">${o.next_handoff && !o.next_handoff.startsWith("0001") ? "handoff in <b>" + until(o.next_handoff) + "</b>" : ""}</div>
    </div>`).join("");

  const strips = await Promise.all(state.schedules.map(async sc => {
    const from = new Date(); from.setHours(0, 0, 0, 0);
    const to = new Date(from); to.setDate(to.getDate() + 7);
    const shifts = await api(`/schedules/${sc.id}/shifts?from=${from.toISOString()}&to=${to.toISOString()}`);
    const users = [...new Set(shifts.map(s => s.user))];
    const days = [];
    for (let d = 0; d < 7; d++) {
      const d0 = new Date(from); d0.setDate(d0.getDate() + d);
      const d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
      const segs = [];
      let cur = d0.getTime();
      const todays = shifts
        .map(s => ({ ...s, s: new Date(s.start), e: new Date(s.end) }))
        .filter(s => s.e > d0 && s.s < d1)
        .sort((a, b) => a.s - b.s);
      for (const s of todays) {
        const s0 = Math.max(cur, s.s.getTime()), e0 = Math.min(d1.getTime(), s.e.getTime());
        if (s0 > cur) segs.push({ w: (s0 - cur) / 864e5 * 100, gap: true });
        if (e0 > s0) segs.push({ w: (e0 - s0) / 864e5 * 100, user: s.user });
        cur = e0;
      }
      if (cur < d1.getTime()) segs.push({ w: (d1.getTime() - cur) / 864e5 * 100, gap: true });
      days.push(`<div class="dayrow">
        <span class="dl">${d0.toLocaleDateString("en", { weekday: "short" })} ${d0.getDate()}</span>
        <div class="daybar ${d0.toDateString() === new Date().toDateString() ? "now-line" : ""}">` +
        segs.map(sg => sg.gap ? `<div class="gap" style="width:${sg.w}%"></div>`
          : `<div style="width:${sg.w}%;background:${userColor(sg.user)}" title="${sg.user.replace(/^usr_/, "")}"></div>`).join("") +
        `</div></div>`);
    }
    return `<div class="week"><h4>${sc.name} — next 7 days</h4>${days.join("")}
      <div class="legend">${users.map(u => `<span><span class="sw" style="background:${userColor(u)}"></span>${u.replace(/^usr_/, "")}</span>`).join("")}</div></div>`;
  }));

  return `<div class="cards">${cards}</div>${strips.join("")}`;
}

/* ---------- config ---------- */

async function configView() {
  const log = await api("/notifylog");
  const polRows = state.policies.map(p => {
    const flow = p.steps.map((s, i) =>
      (i ? ` → wait ${s.wait_seconds}s → ` : "") + s.targets.map(t =>
        `<b>${t.kind}</b>${t.kind === "schedule" ? ":" + (state.schedules.find(x => x.id === t.schedule_id)?.name || t.schedule_id) : t.to ? ":" + t.to : ""}`).join("+")
    ).join("");
    return `<tr class="row"><td>${p.name}</td><td class="svc">${p.service || "any"}</td><td class="stepflow">${flow}${p.repeat ? " ↻" : ""}</td></tr>`;
  }).join("");
  const schRows = state.schedules.map(sc =>
    `<tr class="row"><td>${sc.name}</td><td class="num">${sc.spec.layers.length}</td>
     <td class="svc">${[...new Set(sc.spec.layers.flatMap(l => l.users))].map(u => u.replace(/^usr_/, "")).join(", ")}</td></tr>`).join("");
  const logRows = log.slice(0, 30).map(a =>
    `<tr class="row"><td class="age mono">${new Date(a.sent_at).toLocaleTimeString()}</td>
     <td class="svc">${a.group_id.slice(0, 12)}…</td><td>step ${a.step + 1}</td>
     <td><span class="sev ${a.status === "ok" ? "info" : "critical"}">${a.status}</span></td>
     <td class="svc">${a.channel} → ${a.target}</td></tr>`).join("");

  return `<div class="cfg-grid">
    <div class="panel"><h3>escalation policies</h3><table>
      <thead><tr><th>name</th><th>service</th><th>chain</th></tr></thead><tbody>${polRows || '<tr><td colspan="3" class="muted" style="padding:12px">none</td></tr>'}</tbody></table></div>
    <div class="panel"><h3>schedules</h3><table>
      <thead><tr><th>name</th><th class="num">layers</th><th>users</th></tr></thead><tbody>${schRows}</tbody></table></div>
    <div class="panel full"><h3>notification log — last deliveries</h3><table>
      <thead><tr><th>time</th><th>group</th><th>step</th><th>status</th><th>channel</th></tr></thead>
      <tbody>${logRows || '<tr><td colspan="5" class="muted" style="padding:12px">nothing sent yet</td></tr>'}</tbody></table></div>
  </div>`;
}

/* ---------- render ---------- */

async function render() {
  const v = $("#view");
  $("#crumbs").textContent = state.view;
  if (state.view === "queue") v.innerHTML = queueView();
  else if (state.view === "oncall") v.innerHTML = await oncallView();
  else v.innerHTML = await configView();
}

document.addEventListener("click", async e => {
  const nav = e.target.closest(".nav-btn");
  if (nav) {
    document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b === nav));
    state.view = nav.dataset.view; state.sel = 0;
    render(); return;
  }
  const act = e.target.closest("[data-act]");
  if (act) {
    const { act: a, id } = act.dataset;
    if (a === "ack") await post(`/groups/${id}/ack`, { by: "you" });
    if (a === "resolve") await post(`/groups/${id}/resolve`, { by: "you" });
    if (a === "silence") await post(`/groups/${id}/silence`, { minutes: 60 });
    refresh(); return;
  }
  const chipEl = e.target.closest(".chip");
  if (chipEl) { state.filter = chipEl.dataset.filter; render(); return; }
  const row = e.target.closest("tr.row");
  if (row && !e.target.closest("button")) { state.sel = +[...document.querySelectorAll("tr.row")].indexOf(row); render(); }
});

$("#fire-test").addEventListener("click", async () => {
  const svcs = ["payments-api", "worker", "postgres", "edge-cache", "auth-svc"];
  const svc = svcs[Math.random() * svcs.length | 0];
  await post("/alerts", {
    status: "firing",
    title: `${svc}: synthetic alert ${new Date().toLocaleTimeString()}`,
    service: svc,
    severity: Math.random() > 0.5 ? "critical" : "warning",
    labels: { alertname: "SyntheticAlert", service: svc, severity: "warning" },
  });
  state.view = "queue";
  document.querySelectorAll(".nav-btn").forEach(b => b.classList.toggle("active", b.dataset.view === "queue"));
  refresh();
});

document.addEventListener("keydown", e => {
  if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
  const rows = state.groups.filter(g => g.status !== "resolved");
  if (e.key === "j" || e.key === "J") state.sel = Math.min(state.sel + 1, rows.length - 1);
  else if (e.key === "k" || e.key === "K") state.sel = Math.max(state.sel - 1, 0);
  else if (e.key === "a" || e.key === "A") { const g = rows[state.sel]; if (g) post(`/groups/${g.id}/ack`, { by: "you" }).then(refresh); return; }
  else if (e.key === "r" || e.key === "R") { const g = rows[state.sel]; if (g) post(`/groups/${g.id}/resolve`, { by: "you" }).then(refresh); return; }
  else return;
  render();
});

setInterval(() => { $("#clock").textContent = new Date().toISOString().slice(11, 19) + " UTC"; }, 1000);
setInterval(refresh, 3000);
refresh();
