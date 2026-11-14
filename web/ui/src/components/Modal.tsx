import { useEffect, useRef } from "react";
import { t } from "../i18n";
import { enterSubmit } from "./formkeys";

export default function Modal({ title, onClose, children, w = 380 }: {
  title: string; onClose: () => void; children: React.ReactNode; w?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") { e.stopImmediatePropagation(); onCloseRef.current(); }
    };
    document.addEventListener("keydown", esc, true);
    ref.current?.querySelector<HTMLElement>(".m-body input,.m-body textarea")?.focus();
    return () => document.removeEventListener("keydown", esc, true);
  }, []);
  return (
    <div className="m-scrim" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="m-card" role="dialog" aria-modal="true" aria-label={title} style={{ width: w }} ref={ref}
        onKeyDown={enterSubmit}>
        <div className="m-head"><b>{title}</b>
          <button className="btn xs ghost" onClick={onClose} aria-label="close">✕</button></div>
        <div className="m-body">{children}</div>
      </div>
    </div>
  );
}

export function Confirm({ title, body, yes, onYes, onNo }: {
  title: string; body: string; yes?: string; onYes: () => void; onNo: () => void;
}) {
  return (
    <Modal title={title} onClose={onNo} w={340}>
      <div style={{ fontSize: 12.5, color: "var(--text-2)" }}>{body}</div>
      <div className="m-foot">
        <button className="btn xs" onClick={onNo}>{t("a.cancel")}</button>
        <button className="btn xs danger" onClick={onYes}>{yes || t("a.delete")}</button>
      </div>
    </Modal>
  );
}
