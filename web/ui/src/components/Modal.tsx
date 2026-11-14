import { useEffect, useRef } from "react";

export default function Modal({ title, onClose, children, w = 380 }: {
  title: string; onClose: () => void; children: React.ReactNode; w?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", esc);
    ref.current?.querySelector<HTMLElement>("input,button")?.focus();
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);
  return (
    <div className="m-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="m-card" role="dialog" aria-modal="true" aria-label={title} style={{ width: w }} ref={ref}>
        <div className="m-head"><b>{title}</b>
          <button className="btn xs ghost" onClick={onClose} aria-label="close">✕</button></div>
        <div className="m-body">{children}</div>
      </div>
    </div>
  );
}
