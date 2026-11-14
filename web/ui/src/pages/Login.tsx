import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { post } from "../api";
import Logo from "../components/Logo";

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
          <span className="mark"><Logo size={22} /></span>
          <span className="word">nightowl<small>on-call console</small></span>
        </div>
        <input className="in" placeholder="username" value={name} onChange={e => setName(e.target.value)} autoFocus autoComplete="username" />
        <input className="in" type="password" placeholder="password" value={pass} onChange={e => setPass(e.target.value)} autoComplete="current-password" />
        <div className="login-err">{err}</div>
        <button className="btn accent" type="submit">sign in</button>
        <div className="login-foot">self-hosted · agpl-3.0</div>
      </form>
    </div>
  );
}
