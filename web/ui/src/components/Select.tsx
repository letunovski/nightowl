import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { t } from "../i18n";

export type Opt = { value: string; label: React.ReactNode };

// popover is portaled to <body> + fixed — drawers/modals clip absolute children
export default function Select({ value, options, onChange, placeholder = "select…", xs = true, style }: {
  value: string; options: Opt[]; onChange: (v: string) => void;
  placeholder?: string; xs?: boolean; style?: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const [pos, setPos] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const popRef = useRef<HTMLDivElement>(null);

  const place = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const below = window.innerHeight - r.bottom;
    const openUp = below < 290 && r.top > below;
    // right-align to the button's right edge when there's no room on the right
    const pw = Math.max(176, r.width);
    const left = r.left + pw + 8 > window.innerWidth
      ? Math.max(8, r.right - pw) : Math.max(8, r.left);
    setPos(openUp
      ? { left, bottom: window.innerHeight - r.top + 5, minWidth: r.width, maxHeight: Math.max(120, r.top - 14) }
      : { left, top: r.bottom + 5, minWidth: r.width, maxHeight: Math.max(120, below - 14) });
  };

  useEffect(() => {
    if (!open) return;
    place();
    const close = (e: MouseEvent) => {
      if (ref.current?.contains(e.target as Node) || popRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    // capture phase + stopImmediatePropagation: Esc must not reach drawers/pages below
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopImmediatePropagation(); setOpen(false); } };
    const move = () => place();
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc, true);
    window.addEventListener("scroll", move, true);
    window.addEventListener("resize", move);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc, true);
      window.removeEventListener("scroll", move, true);
      window.removeEventListener("resize", move);
    };
  }, [open]);

  const cur = options.find(o => o.value === value);
  const pick = (v: string) => { onChange(v); setOpen(false); };
  const toggle = () => {
    setHi(options.findIndex(o => o.value === value));
    setOpen(o => !o);
  };
  return (
    <div className={"vsel" + (open ? " open" : "") + (xs ? " xs" : "")} ref={ref} style={style}>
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
      {open && createPortal(
        <div className="sel-pop" role="listbox" ref={popRef} style={pos}>
          {options.map((o, i) => (
            <div key={o.value} role="option" aria-selected={o.value === value}
              className={"sel-it" + (o.value === value ? " cur" : "") + (i === hi ? " hi" : "")}
              onMouseEnter={() => setHi(i)} onMouseDown={e => { e.preventDefault(); pick(o.value); }}>
              <span className="sel-it-l">{o.label}</span>
              {o.value === value && <span className="sel-check">✓</span>}
            </div>
          ))}
          {!options.length && <div className="sel-it muted">{t("sel.empty")}</div>}
        </div>,
        document.body)}
    </div>
  );
}
