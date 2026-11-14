import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { get, post, del, Policy, Step, Target, Schedule, User, Team, useList } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import Select from "../components/Select";
import { Confirm } from "../components/Modal";
import { useLang, t } from "../i18n";

const KINDS = ["schedule", "user", "team", "webhook", "ntfy", "telegram", "log"];

export default function PolicyEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  useLang();
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const users = useList<User[]>("users", "/users", 60000);
  const teams = useList<Team[]>("teams", "/teams", 60000);
  const [p, setP] = useState<Policy>({ id: "", name: "", service: "", default: false, repeat: false, steps: [] });
  const [loaded, setLoaded] = useState(id === "new");
  const [err, setErr] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => { if (id !== "new") get<Policy>("/policies/" + id).then(x => { setP(x); setLoaded(true); }).catch(e => setErr(String(e))); }, [id]);
  if (!loaded) return <div className="spin">{err || t("pol.loading")}</div>;

  const save = async () => {
    if (!p.name.trim()) { toast(t("pol.nameReq"), true); return; }
    await post("/policies" + (id === "new" ? "" : "/" + id), p);
    toast(t("pol.saved")); qc.invalidateQueries(); nav("/policies");
  };
  const updStep = (i: number, s: Partial<Step>) => setP(x => ({ ...x, steps: x.steps.map((st, j) => j === i ? { ...st, ...s } : st) }));
  const updTgt = (si: number, ti: number, tg: Partial<Target>) =>
    updStep(si, { targets: p.steps[si].targets.map((x, j) => j === ti ? { ...x, ...tg } : x) });

  return (
    <>
      <div className="tb">
        <input className="in" style={{ width: 220, fontWeight: 500 }} placeholder={t("pol.namePh")} value={p.name} onChange={e => setP({ ...p, name: e.target.value })} />
        <input className="in" placeholder={t("pol.servicePh")} value={p.service} onChange={e => setP({ ...p, service: e.target.value })} />
        <label className="f" style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <input type="checkbox" checked={p.default} onChange={e => setP({ ...p, default: e.target.checked })} />{t("pol.default")}</label>
        <label className="f" style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <input type="checkbox" checked={p.repeat} onChange={e => setP({ ...p, repeat: e.target.checked })} />{t("pol.repeat")}</label>
        <button className="btn accent" onClick={save}>{t("a.save")}</button>
        {id !== "new" && <button className="btn danger" onClick={() => setConfirmDel(true)}>{t("a.delete")}</button>}
        {confirmDel && <Confirm title={t("pol.delQ")} body={p.name} onNo={() => setConfirmDel(false)}
          onYes={async () => { setConfirmDel(false); await del("/policies/" + id); qc.invalidateQueries(); nav("/policies"); }} />}
      </div>

      {p.steps.map((s, i) => (
        <div className="steped" key={i}>
          <div className="frow">
            <label className="f">{t("pol.wait")}
              <input className="in xs" type="number" min="0" style={{ width: 80 }} value={s.wait_seconds}
                onChange={e => updStep(i, { wait_seconds: +e.target.value })} /></label>
            <span className="muted" style={{ fontSize: 11, marginBottom: 6 }}>{t("pol.seconds")} {i === 0 && t("pol.zeroHint")}</span>
            <button className="btn xs danger" style={{ marginLeft: "auto" }}
              onClick={() => setP(x => ({ ...x, steps: x.steps.filter((_, j) => j !== i) }))}>{t("pol.removeStep")}</button>
          </div>
          {s.targets.map((tg, j) => (
            <div className="tgt" key={j}>
              <Select value={tg.kind} onChange={v => updTgt(i, j, { kind: v, schedule_id: undefined, user_id: undefined, to: undefined })}
                options={KINDS.map(k => ({ value: k, label: k }))} />
              {tg.kind === "schedule" && <Select value={tg.schedule_id || ""} placeholder={t("pol.schedulePh")}
                onChange={v => updTgt(i, j, { schedule_id: v })}
                options={(schedules.data || []).map(x => ({ value: x.id, label: x.name }))} />}
              {tg.kind === "user" && <Select value={tg.user_id || ""} placeholder={t("pol.userPh")}
                onChange={v => updTgt(i, j, { user_id: v })}
                options={(users.data || []).map(u => ({ value: u.id, label: u.name }))} />}
              {tg.kind === "team" && <Select value={tg.to || ""} placeholder={t("pol.teamPh")}
                onChange={v => updTgt(i, j, { to: v })}
                options={(teams.data || []).map(tm => ({ value: tm.id, label: tm.name }))} />}
              {(tg.kind === "webhook" || tg.kind === "ntfy" || tg.kind === "telegram") &&
                <input className="in xs" style={{ width: 260 }} placeholder={tg.kind === "webhook" ? "https://…" : tg.kind === "ntfy" ? t("pol.ntfyPh") : "chat_id"}
                  value={tg.to || ""} onChange={e => updTgt(i, j, { to: e.target.value })} />}
              <button className="btn xs" onClick={() => updStep(i, { targets: s.targets.filter((_, k) => k !== j) })}>✕</button>
            </div>))}
          <button className="btn xs" style={{ marginTop: 6 }}
            onClick={() => updStep(i, { targets: [...s.targets, { kind: "user" }] })}>{t("pol.addTarget")}</button>
        </div>))}
      <button className="btn" onClick={() => setP(x => ({ ...x, steps: [...x.steps, { wait_seconds: x.steps.length ? 300 : 0, targets: [{ kind: "user" }] }] }))}>{t("pol.addStep")}</button>
      {!p.steps.length && <div className="empty" style={{ textAlign: "left", padding: "16px 4px" }}>{t("pol.hint")}</div>}
    </>
  );
}
