import { useState } from "react";
import { Team, User, useList, post, del } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import Select from "../components/Select";
import { Confirm } from "../components/Modal";
import EditDrawer from "../components/EditDrawer";
import { useLang, t } from "../i18n";

export default function Teams() {
  const teams = useList<Team[]>("teams", "/teams", 60000);
  const users = useList<User[]>("users", "/users", 60000);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [pick, setPick] = useState<string[]>([]);
  const [delT, setDel] = useState<Team | null>(null);
  const [nw, setNw] = useState(false);
  useLang();
  const un = (id: string) => users.data?.find(u => u.id === id)?.name || id;
  const setMembers = async (team: Team, ids: string[]) => {
    await post("/teams", { id: team.id, name: team.name, user_ids: ids });
    qc.invalidateQueries();
  };

  return (
    <>
      <div className="tb"><b>{(teams.data || []).length} {t("tm.count")}</b><button className="btn xs accent" onClick={() => setNw(true)}>{t("tm.new")}</button></div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("tm.name")}</th><th>{t("tm.members")}</th><th></th></tr></thead>
        <tbody>{(teams.data || []).map(team => (
          <tr key={team.id} className="row"><td>{team.name}</td>
            <td>{team.user_ids.map(uid => (
              <span className="uchip" key={uid}>{un(uid)}
                <button aria-label={t("a.remove")} onClick={() => setMembers(team, team.user_ids.filter(x => x !== uid))}>✕</button>
              </span>))}
              <Select value="" placeholder={t("tm.addMember")}
                options={(users.data || []).filter(u => !team.user_ids.includes(u.id)).map(u => ({ value: u.id, label: u.name }))}
                onChange={v => { if (v) setMembers(team, [...team.user_ids, v]); }} /></td>
            <td><button className="btn xs danger" onClick={() => setDel(team)}>✕</button></td>
          </tr>))}</tbody>
      </table></div>
      {nw && <EditDrawer title={t("tm.new")} close={() => setNw(false)}>
        <form className="form" onSubmit={async e => {
          e.preventDefault();
          await post("/teams", { name, user_ids: pick });
          toast(t("tm.created")); setName(""); setPick([]); setNw(false); qc.invalidateQueries();
        }}>
          <input className="in" placeholder={t("tm.name")} required value={name} onChange={e => setName(e.target.value)} />
          {(users.data || []).map(u => (
            <label key={u.id} style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={pick.includes(u.id)} onChange={e => setPick(x => e.target.checked ? [...x, u.id] : x.filter(i => i !== u.id))} />{u.name}
            </label>))}
          <button className="btn accent">{t("a.create")}</button>
        </form>
      </EditDrawer>}
      <div className="muted" style={{ fontSize: 11, marginTop: 10 }}>{t("tm.hint")}</div>
      {delT && <Confirm title={t("tm.delQ")} body={delT.name} onNo={() => setDel(null)}
        onYes={async () => { await del("/teams/" + delT.id); setDel(null); qc.invalidateQueries(); }} />}
    </>
  );
}
