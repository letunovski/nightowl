import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { fireTest } from "../api";
import { useLang, t } from "../i18n";

type Item = { label: string; hint?: string; run: () => void };
const LINKS = ["queue", "incidents", "oncall", "heartbeats", "schedules", "policies", "users", "teams", "silences", "integrations", "deliveries", "reports", "import", "me"];

export default function Palette({ close }: { close: () => void }) {
  const nav = useNavigate();
  const qc = useQueryClient();
  const lang = useLang();
  const [q, setQ] = useState("");
  const [idx, setIdx] = useState(0);
  const inp = useRef<HTMLInputElement>(null);

  const items: Item[] = useMemo(() => [
    ...LINKS.map((v, i) => ({ label: `${t("pal.goto")} ${t(`nav.${v}`)}`, hint: String(i + 1), run: () => nav("/" + v) })),
    { label: t("pal.test"), run: () => { fireTest(); qc.invalidateQueries(); } },
    { label: t("pal.newSched"), run: () => nav("/schedules/new") },
    { label: t("pal.newPol"), run: () => nav("/policies/new") },
  ], [nav, qc, lang]);

  const shown = items.filter(i => i.label.toLowerCase().includes(q.toLowerCase()));
  useEffect(() => { inp.current?.focus(); }, []);
  useEffect(() => setIdx(0), [q]);

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown") setIdx(i => Math.min(i + 1, shown.length - 1));
    else if (e.key === "ArrowUp") setIdx(i => Math.max(i - 1, 0));
    else if (e.key === "Enter" && shown[idx]) { shown[idx].run(); close(); }
  };

  return (
    <div className="pal-wrap" onClick={e => { if (e.target === e.currentTarget) close(); }}>
      <div className="pal" role="dialog" aria-label={t("pal.title")}>
        <input ref={inp} className="in" placeholder={t("pal.ph")} value={q}
          onChange={e => setQ(e.target.value)} onKeyDown={onKey} autoComplete="off" />
        <div className="pal-list">
          {shown.length ? shown.map((it, i) => (
            <div key={it.label} className={"pal-it" + (i === idx ? " sel" : "")}
              onMouseEnter={() => setIdx(i)}
              onClick={() => { it.run(); close(); }}>
              <span>{it.label}</span>{it.hint && <kbd>{it.hint}</kbd>}
            </div>
          )) : <div className="pal-it muted">{t("pal.empty")}</div>}
        </div>
      </div>
    </div>
  );
}
