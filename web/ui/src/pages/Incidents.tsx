import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { Incident, User, Policy, Schedule, useList, post } from "../api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { get } from "../api";
import { fmtT, age } from "../util";
import { toast } from "../components/Toasts";
import Modal from "../components/Modal";
import Select from "../components/Select";
import IncidentDrawer, { STATUS } from "../components/IncidentDrawer";
import Drawer from "../components/Drawer";
import { useLang, t } from "../i18n";

export default function Incidents() {
  const { id } = useParams();
  const nav = useNavigate();
  const inc = useList<Incident[]>("incidents", "/incidents", 5000);
  const users = useQuery({ queryKey: ["users"], queryFn: () => get<User[]>("/users"), staleTime: 60000 });
  const qc = useQueryClient();
  const [selLocal, setSel] = useState<string | null>(null);
  const sel = id || selLocal;
  const closeInc = () => { if (id) nav("/incidents"); setSel(null); };
  const [alert, setAlert] = useState<string | null>(null);
  const policies = useList<Policy[]>("policies", "/policies", 60000);
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const [decl, setDecl] = useState(false);
  const [title, setTitle] = useState("");
  const [cmd, setCmd] = useState("");
  useLang();
  const open = (inc.data || []).filter(i => i.status !== "resolved");
  const closed = (inc.data || []).filter(i => i.status === "resolved");

  const openInc = (i: Incident) => nav("/incidents/" + i.id);
  const declare = async () => {
    const ni = await post<Incident>("/incidents", { title, commander: cmd || undefined });
    toast(t("inc.declared")); setDecl(false); setTitle(""); setCmd("");
    qc.invalidateQueries();
    nav("/incidents/" + ni.id);
  };

  const row = (i: Incident) => (
    <tr key={i.id} className="row" data-id={i.id} onClick={() => openInc(i)}>
      <td><span className={"sev " + STATUS[i.status]?.cls}>{STATUS[i.status] ? t(`incd.st.${i.status}`) : i.status}</span></td>
      <td className="title">{i.title}</td>
      <td className="mono muted">{i.commander || "—"}</td>
      <td className="mono muted">{i.id.slice(0, 10)}</td>
      <td className="age mono">{i.status === "resolved" ? fmtT(i.resolved_at) : age(i.created_at)}</td>
    </tr>
  );

  return (
    <>
      <div className="tb"><b>{open.length} {t("inc.active")}</b>
        <span className="muted">{t("inc.sub")}</span>
        <button className="btn xs accent" style={{ marginLeft: "auto" }} onClick={() => setDecl(true)}>{t("inc.declare")}</button>
      </div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("inc.status")}</th><th>{t("inc.incident")}</th><th>{t("dw.commander")}</th><th>id</th><th>{closed.length ? t("inc.ageRes") : t("inc.age")}</th></tr></thead>
        <tbody>{open.map(row)}{closed.map(row)}</tbody>
      </table></div>
      {!inc.data?.length && <div className="empty">{t("inc.empty")}</div>}
      {decl && (
        <Modal title={t("dw.declare")} onClose={() => setDecl(false)} w={440}>
          <label className="f">{t("inc.title")}
            <input className="in" value={title} autoFocus required placeholder={t("inc.titlePh")}
              onChange={e => setTitle(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter" && title.trim()) declare(); }} /></label>
          <label className="f">{t("dw.commander")}
            <Select value={cmd} onChange={setCmd}
              options={(users.data || []).map(u => ({ value: u.name, label: u.name }))} /></label>
          <div className="m-foot">
            <button className="btn xs" onClick={() => setDecl(false)}>{t("a.cancel")}</button>
            <button className="btn xs accent" disabled={!title.trim()} onClick={declare}>{t("inc.declare")}</button>
          </div>
        </Modal>)}
      {sel && <IncidentDrawer id={sel} close={closeInc} onAlert={setAlert} />}
      {alert && <Drawer id={alert} policies={policies.data || []} schedules={schedules.data || []}
        close={() => setAlert(null)} />}
    </>
  );
}
