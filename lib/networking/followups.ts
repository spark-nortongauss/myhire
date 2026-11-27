/**
 * Follow-up engine. Pure planning: given one contact's state it returns the automatic tasks that should
 * be open now. The API reconciles this plan with the database (cancel obsolete, create missing) and never
 * touches manual tasks. It recommends only — nothing is ever sent on the user's behalf.
 */
export type Stage = "qualified" | "invited" | "connected" | "conversation" | "scheduled" | "met" | "active";
export interface EngineContact {
  id: string; display_name: string; stage: Stage; stage_changed_at: string; connected_at: string | null;
  last_interaction_at: string | null; archived: boolean; do_not_contact: boolean; status_flags: string[]; priority: number;
}
export interface EngineActivity { type: string; direction: string; is_draft: boolean; occurred_at: string }
export interface EngineMeeting { id: string; status: string; starts_at: string; title: string }
export interface EngineIntro { id: string; status: string; kind: string; made_at: string | null; target_name: string }
export interface RuleSetting { enabled?: boolean; days?: number }
export interface EngineSettings { max_attempts?: number; followup_rules?: Record<string, RuleSetting> }
export interface PlannedTask { rule_key: string; title: string; due_at: string; priority: number; recommended_channel: string; task_type: string }

export const RULES: Record<string, { days: number; business: boolean; label: string }> = {
  qualified_no_approach: { days: 3, business: true, label: "Qualified contact without initial approach" },
  invitation_pending: { days: 21, business: false, label: "Invitation pending" },
  connection_accepted: { days: 2, business: true, label: "Connection accepted" },
  reply_needed: { days: 0, business: false, label: "Reply received" },
  no_response_1: { days: 7, business: false, label: "First message without response" },
  no_response_2: { days: 12, business: false, label: "First follow-up without response" },
  paused_review: { days: 14, business: false, label: "Attempts exhausted — manual review" },
  meeting_prep: { days: 1, business: false, label: "Meeting approaching (24 h before)" },
  meeting_thanks: { days: 1, business: false, label: "Meeting completed (thank-you within 24 h)" },
  intro_followup: { days: 2, business: true, label: "Introduction received" },
  active_dormant: { days: 45, business: false, label: "Active relationship without interaction" },
};

const DAY = 86_400_000;
export function addDays(iso: string, days: number, business: boolean): string {
  const d = new Date(iso);
  if (!business) return new Date(d.getTime() + days * DAY).toISOString();
  let left = days;
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); const wd = d.getUTCDay(); if (wd !== 0 && wd !== 6) left--; }
  return d.toISOString();
}

const OUT = new Set(["linkedin_message_sent", "email_sent", "invitation_sent"]);
const IN = new Set(["linkedin_message_received", "email_received", "connection_accepted", "phone_call", "video_call", "coffee_meeting", "in_person_meeting", "event_interaction"]);

export function planFollowups(c: EngineContact, acts: EngineActivity[], meetings: EngineMeeting[], intros: EngineIntro[], s: EngineSettings = {}, now = new Date()): PlannedTask[] {
  if (c.archived || c.do_not_contact || c.status_flags.some((f) => ["on_hold", "not_relevant", "declined", "unreviewed"].includes(f))) return [];
  const rule = (k: string) => ({ ...RULES[k], ...(s.followup_rules?.[k] ?? {}) });
  const on = (k: string) => rule(k).enabled !== false;
  const due = (k: string, from: string) => addDays(from, rule(k).days, rule(k).business);
  const name = c.display_name.split(" ")[0] || c.display_name;
  const real = acts.filter((a) => !a.is_draft).sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  const lastIn = [...real].reverse().find((a) => a.direction === "inbound" && IN.has(a.type));
  const outsSinceIn = real.filter((a) => a.direction === "outbound" && OUT.has(a.type) && a.type !== "invitation_sent" && (!lastIn || a.occurred_at > lastIn.occurred_at));
  const lastOut = outsSinceIn[outsSinceIn.length - 1];
  const tasks: PlannedTask[] = [];
  const add = (rule_key: string, title: string, from: string, channel: string, priority = c.priority, task_type = "follow_up") => {
    if (on(rule_key)) tasks.push({ rule_key, title, due_at: due(rule_key, from), priority, recommended_channel: channel, task_type });
  };

  // Meetings take precedence over message cadence.
  const upcoming = meetings.filter((m) => m.status === "scheduled" && Date.parse(m.starts_at) > now.getTime()).sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0];
  if (upcoming) add("meeting_prep", `Prepare for “${upcoming.title}”`, new Date(Date.parse(upcoming.starts_at) - 2 * DAY).toISOString(), "Notes", 1, "meeting_prep");
  const done = meetings.filter((m) => m.status === "completed").sort((a, b) => b.starts_at.localeCompare(a.starts_at))[0];
  if (done && !real.some((a) => a.direction === "outbound" && a.occurred_at > done.starts_at)) add("meeting_thanks", `Thank ${name} for the conversation`, done.starts_at, "Email", 1, "thank_you");

  for (const i of intros) {
    if (i.status === "made" && i.made_at) add("intro_followup", `Follow up on the introduction to ${i.target_name}`, i.made_at, "Email", 1, "introduction");
  }

  if (lastIn && (!lastOut || lastOut.occurred_at < lastIn.occurred_at) && ["linkedin_message_received", "email_received"].includes(lastIn.type)) {
    add("reply_needed", `Reply to ${name}`, lastIn.occurred_at, lastIn.type.startsWith("email") ? "Email" : "LinkedIn", 1, "reply");
  } else if (!upcoming && lastOut) {
    const max = s.max_attempts ?? 2;
    const attempt = outsSinceIn.length; // first message + follow-ups since the last inbound signal
    if (attempt === 1) add("no_response_1", `Follow up with ${name}`, lastOut.occurred_at, "LinkedIn");
    else if (attempt <= max) add("no_response_2", `Optional final follow-up with ${name}`, lastOut.occurred_at, "Email", 3);
    else add("paused_review", `Review relationship with ${name} — follow-ups paused`, lastOut.occurred_at, "—", 3, "review");
  } else if (c.stage === "qualified" && !real.some((a) => a.type === "invitation_sent")) {
    add("qualified_no_approach", `First approach to ${name}`, c.stage_changed_at, "LinkedIn");
  } else if (c.stage === "invited") {
    const inv = [...real].reverse().find((a) => a.type === "invitation_sent");
    add("invitation_pending", `Review pending invitation to ${name}`, inv?.occurred_at ?? c.stage_changed_at, "LinkedIn", 3, "review");
  } else if (c.stage === "connected" && !lastOut) {
    add("connection_accepted", `Start a first conversation with ${name}`, c.connected_at ?? c.stage_changed_at, "LinkedIn");
  }

  if (c.stage === "active" && !upcoming) {
    const last = c.last_interaction_at ?? c.stage_changed_at;
    add("active_dormant", `Reconnect with ${name}`, last, "Email", 2, "reconnect");
  }
  return tasks;
}

/** Reconciliation: which open automatic tasks to cancel and which planned tasks to create. */
export function reconcile(open: { id: string; rule_key: string | null; is_manual: boolean }[], plan: PlannedTask[]) {
  const auto = open.filter((t) => !t.is_manual && t.rule_key);
  const wanted = new Set(plan.map((p) => p.rule_key));
  return {
    cancel: auto.filter((t) => !wanted.has(t.rule_key!)).map((t) => t.id),
    create: plan.filter((p) => !auto.some((t) => t.rule_key === p.rule_key)),
  };
}
