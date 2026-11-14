import { useState } from "react";
import { useParams, Link } from "react-router-dom";
import { get, post, del, IncidentDetail as T, useList } from "../api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fmtT, age, fmtHM } from "../util";
import { STATUS } from "./Incidents";
import { toast } from "../components/Toasts";

const FLOW = ["investigating", "identified", "mitigating", "monitoring", "resolved"];

export default function IncidentDetail() {
  const { id } = useParams();
  const qc = useQueryClient();
  const d = useQuery({ queryKey: ["incident", id], queryFn: () => get<T>(`/incidents/${id}`), refetchInterval: 3000 });
  const groups = useList<{ id: string; title: string; status: string; service: string; severity: string; last_alert_at: string }[]>("groups", "/groups", 5000);
  const [upd, setUpd] = useState("");
  const [pick, setPick] = useState("");
  if (!d.data) return <div className="spin">loading…</div>;
  const inc = d.data.incident;
  const linked = new Set(d.data.groups.map(g => g.id));
  const candidates = (groups.data || []).filter(g => g.status !== "resolved" && !linked.has(g.id));
  const refresh = () => { qc.invalidateQueries(); };

  const setStatus = async (st: string) => { await post(`/incidents/${id}`, { status: st }); refresh(); };

  return (
    <>
      <div className="tb">
        <Link to="/incidents" className="muted">‹ incidents</Link>
        <b style={{ fontSize: 15 }}>{inc.title}</b>
        <span className={"sev " + STATUS[inc.status]?.cls}>{STATUS[inc.status]?.label}</span>
        <span className="muted mono" style={{ marginLeft: "auto" }}>opened {fmtT(inc.created_at)} · cmdr {inc.commander || "unassigned"}</span>
      </div>
      <div className="stepflow" style={{ margin: "0 0 16px", display: "flex", gap: 6 }}>
        {FLOW.map((st, i) => {
          const cur = FLOW.indexOf(inc.status);
          return <button key={st} className={"btn xs" + (i === cur ? " accent" : i < cur ? " ghost" : "")}
            style={i < cur ? { opacity: 0.5 } : {}} onClick={() => setStatus(st)}>{STATUS[st].label}</button>;
        })}
      </div>
      <div className="grid2">
        <div className="panel"><h3>linked alerts ({d.data.groups.length})
          <select className="in xs" value={pick} onChange={async e => {
            if (!e.target.value) return;
            await post(`/incidents/${id}/alerts`, { group_id: e.target.value });
            toast("alert linked"); setPick(""); refresh();
          }}><option value="">+ link alert…</option>
            {candidates.map(g => <option key={g.id} value={g.id}>{g.title.slice(0, 40)} · {g.service}</option>)}</select></h3>
          <div className="tblwrap" style={{ border: 0, borderRadius: 0 }}>
            <table><tbody>
              {d.data.groups.map(g => (
                <tr key={g.id} className="row">
                  <td><span className={"dot " + (g.status === "firing" ? "firing" : g.status === "acked" ? "acked" : "ok")} /></td>
                  <td className={"sev " + g.severity}>{g.severity}</td>
                  <td className="title">{g.title}</td>
                  <td className="svc">{g.service}</td>
                  <td className="age mono">{age(g.last_alert_at)}</td>
                  <td><button className="btn xs" onClick={async () => { await del(`/incidents/${id}/alerts/${g.id}`); refresh(); }}>unlink</button></td>
                </tr>))}
              {!d.data.groups.length && <tr><td className="muted" style={{ padding: 14 }}>no alerts linked — link firing groups from the dropdown or the queue drawer</td></tr>}
            </tbody></table>
          </div>
        </div>
        <div className="panel"><h3>timeline / updates</h3>
          <div className="body" style={{ display: "flex", gap: 8, borderBottom: "1px solid var(--line)" }}>
            <input className="in" style={{ flex: 1 }} placeholder="status update — what do we know?" value={upd}
              onChange={e => setUpd(e.target.value)}
              onKeyDown={async e => { if (e.key === "Enter" && upd.trim()) { await post(`/incidents/${id}/updates`, { text: upd }); setUpd(""); refresh(); } }} />
            <button className="btn xs accent" onClick={async () => { if (!upd.trim()) return; await post(`/incidents/${id}/updates`, { text: upd }); setUpd(""); refresh(); }}>post</button>
          </div>
          <div className="body">
            {[...d.data.updates].reverse().map(u => (
              <div className="tl" key={u.id}>
                <span className="tl-t mono">{fmtHM(u.created_at)}</span><span className="dot info" />
                <div><b>{u.author}</b> <span>{u.text}</span></div>
              </div>))}
            <div className="tl"><span className="tl-t mono">{fmtHM(inc.created_at)}</span><span className="dot ok" /><div className="muted">incident declared</div></div>
            {!d.data.updates.length && <div className="muted" style={{ marginTop: 4 }}>post updates as the response progresses — this is the audit trail</div>}
          </div>
        </div>
      </div>
    </>
  );
}
