/* nightowl console — vanilla, fetch + 3s live refresh */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const api = (p, opts) => fetch("/api/v0" + p, opts).then(r => r.json());
const post = (p, body) => api(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body || {}) });
const del = p => api(p, { method: "DELETE" });

const VIEWS = ["queue", "oncall", "schedules", "policies", "users", "silences", "integrations", "deliveries"];
const state = {
  view: "queue", groups: [], policies: [], schedules: [], users: [],
  oncall: [], silences: [], stats: {}, shifts: {}, detail: null, detailId: null,
  sel: 0, filter: "open", q: "", expanded: new Set(), editor: {},
  pal: { open: false, idx: 0, items: [] },
};

const h = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uname = u => h(String(u || "").replace(/^usr_/, ""));
const USER_HUES = [285, 240, 200, 320, 160, 20, 100, 0];
const userColor = u => {
  let x = 0; for (const c of String(u)) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return `oklch(55% 0.14 ${USER_HUES[x % USER_HUES.length]})`;
};
const age = t => {
  if (!t || String(t).startsWith("0001")) return "—";
  const s = Math.max(0, (Date.now() - new Date(t).getTime()) / 1000 | 0);
  if (s < 60) return s + "s";
  if (s < 3600) return (s / 60 | 0) + "m " + (s % 60 | 0) + "s";
  if (s < 86400) return (s / 3600 | 0) + "h " + (s / 60 % 60 | 0) + "m";
  return (s / 86400 | 0) + "d";
};
const until = t => {
  if (!t || String(t).startsWith("0001")) return "";
  const ms = new Date(t).getTime() - Date.now();
  if (ms <= 0) return "";
  const s = ms / 1000 | 0;
  return s < 60 ? s + "s" : s < 3600 ? (s / 60 | 0) + "m" : s < 86400 ? (s / 3600 | 0) + "h " + (s / 60 % 60 | 0) + "m" : (s / 86400 | 0) + "d";
};
const fmtT = t => !t || String(t).startsWith("0001") ? "—" : new Date(t).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
const fmtHM = t => new Date(t).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const isZero = t => !t || String(t).startsWith("0001");
const fmtSecs = v => v == null ? "—" : v < 60 ? Math.round(v) + "s" : v < 3600 ? Math.round(v / 60) + "m" : (v / 3600).toFixed(1) + "h";

async function refresh() {
  [state.groups, state.policies, state.schedules, state.users, state.oncall, state.silences, state.stats] =
    await Promise.all([
      api("/groups"), api("/policies"), api("/schedules"), api("/users"),
      api("/oncall"), api("/silences"), api("/stats"),
    ]);
  // don't yank the dom out from under someone typing in a form/editor
  const ae = document.activeElement;
  const busy = ae && /INPUT|TEXTAREA|SELECT/.test(ae.tagName) &&
    ($("#view").contains(ae) || $("#drawer").contains(ae) || $("#palette").contains(ae));
  if (!busy) {
    render();
    if (state.detailId) openDetail(state.detailId, true);
  }
}

/* ---------- helpers ---------- */

const policyFor = g => state.policies.find(p => p.id === g.policy_id);
const sil = g => g.silenced_until && new Date(g.silenced_until) > new Date();
const firing = gs => gs.filter(g => g.status === "firing");
const escText = g => {
  const pol = policyFor(g);
  if (g.status === "resolved") return `<span class="muted">resolved ${age(g.resolved_at)} ago</span>`;
  if (sil(g)) return `<span class="muted">silenced ${until(g.silenced_until)}</span>`;
  if (g.status === "acked") return `acked by <b>${h(g.acked_by) || "?"}</b> ${age(g.acked_at)} ago`;
  if (!pol || !pol.steps.length) return `<span class="muted">no escalation policy</span>`;
  if (isZero(g.step_due_at)) return `step <b>${g.step_index}/${pol.steps.length}</b> — exhausted, awaiting human`;
  return `step <b>${g.step_index + 1}/${pol.steps.length}</b> · next in ${until(g.step_due_at) || "now"}`;
};
const stepper = g => {
  const pol = policyFor(g);
  if (!pol || !pol.steps.length) return `<div class="muted">no policy attached</div>`;
  const exhausted = g.status === "firing" && isZero(g.step_due_at);
  const rows = pol.steps.map((s, i) => {
    const cls = i < g.step_index || exhausted ? "done" : i === g.step_index ? "now" : "next";
    const tg = s.targets.map(t => t.kind === "schedule"
      ? "on-call:" + h(state.schedules.find(x => x.id === t.schedule_id)?.name || t.schedule_id)
      : t.kind === "user" ? uname(t.user_id) : h(t.kind + ":" + (t.to || ""))).join(" + ");
    return `<div class="step ${cls}">
      <span class="step-dot"></span>
      <span class="step-wait mono">${i === 0 ? "now" : "+" + s.wait_seconds + "s"}</span>
      <span>${tg}</span>
      ${cls === "now" && !exhausted ? `<span class="muted">${until(g.step_due_at) || "due"}</span>` : ""}
    </div>`;
  }).join("");
  return `<div class="stepper">${rows}${exhausted ? `<div class="step-exh muted">policy exhausted${pol.repeat ? "" : " — no repeats"}</div>` : ""}</div>`;
};

