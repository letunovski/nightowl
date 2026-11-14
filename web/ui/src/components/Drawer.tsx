import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { get, post, del, GroupDetail, Group, Policy, Schedule, Incident } from "../api";
import { fmtT, age, until, isZero, userColor, uname } from "../util";
import { toast } from "./Toasts";

const kv = (k: string, v: React.ReactNode) =>
  <div className="kv" key={k}><span>{k}</span><span className="mono">{v}</span></div>;

function useDrawerWidth() {
  const [w, setW] = useState(() => {
    const v = +(localStorage.getItem("dw-w") || 0);
    return v >= 360 ? v : 460;
  });
  const grab = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX, startW = w;
    const move = (ev: MouseEvent) => {
      const nw = Math.round(Math.min(window.innerWidth * 0.92, Math.max(360, startW + startX - ev.clientX)));
      setW(nw);
      localStorage.setItem("dw-w", String(nw));
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };
  const dbl = () => {
    const nw = w <= 460 ? Math.round(window.innerWidth * 0.72) : 460;
    setW(nw);
    localStorage.setItem("dw-w", String(nw));
  };
  return { w, grab, dbl };
}

export default function Drawer({ id, policies, schedules, close }: {
  id: string; policies: Policy[]; schedules: Schedule[]; close: () => void;
}) {
  const qc = useQueryClient();
  const d = useQuery({ queryKey: ["group", id], queryFn: () => get<GroupDetail>(`/groups/${id}`), refetchInterval: 3000 });
  const inc = useQuery({ queryKey: ["incidents"], queryFn: () => get<Incident[]>("/incidents"), refetchInterval: 10000 });
  const refresh = () => qc.invalidateQueries();
  const { w, grab, dbl } = useDrawerWidth();
  const grip = (
    <div className="dw-grab" role="separator" aria-orientation="vertical" aria-label="resize drawer"
      onMouseDown={grab} onDoubleClick={dbl} title="drag to resize · double-click to toggle" />
  );
  if (!d.data) return (
    <div className="drawer" style={{ width: w }}>{grip}<div className="dw"><div className="dw-head">
      <span className="dw-title muted">loading…</span>
      <button className="btn xs" onClick={close} aria-label="Close">✕</button>
    </div></div></div>);
  const g = d.data.group;
  const pol = policies.find(p => p.id === g.policy_id);

  const act = async (a: string) => {
    if (a === "ack") await post(`/groups/${id}/ack`, { by: "you" });
    if (a === "resolve") await post(`/groups/${id}/resolve`, { by: "you" });
    if (a === "delete") { await del(`/groups/${id}`); close(); }
    toast(`${a} → ${id.slice(0, 12)}…`);
    refresh();
  };

  const tl = [
    ...(d.data.events || []).map(e => ({ t: e.received_at, el: (
      <div className="tl" key={"e" + e.id}><span className="tl-t mono">{new Date(e.received_at).toLocaleTimeString("en-GB")}</span>
        <span className={"dot " + (e.status === "firing" ? "firing" : e.status === "resolved" ? "ok" : "info")} />
        <div>alert <b>{e.status}</b> received
          {!!e.payload && e.payload !== "{}" && <details><summary className="muted mono">payload</summary><pre className="mono">{pretty(e.payload)}</pre></details>}
        </div></div>) })),
    ...(d.data.notifications || []).map(n => ({ t: n.sent_at, el: (
      <div className="tl" key={"n" + n.id}><span className="tl-t mono">{new Date(n.sent_at).toLocaleTimeString("en-GB")}</span>
        <span className={"dot " + (n.status === "ok" ? "info" : "firing")} />
        <div>notified <b>{n.channel}</b> → <span className="mono">{n.target}</span> · step {n.step + 1}
          {n.status !== "ok" && <span className="sev critical"> {n.status}: {n.error}</span>}
        </div></div>) })),
  ].sort((a, b) => +new Date(b.t) - +new Date(a.t)).map(x => x.el);

  return (
    <div className="drawer" role="dialog" aria-label="Alert detail" style={{ width: w }}>
      {grip}
      <div className="dw">
        <div className="dw-head">
          <span className={"dot " + (g.status === "firing" ? "firing" : g.status === "acked" ? "acked" : "ok")} />
          <span className={"sev " + g.severity}>{g.severity}</span>
          <span className="dw-title">{g.title}</span>
          <button className="btn xs" onClick={close} aria-label="Close">✕</button>
        </div>
        <div className="dw-actions">
          {g.status === "firing" && <button className="btn xs" onClick={() => act("ack")}>ack</button>}
          {g.status !== "resolved" && <>
            <select className="in xs" defaultValue="" onChange={e => { if (e.target.value) post(`/groups/${id}/silence`, { minutes: +e.target.value }).then(refresh); e.target.value = ""; }}>
              <option value="">silence…</option><option value="30">30m</option><option value="60">1h</option>
              <option value="120">2h</option><option value="480">8h</option><option value="1440">24h</option>
            </select>
            <button className="btn xs accent" onClick={() => act("resolve")}>resolve</button>
          </>}
          {g.status === "resolved" && <button className="btn xs danger" onClick={() => act("delete")}>delete group</button>}
          {g.incident_id ? <a className="btn xs ghost" href={"/incidents/" + g.incident_id}>→ incident</a>
            : <select className="in xs" defaultValue="" onChange={async e => {
                if (!e.target.value) return;
                if (e.target.value === "new") {
                  const t = prompt("incident title", g.title);
                  if (!t) { e.target.value = ""; return; }
                  const ni = await post<Incident>("/incidents", { title: t });
                  await post(`/incidents/${ni.id}/alerts`, { group_id: id });
                } else await post(`/incidents/${e.target.value}/alerts`, { group_id: id });
                e.target.value = ""; toast("linked to incident"); refresh();
              }}><option value="">→ incident…</option>
                <option value="new">declare new…</option>
                {(inc.data || []).filter(i => i.status !== "resolved").map(i => <option key={i.id} value={i.id}>{i.title.slice(0, 34)}</option>)}</select>}
        </div>
        <div className="dw-sec"><h4>escalation — {pol ? pol.name : "none"}</h4><Stepper g={g} pol={pol} schedules={schedules} /></div>
        <div className="dw-sec"><h4>detail</h4>
          {kv("id", g.id)}{kv("fingerprint", g.fingerprint.slice(0, 24))}
          {kv("service", g.service || "—")}{kv("status", g.status)}
          {kv("alerts", "×" + g.alert_count)}{kv("created", fmtT(g.created_at))}
          {kv("last alert", age(g.last_alert_at) + " ago")}
          {g.acked_by && kv("acked by", g.acked_by)}
          {g.silenced_until && new Date(g.silenced_until) > new Date() && kv("silenced until", fmtT(g.silenced_until))}
        </div>
        {!!Object.keys(g.labels || {}).length && <div className="dw-sec"><h4>labels</h4>
          <table className="mini"><tbody>{Object.entries(g.labels).map(([k, v]) => <tr key={k}><td className="mono">{k}</td><td className="mono">{v}</td></tr>)}</tbody></table></div>}
        {!!Object.keys(g.annotations || {}).length && <div className="dw-sec"><h4>annotations</h4>
          <table className="mini"><tbody>{Object.entries(g.annotations).map(([k, v]) => <tr key={k}><td className="mono">{k}</td><td>{v}</td></tr>)}</tbody></table></div>}
        <div className="dw-sec"><h4>timeline</h4>{tl.length ? tl : <div className="muted">no events</div>}</div>
      </div>
    </div>
  );
}

