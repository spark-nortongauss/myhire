import { defineStore } from "pinia";
import { supabase, currentUserId } from "@web/lib/supabase";
import { api } from "@web/lib/api";
import { isoWeek } from "@web/lib/format";
import { scoreFit, DEFAULT_WEIGHTS, type FitWeights } from "@shared/networking/fit";

export type Stage = "qualified" | "invited" | "connected" | "conversation" | "scheduled" | "met" | "active";
export const STAGES: { key: Stage; label: string; short: string }[] = [
  { key: "qualified", label: "Qualified contact", short: "Qualified" },
  { key: "invited", label: "Invitation sent", short: "Invited" },
  { key: "connected", label: "Connected", short: "Connected" },
  { key: "conversation", label: "Conversation started", short: "Conversation" },
  { key: "scheduled", label: "Meeting scheduled", short: "Meeting set" },
  { key: "met", label: "Meeting completed", short: "Met" },
  { key: "active", label: "Active relationship", short: "Active" },
];
export const stageLabel = (s: string) => STAGES.find((x) => x.key === s)?.label ?? s;
export const CATEGORIES = ["Executive", "HEC Alumni", "HEC EMBA Alumni", "HEC EMBA Cohort", "Executive Search Consultant", "Headhunter", "Recruiter", "Hiring Manager", "Industry Leader", "Potential Mentor", "Former Colleague", "Professional Peer", "Event Connection", "Target Company Employee", "Board Member", "Investor", "Connector", "Other"];
export const ACTIVITY_TYPES: Record<string, string> = {
  contact_created: "Contact created", profile_reviewed: "Profile reviewed", invitation_sent: "LinkedIn invitation sent", connection_accepted: "Connection accepted",
  linkedin_message_sent: "LinkedIn message sent", linkedin_message_received: "LinkedIn message received", email_sent: "Email sent", email_received: "Email received",
  phone_call: "Phone call", video_call: "Video call", coffee_meeting: "Coffee meeting", in_person_meeting: "In-person meeting", event_interaction: "Event interaction",
  introduction_requested: "Introduction requested", introduction_received: "Introduction received", referral_requested: "Referral requested", referral_received: "Referral received",
  opportunity_identified: "Opportunity identified", note: "Note added", follow_up_completed: "Follow-up completed", stage_changed: "Pipeline stage changed",
};
export const MEETING_TYPES: Record<string, string> = {
  introductory_call: "Introductory call", coffee_chat: "Coffee chat", career_discussion: "Career discussion", mentorship_session: "Mentorship session",
  industry_discussion: "Industry discussion", executive_networking: "Executive networking", referral_discussion: "Referral discussion",
  headhunter_meeting: "Headhunter meeting", alumni_meeting: "Alumni meeting", follow_up_meeting: "Follow-up meeting",
};
export const HEC_LABELS: Record<string, string> = { emba_alumni: "HEC EMBA alumni", emba_current: "HEC EMBA student", emba_cohort: "HEC EMBA cohort", full_time_mba: "HEC Full-time MBA", exec_education: "HEC Executive Education", masters: "HEC Master programs", other_hec: "Other HEC program" };

export interface Contact {
  id: string; display_name: string; first_name: string; last_name: string; title: string | null; organization_id: string | null; organization_name: string | null;
  department: string | null; functional_area: string | null; seniority: string | null; industry: string | null; country: string | null; city: string | null;
  linkedin_url: string | null; email: string | null; phone: string | null; preferred_language: string | null; time_zone: string | null;
  background: Record<string, unknown>; hec_affiliation: string | null; hec_cohort: string | null; categories: string[]; source: string | null; connection_reason: string | null; shared_context: string | null;
  introduced_by: string | null; priority: number; relationship_strength: number; stage: Stage; stage_changed_at: string; status_flags: string[]; do_not_contact: boolean; archived: boolean;
  connected_at: string | null; last_interaction_at: string | null; next_action: string | null; next_action_at: string | null; preferred_channel: string | null; relationship_objective: string | null;
  notes: string; tags: string[]; fit_score: number | null; fit_breakdown: unknown; fit_override: number | null; fit_reviewed_at: string | null; created_at: string;
}
export interface Org { id: string; name: string; website: string | null; linkedin_url: string | null; industry: string | null; headquarters: string | null; countries: string[]; company_size: string | null; target_status: string; priority: number; notes: string; }
export interface Activity { id: string; contact_id: string; organization_id: string | null; job_application_id: string | null; type: string; direction: string; channel: string | null; subject: string | null; content: string; outcome: string | null; is_draft: boolean; occurred_at: string; next_action: string | null; }
export interface Followup { id: string; contact_id: string; title: string; task_type: string; rule_key: string | null; due_at: string; priority: number; status: string; recommended_channel: string | null; suggested_message: string | null; is_manual: boolean; completed_at: string | null; outcome: string | null; job_application_id: string | null; }
export interface Meeting { id: string; contact_id: string | null; organization_id: string | null; job_application_id: string | null; title: string; meeting_type: string; channel: string | null; location: string | null; meeting_url: string | null; starts_at: string; duration_minutes: number; time_zone: string; objective: string; agenda: string; questions: string; status: string; summary: string | null; learnings: string | null; commitments: string | null; possible_intros: string | null; ai_prep: Record<string, string[]> | null; ai_prep_at: string | null; }
export interface Intro { id: string; connector_id: string; target_contact_id: string | null; target_name: string; target_org: string | null; kind: string; status: string; notes: string; requested_at: string | null; made_at: string | null; created_at: string; }
export interface ContactJob { contact_id: string; job_application_id: string; relation: string }
export interface NetSettings { fit_weights: FitWeights; followup_rules: Record<string, { enabled?: boolean; days?: number }>; max_attempts: number; weekly_goals: { invitations: number; conversations: number; meetings: number }; career_goals: Record<string, unknown>; }

