import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { get, post, del, Schedule, Spec, Layer,  User, useList } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import { dow, minToHM, nameOf } from "../util";
import Select from "../components/Select";
import DateTime from "../components/DateTime";
import { Confirm } from "../components/Modal";
import { useLang, t } from "../i18n";

const H = 3600e9;
const UNITS = [["h", H], ["d", 24 * H], ["w", 168 * H]] as const;

export default function ScheduleEdit() {
  const { id } = useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  useLang();
  const users = useList<User[]>("users", "/users", 60000);
  const [name, setName] = useState("");
  const [spec, setSpec] = useState<Spec>({ layers: [], overrides: [] });
  const [loaded, setLoaded] = useState(id === "new");
  const [err, setErr] = useState("");
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (id !== "new") get<Schedule>("/schedules/" + id).then(s => { setName(s.name); setSpec(s.spec); setLoaded(true); }).catch(e => setErr(String(e)));
  }, [id]);

  if (!loaded) return <div className="spin">{err || t("sch.loading")}</div>;

  const save = async () => {
    if (!name.trim()) { toast(t("sch.nameReq"), true); return; }
    if (id === "new") await post("/schedules", { name, spec });
    else await post("/schedules/" + id, { name, spec });
    toast(t("sch.saved")); qc.invalidateQueries(); nav("/schedules");
  };
  const rm = async () => { await del("/schedules/" + id); toast(t("sch.deleted")); qc.invalidateQueries(); nav("/schedules"); };
  const upd = (i: number, l: Partial<Layer>) => setSpec(s => ({ ...s, layers: s.layers.map((x, j) => j === i ? { ...x, ...l } : x) }));

  return (
    <>
      <div className="tb">
        <input className="in" style={{ width: 240, fontWeight: 500 }} placeholder={t("sch.namePh")} value={name} onChange={e => setName(e.target.value)} />
        <button className="btn accent" onClick={save}>{t("a.save")}</button>
        {id !== "new" && <button className="btn danger" onClick={() => setConfirmDel(true)}>{t("a.delete")}</button>}
        {confirmDel && <Confirm title={t("sch.delQ")} body={name} onNo={() => setConfirmDel(false)}
          onYes={() => { setConfirmDel(false); rm(); }} />}
        <button className="btn" onClick={() => setSpec(s => ({ ...s, layers: [...s.layers, { anchor: new Date().toISOString(), period: 168 * H, users: [], windows: [] }] }))}>{t("sch.addLayer")}</button>
        <button className="btn" onClick={() => setSpec(s => ({ ...s, overrides: [...(s.overrides || []), { start: "", end: "", user: "" }] }))}>{t("oc.ovr")}</button>
      </div>

      {spec.layers.map((l, i) => <LayerEd key={i} l={l} users={users.data || []} upd={p => upd(i, p)}
        rm={() => setSpec(s => ({ ...s, layers: s.layers.filter((_, j) => j !== i) }))} />)}

      {!!(spec.overrides || []).length && <div className="editor-card"><h4>{t("sch.overrides")}</h4>
        {spec.overrides.map((o, i) => (
          <div className="frow" key={i}>
            <Select value={o.user} placeholder={t("sch.userPh")}
              onChange={v => setSpec(s => ({ ...s, overrides: s.overrides.map((x, j) => j === i ? { ...x, user: v } : x) }))}
              options={(users.data || []).map(u => ({ value: u.id, label: u.name }))} />
            <DateTime value={o.start ? new Date(o.start) : new Date()} onChange={d => setSpec(s => ({ ...s, overrides: s.overrides.map((x, j) => j === i ? { ...x, start: d.toISOString() } : x) }))} />
            <DateTime value={o.end ? new Date(o.end) : new Date()} onChange={d => setSpec(s => ({ ...s, overrides: s.overrides.map((x, j) => j === i ? { ...x, end: d.toISOString() } : x) }))} />
            <button className="btn xs danger" onClick={() => setSpec(s => ({ ...s, overrides: s.overrides.filter((_, j) => j !== i) }))}>✕</button>
          </div>))}
      </div>}
      {!spec.layers.length && <div className="empty">{t("sch.needLayer")}</div>}
    </>
  );
}