function Stepper({ g, pol, schedules }: { g: Group; pol?: Policy; schedules: Schedule[] }) {
  if (!pol?.steps.length) return <div className="muted">no policy attached</div>;
  const exhausted = g.status === "firing" && isZero(g.step_due_at);
  return (
    <div className="stepper">
      {pol.steps.map((s, i) => {
        const cls = i < g.step_index || exhausted ? "done" : i === g.step_index ? "now" : "next";
        return (
          <div className={"step " + cls} key={i}>
            <span className="step-dot" />
            <span className="step-wait mono">{i === 0 ? "now" : "+" + s.wait_seconds + "s"}</span>
            <span>{s.targets.map(t =>
              t.kind === "schedule" ? "on-call:" + (schedules.find(x => x.id === t.schedule_id)?.name || t.schedule_id)
              : t.kind === "user" ? uname(t.user_id || "")
              : t.kind + (t.to ? ":" + t.to : "")).join(" + ")}</span>
            {cls === "now" && !exhausted && <span className="muted">{until(g.step_due_at) || "due"}</span>}
          </div>
        );
      })}
      {exhausted && <div className="step-exh muted" style={{ paddingLeft: 16 }}>policy exhausted</div>}
    </div>
  );
}

function pretty(p: unknown) {
  if (typeof p !== "string") return JSON.stringify(p, null, 1);
  try { return JSON.stringify(JSON.parse(p), null, 1); } catch { return p; }
}
export { userColor };
