import { useState } from "react";
import { Integration, useList, post, del } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import { fmtT } from "../util";
import Select from "../components/Select";
import EditDrawer from "../components/EditDrawer";
import { useLang, t } from "../i18n";

const KINDS = [
  ["generic", "int.kGeneric"], ["alertmanager", "int.kAm"], ["grafana", "int.kGrafana"],
  ["datadog", "int.kDatadog"], ["pagerduty", "int.kPagerduty"], ["zabbix", "int.kZabbix"],
  ["uptimekuma", "int.kKuma"], ["uptimerobot", "int.kRobot"],
];

const snippet = (kind: string, url: string) => {
  switch (kind) {
    case "alertmanager": return `receivers:
- name: nightowl
  webhook_configs:
  - url: '${url}'
route:
  receiver: nightowl`;
    case "grafana": return `# grafana alerting → contact points
# new contact point → type: webhook
url: ${url}
# alertmanager-compatible payload — no extra config needed`;
    case "datadog": return `# monitors → manage monitors → @webhook
# settings → integrations → webhooks → new
url: ${url}
payload: {"title":"$EVENT_TITLE","body":"$EVENT_MSG","alert_type":"$ALERT_TYPE","alert_id":"$ALERT_ID","tags":"$TAGS","hostname":"$HOSTNAME"}`;
    case "pagerduty": return `# service → integrations → generic events api (v2)
# or: orchestrations/extensions → webhook
POST ${url}
{"event":{"event_action":"trigger","dedup_key":"dedup1",
 "payload":{"summary":"cpu 95%","severity":"critical","source":"node-42","component":"payments"}}}`;
    case "zabbix": return `# alerts → media types → webhook (javascript)
# message templates → problem/problem recovery
POST ${url}
{"subject":"{EVENT.NAME}","severity":"{EVENT.SEVERITY}",
 "host":"{HOST.NAME}","status":"{EVENT.STATUS}","event_id":"{EVENT.ID}",
 "message":"{EVENT.OPDATA}"}`;
    case "uptimekuma": return `# status page → settings → notifications → webhook
POST ${url}
# kuma sends {heartbeat:{status,msg}, monitor:{name,url}}`;
    case "uptimerobot": return `# my settings → alert contacts → webhook
POST ${url}
{"title":"$monitorFriendlyName","status":"$alertTypeFriendlyName","monitorID":"$monitorID"}`;
    default: return `curl -X POST ${url}   -H 'Content-Type: application/json'   -d '{"title":"disk full","service":"db-1","severity":"critical"}'`;
  }
};

export default function Integrations() {
  const ints = useList<Integration[]>("integrations", "/integrations", 10000);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState("generic");
  const [sel, setSel] = useState<string | null>(null);
  const [nw, setNw] = useState(false);
  useLang();
  const it = (ints.data || []).find(i => i.id === sel);

  const url = (tok: string) => location.origin + "/api/v0/i/" + tok;

  return (
    <>
      <div className="tb"><b>{(ints.data || []).length} {t("int.title")}</b>
        <button className="btn xs accent" onClick={() => setNw(true)}>{t("int.new")}</button>
        <a className="btn xs ghost" href="/status" target="_blank" rel="noreferrer">{t("int.status")} ↗</a>
        <span className="muted">{t("int.sub")}</span></div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("int.name")}</th><th>{t("int.kind")}</th><th>{t("int.token")}</th><th>{t("int.createdAt")}</th><th></th></tr></thead>
        <tbody>{(ints.data || []).map(i => (
          <tr key={i.id} className="row" data-id={i.id} onClick={() => setSel(sel === i.id ? null : i.id)}>
            <td>{i.name}</td><td className="mono muted">{i.kind}</td>
            <td className="mono muted" style={{ fontSize: 11 }}>{i.token.slice(0, 12)}…</td>
            <td className="mono muted">{fmtT(i.created_at)}</td>
            <td onClick={e => e.stopPropagation()}><button className="btn xs danger" onClick={async () => { await del("/integrations/" + i.id); qc.invalidateQueries(); }}>✕</button></td>
          </tr>))}</tbody>
      </table></div>
      {it && (
        <div className="panel" style={{ marginTop: 14 }}>
          <h3>{it.name} — {it.kind} <button className="btn xs" onClick={() => { navigator.clipboard.writeText(url(it.token)); toast(t("int.copied")); }}>{t("int.copyUrl")}</button></h3>
          <pre className="mono">{snippet(it.kind, url(it.token))}</pre>
        </div>)}
      {nw && <EditDrawer title={t("int.new")} close={() => setNw(false)}>
        <form className="form" onSubmit={async e => {
          e.preventDefault();
          const r = await post<Integration>("/integrations", { name, kind });
          toast(t("int.created")); setName(""); setSel(r.id); setNw(false); qc.invalidateQueries();
        }}>
          <input className="in" placeholder={t("int.name")} required value={name} onChange={e => setName(e.target.value)} />
          <Select value={kind} onChange={setKind} options={KINDS.map(([k, l]) => ({ value: k, label: t(l) }))} />
          <button className="btn accent">{t("a.create")}</button>
        </form>
      </EditDrawer>}
      <div className="muted" style={{ fontSize: 11, marginTop: 10 }}>
        {t("int.anon")} <span className="mono">POST /api/v0/alerts</span> {t("int.and")} <span className="mono">POST /api/v0/integrations/alertmanager</span>
      </div>
    </>
  );
}
