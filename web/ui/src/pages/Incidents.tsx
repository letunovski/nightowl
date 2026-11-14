import { useState } from "react";
import { Incident, User, useList, post } from "../api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { get } from "../api";
import { fmtT, age } from "../util";
import { toast } from "../components/Toasts";
import Modal from "../components/Modal";
import Select from "../components/Select";
import IncidentDrawer, { STATUS } from "../components/IncidentDrawer";
import { useLang, t } from "../i18n";

export default function Incidents() {
  const inc = useList<Incident[]>("incidents", "/incidents", 5000);
  const users = useQuery({ queryKey: ["users"], queryFn: () => get<User[]>("/users"), staleTime: 60000 });
  const qc = useQueryClient();
  const [sel, setSel] = useState<string | null>(null);
  const [decl, setDecl] = useState(false);
  const [title, setTitle] = useState("");
  const [cmd, setCmd] = useState("");
  useLang();
  const open = (inc.data || []).filter(i => i.status !== "resolved");
  const closed = (inc.data || []).filter(i => i.status === "resolved");

  const declare = async () => {
    const ni = await post<Incident>("/incidents", { title, commander: cmd || undefined });
    toast("incident declared"); setDecl(false); setTitle(""); setCmd("");
    qc.invalidateQueries();
    setSel(ni.id);
  };

  const row = (i: Incident) => (
    <tr key={i.id} className="row" data-id={i.id} onClick={() => setSel(i.id)}>
      <td><span className={"sev " + STATUS[i.status]?.cls}>{STATUS[i.status]?.label || i.status}</span></td>
      <td className="title">{i.title}</td>
      <td className="mono muted">{i.commander || "—"}</td>
      <td className="mono muted">{i.id.slice(0, 10)}</td>
      <td className="age mono">{i.status === "resolved" ? fmtT(i.resolved_at) : age(i.created_at)}</td>
    </tr>
  );

  return (
    <>
      <div className="tb"><b>{open.length} active</b>
        <span className="muted">war rooms — group related alerts, track status, post updates</span>
        <button className="btn xs accent" style={{ marginLeft: "auto" }} onClick={() => setDecl(true)}>{t("inc.declare")}</button>
      </div>
      <div className="tblwrap"><table>
        <thead><tr><th>status</th><th>incident</th><th>commander</th><th>id</th><th>{closed.length ? "age/resolved" : "age"}</th></tr></thead>
        <tbody>{open.map(row)}{closed.map(row)}</tbody>
      </table></div>
      {!inc.data?.length && <div className="empty">no incidents — when alerts correlate, declare one and run the response here</div>}
      {decl && (
        <Modal title={t("dw.declare")} onClose={() => setDecl(false)} w={440}>
          <label className="f">title
            <input className="in" value={title} autoFocus required placeholder="what's on fire? e.g. payments-api 5xx spike"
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
      {sel && <IncidentDrawer id={sel} close={() => setSel(null)} />}
    </>
  );
}
