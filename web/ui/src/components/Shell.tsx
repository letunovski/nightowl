import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { get, post, fireTest } from "../api";
import Palette from "./Palette";
import Toasts, { toast } from "./Toasts";

import Logo, { icons } from "./Logo";

const NAV: [string, { to: string; label: string; icon: keyof typeof icons }[]][] = [
  ["operate", [{ to: "/queue", label: "Queue", icon: "queue" }, { to: "/oncall", label: "On-call", icon: "oncall" }]],
  ["configure", [
    { to: "/schedules", label: "Schedules", icon: "schedules" }, { to: "/policies", label: "Policies", icon: "policies" },
    { to: "/users", label: "Users", icon: "users" }, { to: "/teams", label: "Teams", icon: "teams" },
    { to: "/silences", label: "Silences", icon: "silences" }, { to: "/integrations", label: "Integrations", icon: "integrations" },
  ]],
  ["observe", [{ to: "/deliveries", label: "Deliveries", icon: "deliveries" }, { to: "/reports", label: "Reports", icon: "reports" }, { to: "/import", label: "Import", icon: "import" }]],
];
const VIEWIDX = NAV.flatMap(([, items]) => items.map(i => i.to));

export default function Shell() {
  const loc = useLocation();
  const nav = useNavigate();
  const qc = useQueryClient();
  const [pal, setPal] = useState(false);
  const me = useQuery({ queryKey: ["me"], queryFn: () => get<{ auth_required: boolean; user?: { name: string } }>("/me") });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.matches("input,textarea,select")) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "k") { e.preventDefault(); setPal(true); return; }
      if (e.key === "/") { e.preventDefault(); setPal(true); return; }
      if (e.key === "Escape") return;
      const i = "1234567890".indexOf(e.key);
      if (i >= 0 && i < VIEWIDX.length) nav(VIEWIDX[i]);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [nav]);

  const logout = async () => { await post("/logout", {}); nav("/login"); };

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <span className="mark"><Logo /></span>
          <span className="word">nightowl<small>on-call</small></span>
        </div>
        <nav aria-label="Main navigation">
          {NAV.map(([sec, items]) => (
            <div key={sec}>
              <div className="nav-sec">{sec}</div>
              {items.map(({ to, label, icon }) => (
                <NavLink key={to} to={to} className={({ isActive }) => "nav-btn" + (isActive ? " active" : "")}>
                  {icons[icon]}<span>{label}</span><kbd>{VIEWIDX.indexOf(to) + 1}</kbd>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          <span className="mono" id="clock"><Clock /></span>
          {me.data?.user && <span className="who">{me.data.user.name} <button onClick={logout}>sign out</button></span>}
          <span className="hint">self-hosted · AGPL-3.0</span>
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="crumbs"><b>{loc.pathname.replace(/^\//, "") || "queue"}</b></div>
          <div className="top-actions">
            <button className="searchbox" onClick={() => setPal(true)}>
              <svg viewBox="0 0 16 16" width="12" height="12"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" /></svg>
              <span>search / commands</span><kbd>Ctrl K</kbd>
            </button>
            <button className="btn ghost" onClick={async () => { await fireTest(); toast("test alert fired"); qc.invalidateQueries(); }}>fire test alert</button>
          </div>
        </header>
        <div id="view"><Outlet /></div>
      </main>
      {pal && <Palette close={() => setPal(false)} />}
      <Toasts />
    </div>
  );
}

function Clock() {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, []);
  return <>{new Date().toISOString().slice(11, 19)} UTC</>;
}
