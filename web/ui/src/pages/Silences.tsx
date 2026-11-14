import { useState } from "react";
import { Silence, useList, post, del } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import { fmtT } from "../util";
import Select from "../components/Select";

export default function Silences() {
  const sil = useList<Silence[]>("silences", "/silences");
  const qc = useQueryClient();
  const [m, setM] = useState<Record<string, string>>({});
  const [comment, setComment] = useState("");
  const [mins, setMins] = useState(60);
  const now = new Date();

  return (
    <>
      <div className="tb"><b>{(sil.data || []).length} silences</b><span className="muted">mute incoming alerts matching labels</span></div>
      <div className="tblwrap"><table>
        <thead><tr><th>matchers</th><th>comment</th><th>window</th><th>state</th><th></th></tr></thead>
        <tbody>{(sil.data || []).map(s => {
          const active = new Date(s.ends_at) > now && new Date(s.starts_at) <= now;
          return (
            <tr key={s.id} className="row">
              <td className="mono" style={{ fontSize: 11.5 }}>{Object.entries(s.matchers).map(([k, v]) => `${k}=${v}`).join(" ")}</td>
              <td className="muted">{s.comment || "—"}</td>
              <td className="mono muted" style={{ fontSize: 11 }}>{fmtT(s.starts_at)} → {fmtT(s.ends_at)}</td>
              <td><span className={"sev " + (active ? "warning" : "info")}>{active ? "active" : new Date(s.ends_at) <= now ? "expired" : "pending"}</span></td>
              <td><button className="btn xs danger" onClick={async () => { await del("/silences/" + s.id); qc.invalidateQueries(); }}>✕</button></td>
            </tr>);
        })}</tbody>
      </table></div>
      <form className="form" onSubmit={async e => {
        e.preventDefault();
        await post("/silences", { matchers: m, comment, starts_at: now.toISOString(), ends_at: new Date(now.getTime() + mins * 60e3).toISOString() });
        toast("silence created"); setM({}); setComment(""); qc.invalidateQueries();
      }}>
        <b>new silence</b>
        <input className="in xs" style={{ width: 200 }} placeholder="label=value, comma-sep" required
          value={Object.entries(m).map(([k, v]) => `${k}=${v}`).join(",")}
          onChange={e => setM(Object.fromEntries(e.target.value.split(",").filter(Boolean).map(p => { const [k, ...r] = p.split("="); return [k.trim(), r.join("=").trim()]; })))} />
        <input className="in xs" placeholder="comment" value={comment} onChange={e => setComment(e.target.value)} />
        <Select value={String(mins)} onChange={v => setMins(+v)}
          options={[30, 60, 120, 480, 1440].map(x => ({ value: String(x), label: x >= 60 ? x / 60 + "h" : x + "m" }))} />
        <button className="btn xs accent">create</button>
      </form>
    </>
  );
}
