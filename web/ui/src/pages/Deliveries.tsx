import { NotifyAttempt, Group, useList, User } from "../api";
import { useState } from "react";
import Drawer from "../components/Drawer";
import { Policy, Schedule } from "../api";
import Select from "../components/Select";
import { nameOf, loc } from "../util";
import { useLang, t } from "../i18n";

export default function Deliveries() {
  const log = useList<NotifyAttempt[]>("nlog", "/notifylog");
  const groups = useList<Group[]>("groups", "/groups", 10000);
  const users = useList<User[]>("users", "/users", 60000);
  const policies = useList<Policy[]>("policies", "/policies", 60000);
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const [detail, setDetail] = useState<string | null>(null);
  const [ch, setCh] = useState("");
  const [st, setSt] = useState("");
  useLang();
  const g = (id: string) => (groups.data || []).find(x => x.id === id);
  const who = nameOf(users.data);

  let rows = log.data || [];
  if (ch) rows = rows.filter(n => n.channel === ch);
  if (st) rows = rows.filter(n => n.status === st);
  const chans = [...new Set((log.data || []).map(n => n.channel))].sort();
  const stats = [...new Set((log.data || []).map(n => n.status))].sort();

  return (
    <>
      <div className="tb"><b>{rows.length} {t("dl.title")}</b><span className="muted">{t("dl.sub")}</span>
        <span style={{ marginLeft: "auto", display: "flex", gap: 8 }}>
          <Select value={ch} placeholder={t("dl.fCh")}
            options={[{ value: "", label: t("dl.all") }, ...chans.map(c => ({ value: c, label: c }))]}
            onChange={setCh} />
          <Select value={st} placeholder={t("dl.fSt")}
            options={[{ value: "", label: t("dl.all") }, ...stats.map(s => ({ value: s, label: s }))]}
            onChange={setSt} />
        </span></div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("dl.time")}</th><th>{t("dl.channel")}</th><th>{t("dl.target")}</th><th>{t("dl.alert")}</th><th>{t("dl.step")}</th><th>{t("dl.status")}</th></tr></thead>
        <tbody>{rows.map(n => {
          const grp = g(n.group_id);
          return (
            <tr key={n.id} className="row" data-id={n.group_id}
              style={grp ? undefined : { cursor: "default" }}
              onClick={() => grp && setDetail(n.group_id)}>
              <td className="mono muted">{new Date(n.sent_at).toLocaleString(loc(), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td>
              <td className="mono">{n.channel}</td>
              <td className="mono muted" style={{ fontSize: 11 }}>{who(n.target)}</td>
              <td className="title">{grp ? grp.title : <span className="muted" title={n.group_id}>{t("dl.gone")}</span>}</td>
              <td className="num mono">{n.step + 1}</td>
              <td><span className={"sev " + (n.status === "ok" ? "resolved" : "critical")}>{n.status}</span>
                {n.error && <span className="dl-err" title={n.error}>{n.error}</span>}</td>
            </tr>);
        })}</tbody>
      </table></div>
      {detail && <Drawer id={detail} policies={policies.data || []} schedules={schedules.data || []} close={() => setDetail(null)} />}
    </>
  );
}