async function act(a, id, extra) {
  if (a === "ack") await post(`/groups/${id}/ack`, { by: "you" });
  if (a === "resolve") await post(`/groups/${id}/resolve`, { by: "you" });
  if (a === "silence") await post(`/groups/${id}/silence`, { minutes: extra || 60 });
  if (a === "delete") await del(`/groups/${id}`);
  toast(`${a} → ${id.slice(0, 12)}…`);
  refresh();
}

function toast(msg) {
  const el = document.createElement("div");
  el.className = "toast mono"; el.textContent = msg;
  $("#toasts").appendChild(el);
  setTimeout(() => el.classList.add("out"), 1600);
  setTimeout(() => el.remove(), 2000);
}

/* ---------- queue ---------- */

function filteredGroups() {
  const open = state.groups.filter(g => g.status !== "resolved");
  const silenced = open.filter(sil);
  let list = state.filter === "all" ? state.groups
    : state.filter === "resolved" ? state.groups.filter(g => g.status === "resolved")
    : state.filter === "firing" ? firing(state.groups)
    : state.filter === "acked" ? state.groups.filter(g => g.status === "acked")
    : state.filter === "silenced" ? silenced
    : open.filter(g => !silenced.includes(g));
  if (state.q) {
    const q = state.q.toLowerCase();
    list = list.filter(g => (g.title + " " + g.service + " " + g.id).toLowerCase().includes(q));
  }
  return list;
}

