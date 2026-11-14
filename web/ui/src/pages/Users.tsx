import { useState } from "react";
import { User, NotifyRule, useList, post, del, get } from "../api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "../components/Toasts";
import { fmtSecs } from "../util";
import Select from "../components/Select";
import { Confirm } from "../components/Modal";
import EditDrawer from "../components/EditDrawer";
import { useLang, t } from "../i18n";

const CH = ["log", "webhook", "ntfy", "telegram", "email", "sms", "voice"];

export default function Users() {
  const users = useList<User[]>("users", "/users", 60000);
  const me = useQuery({ queryKey: ["me"], queryFn: () => get<{ user?: { id: string } }>("/me"), staleTime: 60000 });
  const qc = useQueryClient();
  const [edit, setEdit] = useState<User | null>(null);
  const [delU, setDel] = useState<User | null>(null);
  const [nw, setNw] = useState(false);
  useLang();

  const save = async (u: User & { password?: string }) => {
    await post("/users", u);
    toast(t("toast.saved")); qc.invalidateQueries(); setEdit(null); setNw(false);
  };

  return (
    <>
      <div className="tb"><b>{(users.data || []).length} {t("usr.count")}</b>
        <button className="btn xs accent" onClick={() => { setEdit(null); setNw(true); }}>{t("usr.new")}</button></div>
      <div className="tblwrap"><table>
        <thead><tr><th>{t("usr.name")}</th><th>{t("usr.role")}</th><th>{t("usr.email")}</th><th>{t("usr.telegram")}</th><th>{t("usr.rules")}</th><th></th></tr></thead>
        <tbody>{(users.data || []).map(u => (
          <tr key={u.id} className="row">
            <td>{u.name}</td><td className="mono muted">{u.role === "user" ? "member" : u.role || "member"}</td>
            <td className="muted">{u.email || "—"}</td><td className="mono muted">{u.telegram_id || u.phone || "—"}</td>
            <td className="muted" style={{ fontSize: 11 }}>{(u.rules || []).map(r => `+${fmtSecs(r.delay_seconds)} ${r.channel}`).join(" · ") || t("usr.rulesDefault")}</td>
            <td><div className="row-actions">
              <button className="btn xs" onClick={() => { setEdit(u); setNw(false); }}>{t("a.edit")}</button>
              {u.id !== me.data?.user?.id && !(u.role === "admin" && (users.data || []).filter(x => x.role === "admin").length <= 1) &&
                <button className="btn xs danger" onClick={() => setDel(u)}>✕</button>}
            </div></td>
          </tr>))}</tbody>
      </table></div>
      {(edit || nw) && <EditDrawer title={edit ? t('usr.editTitle') : t('usr.newUser')} close={() => { setEdit(null); setNw(false); }}>
        <UserForm u={edit} onSave={save} onCancel={() => { setEdit(null); setNw(false); }} />
      </EditDrawer>}
      {delU && <Confirm title={t("usr.delQ")} body={delU.name} onNo={() => setDel(null)}
        onYes={async () => { await del("/users/" + delU.id); setDel(null); qc.invalidateQueries(); }} />}
    </>
  );
}

function UserForm({ u, onSave, onCancel }: { u: User | null; onSave: (u: User & { password?: string }) => void; onCancel: () => void }) {
  const [f, setF] = useState<User & { password?: string }>(u || { id: "", name: "", email: "", telegram_id: "", phone: "", role: "member", rules: [] });
  useLang();
  const addRule = () => setF({ ...f, rules: [...(f.rules || []), { delay_seconds: 60, channel: "ntfy" }] });
  return (
    <div>
      <div className="frow">
        <label className="f">{t("usr.name")}<input className="in xs" value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
        <label className="f">{t("usr.role")}<Select value={f.role || "member"} onChange={v => setF({ ...f, role: v })}
          options={[{ value: "member", label: "member" }, { value: "admin", label: "admin" }]} /></label>
        <label className="f">{t("login.pass")}<input className="in xs" type="password" placeholder={u ? t("usr.keep") : ""} value={f.password || ""} onChange={e => setF({ ...f, password: e.target.value })} /></label>
        <label className="f">{t("usr.email")}<input className="in xs" value={f.email || ""} onChange={e => setF({ ...f, email: e.target.value })} /></label>
        <label className="f">{t("usr.telegramId")}<input className="in xs" style={{ width: 90 }} value={f.telegram_id || ""} onChange={e => setF({ ...f, telegram_id: e.target.value })} /></label>
        <label className="f">{t("me.phone")}<input className="in xs" style={{ width: 110 }} value={f.phone || ""} onChange={e => setF({ ...f, phone: e.target.value })} /></label>
      </div>
      <div className="frow"><span className="f">{t("usr.rulesHint")}</span>
        {(f.rules || []).map((r: NotifyRule, i: number) => (
          <span className="uchip" key={i}>
            +<input className="in xs" type="number" min="0" style={{ width: 56 }} value={r.delay_seconds}
              onChange={e => setF({ ...f, rules: f.rules.map((x, j) => j === i ? { ...x, delay_seconds: +e.target.value } : x) })} />s
            <Select value={r.channel} onChange={v => setF({ ...f, rules: f.rules.map((x, j) => j === i ? { ...x, channel: v } : x) })}
              options={CH.map(c => ({ value: c, label: c }))} />
            {r.channel !== "log" && <input className="in xs" style={{ width: 160 }} placeholder={t("usr.target")} value={r.to || ""}
              onChange={e => setF({ ...f, rules: f.rules.map((x, j) => j === i ? { ...x, to: e.target.value } : x) })} />}
            <button onClick={() => setF({ ...f, rules: f.rules.filter((_, j) => j !== i) })}>✕</button>
          </span>))}
        <button className="btn xs" onClick={addRule}>{t("usr.addRule")}</button>
      </div>
      <div className="frow">
        <button className="btn xs accent" onClick={() => onSave(f)}>{t("a.save")}</button>
        <button className="btn xs" onClick={onCancel}>{t("a.cancel")}</button>
      </div>
    </div>
  );
}
