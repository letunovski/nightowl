import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { post } from "../api";

export default function Login() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [pass, setPass] = useState("");
  const [err, setErr] = useState("");
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await post("/login", { name, password: pass });
      nav("/queue");
    } catch {
      setErr("invalid credentials");
    }
  };
  return (
    <div className="login-page">
      <form className="login-card" onSubmit={submit}>
        <div className="brand">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 3" /></svg>
          <span>nightowl</span>
        </div>
        <input className="in" placeholder="username" value={name} onChange={e => setName(e.target.value)} autoFocus autoComplete="username" />
        <input className="in" type="password" placeholder="password" value={pass} onChange={e => setPass(e.target.value)} autoComplete="current-password" />
        <div className="login-err">{err}</div>
        <button className="btn accent" type="submit">sign in</button>
      </form>
    </div>
  );
}
