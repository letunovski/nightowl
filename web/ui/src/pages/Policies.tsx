import { Policy, useList } from "../api";
import { Link } from "react-router-dom";

export default function Policies() {
  const policies = useList<Policy[]>("/policies", "/policies", 60000);
  return (
    <>
      <div className="tb"><b>{(policies.data || []).length} policies</b>
        <Link className="btn xs accent" to="/policies/new">+ new policy</Link></div>
      <div className="tblwrap"><table>
        <thead><tr><th>name</th><th>service</th><th>flow</th><th></th></tr></thead>
        <tbody>{(policies.data || []).map(p => (
          <tr key={p.id} className="row">
            <td><Link to={"/policies/" + p.id}>{p.name}</Link>{p.default && <span className="tag" style={{ marginLeft: 6 }}>default</span>}</td>
            <td className="svc">{p.service || "—"}</td>
            <td className="stepflow">{p.steps.map((s, i) => (
              <span key={i}>{i > 0 && <b> → +{s.wait_seconds}s → </b>}{i === 0 && ""}
                {s.targets.map(t => t.kind + (t.to ? ":" + t.to : t.schedule_id ? "·sched" : t.user_id ? "·" + t.user_id.replace(/^usr_/, "") : "")).join("+")}</span>))}
              {p.repeat && <b> ↻ repeat</b>}</td>
            <td><Link className="btn xs ghost" to={"/policies/" + p.id}>edit</Link></td>
          </tr>))}</tbody>
      </table></div>
      {!policies.data?.length && <div className="empty">no policies — <Link to="/policies/new">create one</Link> so alerts know who to page</div>}
    </>
  );
}
