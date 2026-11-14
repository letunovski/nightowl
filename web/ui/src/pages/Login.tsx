import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { post } from "../api";
import { useLang, setLang, t } from "../i18n";

export default function Login() {
  const nav = useNavigate();
  const lang = useLang();
  const [name, setName] = useState("");
  const [pass, setPass] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(new Date());
  const passRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      await post("/login", { name, password: pass });
      nav("/queue");
    } catch {
      setErr(t("login.err"));
      passRef.current?.focus();
      passRef.current?.select();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-col">
        <form className="login-card" onSubmit={submit}>
          <div className="brand">
            <span className="word">nightowl<small>{t("login.sub")}</small></span>
          </div>
          <div className="field">
            <label htmlFor="login-user">{t("login.user")}</label>
            <input id="login-user" className={"in" + (err ? " err" : "")} value={name}
              onChange={e => setName(e.target.value)} autoFocus
              autoComplete="username" required spellCheck={false} />
          </div>
          <div className="field">
            <label htmlFor="login-pass">{t("login.pass")}</label>
            <div className="pass-wrap">
              <input id="login-pass" ref={passRef} className={"in" + (err ? " err" : "")}
                type={show ? "text" : "password"} value={pass}
                onChange={e => setPass(e.target.value)}
                autoComplete="current-password" required />
              <button type="button" className="pass-eye" aria-label={show ? t("login.hide") : t("login.show")}
                onClick={() => setShow(v => !v)}>{show ? t("login.hide") : t("login.show")}</button>
            </div>
            {err && <div className="field-err" role="alert">{err}</div>}
          </div>
          <button className="btn accent" type="submit" disabled={busy}>
            {busy ? t("login.busy") : t("login.signin")}
          </button>
        </form>
        <div className="login-meta mono">
          <span>{now.toISOString().slice(11, 19)} UTC</span>
          <span>{t("login.trust")}</span>
          <span className="langsw" style={{ marginTop: 8 }}>
            <button type="button" className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>EN</button>
            <button type="button" className={lang === "ru" ? "on" : ""} onClick={() => setLang("ru")}>RU</button>
          </span>
        </div>
      </div>
    </div>
  );
}
