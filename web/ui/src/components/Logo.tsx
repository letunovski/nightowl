export default function Logo({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2">
      <circle cx="8.5" cy="12" r="4.2" />
      <circle cx="15.5" cy="12" r="4.2" />
      <circle cx="8.5" cy="12" r="1.3" fill="#fff" stroke="none" />
      <circle cx="15.5" cy="12" r="1.3" fill="#fff" stroke="none" />
    </svg>
  );
}
export const icons = {
  queue: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M2 4h12M2 8h12M2 12h8" /></svg>,
  oncall: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="2" y="3" width="12" height="11" rx="2" /><path d="M5 1v4M11 1v4M2 7h12" /></svg>,
  schedules: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="8" cy="8" r="6" /><path d="M8 4.5V8l2.5 1.5" /></svg>,
  policies: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M3 13V8l5-5 5 5v5" /><path d="M6 13v-3h4v3" /></svg>,
  users: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="6" cy="5" r="2.5" /><path d="M1.5 14c0-2.5 2-4 4.5-4s4.5 1.5 4.5 4" /><path d="M11 3a2.5 2.5 0 0 1 0 5M13 10.5c1 .7 1.5 1.9 1.5 3.5" /></svg>,
  teams: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><rect x="2" y="2" width="5" height="5" rx="1" /><rect x="9" y="2" width="5" height="5" rx="1" /><rect x="2" y="9" width="5" height="5" rx="1" /><rect x="9" y="9" width="5" height="5" rx="1" /></svg>,
  silences: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M3 3l10 10M6.5 5.5A4 4 0 0 1 12 9v1M4 9a4 4 0 0 1 8 0v2.5L13 13H3l1-1.5V9" /><path d="M7 15h2" /></svg>,
  integrations: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M6 4H4a2 2 0 0 0-2 2v4a2 2 0 0 0 2 2h2M10 4h2a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M5 8h6" /></svg>,
  deliveries: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M2 4l6 5 6-5" /><rect x="2" y="3" width="12" height="10" rx="1.5" /></svg>,
  reports: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M3 13V7M8 13V3M13 13v-7" /><path d="M2 13.5h12" /></svg>,
  import: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M8 2v8M5 7l3 3 3-3" /><path d="M3 12v1.5A1.5 1.5 0 0 0 4.5 15h7a1.5 1.5 0 0 0 1.5-1.5V12" /></svg>,
  incidents: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><path d="M8 2l6 11H2L8 2Z" /><path d="M8 6.5V9M8 11v.5" /></svg>,
  me: <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4"><circle cx="8" cy="5" r="2.8" /><path d="M3 14c0-3 2.2-4.5 5-4.5s5 1.5 5 4.5" /></svg>,
};
