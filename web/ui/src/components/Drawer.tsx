import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { get, post, del, GroupDetail, Group, Policy, Schedule, Incident, User } from "../api";
import { fmtT, age, until, isZero, userColor, uname } from "../util";
import { toast } from "./Toasts";
import Select from "./Select";
import Modal from "./Modal";
import { useLang, t } from "../i18n";

const kv = (k: string, v: React.ReactNode) =>
  <div className="kv" key={k}><span>{k}</span><span className="mono">{v}</span></div>;

export function useDrawerWidth() {
  const [w, setW] = useState(() => {
    const v = +(localStorage.getItem("dw-w") || 0);
    return v >= 360 ? v : 460;
  });
  const grab = (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX, startW = w;
    const move = (ev: MouseEvent) => {
      const nw = Math.round(Math.min(window.innerWidth * 0.92, Math.max(360, startW + startX - ev.clientX)));
      setW(nw);
      localStorage.setItem("dw-w", String(nw));
    };
    const up = () => {
      document.removeEventListener("mousemove", move);
      document.removeEventListener("mouseup", up);
    };
    document.addEventListener("mousemove", move);
    document.addEventListener("mouseup", up);
  };
  const dbl = () => {
    const nw = w <= 460 ? Math.round(window.innerWidth * 0.72) : 460;
    setW(nw);
    localStorage.setItem("dw-w", String(nw));
  };
  return { w, grab, dbl };
}

