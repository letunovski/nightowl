import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { get, post, del, Schedule, Spec, Layer,  User, useList } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import { days, minToHM, uname } from "../util";

const H = 3600e9;
const UNITS = [["h", H], ["d", 24 * H], ["w", 168 * H]] as const;

export default function ScheduleEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const users = useList<User[]>("users", "/users", 60000);
  const [name, setName] = useState("");
  const [spec, setSpec] = useState<Spec>({ layers: [], overrides: [] });
  const [loaded, setLoaded] = useState(id === "new");

  useEffect(() => {
    if (id !== "new") get<Schedule>("/schedules/" + id).then(s => { setName(s.name); setSpec(s.spec); setLoaded(true); });
  }, [id]);

  if (!loaded) return <div className="spin">loading…</div>;

  const save = async () => {
    if (!name.trim()) { toast("name required", true); return; }
    if (id === "new") await post("/schedules", { name, spec });
    else await post("/schedules/" + id, { name, spec });
    toast("saved"); qc.invalidateQueries(); nav("/schedules");
  };
  const rm = async () => { await del("/schedules/" + id); toast("deleted"); qc.invalidateQueries(); nav("/schedules"); };
  const upd = (i: number, l: Partial<Layer>) => setSpec(s => ({ ...s, layers: s.layers.map((x, j) => j === i ? { ...x, ...l } : x) }));

  return (
    <>
      <div className="tb">
        <input className="in" style={{ width: 240, fontWeight: 500 }} placeholder="schedule name" value={name} onChange={e => setName(e.target.value)} />
        <button className="btn accent" onClick={save}>save</button>
        {id !== "new" && <button className="btn danger" onClick={rm}>delete</button>}
        <button className="btn" onClick={() => setSpec(s => ({ ...s, layers: [...s.layers, { anchor: new Date().toISOString(), period: 168 * H, users: [], windows: [] }] }))}>+ layer</button>
        <button className="btn" onClick={() => setSpec(s => ({ ...s, overrides: [...(s.overrides || []), { start: "", end: "", user: "" }] }))}>+ override</button>
      </div>

      {spec.layers.map((l, i) => <LayerEd key={i} l={l} users={users.data || []} upd={p => upd(i, p)}
        rm={() => setSpec(s => ({ ...s, layers: s.layers.filter((_, j) => j !== i) }))} />)}

      {!!(spec.overrides || []).length && <div className="editor-card"><h4>overrides</h4>
        {spec.overrides.map((o, i) => (
          <div className="frow" key={i}>
            <select className="in xs" value={o.user} onChange={e => setSpec(s => ({ ...s, overrides: s.overrides.map((x, j) => j === i ? { ...x, user: e.target.value } : x) }))}>
              <option value="">user…</option>{(users.data || []).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
            <input className="in xs" type="datetime-local" value={(o.start || "").slice(0, 16)} onChange={e => setSpec(s => ({ ...s, overrides: s.overrides.map((x, j) => j === i ? { ...x, start: new Date(e.target.value).toISOString() } : x) }))} />
            <input className="in xs" type="datetime-local" value={(o.end || "").slice(0, 16)} onChange={e => setSpec(s => ({ ...s, overrides: s.overrides.map((x, j) => j === i ? { ...x, end: new Date(e.target.value).toISOString() } : x) }))} />
            <button className="btn xs danger" onClick={() => setSpec(s => ({ ...s, overrides: s.overrides.filter((_, j) => j !== i) }))}>✕</button>
          </div>))}
      </div>}
      {!spec.layers.length && <div className="empty">add at least one layer — a layer is a rotation of users over a period</div>}
    </>
  );
}

function LayerEd({ l, users, upd, rm }: { l: Layer; users: User[]; upd: (p: Partial<Layer>) => void; rm: () => void }) {
  const [pick, setPick] = useState("");
  const period = l.period / H;
  const unit = period % 168 === 0 ? "w" : period % 24 === 0 ? "d" : "h";
  const val = unit === "w" ? period / 168 : unit === "d" ? period / 24 : period;
  const setWin = (i: number, k: string, v: number) =>
    upd({ windows: (l.windows || []).map((w, j) => j === i ? { ...w, [k]: v } : w) });

  return (
    <div className="editor-card">
      <h4>layer — repeats every
        <button className="btn xs danger" onClick={rm}>remove</button></h4>
      <div className="frow">
        <label className="f">period
          <span className="frow"><input className="in xs" type="number" min="1" style={{ width: 64 }} value={val}
            onChange={e => upd({ period: Math.max(1, +e.target.value) * (UNITS.find(u => u[0] === unit)![1] as number) })} />
            <select className="in xs" value={unit} onChange={e => upd({ period: val * (UNITS.find(u => u[0] === e.target.value)![1] as number) })}>
              {UNITS.map(u => <option key={u[0]} value={u[0]}>{u[0]}</option>)}</select></span></label>
        <label className="f">anchor (rotation starts)
          <input className="in xs" type="datetime-local" value={(l.anchor || "").slice(0, 16)}
            onChange={e => upd({ anchor: new Date(e.target.value).toISOString() })} /></label>
      </div>
      <div className="frow"><span className="f">rotation order</span>
        {l.users.map((u, j) => (
          <span className="uchip" key={u + j}>{uname(u)}
            <button onClick={() => upd({ users: l.users.filter((_, k) => k !== j) })} aria-label="remove">✕</button>
            {j < l.users.length - 1 && <button onClick={() => { const a = [...l.users];[a[j], a[j + 1]] = [a[j + 1], a[j]]; upd({ users: a }); }} aria-label="move down">↓</button>}
          </span>))}
        <select className="in xs" value={pick} onChange={e => { if (e.target.value) upd({ users: [...l.users, e.target.value] }); setPick(""); }}>
          <option value="">+ user</option>
          {users.filter(u => !l.users.includes(u.id)).map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
      </div>
      <div className="frow"><span className="f">windows (empty = 24/7)</span>
        {(l.windows || []).map((w, i) => (
          <span className="uchip" key={i}>
            <select className="in xs" value={w.weekday} onChange={e => setWin(i, "weekday", +e.target.value)}>
              {days.map((d, j) => <option key={j} value={j}>{d}</option>)}</select>
            <input className="in xs" type="time" style={{ width: 82 }} value={minToHM(w.start_min)} onChange={e => { const [h, m] = e.target.value.split(":").map(Number); setWin(i, "start_min", h * 60 + m); }} />
            –
            <input className="in xs" type="time" style={{ width: 82 }} value={minToHM(w.end_min)} onChange={e => { const [h, m] = e.target.value.split(":").map(Number); setWin(i, "end_min", h * 60 + m); }} />
            <button onClick={() => upd({ windows: (l.windows || []).filter((_, j) => j !== i) })}>✕</button>
          </span>))}
        <button className="btn xs" onClick={() => upd({ windows: [...(l.windows || []), { weekday: 1, start_min: 9 * 60, end_min: 18 * 60 }] })}>+ window</button>
      </div>
    </div>
  );
}
