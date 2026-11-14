import { useState } from "react";
import { get, post, del, IncidentDetail as T, Group, useList } from "../api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fmtT, fmtHM, age } from "../util";
import { toast } from "./Toasts";
import Select from "./Select";
import Modal from "./Modal";
import { useLang, t } from "../i18n";
import { useDrawerWidth } from "./Drawer";
import { useDrawerEsc } from "./dstack";

export const STATUS: Record<string, { cls: string; label: string }> = {
  investigating: { cls: "critical", label: "investigating" },
  identified: { cls: "warning", label: "identified" },
  mitigating: { cls: "info", label: "mitigating" },
  monitoring: { cls: "info", label: "monitoring" },
  resolved: { cls: "resolved", label: "resolved" },
};
const FLOW = ["investigating", "identified", "mitigating", "monitoring", "resolved"];

export default function IncidentDrawer({ id, close, onAlert }: { id: string; close: () => void; onAlert?: (gid: string) => void }) {
  const qc = useQueryClient();
  const d = useQuery({ queryKey: ["incident", id], queryFn: () => get<T>(`/incidents/${id}`), refetchInterval: 3000 });
  const groups = useList<Group[]>("groups", "/groups", 5000);
  const me = useQuery({ queryKey: ["me"], queryFn: () => get<{ user?: { name: string } }>("/me"), staleTime: 60000 });
  const { w, grab, dbl } = useDrawerWidth();
  const depth = useDrawerEsc(close);
  useLang();
  const [upd, setUpd] = useState("");
  const [confirmRes, setConfirmRes] = useState(false);
  const refresh = () => qc.invalidateQueries();
  const doStatus = async (st: string) => { await post(`/incidents/${id}`, { status: st }); refresh(); };
  const setStatus = (st: string) => {
    if (st === "resolved" && (d.data?.groups || []).some(g => g.status === "firing")) setConfirmRes(true);
    else doStatus(st);
  };
  const postUpd = async () => {
    if (!upd.trim()) return;
    await post(`/incidents/${id}/updates`, { text: upd, author: me.data?.user?.name || "you" });
    setUpd(""); refresh();
  };
  const grip = (
    <div className="dw-grab" role="separator" aria-orientation="vertical" aria-label={t("dw.grabAria")}
      onMouseDown={grab} onDoubleClick={dbl} title={t("dw.grab")} />
  );
  if (!d.data) return (
    <div className="drawer" style={{ width: w }}>{grip}<div className="dw"><div className="dw-head">
      <span className="dw-title muted">{t("loading")}</span>
      <button className="btn xs" onClick={close} aria-label={t("a.close")}>✕</button>
    </div></div></div>);
  const inc = d.data.incident;
  const linked = new Set(d.data.groups.map(g => g.id));
  // never offer alerts already claimed by another war room — linking there would steal them
  const candidates = (groups.data || []).filter(g => g.status !== "resolved" && !linked.has(g.id) && !g.incident_id);
  const cur = FLOW.indexOf(inc.status);
  const firing = d.data.groups.filter(g => g.status === "firing").length;

  return (
    <div className="drawer" role="dialog" aria-label={t("incd.dialog")} style={{ width: w }}>
      {grip}
      <div className="dw">
        <div className="dw-head">
          <span className={"sev " + (STATUS[inc.status]?.cls || "info")}>{STATUS[inc.status] ? t(`incd.st.${inc.status}`) : inc.status}</span>
          <span className="dw-title">{inc.title}</span>
          {depth > 0 && <span className="dw-depth mono" title={t("dw.stacked")}>▤{depth + 1}</span>}
          <button className="btn xs" onClick={close} aria-label={t("a.close")}>✕</button>
        </div>
        <div className="dw-actions" style={{ flexWrap: "wrap", rowGap: 6 }}>
          {FLOW.map((st, i) => (
            <button key={st} className={"btn xs" + (i === cur ? " accent" : " ghost")}
              style={i < cur ? { opacity: 0.55 } : {}} disabled={i === cur}
              onClick={() => setStatus(st)}>{t(`incd.st.${st}`)}</button>
          ))}
        </div>
        <div className="dw-sec"><h4>{t("dw.detail")}</h4>
          <div className="kv"><span>id</span><span className="mono">{inc.id.slice(0, 14)}</span></div>
          <div className="kv"><span>{t("dw.commander")}</span><span className="mono">{inc.commander || t("incd.unassigned")}</span></div>
          <div className="kv"><span>{t("incd.opened")}</span><span className="mono">{fmtT(inc.created_at)}</span></div>
          <div className="kv"><span>{t("inc.age")}</span><span className="mono">{age(inc.created_at)}</span></div>
          {inc.resolved_at && <div className="kv"><span>{t("q.resolved")}</span><span className="mono">{fmtT(inc.resolved_at)}</span></div>}
        </div>
        <div className="dw-sec"><h4>{t("incd.linked")} ({d.data.groups.length})</h4>
          <Select value="" placeholder={t("incd.linkPh")} onChange={async v => {
            if (!v) return;
            await post(`/incidents/${id}/alerts`, { group_id: v });
            toast(t("incd.linkOk")); refresh();
          }} options={candidates.map(g => ({ value: g.id, label: `${g.title.slice(0, 40)} · ${g.service}` }))} />
          <div style={{ marginTop: 8 }}>
            {d.data.groups.map(g => (
              <div className="kv linked-row" key={g.id} style={{ alignItems: "center" }}>
                <span style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0, cursor: onAlert ? "pointer" : "default", flex: 1 }}
                  onClick={() => onAlert?.(g.id)} title={onAlert ? t("incd.openAlert") : undefined}>
                  <span className={"dot " + (g.status === "firing" ? "firing" : g.status === "acked" ? "acked" : "ok")} />
                  <span className={"sev " + g.severity} style={{ flexShrink: 0 }}>{g.severity}</span>
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{g.title}</span>
                </span>
                <button className="btn xs ghost" onClick={async () => { await del(`/incidents/${id}/alerts/${g.id}`); toast(t("incd.unlinked")); refresh(); }}>{t("incd.unlink")}</button>
              </div>))}
            {!d.data.groups.length && <div className="muted" style={{ fontSize: 11.5 }}>{t("incd.noAlerts")}</div>}
          </div>
        </div>
        <div className="dw-sec"><h4>{t("incd.updates")}</h4>
          <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
            <input className="in" style={{ flex: 1 }} placeholder={t("dw.updPh")} value={upd}
              onChange={e => setUpd(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") postUpd(); }} />
            <button className="btn xs accent" onClick={postUpd}>{t("dw.post")}</button>
          </div>
          <div className="tlist">
            {[...d.data.updates].reverse().map(u => (
              <div className="tl" key={u.id}>
                <span className="tl-t mono">{fmtHM(u.created_at)}</span><span className="dot info" />
                <div><b>{u.author}</b> <span>{u.text}</span></div>
              </div>))}
            <div className="tl"><span className="tl-t mono">{fmtHM(inc.created_at)}</span><span className="dot ok" />
              <div className="muted">{t("inc.declared")}</div></div>
          </div>
        </div>
        {confirmRes && (
          <Modal title={t("incd.resQ")} onClose={() => setConfirmRes(false)} w={360}>
            <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>
              {firing} {t("incd.stillFiring")}
            </div>
            <div className="m-foot">
              <button className="btn xs" onClick={() => setConfirmRes(false)}>{t("a.cancel")}</button>
              <button className="btn xs danger" onClick={() => { setConfirmRes(false); doStatus("resolved"); }}>{t("incd.resAnyway")}</button>
            </div>
          </Modal>)}
      </div>
    </div>
  );
}
