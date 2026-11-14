import { Policy, Schedule, Target, useList } from "../api";
import { Link, useNavigate } from "react-router-dom";
import { uname } from "../util";

export default function Policies() {
  const policies = useList<Policy[]>("/policies", "/policies", 60000);
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const nav = useNavigate();
  const tgt = (t: Target) =>
    t.kind === "schedule" ? "on-call:" + (schedules.data?.find(s => s.id === t.schedule_id)?.name || "?")
      : t.kind === "user" ? "user:" + uname(t.user_id || "")
      : t.kind === "team" ? "team:" + t.to
      : t.kind + (t.to ? ":" + t.to : "");
  return (
    <>
      <div className="tb"><b>{(policies.data || []).length} policies</b>
        <Link className="btn xs accent" to="/policies/new">+ new policy</Link></div>
      <div className="tblwrap"><table>
        <thead><tr><th>name</th><th>service</th><th>flow</th><th style={{ width: 60 }}></th></tr></thead>
        <tbody>{(policies.data || []).map(p => (
          <tr key={p.id} className="row" data-id={p.id} onClick={() => nav("/policies/" + p.id)}>
            <td>{p.name}{p.default && <span className="tag" style={{ marginLeft: 6 }}>default</span>}</td>
            <td className="svc">{p.service || "—"}</td>
            <td className="stepflow">{p.steps.map((s, i) => (
              <span key={i}>{i > 0 && <b> → +{s.wait_seconds}s → </b>}
                {s.targets.map(tgt).join(" + ")}</span>))}
              {p.repeat && <b> ↻ repeat</b>}</td>
            <td><Link className="btn xs ghost" to={"/policies/" + p.id}>edit</Link></td>
          </tr>))}</tbody>
      </table></div>
      {!policies.data?.length && <div className="empty">no policies — <Link to="/policies/new">create one</Link> so alerts know who to page</div>}
    </>
  );
}