function queueView() {
  const open = state.groups.filter(g => g.status !== "resolved");
  const firing = state.groups.filter(g => g.status === "firing");
  const acked = state.groups.filter(g => g.status === "acked");
  const silenced = open.filter(sil);
  const resolved = state.groups.filter(g => g.status === "resolved");
  const list = filteredGroups();
  state.sel = Math.min(state.sel, Math.max(0, list.length - 1));

  const chip = (k, n, cls, label) =>
    `<div class="chip ${state.filter === k ? "active" : ""}" data-filter="${k}" role="button" tabindex="0">
       <span class="dot ${cls}"></span><span class="num">${n}</span>${label}</div>`;

  let html = `<div class="qhead">
    <div class="stats">
      ${chip("firing", firing.length, "firing", "firing")}
      ${chip("acked", acked.length, "acked", "acked")}
      ${chip("silenced", silenced.length, "muted", "silenced")}
      ${chip("resolved", resolved.length, "ok", "resolved")}
      ${chip("all", state.groups.length, "info", "all")}
    </div>
    <div class="qmeta">
      <span class="muted">mtta <b class="mono">${fmtSecs(state.stats.mtta_seconds)}</b></span>
      <span class="muted">mttr <b class="mono">${fmtSecs(state.stats.mttr_seconds)}</b></span>
      <input class="qin" id="q" type="search" placeholder="filter title / service / id" value="${h(state.q)}" aria-label="Filter alerts">
    </div></div>`;

  if (!list.length) {
    return html + `<div class="empty">queue is clear — nothing is paging right now</div>`;
  }
  const rows = list.map((g, i) => {
    const pol = policyFor(g);
    const total = pol?.steps.length || 0;
    const pct = g.status === "resolved" ? 100 : total ? Math.min(100, g.step_index / total * 100) : 0;
    return `<tr class="row ${i === state.sel ? "sel" : ""}" data-id="${g.id}" tabindex="0">
      <td><span class="dot ${g.status === "firing" ? "firing" : g.status === "acked" ? "acked" : g.status === "resolved" ? "ok" : "muted"}"></span></td>
      <td class="sev ${h(g.severity)}">${h(g.severity)}</td>
      <td class="title">${h(g.title)}${sil(g) ? ' <span class="muted">(silenced)</span>' : ""}</td>
      <td class="svc">${h(g.service) || "—"}</td>
      <td class="num mono">${g.alert_count > 1 ? "×" + g.alert_count : ""}</td>
      <td class="age mono">${age(g.last_alert_at)}</td>
      <td class="esc">${escText(g)}
        <div class="escbar"><div style="width:${pct}%"></div></div></td>
      <td><div class="row-actions">
        ${g.status === "firing" ? `<button class="btn xs" data-act="ack" data-id="${g.id}">ack</button>` : ""}
        ${g.status !== "resolved" ? `<button class="btn xs" data-act="silence" data-id="${g.id}" data-min="60">silence</button>
        <button class="btn xs accent" data-act="resolve" data-id="${g.id}">resolve</button>` : ""}
      </div></td>
    </tr>`;
  }).join("");

  return html + `<div class="tblwrap"><table>
    <thead><tr><th style="width:16px"></th><th>sev</th><th>alert</th><th>service</th><th class="num"></th><th>age</th><th style="width:280px">escalation</th><th></th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
}

/* ---------- detail drawer ---------- */

async function openDetail(id, silent) {
  state.detailId = id;
  const d = await api(`/groups/${id}`);
  if (state.detailId !== id) return;
  state.detail = d;
  renderDrawer();
  if (!silent) $("#drawer")?.classList.add("open");
}
function closeDetail() { state.detailId = null; state.detail = null; $("#drawer").classList.remove("open"); }

function renderDrawer() {
  const d = state.detail; if (!d) return;
  const g = d.group, pol = policyFor(g);
  const ev = (d.events || []).map(e => ({ t: e.received_at, kind: "event", x: e }));
  const nt = (d.notifications || []).map(n => ({ t: n.sent_at, kind: "notify", x: n }));
  const tl = [...ev, ...nt].sort((a, b) => new Date(b.t) - new Date(a.t));

  const kv = (k, v) => `<div class="kv"><span>${k}</span><span class="mono">${v}</span></div>`;
  const lbls = Object.entries(g.labels || {}).map(([k, v]) =>
    `<tr><td class="mono">${h(k)}</td><td class="mono">${h(v)}</td></tr>`).join("");
  const anns = Object.entries(g.annotations || {}).map(([k, v]) =>
    `<tr><td class="mono">${h(k)}</td><td>${h(v)}</td></tr>`).join("");

  const tlRows = tl.map(i => i.kind === "event"
    ? `<div class="tl"><span class="tl-t mono">${new Date(i.t).toLocaleTimeString("en-GB")}</span>
       <span class="dot ${i.x.status === "firing" ? "firing" : i.x.status === "resolved" ? "ok" : "info"}"></span>
       <div>alert <b>${h(i.x.status)}</b> received
       ${i.x.payload && i.x.payload !== "{}" ? `<details><summary class="muted mono">payload</summary><pre class="mono">${h(JSON.stringify(JSON.parse(i.x.payload), null, 1))}</pre></details>` : ""}</div></div>`
    : `<div class="tl"><span class="tl-t mono">${new Date(i.t).toLocaleTimeString("en-GB")}</span>
       <span class="dot ${i.x.status === "ok" ? "info" : "firing"}"></span>
       <div>notified <b>${h(i.x.channel)}</b> → <span class="mono">${h(i.x.target)}</span> · step ${i.x.step + 1}
       ${i.x.status !== "ok" ? `<span class="sev critical"> ${h(i.x.status)}: ${h(i.x.error)}</span>` : ""}</div></div>`
  ).join("");

  $("#drawer").innerHTML = `<div class="dw">
    <div class="dw-head">
      <span class="dot ${g.status === "firing" ? "firing" : g.status === "acked" ? "acked" : "ok"}"></span>
      <span class="sev ${h(g.severity)}">${h(g.severity)}</span>
      <span class="dw-title">${h(g.title)}</span>
      <button class="btn xs" data-dw="close" aria-label="Close detail">✕</button>
    </div>
    <div class="dw-actions">
      ${g.status === "firing" ? `<button class="btn xs" data-act="ack" data-id="${g.id}">ack <kbd>A</kbd></button>` : ""}
      ${g.status !== "resolved" ? `
        <select class="in xs" data-act-sil="${g.id}" aria-label="Silence duration">
          <option value="" selected>silence…</option><option value="30">30m</option>
          <option value="60">1h</option><option value="120">2h</option>
          <option value="480">8h</option><option value="1440">24h</option>
        </select>
        <button class="btn xs accent" data-act="resolve" data-id="${g.id}">resolve <kbd>R</kbd></button>` : `
        <button class="btn xs" data-act="delete" data-id="${g.id}">delete group</button>`}
    </div>
    <div class="dw-sec"><h4>escalation — ${pol ? h(pol.name) : "none"}</h4>${stepper(g)}</div>
    <div class="dw-sec"><h4>detail</h4>
      ${kv("id", h(g.id))}${kv("fingerprint", h(String(g.fingerprint).slice(0, 24)))}
      ${kv("service", h(g.service) || "—")}${kv("status", h(g.status))}
      ${kv("alerts", "×" + g.alert_count)}${kv("created", fmtT(g.created_at))}
      ${kv("last alert", age(g.last_alert_at) + " ago")}
      ${g.acked_by ? kv("acked by", h(g.acked_by)) : ""}
      ${sil(g) ? kv("silenced until", fmtT(g.silenced_until)) : ""}
    </div>
    ${lbls ? `<div class="dw-sec"><h4>labels</h4><table class="mini"><tbody>${lbls}</tbody></table></div>` : ""}
    ${anns ? `<div class="dw-sec"><h4>annotations</h4><table class="mini"><tbody>${anns}</tbody></table></div>` : ""}
    <div class="dw-sec"><h4>timeline</h4>${tlRows || '<div class="muted">no events</div>'}</div>
  </div>`;
}

/* ---------- on-call ---------- */

async function oncallView() {
  const cards = state.oncall.map(o => `
    <div class="card">
      <h3>${h(o.schedule_name)}</h3>
      <div class="who">${o.user ? `<span class="usw" style="background:${userColor(o.user)}"></span>${uname(o.user)}` : '<span class="none">— nobody on call</span>'}</div>
      <div class="next">${!isZero(o.next_handoff) ? "handoff in <b>" + until(o.next_handoff) + "</b> · " + fmtT(o.next_handoff) : ""}</div>
      <button class="btn xs ghost" data-ov-form="${o.schedule_id}">+ override</button>
    </div>`).join("");

  const from = new Date(); from.setHours(0, 0, 0, 0);
  const to = new Date(from); to.setDate(to.getDate() + 7);
  const weeks = await Promise.all(state.schedules.map(async sc => {
    const shifts = await api(`/schedules/${sc.id}/shifts?from=${from.toISOString()}&to=${to.toISOString()}`) || [];
    const users = [...new Set(shifts.map(s => s.user))];
    const cols = [];
    for (let d = 0; d < 7; d++) {
      const d0 = new Date(from); d0.setDate(d0.getDate() + d);
      const d1 = new Date(d0); d1.setDate(d1.getDate() + 1);
      const today = d0.toDateString() === new Date().toDateString();
      const blocks = shifts
        .map(s => ({ ...s, s: new Date(s.start), e: new Date(s.end) }))
        .filter(s => s.e > d0 && s.s < d1).sort((a, b) => a.s - b.s)
        .map(s => {
          const s0 = s.s < d0 ? d0 : s.s, e0 = s.e > d1 ? d1 : s.e;
          return `<div class="blk ${s.layer === -1 ? "ovr" : ""}" style="border-left-color:${userColor(s.user)}" title="${h(s.user)}">
            <span class="blk-u">${uname(s.user)}${s.layer === -1 ? " ·ovr" : ""}</span>
            <span class="blk-t mono">${fmtHM(s0)}–${s.e <= d1 ? fmtHM(e0) : "→"}</span></div>`;
        }).join("");
      cols.push(`<div class="calcol ${today ? "today" : ""}">
        <div class="calh">${d0.toLocaleDateString("en", { weekday: "short" })} <span class="mono">${d0.getDate()}</span></div>
        ${blocks || '<div class="calnone"></div>'}</div>`);
    }
    return `<div class="week"><h4>${h(sc.name)} — this week</h4>
      <div class="cal">${cols.join("")}</div>
      <div class="legend">${users.map(u => `<span><span class="sw" style="background:${userColor(u)}"></span>${uname(u)}</span>`).join("")}
      <span class="muted">dashed = override</span></div>
      <div class="ovform" data-ov-panel="${sc.id}"></div></div>`;
  }));

  return `<div class="cards">${cards}</div>${weeks.join("")}`;
}

function overrideForm(scId) {
  const opts = state.users.map(u => `<option value="${h(u.id)}">${h(u.name)}</option>`).join("");
  return `<div class="form">
    <b>add override</b>
    <select class="in" data-ov-user>${opts}</select>
    <input class="in" type="datetime-local" data-ov-start aria-label="Start">
    <input class="in" type="datetime-local" data-ov-end aria-label="End">
    <button class="btn xs accent" data-ov-save="${scId}">save</button>
    <button class="btn xs" data-ov-cancel>cancel</button>
  </div>`;
}

/* ---------- schedules ---------- */

function layerDesc(l, i) {
  const period = l.period / 36e11; // hours
  const per = period >= 168 ? (period / 168) + "w" : period >= 24 ? (period / 24) + "d" : period + "h";
  const days = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
  const wins = (l.windows || []).map(w =>
    `${days[w.weekday]} ${String(w.start_min / 60 | 0).padStart(2, "0")}:${String(w.start_min % 60).padStart(2, "0")}–${String(w.end_min / 60 | 0).padStart(2, "0")}:${String(w.end_min % 60).padStart(2, "0")}`).join(", ");
  return `<div class="layer">
    <div><b>layer ${i + 1}</b> <span class="muted">${i === 0 ? "base" : "takes precedence"}</span></div>
    <div class="muted">rotate every <b class="mono">${per}</b> · anchor ${fmtT(l.anchor)}${wins ? ` · windows: ${wins}` : " · 24/7"}</div>
    <div class="users">${l.users.map(u => `<span class="usw" style="background:${userColor(u)}"></span>${uname(u)}`).join(" → ")}</div>
  </div>`;
}

function schedulesView() {
  const rows = state.schedules.map(sc => {
    const open = state.expanded.has(sc.id);
    const oc = state.oncall.find(o => o.schedule_id === sc.id);
    const ovrs = (sc.spec.overrides || []).map(o =>
      `<div class="ovr-row"><span class="usw" style="background:${userColor(o.user)}"></span>${uname(o.user)} covers <span class="mono">${fmtT(o.start)} → ${fmtT(o.end)}</span></div>`).join("");
    return `<tr class="row exp ${open ? "open" : ""}" data-exp="${sc.id}">
        <td class="exp-arrow">${open ? "▾" : "▸"}</td><td>${h(sc.name)}</td>
        <td class="svc mono">${h(sc.id)}</td>
        <td>${oc?.user ? `<span class="usw" style="background:${userColor(oc.user)}"></span>${uname(oc.user)}` : "—"}</td>
        <td class="num">${sc.spec.layers.length} layer${sc.spec.layers.length > 1 ? "s" : ""}${(sc.spec.overrides || []).length ? ` · ${sc.spec.overrides.length} ovr` : ""}</td></tr>
      ${open ? `<tr class="expbody"><td></td><td colspan="4">
        ${sc.spec.layers.map(layerDesc).join("")}
        ${ovrs ? `<div class="ovr-list"><b>overrides</b>${ovrs}</div>` : ""}
        <div class="editor">
          <div class="ed-head"><b>spec json</b><button class="btn xs accent" data-save-spec="${sc.id}">save spec</button></div>
          <textarea class="mono" data-spec="${sc.id}" spellcheck="false">${h(JSON.stringify(sc.spec, null, 2))}</textarea>
        </div></td></tr>` : ""}`;
  }).join("");

  const nw = state.expanded.has("__new") ? `<tr class="expbody"><td></td><td colspan="4">
    <div class="editor"><div class="ed-head"><b>new schedule</b><button class="btn xs accent" data-save-spec="__new">create</button></div>
    <textarea class="mono" data-spec="__new" spellcheck="false">${h(JSON.stringify({
      name: "new-schedule", spec: {
        layers: [{ anchor: new Date().toISOString(), period: 604800000000000, users: ["usr_alice"] }],
        overrides: [],
      },
    }, null, 2))}</textarea></div></td></tr>` : "";

  return `<div class="tb"><button class="btn ghost" data-exp="__new">+ new schedule</button></div>
    <div class="tblwrap"><table><thead><tr><th style="width:20px"></th><th>schedule</th><th>id</th><th>on call now</th><th class="num">shape</th></tr></thead>
    <tbody>${rows}${nw}</tbody></table></div>`;
}

/* ---------- policies ---------- */

function policiesView() {
  const rows = state.policies.map(p => {
    const open = state.expanded.has(p.id);
    const flow = p.steps.map((s, i) =>
      (i ? ` <span class="muted">+${s.wait_seconds}s →</span> ` : "") + s.targets.map(t =>
        `<b>${h(t.kind)}</b>${t.kind === "schedule" ? ":" + h(state.schedules.find(x => x.id === t.schedule_id)?.name || t.schedule_id) : t.to ? ":" + h(t.to) : t.user_id ? ":" + uname(t.user_id) : ""}`).join("+")
    ).join("");
    return `<tr class="row exp ${open ? "open" : ""}" data-exp="${p.id}">
        <td class="exp-arrow">${open ? "▾" : "▸"}</td><td>${h(p.name)}${p.default ? ' <span class="tag">default</span>' : ""}</td>
        <td class="svc">${h(p.service) || '<span class="muted">any</span>'}</td>
        <td class="stepflow">${flow}${p.repeat ? " ↻" : ""}</td></tr>
      ${open ? `<tr class="expbody"><td></td><td colspan="3">
        <div class="editor"><div class="ed-head"><b>policy json</b><button class="btn xs accent" data-save-pol="${p.id}">save</button></div>
        <textarea class="mono" data-pol="${p.id}" spellcheck="false">${h(JSON.stringify(p, null, 2))}</textarea></div></td></tr>` : ""}`;
  }).join("");

  const nw = state.expanded.has("__newpol") ? `<tr class="expbody"><td></td><td colspan="3">
    <div class="editor"><div class="ed-head"><b>new policy</b><button class="btn xs accent" data-save-pol="__newpol">create</button></div>
    <textarea class="mono" data-pol="__newpol" spellcheck="false">${h(JSON.stringify({
      name: "new-policy", service: "", default: false, repeat: false,
      steps: [{ wait_seconds: 0, targets: [{ kind: "schedule", schedule_id: "sch_primary" }] }],
    }, null, 2))}</textarea></div></td></tr>` : "";

  return `<div class="tb"><button class="btn ghost" data-exp="__newpol">+ new policy</button></div>
    <div class="tblwrap"><table><thead><tr><th style="width:20px"></th><th>policy</th><th>service</th><th>chain</th></tr></thead>
    <tbody>${rows}${nw}</tbody></table></div>`;
}

/* ---------- users ---------- */

function usersView() {
  const rows = state.users.map(u => `<tr class="row">
    <td><span class="usw" style="background:${userColor(u.id)}"></span>${h(u.name)}</td>
    <td class="svc mono">${h(u.id)}</td><td>${h(u.email) || "—"}</td>
    <td class="mono">${h(u.telegram_id) || '<span class="muted">—</span>'}</td></tr>`).join("");
  return `<div class="tb"><span class="muted">users get notified via telegram when telegram_id is set, otherwise the log channel</span></div>
    <div class="tblwrap"><table><thead><tr><th>name</th><th>id</th><th>email</th><th>telegram</th></tr></thead>
    <tbody>${rows}</tbody></table></div>
    <div class="form">
      <b>add user</b>
      <input class="in" data-u-name placeholder="name" aria-label="Name">
      <input class="in" data-u-email placeholder="email" aria-label="Email">
      <input class="in" data-u-tg placeholder="telegram id (optional)" aria-label="Telegram ID">
      <button class="btn xs accent" data-add-user>save</button>
    </div>`;
}

/* ---------- silences ---------- */

function silencesView() {
  const now = Date.now();
  const rows = state.silences.map(si => {
    const active = new Date(si.starts_at) <= now && new Date(si.ends_at) > now;
    const m = Object.entries(si.matchers || {}).map(([k, v]) => `<code class="mono">${h(k)}=${h(v)}</code>`).join(" ");
    return `<tr class="row">
      <td><span class="dot ${active ? "warn" : "muted"}"></span></td>
      <td>${m}</td><td>${h(si.comment) || "—"}</td>
      <td class="mono">${fmtT(si.starts_at)}</td><td class="mono">${fmtT(si.ends_at)}</td>
      <td class="age mono">${active ? "ends in " + until(si.ends_at) : new Date(si.ends_at) < now ? "expired" : "in " + until(si.starts_at)}</td>
      <td><button class="btn xs" data-del-sil="${si.id}">delete</button></td></tr>`;
  }).join("");
  return `<div class="tb"><span class="muted">silences match alert labels — firing alerts stay in queue but skip escalation while matched</span></div>
    <div class="tblwrap"><table><thead><tr><th style="width:16px"></th><th>matchers</th><th>comment</th><th>start</th><th>end</th><th></th><th></th></tr></thead>
    <tbody>${rows || '<tr><td colspan="7" class="empty">no silences</td></tr>'}</tbody></table></div>
    <div class="form">
      <b>new silence</b>
      <input class="in" data-s-key placeholder="label key" aria-label="Label key" value="service">
      <input class="in" data-s-val placeholder="label value" aria-label="Label value">
      <select class="in" data-s-mins aria-label="Duration">
        <option value="30">30m</option><option value="60">1h</option>
        <option value="120" selected>2h</option><option value="480">8h</option><option value="1440">24h</option>
      </select>
      <input class="in" data-s-comment placeholder="comment" aria-label="Comment">
      <button class="btn xs accent" data-add-sil>save</button>
    </div>`;
}

/* ---------- deliveries ---------- */

async function deliveriesView() {
  const log = await api("/notifylog" + (state.dlGroup ? `?group=${state.dlGroup}` : ""));
  const rows = (log || []).map(a => `<tr class="row">
    <td class="age mono">${new Date(a.sent_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td>
    <td class="svc mono"><a href="#" data-open-group="${h(a.group_id)}">${h(a.group_id.slice(0, 16))}…</a></td>
    <td class="num">step ${a.step + 1}</td>
    <td><span class="sev ${a.status === "ok" ? "info" : "critical"}">${h(a.status)}</span></td>
    <td class="svc">${h(a.channel)} → ${h(a.target)}</td>
    <td class="muted">${h(a.error || "")}</td></tr>`).join("");
  return `<div class="tb">${state.dlGroup ? `<button class="btn xs" data-dl-clear>clear group filter</button>` : ""}
    <span class="muted">every delivery attempt, most recent first</span></div>
    <div class="tblwrap"><table><thead><tr><th>sent</th><th>group</th><th class="num">step</th><th>status</th><th>channel</th><th>error</th></tr></thead>
    <tbody>${rows || '<tr><td colspan="6" class="empty">nothing sent yet — fire a test alert</td></tr>'}</tbody></table></div>`;
}

/* ---------- integrations ---------- */

function integrationsView() {
  const host = location.origin;
  const snippets = [
    ["alertmanager", `# alertmanager.yml — point your existing Alertmanager at nightowl
receivers:
  - name: nightowl
    webhook_configs:
      - url: "${host}/api/v0/integrations/alertmanager"
route:
  receiver: nightowl`],
    ["generic webhook", `curl -X POST ${host}/api/v0/alerts \\
  -H 'content-type: application/json' \\
  -d '{"status":"firing","title":"db down","service":"postgres",
       "severity":"critical","labels":{"service":"postgres"}}'`],
    ["policy targets", `// channel kinds inside a policy step's "targets":
{"kind":"schedule","schedule_id":"sch_primary"}   // whoever is on call
{"kind":"user","user_id":"usr_alice"}            // direct
{"kind":"webhook","to":"https://hooks.slack.com/…"}
{"kind":"ntfy","to":"your-ntfy-topic"}
{"kind":"telegram","to":"chat_id"}               // or user.telegram_id`],
    ["telegram bot", `# bot token via env (users carry telegram_id)
NIGHTOWL_TELEGRAM_TOKEN=123:abc… nightowl -db nightowl.db`],
  ];
  return `<div class="tb"><span class="muted">no Grafana, no plugins — anything that can POST json pages nightowl</span></div>
    <div class="int-grid">${snippets.map(([t, code], i) => `
      <div class="panel"><h3>${h(t)}<button class="btn xs" data-copy="${i}">copy</button></h3>
      <pre class="mono" id="snip-${i}">${h(code)}</pre></div>`).join("")}</div>`;
}

