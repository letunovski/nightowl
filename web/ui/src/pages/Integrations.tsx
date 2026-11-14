import { useState } from "react";
import { Integration, useList, post, del } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import { fmtT } from "../util";

const KINDS = [["generic", "generic JSON"], ["alertmanager", "Alertmanager webhook"]];

export default function Integrations() {
  const ints = useList<Integration[]>("integrations", "/integrations", 10000);
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState("generic");
  const [sel, setSel] = useState<string | null>(null);
  const it = (ints.data || []).find(i => i.id === sel);

  const url = (t: string) => location.origin + "/api/v0/i/" + t;

  return (
    <>
      <div className="tb"><b>{(ints.data || []).length} integrations</b>
        <span className="muted">each gets a token URL — no login needed to push alerts</span></div>
      <div className="tblwrap"><table>
        <thead><tr><th>name</th><th>kind</th><th>token</th><th>created</th><th></th></tr></thead>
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
          <h3>{it.name} — {it.kind} <button className="btn xs" onClick={() => { navigator.clipboard.writeText(url(it.token)); toast("copied"); }}>copy url</button></h3>
          <pre className="mono">{it.kind === "alertmanager" ? `receivers:
- name: nightowl
  webhook_configs:
  - url: '${url(it.token)}'
route:
  receiver: nightowl` : `curl -X POST ${url(it.token)} \\
  -H 'Content-Type: application/json' \\
  -d '{"title":"disk full","service":"db-1","severity":"critical"}'`}</pre>
        </div>)}
      <form className="form" onSubmit={async e => {
        e.preventDefault();
        const r = await post<Integration>("/integrations", { name, kind });
        toast("integration created"); setName(""); setSel(r.id); qc.invalidateQueries();
      }}>
        <b>new integration</b>
        <input className="in xs" placeholder="name" required value={name} onChange={e => setName(e.target.value)} />
        <select className="in xs" value={kind} onChange={e => setKind(e.target.value)}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <button className="btn xs accent">create</button>
      </form>
      <div className="muted" style={{ fontSize: 11, marginTop: 10 }}>
        unauthenticated intake also available: <span className="mono">POST /api/v0/alerts</span> and <span className="mono">POST /api/v0/integrations/alertmanager</span>
      </div>
    </>
  );
}
