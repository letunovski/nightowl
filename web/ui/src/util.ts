import { t } from "./i18n";

export const USER_HUES = [285, 240, 200, 320, 160, 20, 100, 0];
export const userColor = (u: string) => {
  let x = 0;
  for (const c of u) x = (x * 31 + c.charCodeAt(0)) >>> 0;
  return `oklch(55% 0.14 ${USER_HUES[x % USER_HUES.length]})`;
};
export const uname = (u: string) => (u || "").replace(/^usr_/, "");
export const isZero = (t?: string) => !t || t.startsWith("0001");
export const age = (t?: string) => {
  if (isZero(t)) return "—";
  const s = Math.max(0, (Date.now() - new Date(t!).getTime()) / 1000 | 0);
  if (s < 60) return s + "s";
  if (s < 3600) return (s / 60 | 0) + "m " + (s % 60 | 0) + "s";
  if (s < 86400) return (s / 3600 | 0) + "h " + (s / 60 % 60 | 0) + "m";
  return (s / 86400 | 0) + "d";
};
export const until = (t?: string) => {
  if (isZero(t)) return "";
  const ms = new Date(t!).getTime() - Date.now();
  if (ms <= 0) return "";
  const s = ms / 1000 | 0;
  return s < 60 ? s + "s" : s < 3600 ? (s / 60 | 0) + "m" : s < 86400 ? (s / 3600 | 0) + "h " + (s / 60 % 60 | 0) + "m" : (s / 86400 | 0) + "d";
};
const LOC: Record<string, string> = { en: "en-GB", ru: "ru-RU", zh: "zh-CN", es: "es-ES", de: "de-DE" };
export const loc = () => LOC[localStorage.getItem("lang") || "en"] || "en-GB";
export const fmtT = (t?: string) => isZero(t) ? "—" :
  new Date(t!).toLocaleString(loc(), { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
export const fmtD = (t: string | Date) =>
  new Date(t).toLocaleDateString(loc(), { day: "numeric", month: "short" });
export const fmtHM = (t: string | Date) =>
  new Date(t).toLocaleTimeString(loc(), { hour: "2-digit", minute: "2-digit" });
export const fmtSecs = (v?: number) =>
  v == null ? "—" : v < 60 ? Math.round(v) + "s" : v < 3600 ? Math.round(v / 60) + "m" : (v / 3600).toFixed(1) + "h";
// weekday name for a getDay() index (0=Sun) — dict keys are mon=wd.0..sun=wd.6
export const dow = (i: number) => t("wd." + ((i + 6) % 7));
export const minToHM = (m: number) => `${String(m / 60 | 0).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const nameOf =
  (users?: { id: string; name: string; telegram_id?: string; phone?: string; email?: string }[]) =>
  (id: string) =>
    users?.find(u => u.id === id || u.name === id || u.telegram_id === id ||
      (id !== "" && (u.phone === id || u.email === id)))?.name ?? uname(id);
