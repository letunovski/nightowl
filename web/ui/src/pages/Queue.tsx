import { useState } from "react";
import { Group, Policy, Schedule, Stats, useList, post, del } from "../api";
import { age, until, isZero, fmtSecs } from "../util";
import Drawer from "../components/Drawer";
import { toast } from "../components/Toasts";

const sil = (g: Group) => g.silenced_until && new Date(g.silenced_until) > new Date();

export default function Queue() {
  const groups = useList<Group[]>("groups", "/groups");
  const policies = useList<Policy[]>("policies", "/policies");
  const schedules = useList<Schedule[]>("schedules", "/schedules", 30000);
  const stats = useList<Stats>("stats", "/stats");
  const [filter, setFilter] = useState("open");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<string | null>(null);

  const gs = groups.data || [];
  const open = gs.filter(g => g.status !== "resolved");
  const silenced = open.filter(sil);
  let list = filter === "all" ? gs
    : filter === "resolved" ? gs.filter(g => g.status === "resolved")
    : filter === "silenced" ? silenced
    : filter === "firing" ? gs.filter(g => g.status === "firing")
    : filter === "acked" ? gs.filter(g => g.status === "acked")
    : open.filter(g => !silenced.includes(g));
  if (q) list = list.filter(g => (g.title + " " + g.service + " " + g.id).toLowerCase().includes(q.toLowerCase()));

  const pol = (g: Group) => (policies.data || []).find(p => p.id === g.policy_id);
  const escText = (g: Group) => {
    const p = pol(g);
    if (g.status === "resolved") return <span className="muted">resolved {age(g.resolved_at)} ago</span>;
    if (sil(g)) return <span className="muted">silenced {until(g.silenced_until)}</span>;
    if (g.status === "acked") return <>acked by <b>{g.acked_by || "?"}</b> {age(g.acked_at)} ago</>;
    if (!p?.steps.length) return <span className="muted">no escalation policy</span>;
    if (isZero(g.step_due_at)) return <>step <b>{g.step_index}/{p.steps.length}</b> — exhausted, awaiting human</>;
    return <>step <b>{g.step_index + 1}/{p.steps.length}</b> · next in {until(g.step_due_at) || "now"}</>;
  };
  const act = async (a: string, id: string) => {
    if (a === "ack") await post(`/groups/${id}/ack`, { by: "you" });
    if (a === "resolve") await post(`/groups/${id}/resolve`, { by: "you" });
    if (a === "silence") await post(`/groups/${id}/silence`, { minutes: 60 });
    toast(`${a} → ${id.slice(0, 12)}…`);
    groups.refetch();
  };

  const chip = (k: string, n: number, cls: string, label: string) => (
    <div key={k} className={"chip" + (filter === k ? " active" : "")} onClick={() => setFilter(k)} role="button" tabIndex={0}>
      <span className={"dot " + cls} /><span className="num">{n}</span>{label}
    </div>
  );

  return (
    <>
      <div className="qhead">
        <div className="stats">
          {chip("firing", gs.filter(g => g.status === "firing").length, "firing", "firing")}
          {chip("acked", gs.filter(g => g.status === "acked").length, "acked", "acked")}
          {chip("silenced", silenced.length, "muted", "silenced")}
          {chip("resolved", gs.filter(g => g.status === "resolved").length, "ok", "resolved")}
          {chip("all", gs.length, "info", "all")}
        </div>
        <div className="qmeta">
          <span className="muted">mtta <b className="mono">{fmtSecs(stats.data?.mtta_seconds)}</b></span>
          <span className="muted">mttr <b className="mono">{fmtSecs(stats.data?.mttr_seconds)}</b></span>
          <input className="in qin" type="search" placeholder="filter title / service / id" value={q} onChange={e => setQ(e.target.value)} aria-label="Filter alerts" />
        </div>
      </div>
      {!list.length ? <div className="empty">queue is clear — nothing is paging right now</div> : (
        <div className="tblwrap"><table>
          <thead><tr><th style={{ width: 16 }}></th><th>sev</th><th>alert</th><th>service</th><th className="num"></th><th>age</th><th style={{ width: 280 }}>escalation</th><th></th></tr></thead>
          <tbody>{list.map(g => {
            const p = pol(g);
            const pct = g.status === "resolved" ? 100 : p?.steps.length ? Math.min(100, g.step_index / p.steps.length * 100) : 0;
            return (
              <tr key={g.id} className="row" data-id={g.id} onClick={() => setDetail(g.id)}>
                <td><span className={"dot " + (g.status === "firing" ? "firing" : g.status === "acked" ? "acked" : "ok")} /></td>
                <td className={"sev " + g.severity}>{g.severity}</td>
                <td className="title">{g.title}{sil(g) && <span className="muted"> (silenced)</span>}</td>
                <td className="svc">{g.service || "—"}</td>
                <td className="num mono">{g.alert_count > 1 ? "×" + g.alert_count : ""}</td>
                <td className="age mono">{age(g.last_alert_at)}</td>
                <td className="esc">{escText(g)}<div className="escbar"><div style={{ width: pct + "%" }} /></div></td>
                <td onClick={e => e.stopPropagation()}><div className="row-actions">
                  {g.status === "firing" && <button className="btn xs" onClick={() => act("ack", g.id)}>ack</button>}
                  {g.status !== "resolved" && <>
                    <button className="btn xs" onClick={() => act("silence", g.id)}>silence</button>
                    <button className="btn xs accent" onClick={() => act("resolve", g.id)}>resolve</button></>}
                  {g.status === "resolved" && <button className="btn xs danger" onClick={async () => { await del(`/groups/${g.id}`); groups.refetch(); }}>del</button>}
                </div></td>
              </tr>
            );
          })}</tbody></table></div>
      )}
      {detail && <Drawer id={detail} policies={policies.data || []} schedules={schedules.data || []} close={() => setDetail(null)} />}
    </>
  );
}
