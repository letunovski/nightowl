import { NotifyAttempt, Group, useList } from "../api";
import { useState } from "react";
import Drawer from "../components/Drawer";
import { Policy, Schedule } from "../api";
import { useLang, t } from "../i18n";

export default function Deliveries() {
  const log = useList<NotifyAttempt[]>("nlog", "/notifylog");
  const groups = useList<Group[]>("groups", "/groups", 10000);
  const policies = useList<Policy[]>("policies", "/policies", 60000);
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const [detail, setDetail] = useState<string | null>(null);
  useLang();
  const g = (id: string) => (groups.data || []).find(x => x.id === id);

  return (
    <>
      <div className="tb"><b>{(log.data || []).length} {t("dl.title")}</b><span className="muted">{t("dl.sub")}</span></div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("dl.time")}</th><th>{t("dl.channel")}</th><th>{t("dl.target")}</th><th>{t("dl.alert")}</th><th>{t("dl.step")}</th><th>{t("dl.status")}</th></tr></thead>
        <tbody>{(log.data || []).map(n => (
          <tr key={n.id} className="row" data-id={n.group_id} onClick={() => g(n.group_id) && setDetail(n.group_id)}>
            <td className="mono muted">{new Date(n.sent_at).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" })}</td>
            <td className="mono">{n.channel}</td>
            <td className="mono muted" style={{ fontSize: 11 }}>{n.target}</td>
            <td className="title">{g(n.group_id)?.title || n.group_id.slice(0, 12) + "…"}</td>
            <td className="num mono">{n.step + 1}</td>
            <td><span className={"sev " + (n.status === "ok" ? "resolved" : "critical")}>{n.status}{n.error ? ": " + n.error : ""}</span></td>
          </tr>))}</tbody>
      </table></div>
      {detail && <Drawer id={detail} policies={policies.data || []} schedules={schedules.data || []} close={() => setDetail(null)} />}
    </>
  );
}