/* ---------- render ---------- */

async function render() {
  const v = $("#view");
  const qFocused = document.activeElement === $("#q");
  const qPos = qFocused ? $("#q").selectionStart : 0;
  $("#crumbs").textContent = state.view;
  $$(".nav-btn").forEach(b => {
    const on = b.dataset.view === state.view;
    b.classList.toggle("active", on);
    if (on) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current");
  });
  if (state.view === "queue") v.innerHTML = queueView();
  else if (state.view === "oncall") v.innerHTML = await oncallView();
  else if (state.view === "schedules") v.innerHTML = schedulesView();
  else if (state.view === "policies") v.innerHTML = policiesView();
  else if (state.view === "users") v.innerHTML = usersView();
  else if (state.view === "silences") v.innerHTML = silencesView();
  else if (state.view === "deliveries") v.innerHTML = await deliveriesView();
  else v.innerHTML = integrationsView();
  const q = $("#q");
  if (q) {
    q.oninput = () => { state.q = q.value; render(); };
    if (qFocused) { q.focus(); q.setSelectionRange(qPos, qPos); }
  }
}

/* ---------- palette ---------- */

function paletteItems() {
  const items = VIEWS.map((v, i) => ({ label: `go to ${v}`, hint: String(i + 1), run: () => { state.view = v; state.sel = 0; state.detailId = null; render(); } }));
  items.push({ label: "fire test alert", hint: "", run: fireTest });
  const g = filteredGroups()[state.sel];
  if (state.view === "queue" && g) {
    if (g.status === "firing") items.push({ label: `ack — ${g.title.slice(0, 40)}`, hint: "a", run: () => act("ack", g.id) });
    if (g.status !== "resolved") {
      items.push({ label: `silence 1h — ${g.title.slice(0, 40)}`, hint: "s", run: () => act("silence", g.id, 60) });
      items.push({ label: `resolve — ${g.title.slice(0, 40)}`, hint: "r", run: () => act("resolve", g.id) });
    }
    items.push({ label: `open detail — ${g.title.slice(0, 40)}`, hint: "⏎", run: () => { openDetail(g.id); $("#drawer").classList.add("open"); } });
  }
  return items;
}

