import type { Interview, Job } from "./types";
import { daysSince } from "./format";
import type { Activity, Contact, Followup, Meeting, Org } from "@web/stores/net";

export interface Insight { kind: string; title: string; body: string; action?: string; href?: string }
const DAY = 86_400_000;
const within = (iso: string | null | undefined, days: number) => !!iso && Date.now() - Date.parse(iso) <= days * DAY;

/** Deterministic, explainable insights computed from the user's own data (AI can rephrase them on demand). */
export function jobInsights(jobs: Job[], interviews: Interview[], contacts: Contact[]): { insights: Insight[]; facts: string[] } {
  const live = jobs.filter((j) => !j.archived);
  const applied = live.filter((j) => j.status !== "not_applied");
  const stale = live.filter((j) => j.status === "applied" && (daysSince(j.last_activity_at ?? j.applied_at) ?? 0) > 21);
  const discovered = live.filter((j) => j.status === "not_applied").sort((a, b) => (b.match_score ?? 0) - (a.match_score ?? 0));
  const upcoming = interviews.filter((i) => i.status === "scheduled" && Date.parse(i.starts_at) > Date.now()).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const bySector = new Map<string, { n: number; iv: number }>();
  applied.filter((j) => within(j.applied_at ?? j.created_at, 120)).forEach((j) => {
    const k = (j.industry || "Other").trim(); const e = bySector.get(k) ?? { n: 0, iv: 0 };
    e.n++; if (["interview", "offer"].includes(j.status)) e.iv++; bySector.set(k, e);
  });
  const sectors = [...bySector.entries()].filter(([, v]) => v.n >= 3).sort((a, b) => b[1].iv / b[1].n - a[1].iv / a[1].n);
  const out: Insight[] = [];
  const staleWithPath = stale.map((j) => ({ j, c: contacts.find((c) => !c.archived && (c.organization_name ?? "").toLowerCase() === j.company_name.toLowerCase() && ["conversation", "scheduled", "met", "active"].includes(c.stage)) })).find((x) => x.c);
  if (staleWithPath) out.push({ kind: "Warm path", title: `${staleWithPath.j.company_name} is waiting on you, not the recruiter.`, body: `Your ${staleWithPath.j.job_title} application has had no activity for ${daysSince(staleWithPath.j.last_activity_at ?? staleWithPath.j.applied_at)} days. ${staleWithPath.c!.display_name} is in conversation with you there — a short call beats a cold follow-up.`, action: "Open contact", href: `/networking/contacts/${staleWithPath.c!.id}` });
  else if (stale.length) out.push({ kind: "Follow-up", title: `${stale.length} application${stale.length > 1 ? "s" : ""} past 21 days without news.`, body: `Oldest: ${stale[0].company_name} (${daysSince(stale[0].last_activity_at ?? stale[0].applied_at)} days). Statuses stay unchanged — decide whether to nudge, find a warm path or let go.`, action: "Review", href: `/opportunities/${stale[0].id}` });
  if (upcoming[0]) {
    const j = jobs.find((x) => x.id === upcoming[0].job_application_id);
    if (j) out.push({ kind: "Interview readiness", title: `${j.company_name} interview ${new Date(upcoming[0].starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" })}.`, body: `Open the preparation tab to link STAR stories, run a mock panel and review likely questions for ${j.job_title}.`, action: "Prepare", href: `/opportunities/${j.id}?tab=prep` });
  }
  if (sectors.length >= 2) {
    const [best, worst] = [sectors[0], sectors[sectors.length - 1]];
    out.push({ kind: "Pattern", title: `${best[0]} roles convert best.`, body: `Last 120 days: ${best[1].iv} of ${best[1].n} ${best[0]} applications reached interview vs ${worst[1].iv} of ${worst[1].n} in ${worst[0]}.`, action: "Find matches", href: "/discover" });
  } else if (discovered.length) {
    out.push({ kind: "Decide", title: `${discovered.length} discovered role${discovered.length > 1 ? "s" : ""} await a decision.`, body: `Best match: ${discovered[0].job_title} at ${discovered[0].company_name}${discovered[0].match_score ? ` (${discovered[0].match_score}%)` : ""}. Apply or dismiss to keep your pipeline honest.`, action: "Review", href: "/opportunities?filter=discovered" });
  }
  const facts = [
    `${applied.length} applications tracked, ${live.filter((j) => ["applied", "proposal", "interview"].includes(j.status)).length} active`,
    `${stale.length} applications older than 21 days without activity`,
    `${upcoming.length} upcoming interviews`,
    `${discovered.length} discovered roles not yet decided`,
    ...sectors.slice(0, 4).map(([k, v]) => `${k}: ${v.iv} of ${v.n} applications reached interview (120 days)`),
  ];
  return { insights: out.slice(0, 3), facts };
}

