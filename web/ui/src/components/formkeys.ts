import React from "react";

// Enter inside a text input clicks the primary (accent) action — never danger
export function enterSubmit(e: React.KeyboardEvent<HTMLElement>) {
  if (e.key !== "Enter" || e.shiftKey || e.ctrlKey || e.metaKey) return;
  const el = e.target as HTMLElement;
  if (el.tagName !== "INPUT") return;
  const type = (el as HTMLInputElement).type;
  if (type === "checkbox" || type === "radio" || type === "button") return;
  if (el.closest(".sel-pop, .dt-pop")) return;
  const root = e.currentTarget as HTMLElement;
  const foot = root.querySelectorAll<HTMLButtonElement>(".m-foot .btn.accent:not(:disabled)");
  const btn = foot[foot.length - 1] ||
    root.querySelector<HTMLButtonElement>(".edit-body .btn.accent:not(:disabled)");
  if (btn) { e.preventDefault(); btn.click(); }
}