function openPalette() {
  state.pal = { open: true, idx: 0, items: paletteItems() };
  $("#palette").innerHTML = `<div class="pal">
    <input id="pal-in" class="in" placeholder="type a command or view…" autocomplete="off">
    <div class="pal-list"></div></div>`;
  updatePalList("");
  $("#palette").classList.add("open");
  const inp = $("#pal-in");
  inp.oninput = () => { state.pal.idx = 0; updatePalList(inp.value); };
  inp.focus();
}
function closePalette() { state.pal.open = false; $("#palette").classList.remove("open"); }
function updatePalList(f) {
  const items = state.pal.items.filter(i => i.label.toLowerCase().includes(f.toLowerCase()));
  state.pal.shown = items;
  state.pal.idx = Math.min(state.pal.idx, Math.max(0, items.length - 1));
  $(".pal-list").innerHTML = items.map((i, n) =>
    `<div class="pal-it ${n === state.pal.idx ? "sel" : ""}" data-pal="${n}">
       <span>${h(i.label)}</span>${i.hint ? `<kbd>${i.hint}</kbd>` : ""}</div>`).join("") ||
    '<div class="pal-it muted">no matches</div>';
  $(".pal-list .sel")?.scrollIntoView({ block: "nearest" });
}

/* ---------- events ---------- */

