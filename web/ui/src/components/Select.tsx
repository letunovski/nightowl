import { useEffect, useRef, useState } from "react";
import { t } from "../i18n";

export type Opt = { value: string; label: React.ReactNode };

export default function Select({ value, options, onChange, placeholder = "select…", xs = true, style }: {
  value: string; options: Opt[]; onChange: (v: string) => void;
  placeholder?: string; xs?: boolean; style?: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [up, setUp] = useState(false);
  const [hi, setHi] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    // capture phase + stopImmediatePropagation: Esc must not reach drawers/pages below
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setOpen(false); } };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc, true);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", esc, true); };
  }, [open]);
  const cur = options.find(o => o.value === value);
  const pick = (v: string) => { onChange(v); setOpen(false); };
  const toggle = () => {
    if (!open && ref.current) {
      const r = ref.current.getBoundingClientRect();
      setUp(window.innerHeight - r.bottom < 280 && r.top > 280);
    }
    setHi(options.findIndex(o => o.value === value));
    setOpen(o => !o);
  };
  return (
    <div className={"vsel" + (open ? " open" : "") + (up ? " up" : "") + (xs ? " xs" : "")} ref={ref} style={style}>
      <button type="button" className="sel-btn" aria-haspopup="listbox" aria-expanded={open}
        onClick={toggle}
        onKeyDown={e => {
          if (!open) { if (["ArrowDown", "Enter", " "].includes(e.key)) { e.preventDefault(); setOpen(true); } return; }
          if (e.key === "ArrowDown") { e.preventDefault(); setHi(h => Math.min(options.length - 1, h + 1)); }
          if (e.key === "ArrowUp") { e.preventDefault(); setHi(h => Math.max(0, h - 1)); }
          if (e.key === "Enter" && hi >= 0) { e.preventDefault(); pick(options[hi].value); }
        }}>
        <span className={"sel-val" + (cur ? "" : " muted")}>{cur ? cur.label : placeholder}</span>
        <svg className="sel-car" viewBox="0 0 10 6" width="10" height="6" aria-hidden="true">
          <path d="M1 1l4 4 4-4" stroke="currentColor" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        </svg>
      </button>
      {open && (
        <div className="sel-pop" role="listbox">
          {options.map((o, i) => (
            <div key={o.value} role="option" aria-selected={o.value === value}
              className={"sel-it" + (o.value === value ? " cur" : "") + (i === hi ? " hi" : "")}
              onMouseEnter={() => setHi(i)} onMouseDown={e => { e.preventDefault(); pick(o.value); }}>
              <span className="sel-it-l">{o.label}</span>
              {o.value === value && <span className="sel-check">✓</span>}
            </div>
          ))}
          {!options.length && <div className="sel-it muted">{t("sel.empty")}</div>}
        </div>
      )}
    </div>
  );
}
