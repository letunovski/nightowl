import { useDrawerWidth } from "./Drawer";
import { useDrawerEsc } from "./dstack";
import { enterSubmit } from "./formkeys";
import { useLang, t } from "../i18n";

// right-side editor surface — replaces standalone edit pages
export default function EditDrawer({ title, close, children }: {
  title: string; close: () => void; children: React.ReactNode;
}) {
  const { w, grab, dbl } = useDrawerWidth();
  useDrawerEsc(close);
  useLang();
  return (
    <div className="drawer edit-dw" role="dialog" aria-label={title}
      style={{ width: Math.max(w, 560) }} onKeyDown={enterSubmit}>
      <div className="dw-grab" role="separator" aria-orientation="vertical"
        onMouseDown={grab} onDoubleClick={dbl} title={t("dw.grab")} />
      <div className="dw">
        <div className="dw-head">
          <span className="dw-title">{title}</span>
          <button className="btn xs" onClick={close} aria-label={t("a.close")}>✕</button>
        </div>
        <div className="edit-body">{children}</div>
      </div>
    </div>
  );
}
