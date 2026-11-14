import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "./components/Toasts";

export type User = {
  id: string; name: string; email?: string; telegram_id?: string; phone?: string;
  role: string; rules: NotifyRule[];
};
export type NotifyRule = { delay_seconds: number; channel: string; to?: string };
export type Team = { id: string; name: string; user_ids: string[] };
export type Target = { kind: string; schedule_id?: string; user_id?: string; to?: string };
export type Step = { wait_seconds: number; targets: Target[] };
export type Policy = { id: string; name: string; service: string; default: boolean; repeat: boolean; steps: Step[] };
export type Layer = { anchor: string; period: number; users: string[]; windows?: Window[] };
export type Window = { weekday: number; start_min: number; end_min: number };
export type Override = { start: string; end: string; user: string };
export type Spec = { layers: Layer[]; overrides: Override[] };
export type Schedule = { id: string; name: string; spec: Spec };
export type Shift = { user: string; start: string; end: string; layer: number };
export type Group = {
  id: string; fingerprint: string; status: string; title: string; service: string;
  severity: string; labels: Record<string, string>; annotations: Record<string, string>;
  policy_id: string; step_index: number; step_due_at: string; acked_by?: string;
  acked_at?: string; resolved_at?: string; silenced_until?: string;
  alert_count: number; incident_id?: string; created_at: string; last_alert_at: string;
};
export type Silence = { id: string; matchers: Record<string, string>; comment: string; starts_at: string; ends_at: string };
export type Integration = { id: string; name: string; kind: string; token: string; created_at: string };
export type NotifyAttempt = { id: number; group_id: string; step: number; channel: string; target: string; status: string; error?: string; sent_at: string };
export type GroupDetail = { group: Group; events: Ev[]; notifications: NotifyAttempt[] };
export type Ev = { id: string; status: string; payload: unknown; received_at: string };
export type Oncall = { schedule_id: string; schedule_name: string; user: string; next_handoff: string };
export type Incident = { id: string; title: string; status: string; commander: string; created_at: string; resolved_at?: string };
export type Attachment = { id: string; name: string; mime: string; size: number };
export type IncidentUpdate = { id: number; incident_id: string; author: string; text: string; attachments?: Attachment[]; created_at: string };
export type IncidentDetail = { incident: Incident; groups: Group[]; updates: IncidentUpdate[] };
export type Heartbeat = { id: string; name: string; token: string; interval_sec: number; grace_sec: number; last_ping?: string; group_id?: string; state: string; created_at: string };
export type Stats = { firing: number; acked: number; resolved: number; silenced: number; mtta_seconds?: number; mttr_seconds?: number };
export type Report = { services: Record<string, Record<string, number>>; days: Record<string, number>; groups_total: number; mtta_seconds?: number; mttr_seconds?: number };

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch("/api/v0" + path, init);
  if (r.status === 401 && location.pathname !== "/login") {
    location.href = "/login";
    throw new Error("unauthorized");
  }
  if (!r.ok) {
    const e = await r.json().catch(() => ({}));
    const msg = e.error || r.statusText;
    if (init?.method && init.method !== "GET") toast(msg, true);
    throw new Error(msg);
  }
  return r.json();
}
export const get = <T>(p: string) => req<T>(p);
export const post = <T>(p: string, body: unknown) =>
  req<T>(p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
export const del = (p: string) => req<{ deleted: boolean }>(p, { method: "DELETE" });

export function useList<T>(key: string, path: string, ms = 3000) {
  return useQuery({ queryKey: [key], queryFn: () => get<T>(path), refetchInterval: ms });
}
export function useMut() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ path, method, body }: { path: string; method?: string; body?: unknown }) =>
      method === "DELETE" ? del(path) : post(path, body),
    onSuccess: () => qc.invalidateQueries(),
  });
}
export const fireTest = () =>
  post("/alerts", {
    status: "firing",
    title: `test-${Math.random().toString(36).slice(2, 6)}: synthetic alert`,
    service: ["payments-api", "worker", "postgres"][Math.random() * 3 | 0],
    severity: Math.random() > 0.5 ? "critical" : "warning",
    labels: { alertname: "SyntheticAlert" },
  });

// upload one war-room attachment; returns its stored meta
export async function uploadFile(incidentId: string, file: File): Promise<Attachment> {
  const fd = new FormData();
  fd.append("file", file);
  const r = await fetch(`/api/v0/incidents/${incidentId}/files`, { method: "POST", body: fd });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}
