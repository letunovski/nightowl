import { useState, useEffect } from "react";
import { Group, Policy, Schedule, Stats, useList, post, del } from "../api";
import { age, until, isZero, fmtSecs } from "../util";
import Drawer from "../components/Drawer";
import IncidentDrawer from "../components/IncidentDrawer";
import { toast } from "../components/Toasts";
import { useLang, t } from "../i18n";

const sil = (g: Group) => g.silenced_until && new Date(g.silenced_until) > new Date();

export default function Queue() {
  const groups = useList<Group[]>("groups", "/groups");
  const policies = useList<Policy[]>("policies", "/policies");
  const schedules = useList<Schedule[]>("schedules", "/schedules", 30000);
  const stats = useList<Stats>("stats", "/stats");
  const [filter, setFilter] = useState("open");
  const [q, setQ] = useState("");
  const [detail, setDetail] = useState<string | null>(null);
  const [inc, setInc] = useState<string | null>(null);
  const [sel, setSel] = useState(0);
  useLang();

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
  // j/k navigate · enter opens · a/r/x act on selected
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.matches("input,textarea,select") || e.ctrlKey || e.metaKey) return;
      const g = list[sel];
      if (e.key === "j") setSel(i => Math.min(i + 1, list.length - 1));
      else if (e.key === "k") setSel(i => Math.max(i - 1, 0));
      else if (e.key === "Enter" && g) setDetail(g.id);
      else if (e.key === "a" && g?.status === "firing") act("ack", g.id);
      else if (e.key === "r" && g && g.status !== "resolved") act("resolve", g.id);
      else if (e.key === "x" && g && g.status !== "resolved") act("silence", g.id);
      else if (e.key === "Escape") setDetail(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [list, sel]);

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
          {chip("open", open.filter(g => !silenced.includes(g)).length, "info", t("q.open"))}
          {chip("firing", gs.filter(g => g.status === "firing").length, "firing", t("q.firing"))}
          {chip("acked", gs.filter(g => g.status === "acked").length, "acked", t("q.acked"))}
          {chip("silenced", silenced.length, "muted", t("q.silenced"))}
          {chip("resolved", gs.filter(g => g.status === "resolved").length, "ok", t("q.resolved"))}
          {chip("all", gs.length, "info", t("q.all"))}
        </div>
        <div className="qmeta">
          <span className="muted">mtta <b className="mono">{fmtSecs(stats.data?.mtta_seconds)}</b></span>
          <span className="muted">mttr <b className="mono">{fmtSecs(stats.data?.mttr_seconds)}</b></span>
          <input className="in qin" type="search" placeholder={t("q.filter")} value={q} onChange={e => setQ(e.target.value)} aria-label="Filter alerts" />
        </div>
      </div>
      {!list.length ? <div className="empty">{t("q.clear")}</div> : (
        <div className="tblwrap"><table className="q-tbl">
          <thead><tr><th style={{ width: 34 }}></th><th style={{ width: 88 }}>sev</th><th>alert</th><th style={{ width: 130 }}>service</th><th className="num" style={{ width: 36 }}></th><th style={{ width: 84 }}>age</th><th style={{ width: 280 }}>escalation</th><th style={{ width: 226 }}></th></tr></thead>
          <tbody>{list.map((g, i) => {
            const p = pol(g);
            return (
              <tr key={g.id} className={"row sev-" + g.severity + (i === sel ? " sel" : "")} data-id={g.id} onClick={() => setDetail(g.id)}>
                <td><span className={"dot " + (g.status === "firing" ? "firing" : g.status === "acked" ? "acked" : "ok")} /></td>
                <td className={"sev " + g.severity}>{g.severity}</td>
                <td className="title">{g.title}{sil(g) && <span className="muted"> (silenced)</span>}<span className="gid">{g.id.slice(0, 10)}</span></td>
                <td className="svc">{g.service || "—"}</td>
                <td className="num mono">{g.alert_count > 1 ? "×" + g.alert_count : ""}</td>
                <td className="age mono">{age(g.last_alert_at)}</td>
                <td className="esc">{escText(g)}
                  <div className="escbar">{(p?.steps || []).map((_, j) =>
                    <i key={j} className={g.status === "resolved" || j < g.step_index ? "done" : "" + (isZero(g.step_due_at) && g.status === "firing" ? " exh" : "")} />)}
                  </div></td>
                <td onClick={e => e.stopPropagation()}><div className="row-actions">
                  {g.status === "firing" && <button className="btn xs" onClick={() => act("ack", g.id)}>{t("a.ack")}</button>}
                  {g.status !== "resolved" && <>
                    <button className="btn xs" onClick={() => act("silence", g.id)}>{t("a.silence")}</button>
                    <button className="btn xs accent" onClick={() => act("resolve", g.id)}>{t("a.resolve")}</button></>}
                  {g.status === "resolved" && <button className="btn xs danger" onClick={async () => { await del(`/groups/${g.id}`); groups.refetch(); }}>del</button>}
                </div></td>
              </tr>
            );
          })}</tbody></table></div>
      )}
      {detail && <Drawer id={detail} policies={policies.data || []} schedules={schedules.data || []}
        close={() => setDetail(null)} onInc={setInc} />}
      {inc && <IncidentDrawer id={inc} close={() => setInc(null)} />}
    </>
  );
}
