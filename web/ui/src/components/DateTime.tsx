import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLang, t } from "../i18n";

const pad = (n: number) => String(n).padStart(2, "0");

export function fmtDT(d: Date) {
  return `${t(`wd.${(d.getDay() + 6) % 7}`)} ${d.getDate()} ${t(`mon.${d.getMonth()}`)} · ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function DateTime({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  useLang();
  const WD = [0, 1, 2, 3, 4, 5, 6].map(i => t(`wd.${i}`));
  const MON = Array.from({ length: 12 }, (_, i) => t(`mon.${i}`));
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const [view, setView] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const place = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom;
    const openUp = below < 350 && r.top > below;
    const pw = 264;
    const left = r.left + pw + 8 > window.innerWidth
      ? Math.max(8, r.right - pw) : Math.max(8, r.left);
    setPos(openUp
      ? { left, bottom: window.innerHeight - r.top + 5 }
      : { left, top: r.bottom + 5 });
  };
  useEffect(() => {
    if (!open) return;
    setView(new Date(value.getFullYear(), value.getMonth(), 1));
    place();
    const off = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node) || popRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setOpen(false); } };
    const move = () => place();
    document.addEventListener("mousedown", off);
    document.addEventListener("keydown", esc, true);
    window.addEventListener("scroll", move, true);
    window.addEventListener("resize", move);
    return () => {
      document.removeEventListener("mousedown", off);
      document.removeEventListener("keydown", esc, true);
      window.removeEventListener("scroll", move, true);
      window.removeEventListener("resize", move);
    };
  }, [open]);

  const pick = (day: number) => {
    const n = new Date(value);
    n.setFullYear(view.getFullYear(), view.getMonth(), day);
    onChange(n);
  };
  const first = (view.getDay() + 6) % 7;
  const nDays = new Date(view.getFullYear(), view.getMonth() + 1, 0).getDate();
  const cells: (number | null)[] = [...Array(first).fill(null),
    ...Array.from({ length: nDays }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const today = new Date();
  const same = (a: Date, y: number, m: number, d: number) =>
    a.getFullYear() === y && a.getMonth() === m && a.getDate() === d;

  return (
    <div className={"vsel dt" + (open ? " open" : "")} ref={ref}>
      <button type="button" className="sel-btn mono" aria-haspopup="dialog" aria-expanded={open}
        onClick={() => setOpen(o => !o)}>{fmtDT(value)}
        <svg className="sel-car" viewBox="0 0 10 6" width="10" height="6" aria-hidden="true">
          <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /></svg>
      </button>
      {open && createPortal(
        <div className="sel-pop dt-pop" role="dialog" ref={popRef} style={pos}>
          <div className="dt-nav">
            <button type="button" className="btn xs ghost" onClick={() => setView(v => new Date(v.getFullYear(), v.getMonth() - 1, 1))}>‹</button>
            <b>{MON[view.getMonth()]} {view.getFullYear()}</b>
            <button type="button" className="btn xs ghost" onClick={() => setView(v => new Date(v.getFullYear(), v.getMonth() + 1, 1))}>›</button>
          </div>
          <div className="dt-grid">
            {WD.map(d => <span key={d} className="dt-wd">{d}</span>)}
            {cells.map((d, i) => d === null ? <span key={i} /> : (
              <button type="button" key={i}
                className={"dt-d" + (same(value, view.getFullYear(), view.getMonth(), d) ? " cur" : "") +
                  (same(today, view.getFullYear(), view.getMonth(), d) ? " today" : "")}
                onClick={() => pick(d)}>{d}</button>
            ))}
          </div>
          <div className="dt-time">
            <TimeIn value={value} onChange={onChange} />
          </div>
        </div>,
        document.body)}
    </div>
  );
}

function TimeIn({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const [txt, setTxt] = useState(`${pad(value.getHours())}:${pad(value.getMinutes())}`);
  useEffect(() => setTxt(`${pad(value.getHours())}:${pad(value.getMinutes())}`), [value]);
  const commit = () => {
    const m = txt.trim().match(/^(\d{1,2})[:.]?(\d{0,2})$/);
    if (!m) { setTxt(`${pad(value.getHours())}:${pad(value.getMinutes())}`); return; }
    const h = Math.min(23, +m[1]), mi = Math.min(59, +(m[2] || "0"));
    const n = new Date(value); n.setHours(h, mi, 0, 0); onChange(n);
  };
  return (
    <div className="dt-twrap">
      <button type="button" onClick={() => { const n = new Date(value); n.setHours((n.getHours() + 23) % 24); onChange(n); }}>−</button>
      <input className="mono" value={txt} inputMode="numeric"
        onChange={e => setTxt(e.target.value)} onBlur={commit}
        onKeyDown={e => { if (e.key === "Enter") commit(); }} />
      <button type="button" onClick={() => { const n = new Date(value); n.setHours((n.getHours() + 1) % 24); onChange(n); }}>+</button>
      <span className="dt-quick">
        {[0, 9, 17, 23].map(h => <button type="button" key={h} onClick={() => { const n = new Date(value); n.setHours(h, 0, 0, 0); onChange(n); }}>{pad(h)}:00</button>)}
      </span>
    </div>
  );
}