export default function Drawer({ id, policies, schedules, close, onInc }: {
  id: string; policies: Policy[]; schedules: Schedule[]; close: () => void; onInc?: (id: string) => void;
}) {
  const qc = useQueryClient();
  const d = useQuery({ queryKey: ["group", id], queryFn: () => get<GroupDetail>(`/groups/${id}`), refetchInterval: 3000 });
  const inc = useQuery({ queryKey: ["incidents"], queryFn: () => get<Incident[]>("/incidents"), refetchInterval: 10000 });
  const users = useQuery({ queryKey: ["users"], queryFn: () => get<User[]>("/users"), staleTime: 60000 });
  const refresh = () => qc.invalidateQueries();
  const { w, grab, dbl } = useDrawerWidth();
  useLang();
  const [newInc, setNewInc] = useState(false);
  const [newTitle, setNewTitle] = useState("");
  const [newCmd, setNewCmd] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);
  const grip = (
    <div className="dw-grab" role="separator" aria-orientation="vertical" aria-label={t("dw.grabAria")}
      onMouseDown={grab} onDoubleClick={dbl} title={t("dw.grab")} />
  );
  if (!d.data) return (
    <div className="drawer" style={{ width: w }}>{grip}<div className="dw"><div className="dw-head">
      <span className="dw-title muted">{t("loading")}</span>
      <button className="btn xs" onClick={close} aria-label={t("a.close")}>✕</button>
    </div></div></div>);
  const g = d.data.group;
  const pol = policies.find(p => p.id === g.policy_id);

  const createInc = async () => {
    const ni = await post<Incident>("/incidents", { title: newTitle || g.title, commander: newCmd || undefined });
    await post(`/incidents/${ni.id}/alerts`, { group_id: id });
    setNewInc(false); toast(t("dw.incLinked")); refresh();
    onInc?.(ni.id);
  };

  const act = async (a: string) => {
    if (a === "ack") await post(`/groups/${id}/ack`, { by: "you" });
    if (a === "resolve") await post(`/groups/${id}/resolve`, { by: "you" });
    if (a === "delete") { await del(`/groups/${id}`); close(); }
    toast(`${a} → ${id.slice(0, 12)}…`);
    refresh();
  };

  const tl = [
    ...(d.data.events || []).map(e => ({ t: e.received_at, el: (
      <div className="tl" key={"e" + e.id}><span className="tl-t mono">{new Date(e.received_at).toLocaleTimeString("en-GB")}</span>
        <span className={"dot " + (e.status === "firing" ? "firing" : e.status === "resolved" ? "ok" : "info")} />
        <div>{t("dw.tlAlert")} <b>{e.status}</b> {t("dw.tlRecv")}
          {!!e.payload && e.payload !== "{}" && <Payload p={e.payload} />}
        </div></div>) })),
    ...(d.data.notifications || []).map(n => ({ t: n.sent_at, el: (
      <div className="tl" key={"n" + n.id}><span className="tl-t mono">{new Date(n.sent_at).toLocaleTimeString("en-GB")}</span>
        <span className={"dot " + (n.status === "ok" ? "info" : "firing")} />
        <div>{t("dw.tlNotified")} <b>{n.channel}</b> → <span className="mono">{n.target}</span> · {t("dw.tlStep")} {n.step + 1}
          {n.status !== "ok" && <span className="sev critical"> {n.status}: {n.error}</span>}
        </div></div>) })),
  ].sort((a, b) => +new Date(b.t) - +new Date(a.t)).map(x => x.el);

  return (
    <div className="drawer" role="dialog" aria-label={t("dw.dialog")} style={{ width: w }}>
      {grip}
      <div className="dw">
        <div className="dw-head">
          <span className={"dot " + (g.status === "firing" ? "firing" : g.status === "acked" ? "acked" : "ok")} />
          <span className={"sev " + g.severity}>{g.severity}</span>
          <span className="dw-title">{g.title}</span>
          <button className="btn xs" onClick={close} aria-label={t("a.close")}>✕</button>
        </div>
        <div className="dw-actions">
          {g.status === "firing" && <button className="btn xs" onClick={() => act("ack")}>{t("a.ack")}</button>}
          {g.status !== "resolved" && <>
            <Select value="" placeholder={t("a.silence")}
              onChange={v => { if (v) post(`/groups/${id}/silence`, { minutes: +v }).then(refresh); }}
              options={[{ value: "30", label: "30m" }, { value: "60", label: "1h" }, { value: "120", label: "2h" },
                { value: "480", label: "8h" }, { value: "1440", label: "24h" }]} />
            <button className="btn xs accent" onClick={() => act("resolve")}>{t("a.resolve")}</button>
          </>}
          {g.status === "resolved" && <button className="btn xs danger" onClick={() => setConfirmDel(true)}>{t("dw.delGroup")}</button>}
          {g.incident_id ? <button className="btn xs ghost" onClick={() => onInc?.(g.incident_id!)}>{t("dw.openInc")}</button>
            : <Select value="" placeholder={t("dw.toIncident")} onChange={async v => {
                if (!v) return;
                if (v === "__new") { setNewTitle(g.title); setNewInc(true); return; }
                await post(`/incidents/${v}/alerts`, { group_id: id });
                toast(t("dw.incLinked")); refresh();
              }} options={[{ value: "__new", label: t("dw.newIncident") },
                ...(inc.data || []).filter(i => i.status !== "resolved")
                  .map(i => ({ value: i.id, label: i.title.slice(0, 34) }))]} />}
        </div>
        {newInc && (
          <Modal title={t("dw.declare")} onClose={() => setNewInc(false)} w={440}>
            <label className="f">{t("inc.title")}
              <input className="in" value={newTitle} autoFocus placeholder={t("dw.titlePh")}
                onChange={e => setNewTitle(e.target.value)}
                onKeyDown={e => { if (e.key === "Enter") createInc(); }} /></label>
            <label className="f">{t("dw.commander")}
              <Select value={newCmd} onChange={setNewCmd}
                options={(users.data || []).map(u => ({ value: u.name, label: u.name }))} /></label>
            <div className="m-foot">
              <button className="btn xs" onClick={() => setNewInc(false)}>{t("a.cancel")}</button>
              <button className="btn xs accent" onClick={createInc}>{t("dw.declareBtn")}</button>
            </div>
          </Modal>)}
        {confirmDel && (
          <Modal title={t("dw.delQ")} onClose={() => setConfirmDel(false)} w={340}>
            <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>{t("dw.delBody")}</div>
            <div className="m-foot">
              <button className="btn xs" onClick={() => setConfirmDel(false)}>{t("a.cancel")}</button>
              <button className="btn xs danger" onClick={() => { setConfirmDel(false); act("delete"); }}>{t("a.delete")}</button>
            </div>
          </Modal>)}
        <div className="dw-sec"><h4>{t("dw.escalation")} — {pol ? pol.name : t("dw.none")}</h4><Stepper g={g} pol={pol} schedules={schedules} /></div>
        <div className="dw-sec"><h4>{t("dw.detail")}</h4>
          {kv("id", g.id)}{kv(t("dw.kv.fingerprint"), g.fingerprint.slice(0, 24))}
          {kv(t("dw.kv.service"), g.service || "—")}{kv(t("inc.status"), g.status)}
          {kv(t("dw.kv.alerts"), "×" + g.alert_count)}{kv(t("dw.kv.created"), fmtT(g.created_at))}
          {kv(t("dw.kv.lastAlert"), age(g.last_alert_at) + " " + t("dw.ago"))}
          {g.acked_by && kv(t("dw.kv.ackedBy"), g.acked_by)}
          {g.silenced_until && new Date(g.silenced_until) > new Date() && kv(t("dw.kv.silencedUntil"), fmtT(g.silenced_until))}
        </div>
        {!!Object.keys(g.labels || {}).length && <div className="dw-sec"><h4>{t("dw.labels")}</h4>
          <table className="mini"><tbody>{Object.entries(g.labels).map(([k, v]) => <tr key={k}><td className="mono">{k}</td><td className="mono">{v}</td></tr>)}</tbody></table></div>}
        {!!Object.keys(g.annotations || {}).length && <div className="dw-sec"><h4>{t("dw.annotations")}</h4>
          <table className="mini"><tbody>{Object.entries(g.annotations).map(([k, v]) => <tr key={k}><td className="mono">{k}</td><td>{v}</td></tr>)}</tbody></table></div>}
        <div className="dw-sec"><h4>{t("dw.timeline")}</h4>{tl.length ? <div className="tlist">{tl}</div> : <div className="muted">{t("dw.noEvents")}</div>}</div>
      </div>
    </div>
  );
}

