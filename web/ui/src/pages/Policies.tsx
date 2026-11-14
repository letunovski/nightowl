import { Policy, Schedule, Target, User, useList } from "../api";
import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { nameOf } from "../util";
import EditDrawer from "../components/EditDrawer";
import PolicyEditor from "./PolicyEdit";
import { useLang, t } from "../i18n";

export default function Policies() {
  useLang();
  const { id } = useParams();
  const nav = useNavigate();
  const policies = useList<Policy[]>("policies", "/policies", 60000);
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const users = useList<User[]>("users", "/users", 60000);
  const [edit, setEdit] = useState<string | null>(null);
  const openId = id || edit;
  const openPol = (policies.data || []).find(p => p.id === openId);
  const closeEd = () => { if (id) nav("/policies"); setEdit(null); };
  const tgt = (x: Target) =>
    x.kind === "schedule" ? t("pol.tgSchedule") + (schedules.data?.find(s => s.id === x.schedule_id)?.name || "?")
      : x.kind === "user" ? t("pol.tgUser") + nameOf(users.data)(x.user_id || "")
      : x.kind === "team" ? t("pol.tgTeam") + x.to
      : x.kind + (x.to ? ":" + x.to : "");
  return (
    <>
      <div className="tb"><b>{(policies.data || []).length} {t("pol.count")}</b>
        <button className="btn xs accent" onClick={() => setEdit("new")}>{t("pol.new")}</button></div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("pol.colName")}</th><th>{t("pol.colService")}</th><th>{t("pol.colFlow")}</th><th style={{ width: 60 }}></th></tr></thead>
        <tbody>{(policies.data || []).map(p => (
          <tr key={p.id} className="row" data-id={p.id} onClick={() => nav("/policies/" + p.id)}>
            <td>{p.name}{p.default && <span className="tag" style={{ marginLeft: 6 }}>{t("pol.default")}</span>}</td>
            <td className="svc">{p.service || "—"}</td>
            <td className="stepflow">{p.steps.map((s, i) => (
              <span key={i}>{i > 0 && <b> → +{s.wait_seconds}s → </b>}
                {s.targets.map(tgt).join(" + ")}</span>))}
              {p.repeat && <b> ↻ {t("pol.repeat")}</b>}</td>
            <td><button className="btn xs ghost" onClick={e => { e.stopPropagation(); nav("/policies/" + p.id); }}>{t("pol.edit")}</button></td>
          </tr>))}</tbody>
      </table></div>
      {!policies.data?.length && <div className="empty">{t("pol.none")}</div>}
      {openId && (
        <EditDrawer key={openId} close={closeEd}
          title={openId === "new" ? t("pol.newTitle") : (openPol?.name || t("pol.editTitle"))}>
          <PolicyEditor id={openId} onDone={closeEd} />
        </EditDrawer>)}
    </>
  );
}