export function networkInsights(contacts: Contact[], acts: Activity[], tasks: Followup[], meetings: Meeting[], orgs: Org[]): { insights: Insight[]; facts: string[] } {
  const live = contacts.filter((c) => !c.archived);
  const bySource = new Map<string, { n: number; met: number }>();
  live.forEach((c) => { const k = c.source || "Unknown"; const e = bySource.get(k) ?? { n: 0, met: 0 }; e.n++; if (["met", "active"].includes(c.stage)) e.met++; bySource.set(k, e); });
  const src = [...bySource.entries()].filter(([, v]) => v.n >= 3).sort((a, b) => b[1].met / b[1].n - a[1].met / a[1].n);
  const cooling = live.filter((c) => c.stage === "active" && (daysSince(c.last_interaction_at) ?? 0) > 45);
  const targets = orgs.filter((o) => o.target_status === "target");
  const gaps = targets.filter((o) => !live.some((c) => c.organization_id === o.id && /c-level|chief|vp|vice|director|head|managing|general manager|country/i.test(`${c.seniority ?? ""} ${c.title ?? ""}`)));
  const overdue = tasks.filter((t) => ["open", "in_progress"].includes(t.status) && Date.parse(t.due_at) < Date.now());
  const out: Insight[] = [];
  if (src.length >= 2) out.push({ kind: "What works", title: `${src[0][0]} converts best into meetings.`, body: `${src[0][1].met} of ${src[0][1].n} contacts from ${src[0][0]} reached a meeting, vs ${src[src.length - 1][1].met} of ${src[src.length - 1][1].n} from ${src[src.length - 1][0]}.`, action: "See analytics", href: "/networking/analytics" });
  if (gaps.length) out.push({ kind: "Coverage gap", title: `${gaps.length} target compan${gaps.length > 1 ? "ies have" : "y has"} no senior relationship.`, body: `${gaps.slice(0, 3).map((o) => o.name).join(", ")}. Look for second-degree paths and ask for introductions, not referrals.`, action: "Introductions", href: "/networking/introductions" });
  if (cooling.length) out.push({ kind: "Relationships cooling", title: `${cooling.length} active relationship${cooling.length > 1 ? "s are" : " is"} past 45 days of silence.`, body: `${cooling.slice(0, 3).map((c) => `${c.display_name} (${daysSince(c.last_interaction_at)} d)`).join(", ")}. A short, useful note keeps them from going dormant.`, action: "Follow-ups", href: "/networking/follow-ups" });
  if (out.length < 3 && overdue.length) out.push({ kind: "Follow-up", title: `${overdue.length} follow-up${overdue.length > 1 ? "s are" : " is"} overdue.`, body: `Oldest: ${overdue[0].title}. Clear them in today's action center — about 4 minutes each.`, action: "Action center", href: "/networking" });
  if (!out.length) out.push({ kind: "Start", title: "Add your first strategic contacts.", body: "Start with five people at target companies or in the HEC EMBA network. MyHire scores fit and plans follow-ups for you.", action: "Add contact", href: "/networking/contacts?add=1" });
  const facts = [
    `${live.length} contacts, ${live.filter((c) => c.stage === "active").length} active relationships`,
    `${meetings.filter((m) => m.status === "completed").length} meetings completed, ${meetings.filter((m) => m.status === "scheduled").length} scheduled`,
    `${overdue.length} overdue follow-ups`, `${cooling.length} active relationships silent for 45+ days`,
    `${gaps.length} target companies without a senior relationship: ${gaps.slice(0, 5).map((o) => o.name).join(", ")}`,
    ...src.slice(0, 5).map(([k, v]) => `Source ${k}: ${v.met} of ${v.n} reached a meeting`),
    `${acts.filter((a) => !a.is_draft && within(a.occurred_at, 30)).length} interactions logged in 30 days`,
  ];
  return { insights: out.slice(0, 3), facts };
}
