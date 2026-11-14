import { useState } from "react";
import { Oncall, Schedule, Shift, User, useList, get, post } from "../api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fmtT, fmtHM, userColor, uname, days } from "../util";
import { toast } from "../components/Toasts";
import Select from "../components/Select";
import Modal from "../components/Modal";
import { useLang, t } from "../i18n";
import { useNavigate } from "react-router-dom";

const DAY = 86400e3;

export default function OnCall() {
  const [offset, setOffset] = useState(0);
  const [ovrId, setOvrId] = useState<string | null>(null);
  const nav = useNavigate();
  useLang();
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
          <button className="btn xs" onClick={() => setOffset(0)}>{t("oc.today")}</button>
          <button className="btn xs" onClick={() => setOffset(o => o + 1)}>›</button>
          <span className="mono muted">{fmtT(monday.toISOString())} →</span>
        </div>
        <span className="muted"><b>{(schedules.data || []).length}</b> {t("oc.schedules")}</span>
      </div>
      <div className="cards">
        {(oncall.data || []).map(oc => {
          return (
            <div className="card" key={oc.schedule_id}>
              <h3>{oc.schedule_name}</h3>
              <div className="who"><span className="usw" style={{ background: userColor(oc.user) }} />{oc.user ? uname(oc.user) : <span className="none">{t("oc.nobody")}</span>}</div>
              <div className="next">{t("oc.handoff")} → <b>{fmtT(oc.next_handoff)}</b></div>
              <div style={{ display: "flex", gap: 6 }}>
                <button className="btn xs ghost" onClick={() => setOvrId(oc.schedule_id)}>{t("oc.ovr")}</button>
                <button className="btn xs" onClick={() => nav(`/schedules/${oc.schedule_id}`)}>{t("oc.editPlan")}</button>
              </div>
              {ovrId === oc.schedule_id && <OvrModal sid={oc.schedule_id} sname={oc.schedule_name} users={users.data || []}
                done={() => { setOvrId(null); qc.invalidateQueries(); }} />}
            </div>
          );
        })}
      </div>
      <h4 className="muted" style={{ margin: "0 0 10px" }}>{t("oc.week")}</h4>
      {(schedules.data || []).map(s => <WeekCal key={s.id} s={s} from={from} to={to} monday={monday} ovrUsers={users.data || []} />)}
      <div className="legend">
        {(users.data || []).map(u => <span key={u.id}><i className="sw" style={{ background: userColor(u.id) }} />{u.name}</span>)}
        <span className="muted"><i className="sw ovrsw" />{t("oc.legend")}</span>
      </div>
    </>
  );
}

function WeekCal({ s, from, to, monday, ovrUsers }: { s: Schedule; from: string; to: string; monday: Date; ovrUsers: User[] }) {
  const shifts = useQuery({ queryKey: ["shifts", s.id, from], queryFn: () => get<Shift[]>(`/schedules/${s.id}/shifts?from=${from}&to=${to}`), refetchInterval: 60000 });
  const qc = useQueryClient();
  const nav = useNavigate();
  const [ovr, setOvr] = useState<{ day?: Date } | null>(null);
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
      <h4>{s.name}
        <button className="btn xs ghost" style={{ marginLeft: 8 }} onClick={() => setOvr({})}>{t("oc.ovr")}</button>
        <button className="btn xs" onClick={() => nav(`/schedules/${s.id}`)}>{t("oc.editPlan")}</button>
      </h4>
      {ovr && <OvrModal sid={s.id} sname={s.name} users={ovrUsers} day={ovr.day}
        done={() => { setOvr(null); qc.invalidateQueries(); }} />}
      <div className="cal">
        {cols.map(c => (
          <div key={c.d.toISOString()} title={t("oc.clickDay")}
            className={"calcol" + (c.d.toDateString() === today.toDateString() ? " today" : c.d < today ? " dim" : "")}
            onClick={() => setOvr({ day: c.d })}>
            <div className="calh">{days[c.d.getDay()]} {c.d.getDate()}</div>
            {c.blks.map((sh, i) => (
              <div className={"blk" + (sh.layer === -1 ? " ovr" : "")} key={i} style={{ borderLeftColor: userColor(sh.user) }}>
                <span className="blk-u">{uname(sh.user)}{sh.layer === -1 && <i className="ovrtag">ovr</i>}</span>
                <span className="blk-t mono">{fmtHM(sh.start)}–{fmtHM(sh.end)}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const toLoc = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

function OvrModal({ sid, sname, users, day, done }: {
  sid: string; sname: string; users: User[]; day?: Date; done: () => void;
}) {
  const d0 = day || new Date();
  const [u, setU] = useState(users[0]?.id || "");
  const [st, setSt] = useState(toLoc(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate())));
  const [en, setEn] = useState(toLoc(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 1)));
  const save = async () => {
    await post(`/schedules/${sid}/overrides`, { user: u, start: new Date(st).toISOString(), end: new Date(en).toISOString() });
    toast("override added"); done();
  };
  return (
    <Modal title={t("oc.ovrTitle") + " — " + sname} onClose={done} w={380}>
      <label className="f">{t("oc.ovrWho")}
        <Select value={u} onChange={setU} options={users.map(x => ({ value: x.id, label: x.name }))} xs={false} /></label>
      <div className="frow" style={{ gap: 10 }}>
        <label className="f" style={{ flex: 1 }}>{t("oc.ovrFrom")}
          <input className="in" type="datetime-local" value={st} onChange={e => setSt(e.target.value)} /></label>
        <label className="f" style={{ flex: 1 }}>{t("oc.ovrTo")}
          <input className="in" type="datetime-local" value={en} onChange={e => setEn(e.target.value)} /></label>
      </div>
      <div className="muted" style={{ fontSize: 11.5 }}>{t("oc.ovrHint")}</div>
      <div className="m-foot">
        <button className="btn xs" onClick={done}>{t("a.cancel")}</button>
        <button className="btn xs accent" disabled={!u || !st || !en || new Date(en) <= new Date(st)} onClick={save}>{t("oc.ovrAdd")}</button>
      </div>
    </Modal>
  );
}
