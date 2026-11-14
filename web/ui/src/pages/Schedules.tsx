import { Schedule, User, useList } from "../api";
import { Link } from "react-router-dom";
import { uname, minToHM, days } from "../util";

export default function Schedules() {
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const users = useList<User[]>("users", "/users", 60000);
  const un = (id: string) => users.data?.find(u => u.id === id)?.name || uname(id);

  return (
    <>
      <div className="tb"><b>{(schedules.data || []).length} schedules</b>
        <Link className="btn xs accent" to="/schedules/new">+ new schedule</Link></div>
      <div className="tblwrap"><table>
        <thead><tr><th>name</th><th>layers</th><th>overrides</th><th></th></tr></thead>
        <tbody>{(schedules.data || []).map(s => (
          <tr key={s.id} className="row" data-id={s.id} onClick={e => { if (!(e.target as HTMLElement).closest("a")) location.hash = ""; }}>
            <td><Link to={"/schedules/" + s.id}>{s.name}</Link></td>
            <td className="muted" style={{ fontSize: 12 }}>{s.spec.layers.map((l, i) => (
              <div key={i}><b style={{ color: "var(--text-primary)" }}>{l.users.map(un).join(" → ")}</b> · {fmtPeriod(l.period)}
                {l.windows?.length ? " · " + l.windows.map(w => `${days[w.weekday]} ${minToHM(w.start_min)}-${minToHM(w.end_min)}`).join(", ") : " · 24/7"}</div>
            ))}</td>
            <td className="num mono muted">{(s.spec.overrides || []).length || ""}</td>
            <td><Link className="btn xs ghost" to={"/schedules/" + s.id}>edit</Link></td>
          </tr>))}</tbody>
      </table></div>
      {!schedules.data?.length && <div className="empty">no schedules — <Link to="/schedules/new">create the first one</Link></div>}
    </>
  );
}
const fmtPeriod = (ns: number) => {
  const h = ns / 3600e9;
  return h % 168 === 0 ? (h / 168) + "w" : h % 24 === 0 ? (h / 24) + "d" : h + "h";
};
