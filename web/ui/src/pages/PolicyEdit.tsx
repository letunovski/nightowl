import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { get, post, del, Policy, Step, Target, Schedule, User, Team, useList } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";

const KINDS = ["schedule", "user", "team", "webhook", "ntfy", "telegram", "log"];

export default function PolicyEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const users = useList<User[]>("users", "/users", 60000);
  const teams = useList<Team[]>("teams", "/teams", 60000);
  const [p, setP] = useState<Policy>({ id: "", name: "", service: "", default: false, repeat: false, steps: [] });
  const [loaded, setLoaded] = useState(id === "new");

  useEffect(() => { if (id !== "new") get<Policy>("/policies/" + id).then(x => { setP(x); setLoaded(true); }); }, [id]);
  if (!loaded) return <div className="spin">loading…</div>;

  const save = async () => {
    if (!p.name.trim()) { toast("name required", true); return; }
    await post("/policies" + (id === "new" ? "" : "/" + id), p);
    toast("saved"); qc.invalidateQueries(); nav("/policies");
  };
  const updStep = (i: number, s: Partial<Step>) => setP(x => ({ ...x, steps: x.steps.map((st, j) => j === i ? { ...st, ...s } : st) }));
  const updTgt = (si: number, ti: number, t: Partial<Target>) =>
    updStep(si, { targets: p.steps[si].targets.map((x, j) => j === ti ? { ...x, ...t } : x) });

  return (
    <>
      <div className="tb">
        <input className="in" style={{ width: 220, fontWeight: 500 }} placeholder="policy name" value={p.name} onChange={e => setP({ ...p, name: e.target.value })} />
        <input className="in" placeholder="service match (blank = catch-all)" value={p.service} onChange={e => setP({ ...p, service: e.target.value })} />
        <label className="f" style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <input type="checkbox" checked={p.default} onChange={e => setP({ ...p, default: e.target.checked })} />default</label>
        <label className="f" style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
          <input type="checkbox" checked={p.repeat} onChange={e => setP({ ...p, repeat: e.target.checked })} />repeat</label>
        <button className="btn accent" onClick={save}>save</button>
        {id !== "new" && <button className="btn danger" onClick={async () => { await del("/policies/" + id); qc.invalidateQueries(); nav("/policies"); }}>delete</button>}
      </div>

      {p.steps.map((s, i) => (
        <div className="steped" key={i}>
          <div className="frow">
            <label className="f">wait before step
              <input className="in xs" type="number" min="0" style={{ width: 80 }} value={s.wait_seconds}
                onChange={e => updStep(i, { wait_seconds: +e.target.value })} /></label>
            <span className="muted" style={{ fontSize: 11, marginBottom: 6 }}>seconds {i === 0 && "(0 = notify immediately)"}</span>
            <button className="btn xs danger" style={{ marginLeft: "auto" }}
              onClick={() => setP(x => ({ ...x, steps: x.steps.filter((_, j) => j !== i) }))}>remove step</button>
          </div>
          {s.targets.map((t, j) => (
            <div className="tgt" key={j}>
              <select className="in xs" value={t.kind} onChange={e => updTgt(i, j, { kind: e.target.value, schedule_id: undefined, user_id: undefined, to: undefined })}>
                {KINDS.map(k => <option key={k}>{k}</option>)}</select>
              {t.kind === "schedule" && <select className="in xs" value={t.schedule_id || ""} onChange={e => updTgt(i, j, { schedule_id: e.target.value })}>
                <option value="">schedule…</option>{(schedules.data || []).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>}
              {t.kind === "user" && <select className="in xs" value={t.user_id || ""} onChange={e => updTgt(i, j, { user_id: e.target.value })}>
                <option value="">user…</option>{(users.data || []).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}</select>}
              {t.kind === "team" && <select className="in xs" value={t.to || ""} onChange={e => updTgt(i, j, { to: e.target.value })}>
                <option value="">team…</option>{(teams.data || []).map(tm => <option key={tm.id} value={tm.id}>{tm.name}</option>)}</select>}
              {(t.kind === "webhook" || t.kind === "ntfy" || t.kind === "telegram") &&
                <input className="in xs" style={{ width: 260 }} placeholder={t.kind === "webhook" ? "https://…" : t.kind === "ntfy" ? "ntfy.sh/topic or topic" : "chat_id"}
                  value={t.to || ""} onChange={e => updTgt(i, j, { to: e.target.value })} />}
              <button className="btn xs" onClick={() => updStep(i, { targets: s.targets.filter((_, k) => k !== j) })}>✕</button>
            </div>))}
          <button className="btn xs" style={{ marginTop: 6 }}
            onClick={() => updStep(i, { targets: [...s.targets, { kind: "user" }] })}>+ target</button>
        </div>))}
      <button className="btn" onClick={() => setP(x => ({ ...x, steps: [...x.steps, { wait_seconds: x.steps.length ? 300 : 0, targets: [{ kind: "user" }] }] }))}>+ step</button>
      {!p.steps.length && <div className="empty" style={{ textAlign: "left", padding: "16px 4px" }}>steps escalate: each fires after its wait if nobody acked</div>}
    </>
  );
}
