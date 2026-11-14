import { useState } from "react";
import { Heartbeat, useList, post, del } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import { age } from "../util";
import Select from "../components/Select";
import { Confirm } from "../components/Modal";
import EditDrawer from "../components/EditDrawer";
import { useLang, t } from "../i18n";

const fmtSec = (s: number) => s >= 3600 ? `${s / 3600}h` : s >= 60 ? `${s / 60}m` : `${s}s`;

export default function Heartbeats() {
  const hbs = useList<Heartbeat[]>("heartbeats", "/heartbeats", 4000);
  const qc = useQueryClient();
  const [edit, setEdit] = useState<Heartbeat | null>(null);
  const [nw, setNw] = useState(false);
  const [delH, setDelH] = useState<Heartbeat | null>(null);
  const [name, setName] = useState("");
  const [intv, setIntv] = useState(300);
  const [grace, setGrace] = useState(120);
  useLang();

  const pingUrl = (h: Heartbeat) => `${location.origin}/api/v0/hb/${h.token}`;
  const openEdit = (h?: Heartbeat) => {
    setName(h?.name || ""); setIntv(h?.interval_sec || 300); setGrace(h?.grace_sec ?? 120);
    setEdit(h || null); setNw(true);
  };
  const save = async () => {
    const body = { name, interval_sec: intv, grace_sec: grace };
    await post(edit ? `/heartbeats/${edit.id}` : "/heartbeats", body);
    toast(t("hb.saved")); setNw(false); setEdit(null); qc.invalidateQueries();
  };

  return (
    <>
      <div className="tb"><b>{(hbs.data || []).length} {t("hb.count")}</b>
        <button className="btn xs accent" onClick={() => openEdit()}>{t("hb.new")}</button>
        <span className="muted">{t("hb.sub")}</span></div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("hb.name")}</th><th>{t("hb.state")}</th><th>{t("hb.every")}</th><th>{t("hb.grace")}</th><th>{t("hb.lastPing")}</th><th>{t("hb.pingUrl")}</th><th></th></tr></thead>
        <tbody>{(hbs.data || []).map(h => (
          <tr key={h.id} className="row" data-id={h.id} onClick={() => openEdit(h)}>
            <td className="title">{h.name}</td>
            <td><span className={"sev " + (h.state === "down" ? "critical" : "resolved")}>{h.state === "down" ? t("hb.down") : t("hb.up")}</span></td>
            <td className="mono muted">{fmtSec(h.interval_sec)}</td>
            <td className="mono muted">{fmtSec(h.grace_sec)}</td>
            <td className="mono muted">{h.last_ping ? age(h.last_ping) : t("hb.never")}</td>
            <td><button className="btn xs ghost mono" style={{ fontSize: 10.5 }}
              onClick={e => { e.stopPropagation(); navigator.clipboard.writeText(pingUrl(h)); toast(t("hb.urlCopied")); }}>
              /hb/{h.token.slice(0, 8)}… ⧉</button></td>
            <td><button className="btn xs danger" onClick={e => { e.stopPropagation(); setDelH(h); }}>✕</button></td>
          </tr>))}
        </tbody>
      </table></div>
      {!(hbs.data || []).length && <div className="empty">{t("hb.empty")}</div>}
      {nw && <EditDrawer title={edit ? hName(edit) : t("hb.new")} close={() => { setNw(false); setEdit(null); }}>
        <label className="f">{t("hb.name")}
          <input className="in" autoFocus required value={name} placeholder={t("hb.namePh")}
            onChange={e => setName(e.target.value)} /></label>
        <label className="f">{t("hb.every")}
          <Select value={String(intv)} onChange={v => setIntv(+v)}
            options={[60, 300, 600, 900, 1800, 3600].map(s => ({ value: String(s), label: fmtSec(s) }))} /></label>
        <label className="f">{t("hb.grace")}
          <Select value={String(grace)} onChange={v => setGrace(+v)}
            options={[30, 60, 120, 300, 600].map(s => ({ value: String(s), label: fmtSec(s) }))} /></label>
        {edit && <div className="f"><span className="muted" style={{ fontSize: 11.5 }}>{t("hb.pingUrl")}</span>
          <code className="mono" style={{ fontSize: 11, wordBreak: "break-all" }}>{pingUrl(edit)}</code>
          <code className="mono" style={{ fontSize: 11, color: "var(--text-3)" }}>{`*/${Math.max(1, Math.round(edit.interval_sec / 60))} * * * * curl -fsS ${pingUrl(edit)}`}</code></div>}
        <div className="m-foot">
          <button className="btn xs" onClick={() => { setNw(false); setEdit(null); }}>{t("a.cancel")}</button>
          <button className="btn xs accent" disabled={!name.trim()} onClick={save}>{t("a.save")}</button>
        </div>
      </EditDrawer>}
      {delH && <Confirm title={t("hb.delQ")} body={delH.name} onNo={() => setDelH(null)}
        onYes={async () => { await del("/heartbeats/" + delH.id); setDelH(null); qc.invalidateQueries(); }} />}
    </>
  );
}
const hName = (h: Heartbeat) => h.name;
