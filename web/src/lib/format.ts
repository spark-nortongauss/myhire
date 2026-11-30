import type { JobStatus } from "./types";

export const statusLabel: Record<JobStatus, string> = {
  not_applied: "Discovered", applied: "Applied", proposal: "Proposal", interview: "Interview",
  offer: "Offer", rejected: "Rejected", no_answer: "No answer", withdrawn: "Withdrawn",
};
export const statusBadge: Record<JobStatus, string> = {
  not_applied: "mh-badge is-new", applied: "mh-badge is-violet", proposal: "mh-badge", interview: "mh-badge is-good",
  offer: "mh-badge is-ai", rejected: "mh-badge", no_answer: "mh-badge", withdrawn: "mh-badge",
};
export const workModeLabel: Record<string, string> = { remote: "Remote", hybrid: "Hybrid", on_site: "On-site", unknown: "Work mode TBC" };
export const ACTIVE: JobStatus[] = ["applied", "proposal", "interview"];
export const isActive = (j: { archived?: boolean; status: JobStatus }) => !j.archived && ACTIVE.includes(j.status);

const DAY = 86_400_000;
export const daysSince = (iso?: string | null) => (iso ? Math.max(0, Math.floor((Date.now() - Date.parse(iso.length === 10 ? iso + "T12:00:00Z" : iso)) / DAY)) : null);

export function fmtDate(iso?: string | null, opts: { time?: boolean; tz?: string; weekday?: boolean } = {}) {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? iso + "T12:00:00Z" : iso);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: opts.tz ?? "Europe/Paris", day: "numeric", month: "short",
    ...(opts.weekday ? { weekday: "short" } : {}), ...(opts.time ? { hour: "2-digit", minute: "2-digit" } : {}),
  }).format(d);
}
export function relDays(iso?: string | null) {
  const d = daysSince(iso);
  if (d == null) return "—";
  if (d === 0) return "Today";
  if (d === 1) return "Yesterday";
  return `${d}d ago`;
}
export function initials(name: string) {
  return name.split(/[\s.]+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("") || "?";
}
export function companyMark(name: string) {
  const clean = name.replace(/[^A-Za-z0-9 ]/g, "").trim();
  const words = clean.split(/\s+/);
  return (words.length > 1 ? words[0][0] + words[1][0] : clean.slice(0, 2)).toUpperCase() || "—";
}
const tints = ["", "t2", "t3", "t4", "t5"];
export const avatarTint = (seed: string) => tints[[...seed].reduce((s, c) => s + c.charCodeAt(0), 0) % tints.length];
export function greeting(d = new Date()) {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hour12: false, timeZone: "Europe/Paris" }).format(d));
  return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening";
}
export function isoWeek(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = t.getUTCDay() || 7;
  t.setUTCDate(t.getUTCDate() + 4 - day);
  const y = new Date(Date.UTC(t.getUTCFullYear(), 0, 1));
  return Math.ceil(((t.getTime() - y.getTime()) / DAY + 1) / 7);
}
export function safeUrl(v?: string | null) {
  if (!v) return null;
  try { const u = new URL(v); return ["http:", "https:"].includes(u.protocol) ? u.href : null; } catch { return null; }
}
