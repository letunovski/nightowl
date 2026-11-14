import { useState } from "react";
import { Silence, useList, post, del } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import { fmtT } from "../util";
import Select from "../components/Select";
import DateTime from "../components/DateTime";
import { Confirm } from "../components/Modal";
import EditDrawer from "../components/EditDrawer";
import { useLang, t } from "../i18n";

export default function Silences() {
  const sil = useList<Silence[]>("silences", "/silences");
  const qc = useQueryClient();
  const [m, setM] = useState<Record<string, string>>({});
  const [comment, setComment] = useState("");
  const [mins, setMins] = useState(60);
  const [start, setStart] = useState(new Date());
  const [delS, setDelS] = useState<Silence | null>(null);
  const [nw, setNw] = useState(false);
  useLang();
  const now = new Date();

  return (
    <>
      <div className="tb"><b>{(sil.data || []).length} {t("sil.count")}</b><button className="btn xs accent" onClick={() => setNw(true)}>{t("sil.new")}</button><span className="muted">{t("sil.sub")}</span></div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("sil.matchers")}</th><th>{t("sil.comment")}</th><th>{t("sil.window")}</th><th>{t("sil.state")}</th><th></th></tr></thead>
        <tbody>{(sil.data || []).map(s => {
          const active = new Date(s.ends_at) > now && new Date(s.starts_at) <= now;
          return (
            <tr key={s.id} className="row">
              <td className="mono" style={{ fontSize: 11.5 }}>{Object.entries(s.matchers).map(([k, v]) => `${k}=${v}`).join(" ")}</td>
              <td className="muted">{s.comment || "—"}</td>
              <td className="mono muted" style={{ fontSize: 11 }}>{fmtT(s.starts_at)} → {fmtT(s.ends_at)}</td>
              <td><span className={"sev " + (active ? "warning" : "info")}>{active ? t("sil.active") : new Date(s.ends_at) <= now ? t("sil.expired") : t("sil.pending")}</span></td>
              <td><button className="btn xs danger" onClick={() => setDelS(s)}>✕</button></td>
            </tr>);
        })}</tbody>
      </table></div>
      {nw && <EditDrawer title={t("sil.new")} close={() => setNw(false)}>
        <form className="form" onSubmit={async e => {
          e.preventDefault();
          await post("/silences", { matchers: m, comment, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + mins * 60e3).toISOString() });
          toast(t("sil.created")); setM({}); setComment(""); setStart(new Date()); setNw(false); qc.invalidateQueries();
        }}>
          <input className="in" placeholder={t("sil.matchPh")} required
            value={Object.entries(m).map(([k, v]) => `${k}=${v}`).join(",")}
            onChange={e => setM(Object.fromEntries(e.target.value.split(",").filter(Boolean).map(p => { const [k, ...r] = p.split("="); return [k.trim(), r.join("=").trim()]; })))} />
          <input className="in" placeholder={t("sil.comment")} value={comment} onChange={e => setComment(e.target.value)} />
          <DateTime value={start} onChange={setStart} />
          <Select value={String(mins)} onChange={v => setMins(+v)}
            options={[30, 60, 120, 480, 1440].map(x => ({ value: String(x), label: x >= 60 ? x / 60 + "h" : x + "m" }))} />
          <button className="btn accent">{t("a.create")}</button>
        </form>
      </EditDrawer>}      {delS && <Confirm title={t("sil.delQ")} body={delS.comment || Object.keys(delS.matchers).join(" ")} onNo={() => setDelS(null)}
        onYes={async () => { await del("/silences/" + delS.id); setDelS(null); qc.invalidateQueries(); }} />}
    </>
  );
}