function Stepper({ g, pol, schedules }: { g: Group; pol?: Policy; schedules: Schedule[] }) {
  useLang();
  if (!pol?.steps.length) return <div className="muted">{t("dw.noPolAttached")}</div>;
  const exhausted = g.status === "firing" && isZero(g.step_due_at);
  return (
    <div className="stepper">
      {pol.steps.map((s, i) => {
        const cls = i < g.step_index || exhausted ? "done" : i === g.step_index ? "now" : "next";
        return (
          <div className={"step " + cls} key={i}>
            <span className="step-dot" />
            <span className="step-wait mono">{i === 0 ? t("dw.now") : "+" + s.wait_seconds + "s"}</span>
            <span>{s.targets.map(tg =>
              tg.kind === "schedule" ? t("nav.oncall") + ":" + (schedules.find(x => x.id === tg.schedule_id)?.name || tg.schedule_id)
              : tg.kind === "user" ? uname(tg.user_id || "")
              : tg.kind + (tg.to ? ":" + tg.to : "")).join(" + ")}</span>
            {cls === "now" && !exhausted && <span className="muted">{until(g.step_due_at) || t("dw.due")}</span>}
          </div>
        );
      })}
      {exhausted && <div className="step-exh muted" style={{ paddingLeft: 16 }}>{t("dw.exhausted")}</div>}
    </div>
  );
}

function Payload({ p }: { p: unknown }) {
  const [o, setO] = useState(false);
  return (
    <div>
      <button type="button" className="pl-tgl mono" onClick={() => setO(!o)}>{o ? "▾" : "▸"} payload</button>
      {o && <pre className="mono">{pretty(p)}</pre>}
    </div>
  );
}

function pretty(p: unknown) {
  if (typeof p !== "string") return JSON.stringify(p, null, 1);
  try { return JSON.stringify(JSON.parse(p), null, 1); } catch { return p; }
}
export { userColor };
