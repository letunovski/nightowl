import { useState } from "react";
import { Team, User, useList, post, del } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import Select from "../components/Select";

export default function Teams() {
  const teams = useList<Team[]>("teams", "/teams", 60000);
  const users = useList<User[]>("users", "/users", 60000);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [pick, setPick] = useState<string[]>([]);
  const un = (id: string) => users.data?.find(u => u.id === id)?.name || id;
  const setMembers = async (t: Team, ids: string[]) => {
    await post("/teams", { id: t.id, name: t.name, user_ids: ids });
    qc.invalidateQueries();
  };

  return (
    <>
      <div className="tb"><b>{(teams.data || []).length} teams</b></div>
      <div className="tblwrap"><table>
        <thead><tr><th>name</th><th>members</th><th></th></tr></thead>
        <tbody>{(teams.data || []).map(t => (
          <tr key={t.id} className="row"><td>{t.name}</td>
            <td>{t.user_ids.map(uid => (
              <span className="uchip" key={uid}>{un(uid)}
                <button aria-label="remove" onClick={() => setMembers(t, t.user_ids.filter(x => x !== uid))}>✕</button>
              </span>))}
              <Select value="" placeholder="+ member"
                options={(users.data || []).filter(u => !t.user_ids.includes(u.id)).map(u => ({ value: u.id, label: u.name }))}
                onChange={v => { if (v) setMembers(t, [...t.user_ids, v]); }} /></td>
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
