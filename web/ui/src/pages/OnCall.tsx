import { useState } from "react";
import { Oncall, Schedule, Shift, User, useList, get, post } from "../api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fmtT, fmtHM, userColor, uname, days } from "../util";
import { toast } from "../components/Toasts";

const DAY = 86400e3;

export default function OnCall() {
  const [offset, setOffset] = useState(0);
  const [open, setOpen] = useState<string | null>(null);
  const oncall = useList<Oncall[]>("oncall", "/oncall");
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const users = useList<User[]>("users", "/users", 60000);
  const qc = useQueryClient();
  const now = new Date();
  const day = now.getDay();
  const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - (day + 6) % 7 + offset * 7);
  const from = new Date(monday.getTime() - 12 * 3600e3).toISOString();
  const to = new Date(monday.getTime() + 7.5 * DAY).toISOString();

  return (
    <>
      <div className="tb">
        <div className="calnav">
          <button className="btn xs" onClick={() => setOffset(o => o - 1)}>‹</button>
          <button className="btn xs" onClick={() => setOffset(0)}>today</button>
          <button className="btn xs" onClick={() => setOffset(o => o + 1)}>›</button>
          <span className="mono muted">{fmtT(monday.toISOString())} →</span>
        </div>
        <span className="muted"><b>{(schedules.data || []).length}</b> schedules</span>
      </div>
      <div className="cards">
        {(oncall.data || []).map(oc => {
          const s = (schedules.data || []).find(x => x.id === oc.schedule_id);
          return (
            <div className="card" key={oc.schedule_id}>
              <h3>{oc.schedule_name}</h3>
              <div className="who"><span className="usw" style={{ background: userColor(oc.user) }} />{oc.user ? uname(oc.user) : <span className="none">nobody on call</span>}</div>
              <div className="next">handoff → <b>{fmtT(oc.next_handoff)}</b></div>
              <button className="btn xs ghost" onClick={() => setOpen(open === oc.schedule_id ? null : oc.schedule_id)}>+ override</button>
              {open === oc.schedule_id && <OvrForm sid={oc.schedule_id} users={users.data || []} spec={s?.spec} done={() => { setOpen(null); qc.invalidateQueries(); }} />}
            </div>
          );
        })}
      </div>
      <h4 className="muted" style={{ margin: "0 0 10px" }}>week</h4>
      {(schedules.data || []).map(s => <WeekCal key={s.id} s={s} from={from} to={to} monday={monday} ovrUsers={users.data || []} />)}
      <div className="legend">
        {(users.data || []).map(u => <span key={u.id}><i className="sw" style={{ background: userColor(u.id) }} />{u.name}</span>)}
        <span className="muted">dashed = override</span>
      </div>
    </>
  );
}

function WeekCal({ s, from, to, monday, ovrUsers }: { s: Schedule; from: string; to: string; monday: Date; ovrUsers: User[] }) {
  const shifts = useQuery({ queryKey: ["shifts", s.id, from], queryFn: () => get<Shift[]>(`/schedules/${s.id}/shifts?from=${from}&to=${to}`), refetchInterval: 60000 });
  const qc = useQueryClient();
  const [f, setF] = useState(false);
  const cols: { d: Date; blks: Shift[] }[] = Array.from({ length: 7 }, (_, i) => ({
    d: new Date(monday.getTime() + i * DAY), blks: [],
  }));
  for (const sh of shifts.data || []) {
    const st = new Date(sh.start), en = new Date(sh.end);
    if (en <= cols[0].d || st >= new Date(monday.getTime() + 7 * DAY)) continue;
    for (const c of cols) {
      const d0 = c.d, d1 = new Date(c.d.getTime() + DAY);
      if (st < d1 && en > d0) { c.blks.push(sh); break; }
    }
  }
  const today = new Date();
  return (
    <div className="week">
      <h4>{s.name} <button className="btn xs ghost" style={{ marginLeft: 8 }} onClick={() => setF(v => !v)}>+ override</button></h4>
      {f && <div style={{ marginBottom: 8 }}><OvrForm sid={s.id} users={ovrUsers} spec={s.spec} done={() => { setF(false); qc.invalidateQueries(); }} /></div>}
      <div className="cal">
        {cols.map(c => (
          <div key={c.d.toISOString()} className={"calcol" + (c.d.toDateString() === today.toDateString() ? " today" : c.d < today ? " dim" : "")}>
            <div className="calh">{days[c.d.getDay()]} {c.d.getDate()}</div>
            {c.blks.map((sh, i) => (
              <div className={"blk" + (sh.user.startsWith("ovr:") ? " ovr" : "")} key={i} style={{ borderLeftColor: userColor(sh.user) }}>
                <span className="blk-u">{uname(sh.user.replace(/^ovr:/, ""))}</span>
                <span className="blk-t mono">{fmtHM(sh.start)}–{fmtHM(sh.end)}{sh.user.startsWith("ovr:") ? " ⚡" : ""}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

function OvrForm({ sid, users, spec, done }: { sid: string; users: User[]; spec?: { overrides?: unknown[] }; done: () => void }) {
  const [u, setU] = useState(users[0]?.id || "");
  const [st, setSt] = useState("");
  const [en, setEn] = useState("");
  return (
    <form className="frow" onSubmit={async e => {
      e.preventDefault();
      await post(`/schedules/${sid}/overrides`, { spec, user: u, start: new Date(st).toISOString(), end: new Date(en).toISOString() });
      toast("override added"); done();
    }}>
      <select className="in xs" value={u} onChange={e => setU(e.target.value)}>{users.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select>
      <input className="in xs" type="datetime-local" required value={st} onChange={e => setSt(e.target.value)} />
      <input className="in xs" type="datetime-local" required value={en} onChange={e => setEn(e.target.value)} />
      <button className="btn xs accent">add</button>
    </form>
  );
}