const DAY = 86_400_000;
const OPEN = ["open", "in_progress", "snoozed"];
const startOfWeek = () => { const d = new Date(); const wd = (d.getDay() + 6) % 7; d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - wd); return d.getTime(); };

export const useNet = defineStore("net", {
  state: () => ({
    contacts: [] as Contact[], orgs: [] as Org[], activities: [] as Activity[], followups: [] as Followup[], meetings: [] as Meeting[], intros: [] as Intro[], links: [] as ContactJob[],
    settings: null as NetSettings | null, profileName: "", loaded: false, loading: false, error: "",
    summaryLoaded: false,
  }),
  getters: {
    contactById: (s) => (id: string | null | undefined) => s.contacts.find((c) => c.id === id),
    orgById: (s) => (id: string | null | undefined) => s.orgs.find((o) => o.id === id),
    live: (s) => s.contacts.filter((c) => !c.archived),
    openTasks: (s) => s.followups.filter((f) => OPEN.includes(f.status)).sort((a, b) => a.due_at.localeCompare(b.due_at)),
    dueCount(): number { const end = new Date(); end.setHours(23, 59, 59, 999); return this.openTasks.filter((f) => f.status !== "snoozed" && Date.parse(f.due_at) <= end.getTime()).length; },
    week: () => isoWeek(),
    weights: (s): FitWeights => ({ ...DEFAULT_WEIGHTS, ...(s.settings?.fit_weights ?? {}) }),
    goals(s): { label: string; done: number; target: number }[] | null {
      if (!s.summaryLoaded) return null;
      const since = startOfWeek(), g = s.settings?.weekly_goals ?? { invitations: 10, conversations: 5, meetings: 3 };
      const acts = s.activities.filter((a) => !a.is_draft && Date.parse(a.occurred_at) >= since);
      return [
        { label: "Invitations", done: acts.filter((a) => a.type === "invitation_sent").length, target: g.invitations },
        { label: "Conversations", done: new Set(acts.filter((a) => a.direction === "inbound" && /message_received|email_received/.test(a.type)).map((a) => a.contact_id)).size, target: g.conversations },
        { label: "Meetings", done: s.meetings.filter((m) => m.status === "completed" && Date.parse(m.starts_at) >= since).length, target: g.meetings },
      ];
    },
    targetLine: (s) => {
      const roles = (s.settings?.career_goals?.roles as string[] | undefined) ?? [];
      return roles.length ? `Target · ${roles.slice(0, 2).join(" / ")}` : "Executive search";
    },
    fitOf(): (c: Contact) => number | null {
      return (c: Contact) => (c.fit_override ?? c.fit_score ?? null);
    },
  },
  actions: {
    async loadSummary() { if (!this.summaryLoaded) await this.load(); },
    async load(force = false) {
      if (this.loading || (this.loaded && !force)) return;
      this.loading = true; this.error = "";
      try {
        const uid = await currentUserId();
        const q = (t: string) => supabase.from(t).select("*").eq("user_id", uid);
        const [c, o, a, f, m, i, l, st, pr] = await Promise.all([
          q("net_contacts").order("updated_at", { ascending: false }), q("net_organizations").order("name"),
          q("net_activities").order("occurred_at", { ascending: false }).limit(2000), q("net_followups").order("due_at"),
          q("net_meetings").order("starts_at"), q("net_introductions").order("created_at", { ascending: false }), q("net_contact_jobs"),
          supabase.from("net_settings").select("*").eq("user_id", uid).maybeSingle(),
          supabase.from("user_profiles").select("full_name").eq("id", uid).maybeSingle(),
        ]);
        const err = [c, o, a, f, m, i, l, st].find((r) => r.error)?.error;
        if (err) throw new Error("Could not load your network.");
        this.contacts = c.data as Contact[]; this.orgs = o.data as Org[]; this.activities = a.data as Activity[];
        this.followups = f.data as Followup[]; this.meetings = m.data as Meeting[]; this.intros = i.data as Intro[]; this.links = l.data as ContactJob[];
        this.settings = (st.data as NetSettings | null) ?? null;
        this.profileName = (pr.data as { full_name?: string } | null)?.full_name ?? "";
        this.loaded = true; this.summaryLoaded = true;
      } catch (e) { this.error = e instanceof Error ? e.message : "Could not load your network."; }
      finally { this.loading = false; }
    },
    async recalc(contactIds: string[]) {
      if (!contactIds.length) return;
      for (let i = 0; i < contactIds.length; i += 200) await api("/api/networking/recalculate", { contactIds: contactIds.slice(i, i + 200) }).catch(() => undefined);
      const uid = await currentUserId();
      const { data } = await supabase.from("net_followups").select("*").eq("user_id", uid).order("due_at");
      if (data) this.followups = data as Followup[];
    },
    scored(c: Partial<Contact>) {
      const g = (this.settings?.career_goals ?? {}) as { sectors?: string[]; home_country?: string; europe_ok?: boolean };
      return scoreFit(c as never, this.weights, { sectors: g.sectors, homeCountry: g.home_country || undefined, europeOk: g.europe_ok });
    },
    async saveContact(input: Partial<Contact> & { display_name: string }, id?: string) {
      const fit = this.scored(input);
      const row = { ...input, fit_score: fit.knownShare ? fit.score : null, fit_breakdown: fit, fit_reviewed_at: new Date().toISOString() };
      const res = id ? await supabase.from("net_contacts").update(row).eq("id", id).select().single() : await supabase.from("net_contacts").insert(row).select().single();
      if (res.error) throw new Error(res.error.message);
      const saved = res.data as Contact;
      const idx = this.contacts.findIndex((c) => c.id === saved.id);
      if (idx >= 0) this.contacts[idx] = saved; else {
        this.contacts.unshift(saved);
        await this.logActivity({ contact_id: saved.id, type: "contact_created", direction: "internal", content: input.connection_reason ?? "" }, false);
      }
      await this.recalc([saved.id]);
      return saved;
    },
    /** Bulk import: fit-scored rows inserted in chunks, then follow-ups planned in batches. */
    async importContacts(rows: (Partial<Contact> & { display_name: string })[]) {
      const ids: string[] = [];
      for (let i = 0; i < rows.length; i += 100) {
        // Only high-fit imports get follow-ups straight away; the rest wait in "To review" so a large import never floods the action center.
        const chunk = rows.slice(i, i + 100).map((r) => { const fit = this.scored(r); const score = fit.knownShare ? fit.score : null; return { ...r, fit_score: score, fit_breakdown: fit, fit_reviewed_at: new Date().toISOString(), status_flags: (score ?? 0) >= 70 ? [] : ["unreviewed"] }; });
        const { data, error } = await supabase.from("net_contacts").insert(chunk).select();
        if (error) throw new Error(`Import stopped after ${ids.length} contacts.`);
        (data as Contact[]).forEach((c) => { ids.push(c.id); this.contacts.unshift(c); });
        await supabase.from("net_activities").insert((data as Contact[]).map((c) => ({ contact_id: c.id, type: "contact_created", direction: "internal", content: "Imported from CSV" })));
      }
      await this.recalc(ids);
      return ids.length;
    },
    async patchContact(id: string, patch: Partial<Contact>) {
      const { data, error } = await supabase.from("net_contacts").update(patch).eq("id", id).select().single();
      if (error) throw new Error(error.message);
      const i = this.contacts.findIndex((c) => c.id === id); if (i >= 0) this.contacts[i] = data as Contact;
    },
    async moveStage(id: string, stage: Stage) {
      const c = this.contactById(id); if (!c || c.stage === stage) return;
      const from = c.stage;
      const patch: Partial<Contact> = { stage, stage_changed_at: new Date().toISOString(), ...(stage === "connected" && !c.connected_at ? { connected_at: new Date().toISOString() } : {}), ...(c.status_flags.includes("unreviewed") ? { status_flags: c.status_flags.filter((f) => f !== "unreviewed") } : {}) };
      await this.patchContact(id, patch);
      await this.logActivity({ contact_id: id, type: "stage_changed", direction: "internal", content: `${stageLabel(from)} → ${stageLabel(stage)}` }, false);
      await this.recalc([id]);
    },
    async archive(ids: string[], archived = true) {
      const { error } = await supabase.from("net_contacts").update({ archived }).in("id", ids);
      if (error) throw new Error(error.message);
      this.contacts.forEach((c) => { if (ids.includes(c.id)) c.archived = archived; });
      await this.recalc(ids);
    },
    async logActivity(a: Partial<Activity> & { contact_id: string; type: string }, recalc = true) {
      const { data, error } = await supabase.from("net_activities").insert({ direction: "outbound", ...a }).select().single();
      if (error) throw new Error(error.message);
      this.activities.unshift(data as Activity);
      if (!a.is_draft && a.type !== "stage_changed") {
        const c = this.contactById(a.contact_id); if (c) c.last_interaction_at = (data as Activity).occurred_at;
        if (c?.status_flags.includes("unreviewed")) await this.patchContact(c.id, { status_flags: c.status_flags.filter((f) => f !== "unreviewed") });
      }
      if (recalc) await this.recalc([a.contact_id]);
      return data as Activity;
    },
    async setTask(id: string, patch: Partial<Followup>) {
      const { data, error } = await supabase.from("net_followups").update(patch).eq("id", id).select().single();
      if (error) throw new Error(error.message);
      const i = this.followups.findIndex((f) => f.id === id); if (i >= 0) this.followups[i] = data as Followup;
      return data as Followup;
    },
    async completeTask(t: Followup, outcome = "") {
      await this.setTask(t.id, { status: "completed", completed_at: new Date().toISOString(), outcome });
      await this.logActivity({ contact_id: t.contact_id, type: "follow_up_completed", direction: "internal", content: t.title });
    },
    snooze(t: Followup, days: number) { return this.setTask(t.id, { status: "snoozed", due_at: new Date(Date.now() + days * DAY).toISOString() }); },
    async addTask(t: Partial<Followup> & { contact_id: string; title: string; due_at: string }) {
      const { data, error } = await supabase.from("net_followups").insert({ is_manual: true, ...t }).select().single();
      if (error) throw new Error(error.message);
      this.followups.push(data as Followup);
    },
    async markReviewed(ids: string[]) {
      for (const id of ids) { const c = this.contactById(id); if (c?.status_flags.includes("unreviewed")) await this.patchContact(id, { status_flags: c.status_flags.filter((f) => f !== "unreviewed") }); }
      await this.recalc(ids);
    },
    async pauseContact(contactId: string) {
      const c = this.contactById(contactId); if (!c) return;
      await this.patchContact(contactId, { status_flags: [...new Set([...c.status_flags, "on_hold"])] });
      await this.recalc([contactId]);
    },
    async saveMeeting(m: Partial<Meeting> & { title: string; starts_at: string }, id?: string) {
      const res = id ? await supabase.from("net_meetings").update(m).eq("id", id).select().single() : await supabase.from("net_meetings").insert(m).select().single();
      if (res.error) throw new Error(res.error.message);
      const saved = res.data as Meeting;
      const i = this.meetings.findIndex((x) => x.id === saved.id); if (i >= 0) this.meetings[i] = saved; else this.meetings.push(saved);
      if (saved.contact_id) {
        const c = this.contactById(saved.contact_id);
        if (c && saved.status === "scheduled" && STAGES.findIndex((s) => s.key === c.stage) < 4) await this.moveStage(c.id, "scheduled");
        else if (c && saved.status === "completed" && STAGES.findIndex((s) => s.key === c.stage) < 5) await this.moveStage(c.id, "met");
        else await this.recalc([saved.contact_id]);
      }
      return saved;
    },
    async generatePrep(meetingId: string) {
      const r = await api<{ prep: Record<string, string[]> }>("/api/networking/ai/meeting-prep", { meetingId });
      const m = this.meetings.find((x) => x.id === meetingId); if (m) { m.ai_prep = r.prep; m.ai_prep_at = new Date().toISOString(); }
    },
    async saveOrg(o: Partial<Org> & { name: string }, id?: string) {
      const res = id ? await supabase.from("net_organizations").update(o).eq("id", id).select().single() : await supabase.from("net_organizations").insert(o).select().single();
      if (res.error) throw new Error(res.error.message);
      const saved = res.data as Org; const i = this.orgs.findIndex((x) => x.id === saved.id); if (i >= 0) this.orgs[i] = saved; else this.orgs.push(saved);
      return saved;
    },
    async saveIntro(x: Partial<Intro> & { connector_id: string; target_name: string }, id?: string) {
      const res = id ? await supabase.from("net_introductions").update(x).eq("id", id).select().single() : await supabase.from("net_introductions").insert(x).select().single();
      if (res.error) throw new Error(res.error.message);
      const saved = res.data as Intro; const i = this.intros.findIndex((y) => y.id === saved.id); if (i >= 0) this.intros[i] = saved; else this.intros.unshift(saved);
      await this.recalc([saved.connector_id]);
      return saved;
    },
    async linkJob(contactId: string, jobId: string, relation: string) {
      const { error } = await supabase.from("net_contact_jobs").upsert({ contact_id: contactId, job_application_id: jobId, relation });
      if (error) throw new Error(error.message);
      this.links = this.links.filter((l) => !(l.contact_id === contactId && l.job_application_id === jobId)).concat({ contact_id: contactId, job_application_id: jobId, relation });
    },
    /** Merge a duplicate into a primary contact: history moves over, empty fields are filled, the duplicate is archived (never deleted). */
    async merge(primaryId: string, dupId: string) {
      const p = this.contactById(primaryId), d = this.contactById(dupId); if (!p || !d || p.id === d.id) return;
      const moves = await Promise.all([
        supabase.from("net_activities").update({ contact_id: p.id }).eq("contact_id", d.id),
        supabase.from("net_followups").update({ status: "cancelled" }).eq("contact_id", d.id).in("status", OPEN),
        supabase.from("net_meetings").update({ contact_id: p.id }).eq("contact_id", d.id),
        supabase.from("net_introductions").update({ connector_id: p.id }).eq("connector_id", d.id),
        supabase.from("net_introductions").update({ target_contact_id: p.id }).eq("target_contact_id", d.id),
      ]);
      const err = moves.find((r) => r.error)?.error; if (err) throw new Error("Could not merge the history.");
      for (const l of this.links.filter((x) => x.contact_id === d.id)) await this.linkJob(p.id, l.job_application_id, l.relation);
      const fill: Partial<Contact> = {};
      (["title", "organization_id", "organization_name", "functional_area", "seniority", "industry", "country", "city", "linkedin_url", "email", "phone", "hec_affiliation", "hec_cohort", "source", "connection_reason", "shared_context"] as const).forEach((k) => { if (!p[k] && d[k]) (fill as Record<string, unknown>)[k] = d[k]; });
      fill.categories = [...new Set([...p.categories, ...d.categories])]; fill.tags = [...new Set([...p.tags, ...d.tags])];
      if (d.notes) fill.notes = [p.notes, `Merged from ${d.display_name}: ${d.notes}`].filter(Boolean).join("\n\n");
      await this.patchContact(p.id, fill);
      await this.patchContact(d.id, { archived: true, status_flags: [...new Set([...d.status_flags, "merged"])], notes: `${d.notes}\n\nMerged into ${p.display_name}.`.trim() });
      await this.load(true);
      await this.recalc([p.id, d.id]);
    },
    /** Re-score every live contact after weights or goals change (manual overrides are kept). */
    async rescoreAll() {
      let n = 0;
      for (const c of this.contacts.filter((x) => !x.archived)) {
        const fit = this.scored(c);
        const score = fit.knownShare ? fit.score : null;
        if (score === c.fit_score) continue;
        const { error } = await supabase.from("net_contacts").update({ fit_score: score, fit_breakdown: fit, fit_reviewed_at: new Date().toISOString() }).eq("id", c.id);
        if (!error) { c.fit_score = score; c.fit_breakdown = fit; n++; }
      }
      return n;
    },
    async saveSettings(patch: Partial<NetSettings>) {
      const uid = await currentUserId();
      const { data, error } = await supabase.from("net_settings").upsert({ user_id: uid, ...(this.settings ?? {}), ...patch }).select().single();
      if (error) throw new Error(error.message);
      this.settings = data as NetSettings;
    },
    async draft(contactId: string, purpose: string, tone: string, language: string, context: string[], note?: string) {
      return api<{ drafts: string[]; ai: boolean; limit: number }>("/api/networking/ai/message", { contactId, purpose, tone, language, context, ...(note ? { note } : {}) });
    },
  },
});
