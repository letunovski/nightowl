import { useState } from "react";
import { Link } from "react-router-dom";
import { Incident, useList, post } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { fmtT, age } from "../util";
import { toast } from "../components/Toasts";

export const STATUS: Record<string, { cls: string; label: string }> = {
  investigating: { cls: "critical", label: "investigating" },
  identified: { cls: "warning", label: "identified" },
  mitigating: { cls: "info", label: "mitigating" },
  monitoring: { cls: "info", label: "monitoring" },
  resolved: { cls: "resolved", label: "resolved" },
};

export default function Incidents() {
  const inc = useList<Incident[]>("incidents", "/incidents", 5000);
  const qc = useQueryClient();
  const [title, setTitle] = useState("");
  const open = (inc.data || []).filter(i => i.status !== "resolved");
  const closed = (inc.data || []).filter(i => i.status === "resolved");

  const row = (i: Incident) => (
    <tr key={i.id} className="row" data-id={i.id} onClick={() => location.hash = ""}>
      <td><span className={"sev " + STATUS[i.status]?.cls}>{STATUS[i.status]?.label || i.status}</span></td>
      <td className="title"><Link to={"/incidents/" + i.id}>{i.title}</Link></td>
      <td className="mono muted">{i.commander || "—"}</td>
      <td className="mono muted">{i.id.slice(0, 10)}</td>
      <td className="age mono">{i.status === "resolved" ? fmtT(i.resolved_at) : age(i.created_at)}</td>
      <td><Link className="btn xs ghost" to={"/incidents/" + i.id}>open</Link></td>
    </tr>
  );

  return (
    <>
      <div className="tb"><b>{open.length} active</b><span className="muted">war rooms — group related alerts, track status, post updates</span></div>
      <div className="tblwrap"><table>
        <thead><tr><th>status</th><th>incident</th><th>commander</th><th>id</th><th>{closed.length ? "age/resolved" : "age"}</th><th></th></tr></thead>
        <tbody>{open.map(row)}{closed.map(row)}</tbody>
      </table></div>
      {!inc.data?.length && <div className="empty">no incidents — when alerts correlate, declare one and run the response here</div>}
      <form className="form" onSubmit={async e => {
        e.preventDefault();
        await post("/incidents", { title });
        toast("incident declared"); setTitle(""); qc.invalidateQueries();
      }}>
        <b>declare incident</b>
        <input className="in" style={{ width: 320 }} placeholder="what's on fire? e.g. payments-api 5xx spike" required value={title} onChange={e => setTitle(e.target.value)} />
        <button className="btn xs accent">declare</button>
      </form>
    </>
  );
}
