import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { get, post, Oncall } from "../api";
import { uname } from "../util";
import Palette from "./Palette";
import Toasts from "./Toasts";
import { useLang, setLang, t } from "../i18n";

import { icons } from "./Logo";

const NAV: [string, { to: string; label: string; icon: keyof typeof icons }[]][] = [
  ["sec.operate", [{ to: "/queue", label: "nav.queue", icon: "queue" }, { to: "/incidents", label: "nav.incidents", icon: "incidents" }, { to: "/oncall", label: "nav.oncall", icon: "oncall" }]],
  ["sec.configure", [
    { to: "/schedules", label: "nav.schedules", icon: "schedules" }, { to: "/policies", label: "nav.policies", icon: "policies" },
    { to: "/users", label: "nav.users", icon: "users" }, { to: "/teams", label: "nav.teams", icon: "teams" },
    { to: "/silences", label: "nav.silences", icon: "silences" }, { to: "/integrations", label: "nav.integrations", icon: "integrations" },
  ]],
  ["sec.observe", [{ to: "/deliveries", label: "nav.deliveries", icon: "deliveries" }, { to: "/reports", label: "nav.reports", icon: "reports" }, { to: "/import", label: "nav.import", icon: "import" }]],
  ["sec.account", [{ to: "/me", label: "nav.me", icon: "me" }]],
];
const VIEWIDX = NAV.flatMap(([, items]) => items.map(i => i.to));

export default function Shell() {
  const loc = useLocation();
  const nav = useNavigate();
  const lang = useLang();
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
          <span className="word">nightowl<small>on-call</small></span>
        </div>
        <nav aria-label="Main navigation">
          {NAV.map(([sec, items]) => (
            <div key={sec}>
              <div className="nav-sec">{t(sec)}</div>
              {items.map(({ to, label, icon }) => (
                <NavLink key={to} to={to} className={({ isActive }) => "nav-btn" + (isActive ? " active" : "")}>
                  {icons[icon]}<span>{t(label)}</span><kbd>{VIEWIDX.indexOf(to) + 1}</kbd>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <div className="side-foot">
          {me.data?.user && <span className="who"><b>{me.data.user.name}</b><button onClick={logout}>{t("signout")}</button></span>}
        </div>
      </aside>
      <main>
        <header className="topbar">
          <div className="crumbs"><b>{loc.pathname.replace(/^\//, "") || "queue"}</b></div>
          <div className="top-actions">
            <OncallPill />
            <span className="mono muted" style={{ fontSize: 11 }}><Clock /></span>
            <div className="langsw" role="group" aria-label="language">
              <button className={lang === "en" ? "on" : ""} onClick={() => setLang("en")}>EN</button>
              <button className={lang === "ru" ? "on" : ""} onClick={() => setLang("ru")}>RU</button>
            </div>
            <button className="searchbox" onClick={() => setPal(true)}>
              <svg viewBox="0 0 16 16" width="12" height="12"><circle cx="7" cy="7" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="M10.5 10.5L14 14" stroke="currentColor" strokeWidth="1.5" /></svg>
              <span>{t("search")}</span><kbd>Ctrl K</kbd>
            </button>
          </div>
        </header>
        <div id="view"><Outlet /></div>
      </main>
      {pal && <Palette close={() => setPal(false)} />}
      <Toasts />
    </div>
  );
}

function OncallPill() {
  const oc = useQuery({ queryKey: ["oncall"], queryFn: () => get<Oncall[]>("/oncall"), refetchInterval: 15000 });
  const cur = (oc.data || []).find(o => o.user);
  if (!cur) return null;
  return (
    <NavLink to="/oncall" className="ocpill" title={`on call now on ${cur.schedule_name}`}>
      <span className="dot ok" />on call · <b className="mono">{uname(cur.user)}</b>
      <span className="muted mono">{cur.schedule_name}</span>
    </NavLink>
  );
}

function Clock() {
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(t); }, []);
  return <>{new Date().toISOString().slice(11, 19)} UTC</>;
}
