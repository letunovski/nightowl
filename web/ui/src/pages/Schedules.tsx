import { Schedule, useList } from "../api";
import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { uname, minToHM, dow } from "../util";
import EditDrawer from "../components/EditDrawer";
import ScheduleEditor from "./ScheduleEdit";
import { useLang, t } from "../i18n";

const fmtPeriod = (ns: number) => {
  const h = ns / 3600e9;
  return h % 168 === 0 ? h / 168 + "w" : h % 24 === 0 ? h / 24 + "d" : h + "h";
};

export default function Schedules() {
  useLang();
  const { id } = useParams();
  const nav = useNavigate();
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const [edit, setEdit] = useState<string | null>(null);
  const openId = id || edit;
  const openSched = (schedules.data || []).find(s => s.id === openId);
  const closeEd = () => { if (id) nav("/schedules"); setEdit(null); };
  const un = uname;
  return (
    <>
      <div className="tb"><b>{(schedules.data || []).length} {t("sch.count")}</b>
        <button className="btn xs accent" onClick={() => setEdit("new")}>{t("sch.new")}</button></div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("sch.colName")}</th><th>{t("sch.colLayers")}</th><th className="num">{t("sch.colOvr")}</th><th></th></tr></thead>
        <tbody>{(schedules.data || []).map(s => (
          <tr key={s.id} className="row" onClick={() => nav("/schedules/" + s.id)}>
            <td><b>{s.name}</b></td>
            <td className="muted" style={{ fontSize: 12 }}>{s.spec.layers.map((l, i) => (
              <div key={i}><b style={{ color: "var(--text-primary)" }}>{l.users.map(un).join(" → ")}</b> · {fmtPeriod(l.period)}
                {l.windows?.length ? " · " + l.windows.map(w => `${dow(w.weekday)} ${minToHM(w.start_min)}-${minToHM(w.end_min)}`).join(", ") : " · 24/7"}</div>
            ))}</td>
            <td className="num mono muted">{(s.spec.overrides || []).length || ""}</td>
            <td><button className="btn xs ghost" onClick={e => { e.stopPropagation(); nav("/schedules/" + s.id); }}>{t("sch.edit")}</button></td>
          </tr>))}</tbody>
      </table></div>
      {!schedules.data?.length && <div className="empty">{t("sch.none")}{" "}
        <button className="btn xs accent" onClick={() => setEdit("new")}>{t("sch.noneCta")}</button></div>}
      {openId && (
        <EditDrawer key={openId} close={closeEd}
          title={openId === "new" ? t("sch.newTitle") : (openSched?.name || t("sch.editTitle"))}>
          <ScheduleEditor id={openId} onDone={closeEd} />
        </EditDrawer>)}
    </>
  );
}