function gotoView(v) {
  state.view = v; state.sel = 0; closeDetail(); state.shifts = {};
  render();
}

async function fireTest() {
  const svcs = ["payments-api", "worker", "postgres", "edge-cache", "auth-svc"];
  const svc = svcs[Math.random() * svcs.length | 0];
  await post("/alerts", {
    status: "firing",
    title: `${svc}: synthetic alert ${new Date().toLocaleTimeString("en-GB")}`,
    service: svc,
    severity: Math.random() > 0.5 ? "critical" : "warning",
    labels: { alertname: "SyntheticAlert", service: svc, severity: "warning" },
  });
  toast(`alert → ${svc}`);
  gotoView("queue");
}

document.addEventListener("click", async e => {
  const nav = e.target.closest(".nav-btn");
  if (nav) { gotoView(nav.dataset.view); return; }

  if (e.target.closest("#palette-open")) { openPalette(); return; }
  if (e.target.closest("#fire-test")) { fireTest(); return; }

  const pal = e.target.closest("[data-pal]");
  if (pal) { const it = state.pal.shown[+pal.dataset.pal]; closePalette(); it && it.run(); return; }
  if (state.pal.open && !e.target.closest(".pal")) { closePalette(); return; }

  const copy = e.target.closest("[data-copy]");
  if (copy) {
    navigator.clipboard.writeText($("#snip-" + copy.dataset.copy).textContent);
    toast("copied"); return;
  }
  const og = e.target.closest("[data-open-group]");
  if (og) { e.preventDefault(); gotoView("queue"); openDetail(og.dataset.openGroup); $("#drawer").classList.add("open"); return; }
  const dl = e.target.closest("[data-dl-clear]");
  if (dl) { state.dlGroup = null; render(); return; }

  const exp = e.target.closest("[data-exp]");
  if (exp) {
    const id = exp.dataset.exp;
    state.expanded.has(id) ? state.expanded.delete(id) : state.expanded.add(id);
    render(); return;
  }
  const sv = e.target.closest("[data-save-spec]");
  if (sv) {
    try {
      const body = JSON.parse($(`[data-spec="${sv.dataset.saveSpec}"]`).value);
      const sc = await post("/schedules", body);
      toast(`schedule saved: ${sc.id}`); state.expanded.delete("__new"); state.shifts = {}; refresh();
    } catch (err) { toast("invalid json"); }
    return;
  }
  const sp = e.target.closest("[data-save-pol]");
  if (sp) {
    try {
      const body = JSON.parse($(`[data-pol="${sp.dataset.savePol}"]`).value);
      const p = await post("/policies", body);
      toast(`policy saved: ${p.id}`); state.expanded.delete("__newpol"); refresh();
    } catch (err) { toast("invalid json"); }
    return;
  }
  if (e.target.closest("[data-add-user]")) {
    const name = $("[data-u-name]").value.trim();
    if (!name) { toast("name required"); return; }
    await post("/users", { name, email: $("[data-u-email]").value.trim(), telegram_id: $("[data-u-tg]").value.trim() });
    toast(`user ${name} added`); refresh(); return;
  }
  if (e.target.closest("[data-add-sil]")) {
    const k = $("[data-s-key]").value.trim(), v = $("[data-s-val]").value.trim();
    if (!k || !v) { toast("matcher key + value required"); return; }
    const mins = +$("[data-s-mins]").value;
    await post("/silences", {
      matchers: { [k]: v }, comment: $("[data-s-comment]").value.trim(),
      ends_at: new Date(Date.now() + mins * 6e4).toISOString(),
    });
    toast(`silenced ${k}=${v}`); refresh(); return;
  }
  const ds = e.target.closest("[data-del-sil]");
  if (ds) { await del(`/silences/${ds.dataset.delSil}`); toast("silence deleted"); refresh(); return; }

  const ovf = e.target.closest("[data-ov-form]");
  if (ovf) { $(`[data-ov-panel="${ovf.dataset.ovForm}"]`).innerHTML = overrideForm(ovf.dataset.ovForm); return; }
  if (e.target.closest("[data-ov-cancel]")) { e.target.closest("[data-ov-panel]").innerHTML = ""; return; }
  const ovs = e.target.closest("[data-ov-save]");
  if (ovs) {
    const p = ovs.closest("[data-ov-panel]");
    const st = p.querySelector("[data-ov-start]").value, en = p.querySelector("[data-ov-end]").value;
    if (!st || !en) { toast("start + end required"); return; }
    const r = await post(`/schedules/${ovs.dataset.ovSave}/overrides`, {
      user: p.querySelector("[data-ov-user]").value,
      start: new Date(st).toISOString(), end: new Date(en).toISOString(),
    });
    if (r.error) { toast(r.error); return; }
    toast("override saved"); state.shifts = {}; refresh(); return;
  }

  const silSel = e.target.closest("[data-act-sil]");
  const actEl = e.target.closest("[data-act]");
  if (actEl) {
    const { act: a, id } = actEl.dataset;
    if (a === "silence") { await act("silence", id, +actEl.dataset.min || 60); }
    else { await act(a, id); if (a === "delete" || a === "resolve") closeDetail(); }
    return;
  }
  const chipEl = e.target.closest(".chip");
  if (chipEl) { state.filter = chipEl.dataset.filter; state.sel = 0; render(); return; }
  if (e.target.closest("[data-dw='close']")) { closeDetail(); return; }
  const row = e.target.closest("tr.row[data-id]");
  if (row && !e.target.closest("button,select,a")) {
    const i = $$("tr.row[data-id]").indexOf(row);
    state.sel = i;
    openDetail(row.dataset.id);
    $("#drawer").classList.add("open");
    render(); return;
  }
});

