import { useState } from "react";
import { post } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import Select from "../components/Select";

type Preview = { users: string[]; teams: string[]; schedules: { name: string; period_hours: number }[]; policies: { name: string; steps: number }[]; notes: string[] };
type Applied = { created: Record<string, number>; errors?: string[] };

export default function Import() {
  const qc = useQueryClient();
  const [src, setSrc] = useState<"oncall" | "opsgenie">("oncall");
  const [raw, setRaw] = useState("");
  const [prev, setPrev] = useState<Preview | null>(null);
  const [done, setDone] = useState<Applied | null>(null);
  const [err, setErr] = useState("");

  const run = async (apply: boolean) => {
    setErr(""); setDone(null);
    try {
      const r = await post<Preview & { applied?: Applied }>(`/import/${src}?apply=${apply}`, JSON.parse(raw || "{}"));
      if (apply) { setDone(r.applied || null); setPrev(null); toast("import applied"); qc.invalidateQueries(); }
      else setPrev(r);
    } catch (e) { setErr((e as Error).message); }
  };

  return (
    <>
      <div className="tb"><b>migrate in</b>
        <Select value={src} onChange={v => { setSrc(v as "oncall"); setPrev(null); }}
          options={[{ value: "oncall", label: "Grafana OnCall" }, { value: "opsgenie", label: "Opsgenie" }]} />
        <span className="muted">paste the exported JSON → dry-run → apply</span></div>
      <textarea className="in mono" style={{ width: "100%", minHeight: 160, fontSize: 11.5 }}
        placeholder={src === "oncall" ? `{"schedules":[…],"escalation_chains":[…],"users":[…]}` : `{"users":[…],"schedules":[…],"escalations":[…]}`}
        value={raw} onChange={e => setRaw(e.target.value)} />
      <div className="frow" style={{ marginTop: 8 }}>
        <button className="btn" onClick={() => run(false)} disabled={!raw.trim()}>dry run</button>
        <button className="btn accent" onClick={() => run(true)} disabled={!raw.trim()}>apply import</button>
        {err && <span className="sev critical">{err}</span>}
      </div>

      {prev && <div className="grid2" style={{ marginTop: 14 }}>
        <div className="panel"><h3>will import</h3><div className="body">
          <div className="kv"><span>users</span><span className="mono">{prev.users.join(", ") || "0"}</span></div>
          <div className="kv"><span>teams</span><span className="mono">{prev.teams.join(", ") || "0"}</span></div>
        </div></div>
        <div className="panel"><h3>objects</h3><div className="body">
          {prev.schedules.map(s => <div className="kv" key={s.name}><span>schedule</span><span className="mono">{s.name} · {s.period_hours}h</span></div>)}
          {prev.policies.map(p => <div className="kv" key={p.name}><span>policy</span><span className="mono">{p.name} · {p.steps} steps</span></div>)}
          {prev.notes.map((n, i) => <div className="kv" key={i}><span>note</span><span>{n}</span></div>)}
        </div></div>
      </div>}
      {done && <div className="panel" style={{ marginTop: 14 }}><h3>applied</h3><div className="body">
        {Object.entries(done.created).map(([k, v]) => <div className="kv" key={k}><span>{k}</span><span className="mono">{v}</span></div>)}
        {(done.errors || []).map((e, i) => <div className="kv" key={i}><span className="sev critical">error</span><span>{e}</span></div>)}
      </div></div>}
      <div className="muted" style={{ fontSize: 11, marginTop: 12 }}>
        OnCall: API export or <span className="mono">users/schedules/escalation_chains</span> JSON · Opsgenie: settings export
      </div>
    </>
  );
}
