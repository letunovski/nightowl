import { useState } from "react";
import { get, post, User, Schedule, Shift, useList } from "../api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { fmtT, fmtHM } from "../util";
import { toast } from "../components/Toasts";
import Select from "../components/Select";
import { useLang, setLang, t, Lang, LANGS, LANG_NAME } from "../i18n";

export default function Me() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => get<{ user: User }>("/me") });
  const schedules = useList<Schedule[]>("schedules", "/schedules", 60000);
  const qc = useQueryClient();
  const lang = useLang();
  const [p, setP] = useState("");
  const u = me.data?.user;
  const [rules, setRules] = useState<{ delay_seconds: number; channel: string; to?: string }[] | null>(null);
  const [contact, setContact] = useState<{ email: string; tg: string; ph: string } | null>(null);
  const rl = rules ?? u?.rules ?? [];
  const em = contact?.email ?? u?.email ?? "";
  const tg = contact?.tg ?? u?.telegram_id ?? "";
  const ph = contact?.ph ?? u?.phone ?? "";

  const myShifts = useQuery({
    queryKey: ["myshifts"],
    queryFn: async () => {
      const from = new Date().toISOString();
      const to = new Date(Date.now() + 14 * 86400e3).toISOString();
      const out: { sched: string; sh: Shift }[] = [];
      for (const sc of schedules.data || []) {
        const sh = await get<Shift[]>(`/schedules/${sc.id}/shifts?from=${from}&to=${to}`);
        for (const s of sh) if (s.user === u?.id) out.push({ sched: sc.name, sh: s });
      }
      return out.sort((a, b) => +new Date(a.sh.start) - +new Date(b.sh.start)).slice(0, 10);
    },
    enabled: !!u && !!schedules.data?.length,
  });

  if (!u) return <div className="spin">{t("loading")}</div>;
  const wd = (s: string) => t(`wd.${(new Date(s).getDay() + 6) % 7}`);
  const save = async () => {
    await post("/users", { ...u, email: em, telegram_id: tg, phone: ph, rules: rl, password: p || undefined });
    toast(t("me.saved")); setP(""); setRules(null); setContact(null); qc.invalidateQueries();
  };

  return (
    <>
      <div className="tb"><b>{u.name}</b>{u.role && u.role !== u.name && <span className="tag">{u.role}</span>}
        <span className="muted mono">{u.id}</span></div>
      <div className="grid2">
        <div className="panel"><h3>{t("me.contact")}</h3><div className="body" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <label className="f">{t("me.email")} <input className="in xs" placeholder={t("me.emailPh")} value={em}
            onChange={e => setContact({ email: e.target.value, tg, ph })} /></label>
          <label className="f">{t("me.tg")} <input className="in xs" placeholder={t("me.tgPh")} value={tg}
            onChange={e => setContact({ email: em, tg: e.target.value, ph })} /></label>
          <label className="f">{t("me.phone")} <input className="in xs" placeholder={t("me.phonePh")} value={ph}
            onChange={e => setContact({ email: em, tg, ph: e.target.value })} /></label>
          <label className="f">{t("me.newpass")} <input className="in xs" type="password" value={p} onChange={e => setP(e.target.value)} placeholder={t("me.passPh")} /></label>
          <label className="f">{t("me.lang")}
            <Select value={lang} onChange={v => setLang(v as Lang)}
              options={LANGS.map(l => ({ value: l, label: LANG_NAME[l] }))} /></label>
          <button className="btn xs accent" style={{ alignSelf: "flex-start" }} onClick={save}>{t("me.saveProfile")}</button>
        </div></div>
        <div className="panel"><h3>{t("me.rules")}</h3><div className="body">
          <div className="muted" style={{ fontSize: 11, marginBottom: 8 }}>{t("me.rulesHint")}</div>
          {rl.map((r, i) => (
            <div className="frow" key={i}>
              <span className="uchip">+<input className="in xs" type="number" style={{ width: 56 }} value={r.delay_seconds}
                onChange={e => setRules(rl.map((x, j) => j === i ? { ...x, delay_seconds: +e.target.value } : x))} />s
                <Select value={r.channel} onChange={v => setRules(rl.map((x, j) => j === i ? { ...x, channel: v } : x))}
                  options={["log", "ntfy", "telegram", "webhook", "email", "sms", "voice"].map(c => ({ value: c, label: c }))} />
                {r.channel !== "log" && <input className="in xs" style={{ width: 150 }} placeholder={t("me.target")} value={r.to || ""}
                  onChange={e => setRules(rl.map((x, j) => j === i ? { ...x, to: e.target.value } : x))} />}
                <button onClick={() => setRules(rl.filter((_, j) => j !== i))}>✕</button></span>
            </div>))}
          <button className="btn xs" onClick={() => setRules([...rl, { delay_seconds: 60, channel: "ntfy" }])}>{t("me.ruleAdd")}</button>
          <div style={{ marginTop: 10 }}><button className="btn xs accent" onClick={save}>{t("me.saveProfile")}</button></div>
        </div></div>
      </div>
      <div className="panel" style={{ marginTop: 14 }}><h3>{t("me.shifts")}</h3>
        <div className="body">
          {(myShifts.data || []).map((x, i) => (
            <div className="kv" key={i}><span>{x.sched}</span>
              <span className="mono">{wd(x.sh.start)} {fmtHM(x.sh.start)} → {wd(x.sh.end)} {fmtHM(x.sh.end)}</span></div>))}
          {!myShifts.data?.length && <div className="muted">{t("me.noShifts")}</div>}
        </div></div>
      <div className="muted" style={{ fontSize: 10.5, marginTop: 16 }}>nightowl · self-hosted · {fmtT(u.id ? new Date().toISOString() : "")}</div>
    </>
  );
}
