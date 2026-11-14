import { Report, Stats, useList } from "../api";
import { fmtSecs, fmtD } from "../util";
import { useLang, t } from "../i18n";

export default function Reports() {
  const r = useList<Report>("report", "/report", 15000);
  const s = useList<Stats>("stats", "/stats");
  useLang();
  const d = r.data;
  if (!d) return <div className="spin">{t("rep.loading")}</div>;
  const days = Object.entries(d.days || {}).sort(([a], [b]) => a.localeCompare(b)).slice(-14);
  const maxDay = Math.max(1, ...days.map(([, v]) => v));
  const svcs = Object.entries(d.services || {}).sort((a, b) => total(b[1]) - total(a[1]));
  const maxSvc = Math.max(1, ...svcs.map(([, m]) => total(m)));

  return (
    <>
      <div className="metric">
        <div className="m"><b className="mono">{d.groups_total}</b><span>{t("rep.total")}</span></div>
        <div className="m"><b className="mono">{fmtSecs(s.data?.mtta_seconds)}</b><span>{t("rep.mtta")}</span></div>
        <div className="m"><b className="mono">{fmtSecs(s.data?.mttr_seconds)}</b><span>{t("rep.mttr")}</span></div>
        <div className="m"><b className="mono">{(s.data?.firing ?? 0)}</b><span>{t("rep.firingNow")}</span></div>
      </div>
      <div className="grid2">
        <div className="panel"><h3>{t("rep.bySvc")}</h3><div className="body">
          {svcs.length ? svcs.map(([name, m]) => (
            <div className="bar-row" key={name}>
              <span className="lbl">{name || "—"}</span>
              <div className="bar">
                <div className="b-firing" style={{ width: (m.firing || 0) / maxSvc * 100 + "%" }} />
                <div className="b-acked" style={{ width: (m.acked || 0) / maxSvc * 100 + "%" }} />
                <div className="b-resolved" style={{ width: (m.resolved || 0) / maxSvc * 100 + "%" }} />
              </div>
              <span className="mono muted" style={{ width: 40, textAlign: "right" }}>{total(m)}</span>
            </div>)) : <div className="empty">{t("rep.empty")}</div>}
          <div className="legend"><span><i className="sw" style={{ background: "var(--firing)" }} />{t("rep.firing")}</span>
            <span><i className="sw" style={{ background: "var(--warn)" }} />{t("rep.acked")}</span>
            <span><i className="sw" style={{ background: "var(--ok)" }} />{t("rep.resolved")}</span></div>
        </div></div>
        <div className="panel"><h3>{t("rep.perDay")}</h3><div className="body">
          <div className="spark">
            {days.map(([day, v]) => <div key={day} title={`${day}: ${v}`} style={{ height: Math.max(2, v / maxDay * 100) + "%" }} />)}
          </div>
          <div className="muted" style={{ fontSize: 10, marginTop: 6, display: "flex", justifyContent: "space-between" }}>
            <span className="mono">{days[0] ? fmtD(days[0][0]) : ""}</span>
            <span className="mono">{days[0]?.[0] !== days[days.length - 1]?.[0] ? fmtD(days[days.length - 1][0]) : ""}</span>
          </div>
        </div></div>
      </div>
    </>
  );
}
const total = (m: Record<string, number>) => (m.firing || 0) + (m.acked || 0) + (m.resolved || 0) + (m.silenced || 0);
