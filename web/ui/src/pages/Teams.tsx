import { useState } from "react";
import { Team, User, useList, post, del } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";

export default function Teams() {
  const teams = useList<Team[]>("teams", "/teams", 60000);
  const users = useList<User[]>("users", "/users", 60000);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [pick, setPick] = useState<string[]>([]);
  const un = (id: string) => users.data?.find(u => u.id === id)?.name || id;

  return (
    <>
      <div className="tb"><b>{(teams.data || []).length} teams</b></div>
      <div className="tblwrap"><table>
        <thead><tr><th>name</th><th>members</th><th></th></tr></thead>
        <tbody>{(teams.data || []).map(t => (
          <tr key={t.id} className="row"><td>{t.name}</td>
            <td className="muted">{t.user_ids.map(un).join(", ") || "—"}</td>
            <td><button className="btn xs danger" onClick={async () => { await del("/teams/" + t.id); qc.invalidateQueries(); }}>✕</button></td>
          </tr>))}</tbody>
      </table></div>
      <form className="form" onSubmit={async e => {
        e.preventDefault();
        await post("/teams", { name, user_ids: pick });
        toast("team created"); setName(""); setPick([]); qc.invalidateQueries();
      }}>
        <b>new team</b>
        <input className="in xs" placeholder="name" required value={name} onChange={e => setName(e.target.value)} />
        {(users.data || []).map(u => (
          <label key={u.id} style={{ fontSize: 12, display: "flex", gap: 4, alignItems: "center" }}>
            <input type="checkbox" checked={pick.includes(u.id)} onChange={e => setPick(x => e.target.checked ? [...x, u.id] : x.filter(i => i !== u.id))} />{u.name}
          </label>))}
        <button className="btn xs accent">create</button>
      </form>
      <div className="muted" style={{ fontSize: 11, marginTop: 10 }}>policies can target a team — every member gets paged through their personal rules</div>
    </>
  );
}
