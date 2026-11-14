import { useState } from "react";
import { User, NotifyRule, useList, post, del } from "../api";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import { fmtSecs } from "../util";
import Select from "../components/Select";

const CH = ["log", "webhook", "ntfy", "telegram"];

export default function Users() {
  const users = useList<User[]>("users", "/users", 60000);
  const qc = useQueryClient();
  const [edit, setEdit] = useState<User | null>(null);
  const [nw, setNw] = useState(false);

  const save = async (u: User & { password?: string }) => {
    await post("/users", u);
    toast("saved"); qc.invalidateQueries(); setEdit(null); setNw(false);
  };

  return (
    <>
      <div className="tb"><b>{(users.data || []).length} users</b>
        <button className="btn xs accent" onClick={() => { setEdit(null); setNw(true); }}>+ new user</button></div>
      <div className="tblwrap"><table>
        <thead><tr><th>name</th><th>role</th><th>email</th><th>telegram</th><th>notify rules</th><th></th></tr></thead>
        <tbody>{(users.data || []).map(u => (
          <tr key={u.id} className="row">
            <td>{u.name}</td><td className="mono muted">{u.role || "user"}</td>
            <td className="muted">{u.email || "—"}</td><td className="mono muted">{u.telegram_id || "—"}</td>
            <td className="muted" style={{ fontSize: 11 }}>{(u.rules || []).map(r => `+${fmtSecs(r.delay_seconds)} ${r.channel}`).join(" · ") || "default (immediate)"}</td>
            <td><div className="row-actions">
              <button className="btn xs" onClick={() => { setEdit(u); setNw(false); }}>edit</button>
              <button className="btn xs danger" onClick={async () => { await del("/users/" + u.id); qc.invalidateQueries(); }}>✕</button>
            </div></td>
          </tr>))}</tbody>
      </table></div>
      {(edit || nw) && <UserForm u={edit} onSave={save} onCancel={() => { setEdit(null); setNw(false); }} />}
    </>
  );
}

function UserForm({ u, onSave, onCancel }: { u: User | null; onSave: (u: User & { password?: string }) => void; onCancel: () => void }) {
  const [f, setF] = useState<User & { password?: string }>(u || { id: "", name: "", email: "", telegram_id: "", role: "user", rules: [] });
  const addRule = () => setF({ ...f, rules: [...(f.rules || []), { delay_seconds: 60, channel: "ntfy" }] });
  return (
    <div className="editor-card" style={{ marginTop: 14 }}>
      <h4>{u ? "edit " + u.name : "new user"}</h4>
      <div className="frow">
        <label className="f">name<input className="in xs" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label className="f">role<Select value={f.role || "user"} onChange={v => setF({ ...f, role: v })}
          options={[{ value: "user", label: "user" }, { value: "admin", label: "admin" }]} /></label>
        <label className="f">password<input className="in xs" type="password" placeholder={u ? "(keep)" : ""} value={f.password || ""} onChange={e => setF({ ...f, password: e.target.value })} /></label>
        <label className="f">email<input className="in xs" value={f.email || ""} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <label className="f">telegram id<input className="in xs" style={{ width: 90 }} value={f.telegram_id || ""} onChange={e => setF({ ...f, telegram_id: e.target.value })} /></label>
      </div>
      <div className="frow"><span className="f">notification rules (in order, each delayed channel)</span>
        {(f.rules || []).map((r: NotifyRule, i: number) => (
          <span className="uchip" key={i}>
            +<input className="in xs" type="number" min="0" style={{ width: 56 }} value={r.delay_seconds}
              onChange={e => setF({ ...f, rules: f.rules.map((x, j) => j === i ? { ...x, delay_seconds: +e.target.value } : x) })} />s
            <Select value={r.channel} onChange={v => setF({ ...f, rules: f.rules.map((x, j) => j === i ? { ...x, channel: v } : x) })}
              options={CH.map(c => ({ value: c, label: c }))} />
            {r.channel !== "log" && <input className="in xs" style={{ width: 160 }} placeholder="target" value={r.to || ""}
              onChange={e => setF({ ...f, rules: f.rules.map((x, j) => j === i ? { ...x, to: e.target.value } : x) })} />}
            <button onClick={() => setF({ ...f, rules: f.rules.filter((_, j) => j !== i) })}>✕</button>
          </span>))}
        <button className="btn xs" onClick={addRule}>+ rule</button>
      </div>
      <div className="frow">
        <button className="btn xs accent" onClick={() => onSave(f)}>save</button>
        <button className="btn xs" onClick={onCancel}>cancel</button>
      </div>
    </div>
  );
}