function LayerEd({ l, users, upd, rm }: { l: Layer; users: User[]; upd: (p: Partial<Layer>) => void; rm: () => void }) {
  useLang();
  const period = l.period / H;
  const unit = period % 168 === 0 ? "w" : period % 24 === 0 ? "d" : "h";
  const val = unit === "w" ? period / 168 : unit === "d" ? period / 24 : period;
  const setWin = (i: number, k: string, v: number) =>
    upd({ windows: (l.windows || []).map((w, j) => j === i ? { ...w, [k]: v } : w) });

  return (
    <div className="editor-card">
      <h4>{t("sch.layerTitle")}
        <button className="btn xs danger" onClick={rm}>{t("sch.remove")}</button></h4>
      <div className="frow">
        <label className="f">{t("sch.period")}
          <span className="frow"><input className="in xs" type="number" min="1" style={{ width: 64 }} value={val}
            onChange={e => upd({ period: Math.max(1, +e.target.value) * (UNITS.find(u => u[0] === unit)![1] as number) })} />
            <Select value={unit} onChange={v => upd({ period: val * (UNITS.find(u => u[0] === v)![1] as number) })}
              options={UNITS.map(u => ({ value: u[0], label: u[0] }))} /></span></label>
        <label className="f">{t("sch.anchor")}
          <DateTime value={l.anchor ? new Date(l.anchor) : new Date()}
            onChange={d => upd({ anchor: d.toISOString() })} /></label>
      </div>
      <div className="frow"><span className="f">{t("sch.rotOrder")}</span>
        {l.users.map((u, j) => (
          <span className="uchip" key={u + j}>{nameOf(users)(u)}
            <button onClick={() => upd({ users: l.users.filter((_, k) => k !== j) })} aria-label={t("sch.remove")}>✕</button>
            {j < l.users.length - 1 && <button onClick={() => { const a = [...l.users];[a[j], a[j + 1]] = [a[j + 1], a[j]]; upd({ users: a }); }} aria-label={t("sch.moveDown")}>↓</button>}
          </span>))}
        <Select value="" placeholder={t("sch.addUserPh")} onChange={v => { if (v) upd({ users: [...l.users, v] }); }}
          options={users.filter(u => !l.users.includes(u.id)).map(u => ({ value: u.id, label: u.name }))} />
      </div>
      <div className="frow"><span className="f">{t("sch.windows")}</span>
        {(l.windows || []).map((w, i) => (
          <span className="uchip" key={i}>
            <Select value={String(w.weekday)} onChange={v => setWin(i, "weekday", +v)}
              options={Array.from({ length: 7 }, (_, j) => ({ value: String(j), label: dow(j) }))} />
            <HM v={w.start_min} set={m => setWin(i, "start_min", m)} />
            –
            <HM v={w.end_min} set={m => setWin(i, "end_min", m)} />
            <button onClick={() => upd({ windows: (l.windows || []).filter((_, j) => j !== i) })}>✕</button>
          </span>))}
        <button className="btn xs" onClick={() => upd({ windows: [...(l.windows || []), { weekday: 1, start_min: 9 * 60, end_min: 18 * 60 }] })}>{t("sch.addWindow")}</button>
      </div>
    </div>
  );
}

// HH:MM free-typed input — no native time-picker chrome
function HM({ v, set }: { v: number; set: (m: number) => void }) {
  return <input className="in xs mono" style={{ width: 54 }} defaultValue={minToHM(v)} key={v}
    onBlur={e => {
      const m = e.target.value.match(/^(\d{1,2}):([0-5]\d)$/);
      if (m) set(Math.min(1439, (+m[1]) * 60 + (+m[2])));
      else e.target.value = minToHM(v);
    }} />;
}