document.addEventListener("change", async e => {
  const s = e.target.closest("[data-act-sil]");
  if (s && s.value) { await act("silence", s.dataset.actSil, +s.value); }
});

document.addEventListener("keydown", e => {
  if (state.pal.open) {
    if (e.key === "Escape") { closePalette(); e.preventDefault(); }
    else if (e.key === "ArrowDown") { state.pal.idx = Math.min(state.pal.idx + 1, (state.pal.shown?.length || 1) - 1); updatePalList($("#pal-in").value); e.preventDefault(); }
    else if (e.key === "ArrowUp") { state.pal.idx = Math.max(state.pal.idx - 1, 0); updatePalList($("#pal-in").value); e.preventDefault(); }
    else if (e.key === "Enter") { const it = state.pal.shown[state.pal.idx]; closePalette(); it && it.run(); e.preventDefault(); }
    return;
  }
  if (e.target.matches("input,textarea,select")) return;
  if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); openPalette(); return; }
  if (e.key === "/") { e.preventDefault(); openPalette(); return; }
  if (e.key === "Escape") { closeDetail(); return; }

  const vi = "12345678".indexOf(e.key);
  if (vi >= 0 && vi < VIEWS.length) { gotoView(VIEWS[vi]); return; }

  const list = filteredGroups();
  if (e.key === "j") state.sel = Math.min(state.sel + 1, list.length - 1);
  else if (e.key === "k") state.sel = Math.max(state.sel - 1, 0);
  else if (e.key === "Enter") { const g = list[state.sel]; if (g) { openDetail(g.id); $("#drawer").classList.add("open"); } return; }
  else if (e.key === "a") { const g = list[state.sel]; if (g?.status === "firing") act("ack", g.id); return; }
  else if (e.key === "r") { const g = list[state.sel]; if (g && g.status !== "resolved") act("resolve", g.id); return; }
  else if (e.key === "s") { const g = list[state.sel]; if (g && g.status !== "resolved") act("silence", g.id, 60); return; }
  else return;
  render();
});

setInterval(() => { $("#clock").textContent = new Date().toISOString().slice(11, 19) + " UTC"; }, 1000);
setInterval(refresh, 3000);
refresh();
