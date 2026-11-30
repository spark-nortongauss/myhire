<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import { useRoute } from "vue-router";
import Icon from "@web/components/Icon.vue";
import Ring from "@web/components/Ring.vue";
import Drawer from "@web/components/Drawer.vue";
import { useJobs } from "@web/stores/jobs";
import { useNet, stageLabel } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { supabase, currentUserId } from "@web/lib/supabase";
import { api } from "@web/lib/api";
import { companyMark, daysSince, fmtDate, initials, avatarTint, safeUrl, statusBadge, statusLabel, workModeLabel } from "@web/lib/format";
import type { CvVersion, JobEvent, JobStatus, Story } from "@web/lib/types";
import { INTERVIEWER_OPTIONS } from "@shared/interview-prep/constants";

const route = useRoute(), jobs = useJobs(), net = useNet(), ui = useUi();
jobs.load(); net.load();
const id = computed(() => String(route.params.id));
const job = computed(() => jobs.byId(id.value));
const tab = ref(String(route.query.tab ?? "overview"));
const TABS = [["overview", "Overview"], ["prep", "Preparation"], ["people", "People"], ["docs", "Documents"], ["history", "History"]] as const;
const STEPS: JobStatus[] = ["not_applied", "applied", "proposal", "interview", "offer"];
const stepIdx = computed(() => (job.value ? STEPS.indexOf(job.value.status) : -1));
async function setStatus(s: JobStatus) { try { await jobs.setStatus(id.value, s); ui.toast(`Stage set to ${statusLabel[s]}`); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not update", "error"); } }

// Overview — notes
const notes = ref(""); watch(job, (j) => { if (j) notes.value = j.notes ?? ""; }, { immediate: true });
const savingNotes = ref(false);
async function saveNotes() { savingNotes.value = true; try { await jobs.updateDetails(id.value, { notes: notes.value }); ui.toast("Notes saved."); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } finally { savingNotes.value = false; } }
const ai = computed(() => (job.value?.ai_insights_json ?? {}) as Record<string, unknown>);

// Interviews & actions (existing workspace tables)
const interviews = computed(() => jobs.interviews.filter((i) => i.job_application_id === id.value).sort((a, b) => a.starts_at.localeCompare(b.starts_at)));
const actions = computed(() => jobs.actions.filter((a) => a.job_application_id === id.value));
const newAction = ref("");
async function addAction() { if (!newAction.value.trim()) return; try { await jobs.workspace("actions", { job_application_id: id.value, title: newAction.value.trim(), due_at: null, waiting_on: "me", completed: false }); newAction.value = ""; } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } }
async function toggleAction(a: { id: string; title: string; due_at: string | null; waiting_on: "me" | "company"; completed: boolean }) { await jobs.workspace("actions", { job_application_id: id.value, title: a.title, due_at: a.due_at, waiting_on: a.waiting_on, completed: !a.completed }, a.id).catch((e) => ui.toast(e.message, "error")); }
const ivDrawer = ref(false);
const ivForm = ref({ interviewer: "", date: "", time: "10:00", duration: 60, tz: "Europe/Paris", url: "", notes: "" });
async function saveInterview() {
  const f = ivForm.value; if (!f.interviewer || !f.date) return;
  const starts = new Date(`${f.date}T${f.time}:00`);
  try { await jobs.workspace("interviews", { job_application_id: id.value, interviewer: f.interviewer, starts_at: starts.toISOString(), duration_minutes: Number(f.duration), time_zone: f.tz, meeting_url: f.url, notes: f.notes, status: "scheduled" }); ivDrawer.value = false; ui.toast("Interview scheduled."); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); }
}

// STAR stories
const linkedIds = computed(() => new Set(jobs.links.filter((l) => l.job_application_id === id.value).map((l) => l.story_id)));
const words = computed(() => new Set(`${job.value?.job_title ?? ""} ${job.value?.job_description ?? ""} ${job.value?.brief_description ?? ""}`.toLowerCase().match(/[a-zà-ü]{4,}/g) ?? []));
const relevance = (s: Story) => { const w = `${s.title} ${s.skills.join(" ")} ${s.principles.join(" ")} ${s.result}`.toLowerCase().match(/[a-zà-ü]{4,}/g) ?? []; const hits = new Set(w.filter((x) => words.value.has(x))).size; return Math.min(98, 40 + hits * 9); };
const stories = computed(() => jobs.stories.map((s) => ({ ...s, linked: linkedIds.value.has(s.id), fit: relevance(s) })).sort((a, b) => Number(b.linked) - Number(a.linked) || b.fit - a.fit));
const shown = computed(() => stories.value.filter((s) => s.linked).concat(stories.value.filter((s) => !s.linked).slice(0, Math.max(0, 4 - linkedIds.value.size))));
async function toggleLink(s: { id: string; linked: boolean }) {
  try {
    if (s.linked) { const link = jobs.links.find((l) => l.job_application_id === id.value && l.story_id === s.id); if (link) await jobs.workspace("links", null, link.id, true); }
    else await jobs.workspace("links", { job_application_id: id.value, story_id: s.id });
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not update", "error"); }
}
const timer = ref<{ id: string; left: number } | null>(null); let tv: number | undefined;
function practice(sid: string) { clearInterval(tv); if (timer.value?.id === sid) { timer.value = null; return; } timer.value = { id: sid, left: 120 }; tv = window.setInterval(() => { if (!timer.value) return; timer.value.left--; if (timer.value.left <= 0) { clearInterval(tv); timer.value = null; ui.toast("Two minutes — time to land the result."); } }, 1000); }
const libOpen = ref(false), storyOpen = ref(false);
const blank = (): Omit<Story, "id"> => ({ title: "", situation: "", task: "", action: "", result: "", short_version: "", skills: [], principles: [], language: "en", status: "draft" });
const storyForm = ref(blank()), storySkills = ref("");
async function saveStory() {
  try {
    const res = await jobs.workspace("stories", { ...storyForm.value, skills: storySkills.value.split(",").map((s) => s.trim()).filter(Boolean) }) as { data?: { id: string } };
    const sid = res?.data?.id; if (sid) await jobs.workspace("links", { job_application_id: id.value, story_id: sid });
    storyOpen.value = false; storyForm.value = blank(); storySkills.value = ""; ui.toast("Story saved and linked.");
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save the story", "error"); }
}

// Interview prep (existing interview-prep routes)
const INTERVIEWERS = INTERVIEWER_OPTIONS;
type Prep = { id: string; selected_interviewers: string[] | null; recommended_questions: string[] | null; prep_tips: string[] | null; suggested_questions_to_ask: string[] | null; key_skills_extracted: string[] | null };
const prep = ref<Prep | null>(null), prepBusy = ref(false);
async function loadPrep() {
  const uid = await currentUserId();
  let { data } = await supabase.from("interview_prep").select("*").eq("user_id", uid).eq("job_application_id", id.value).maybeSingle();
  if (!data) ({ data } = await supabase.from("interview_prep").insert({ user_id: uid, job_application_id: id.value, interview_stage: "general", interview_type: "general", prep_status: "in_preparation", overall_readiness_score: 0, selected_interviewers: ["1st Call"] }).select("*").maybeSingle());
  prep.value = data as Prep | null;
}
watch(tab, (t) => { if (t === "prep" && !prep.value) loadPrep().catch(() => undefined); }, { immediate: true });
async function toggleInterviewer(name: string) {
  if (!prep.value) return; const cur = prep.value.selected_interviewers ?? [];
  const next = cur.includes(name) ? cur.filter((x) => x !== name) : cur.length >= 3 ? cur : [...cur, name];
  if (!next.length) return;
  prep.value.selected_interviewers = next;
  await api("/api/interview-prep/update-interviewers", { interviewPrepId: prep.value.id, selected_interviewers: next }).catch((e) => ui.toast(e.message, "error"));
}
async function generatePrep() {
  if (!prep.value) return; prepBusy.value = true;
  try { const r = await api<{ generated: Partial<Prep> }>("/api/interview-prep/generate", { interviewPrepId: prep.value.id }); prep.value = { ...prep.value, ...r.generated }; ui.toast("Preparation generated."); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "AI unavailable", "error"); } finally { prepBusy.value = false; }
}
// Mock interview — written or live voice
const mode = ref<"written" | "live">("written");
const session = ref<{ id: string; question: string; feedback: string; score: number | null; scores: number[] } | null>(null);
const answer = ref(""), mockBusy = ref(false), listening = ref(false);
let recog: { start: () => void; stop: () => void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; continuous: boolean; interimResults: boolean; lang: string } | null = null;
const speechOk = typeof window !== "undefined" && ("webkitSpeechRecognition" in window || "SpeechRecognition" in window);
async function startMock() {
  if (!prep.value) await loadPrep(); if (!prep.value) return;
  mockBusy.value = true;
  try { const r = await api<{ sessionId: string; firstQuestion: string }>(`/api/interview-prep/start-${mode.value}`, { interviewPrepId: prep.value.id }); session.value = { id: r.sessionId, question: r.firstQuestion, feedback: "", score: null, scores: [] }; answer.value = ""; }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not start", "error"); } finally { mockBusy.value = false; }
}
async function submitAnswer() {
  if (!session.value || !answer.value.trim()) return; mockBusy.value = true; stopListening();
  try {
    const r = await api<{ evaluation: { score: number; feedback_text: string; next_question: string } }>(`/api/interview-prep/submit-${mode.value}-answer`, mode.value === "live" ? { sessionId: session.value.id, transcript: answer.value } : { sessionId: session.value.id, answerText: answer.value });
    session.value = { ...session.value, feedback: r.evaluation.feedback_text, score: r.evaluation.score, scores: [...session.value.scores, r.evaluation.score], question: r.evaluation.next_question || session.value.question }; answer.value = "";
  } catch (e) { ui.toast(e instanceof Error ? e.message : "AI evaluation unavailable", "error"); } finally { mockBusy.value = false; }
}
async function endMock() { if (!session.value) return; await api(`/api/interview-prep/end-${mode.value}`, { sessionId: session.value.id }).catch(() => undefined); session.value = null; ui.toast("Session saved."); }
function startListening() {
  const W = window as unknown as Record<string, new () => typeof recog>; const C = W.SpeechRecognition ?? W.webkitSpeechRecognition; if (!C) return;
  recog = new C()!; recog.continuous = true; recog.interimResults = true; recog.lang = "en-US";
  const base = answer.value;
  recog.onresult = (e) => { let t = ""; for (let i = 0; i < e.results.length; i++) t += e.results[i][0].transcript; answer.value = (base ? base + " " : "") + t; };
  recog.onend = () => { listening.value = false; };
  recog.start(); listening.value = true;
}
function stopListening() { recog?.stop(); listening.value = false; }
onBeforeUnmount(() => { clearInterval(tv); stopListening(); });
const readiness = computed(() => {
  let s = 20; if (prep.value?.recommended_questions?.length) s += 20; s += Math.min(3, linkedIds.value.size) * 12; if (session.value?.scores.length) s += 10; if (prep.value?.suggested_questions_to_ask?.length) s += 14; return Math.min(100, s);
});

// People
const people = computed(() => net.live.filter((c) => (c.organization_name ?? net.orgById(c.organization_id)?.name ?? "").toLowerCase() === (job.value?.company_name ?? "").toLowerCase() || net.links.some((l) => l.contact_id === c.id && l.job_application_id === id.value)));

// Documents
const cvs = ref<CvVersion[]>([]), cvSel = ref(""), letter = ref(""), letterBusy = ref(false);
watch(tab, async (t) => { if (t === "docs" && !cvs.value.length) { try { cvs.value = (await api<{ cvs: CvVersion[] }>("/api/cvs")).cvs; } catch { /* optional */ } } }, { immediate: true });
watch(job, (j) => { if (j) { letter.value = String((j.ai_insights_json as Record<string, unknown> | null)?.cover_letter_draft ?? ""); cvSel.value = j.cv_id ?? ""; } }, { immediate: true });
async function linkCv() { if (!cvSel.value) return; try { await jobs.updateDetails(id.value, { cv_id: cvSel.value }); await jobs.load(true); ui.toast("CV linked."); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not link", "error"); } }
async function genLetter() { letterBusy.value = true; try { letter.value = (await api<{ letter: string }>("/api/cover-letter", { jobId: id.value, cvId: cvSel.value || null })).letter; ui.toast("Draft ready."); } catch (e) { ui.toast(e instanceof Error ? e.message : "AI unavailable", "error"); } finally { letterBusy.value = false; } }
async function copyLetter() { try { await navigator.clipboard.writeText(letter.value); ui.toast("Copied."); } catch { ui.toast("Copy blocked by the browser.", "error"); } }
async function saveLetter() { try { await jobs.updateDetails(id.value, { cover_letter_draft: letter.value }); ui.toast("Draft saved."); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } }
async function openFile(path: string) { const { data } = await supabase.storage.from("job-files").createSignedUrl(path, 120); if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener,noreferrer"); else ui.toast("Could not open the file.", "error"); }

// History
const events = ref<JobEvent[]>([]);
watch(tab, async (t) => { if (t === "history" && !events.value.length) { const uid = await currentUserId(); const { data } = await supabase.from("job_events").select("*").eq("user_id", uid).eq("job_application_id", id.value).order("event_at", { ascending: false }); events.value = (data ?? []) as JobEvent[]; } }, { immediate: true });
const evLabel = (e: JobEvent) => String(e.event_type ?? e.type ?? "Update").replace(/_/g, " ");
</script>

<template>
  <header class="mh-topbar">
    <nav class="mh-row mh-small" aria-label="Breadcrumb" style="gap:8px"><RouterLink to="/opportunities" style="color:var(--tx-2)">Opportunities</RouterLink><span aria-hidden="true">/</span><span style="color:var(--tx-1)" class="mh-truncate">{{ job?.company_name }}</span></nav>
    <div v-if="job" class="mh-row" style="gap:8px">
      <a v-if="safeUrl(job.job_url)" :href="safeUrl(job.job_url)!" target="_blank" rel="noopener noreferrer" class="mh-btn mh-btn--ghost mh-btn--sm mh-hide-sm">View posting <Icon name="external" :size="13" /></a>
      <button class="mh-btn mh-btn--primary mh-btn--sm" @click="tab = 'prep'">Prepare</button>
    </div>
  </header>
  <div v-if="!job" class="mh-content"><div v-if="jobs.loading || !jobs.loaded" class="mh-shimmer" style="height:120px" /><div v-else class="mh-empty"><b>Opportunity not found</b><RouterLink to="/opportunities" class="mh-link">Back to opportunities</RouterLink></div></div>
  <div v-else class="mh-content">
    <section class="mh-reveal" style="display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap">
      <span class="mh-logo" style="width:64px;height:64px;font-size:18px;border-radius:16px">{{ companyMark(job.company_name) }}</span>
      <div style="flex:1 1 420px;min-width:0;display:flex;flex-direction:column;gap:10px">
        <h1 class="mh-h1">{{ job.job_title }}</h1>
        <p class="mh-sub">{{ job.company_name }} · {{ job.location || "Location to confirm" }} · {{ workModeLabel[job.work_mode ?? "unknown"] ?? "Work mode TBC" }}</p>
        <div class="mh-row" style="gap:8px;flex-wrap:wrap">
          <span :class="statusBadge[job.status]">{{ statusLabel[job.status] }}</span>
          <span v-if="job.match_score != null" class="mh-badge is-ai">Match {{ job.match_score }}%</span>
          <span v-if="job.salary_text" class="mh-badge no-dot mh-mono">{{ job.salary_text }}</span>
          <span class="mh-badge no-dot">{{ job.applied_at ? `Applied ${fmtDate(job.applied_at)}` : "Not applied yet" }}</span>
          <span v-if="job.status === 'applied' && (daysSince(job.last_activity_at ?? job.applied_at) ?? 0) > 21" class="mh-badge is-warn">Follow-up due</span>
        </div>
      </div>
      <div v-if="interviews.find((i) => i.status === 'scheduled')" class="mh-card" style="flex:0 1 340px;padding:16px;display:flex;gap:14px;align-items:center">
        <Ring :value="readiness" :color="'var(--good)'" />
        <div style="display:flex;flex-direction:column;gap:3px;min-width:0"><span class="mh-eyebrow">Next interview</span><b style="font-weight:600">{{ fmtDate(interviews.find((i) => i.status === "scheduled")!.starts_at, { weekday: true, time: true, tz: interviews.find((i) => i.status === "scheduled")!.time_zone }) }}</b><span class="mh-small">{{ interviews.find((i) => i.status === "scheduled")!.interviewer }}</span></div>
      </div>
    </section>

    <section class="mh-card mh-reveal" style="--d:1;padding:16px 20px" aria-label="Stage">
      <ol style="list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(130px,100%),1fr));gap:8px">
        <li v-for="(s, i) in STEPS" :key="s">
          <button style="width:100%;display:flex;flex-direction:column;gap:8px;background:none;border:0;padding:0;cursor:pointer;text-align:left;color:inherit" :aria-pressed="job.status === s" :title="`Set stage to ${statusLabel[s]}`" @click="setStatus(s)">
            <span :style="{ height: '4px', borderRadius: '999px', width: '100%', background: i < stepIdx ? 'var(--primary-hi)' : i === stepIdx ? 'var(--good)' : 'var(--s3)' }" />
            <span style="font-weight:600;font-size:13px" :style="{ color: i > stepIdx ? 'var(--tx-3)' : undefined }">{{ statusLabel[s] }}</span>
          </button>
        </li>
      </ol>
      <div v-if="['rejected','no_answer','withdrawn'].includes(job.status)" class="mh-small" style="margin-top:10px">Closed as {{ statusLabel[job.status] }}.</div>
      <div class="mh-row" style="gap:6px;margin-top:10px;flex-wrap:wrap"><span class="mh-small">Close as:</span><button v-for="s in (['rejected','no_answer','withdrawn'] as JobStatus[])" :key="s" class="mh-chip" :class="{ 'is-on': job.status === s }" @click="setStatus(s)">{{ statusLabel[s] }}</button></div>
    </section>

    <div class="mh-tabs" role="tablist" aria-label="Opportunity sections">
      <button v-for="t in TABS" :key="t[0]" role="tab" class="mh-tab" :class="{ 'is-on': tab === t[0] }" :aria-selected="tab === t[0]" @click="tab = t[0]">{{ t[1] }}<span v-if="t[0] === 'prep' && linkedIds.size" class="mh-nav-count mh-mono">{{ linkedIds.size }}</span><span v-if="t[0] === 'people' && people.length" class="mh-nav-count mh-mono">{{ people.length }}</span></button>
    </div>

    <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
      <div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:20px">
        <template v-if="tab === 'overview'">
          <section class="mh-card" style="display:flex;flex-direction:column;gap:14px">
            <h2 class="mh-h2">About the role</h2>
            <p v-if="ai.details_incomplete" class="mh-well mh-small" style="margin:0">Partial information — waiting for company details.</p>
            <p class="mh-sub" style="font-size:14px;line-height:1.7;white-space:pre-wrap">{{ job.job_description || job.brief_description || "No description yet." }}</p>
            <hr class="mh-divider" />
            <dl style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(160px,100%),1fr));gap:14px;margin:0">
              <div><dt class="mh-eyebrow">Compensation</dt><dd class="mh-mono" style="margin:5px 0 0">{{ job.salary_text || "To confirm" }}</dd></div>
              <div><dt class="mh-eyebrow">Sector</dt><dd style="margin:5px 0 0">{{ job.industry || "To confirm" }}</dd></div>
              <div><dt class="mh-eyebrow">Country</dt><dd style="margin:5px 0 0">{{ job.country || "To confirm" }}</dd></div>
              <div><dt class="mh-eyebrow">Last activity</dt><dd style="margin:5px 0 0">{{ job.last_activity_at ? fmtDate(job.last_activity_at) : "Not recorded" }}</dd></div>
            </dl>
          </section>
          <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
            <h2 class="mh-h2">Private notes</h2>
            <textarea v-model="notes" class="mh-textarea" aria-label="Private notes" style="min-height:140px" />
            <button class="mh-btn mh-btn--sm" style="align-self:flex-start" :disabled="savingNotes || notes === (job.notes ?? '')" @click="saveNotes">Save notes</button>
          </section>
        </template>

        <template v-if="tab === 'prep'">
          <section class="mh-card" style="display:flex;gap:18px;align-items:center;flex-wrap:wrap">
            <Ring :value="readiness" color="var(--good)" size="lg" :px="104" />
            <div style="flex:1 1 300px;display:flex;flex-direction:column;gap:8px">
              <span class="mh-eyebrow">Interview readiness</span>
              <h2 class="mh-h2">{{ interviews.find((i) => i.status === "scheduled") ? `${interviews.find((i) => i.status === "scheduled")!.interviewer} · ${fmtDate(interviews.find((i) => i.status === "scheduled")!.starts_at, { weekday: true, time: true })}` : "No interview scheduled yet" }}</h2>
              <div class="mh-row" style="gap:6px;flex-wrap:wrap"><span :class="linkedIds.size >= 3 ? 'mh-badge is-good' : 'mh-badge is-warn'">Stories {{ linkedIds.size }} / 3</span><span :class="prep?.recommended_questions?.length ? 'mh-badge is-good' : 'mh-badge'">Likely questions</span><span :class="session?.scores.length ? 'mh-badge is-good' : 'mh-badge'">Mock panel</span></div>
            </div>
            <button class="mh-btn" @click="ivDrawer = true"><Icon name="calendar" :size="14" />Add interview</button>
          </section>

          <section class="mh-card" style="display:flex;flex-direction:column;gap:14px">
            <div class="mh-row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Who you will meet</h2><span class="mh-small">Pick up to 3 — the mock panel and questions adapt to them</span></div><button class="mh-btn mh-btn--ai mh-btn--sm" :disabled="prepBusy || !prep" @click="generatePrep"><Icon name="sparkle" :size="13" />{{ prepBusy ? "Generating…" : "Generate preparation" }}</button></div>
            <div class="mh-row" style="gap:6px;flex-wrap:wrap"><button v-for="n in INTERVIEWERS" :key="n" class="mh-chip" :class="{ 'is-on': prep?.selected_interviewers?.includes(n) }" :disabled="!prep" @click="toggleInterviewer(n)">{{ n }}</button></div>
          </section>

          <section id="mock" class="mh-card" style="display:flex;flex-direction:column;gap:16px">
            <div class="mh-row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Mock panel · built from this opportunity</span><h2 class="mh-h2">{{ session ? `Question ${session.scores.length + 1}` : "Rehearse out loud or in writing" }}</h2></div><div class="mh-seg"><button :class="{ 'is-on': mode === 'written' }" :disabled="!!session" @click="mode = 'written'">Written</button><button :class="{ 'is-on': mode === 'live' }" :disabled="!!session" @click="mode = 'live'">Live voice</button></div></div>
            <div v-if="!session" class="mh-row" style="gap:10px"><button class="mh-btn mh-btn--primary" :disabled="mockBusy" @click="startMock">{{ mockBusy ? "Starting…" : "Start mock interview" }}</button><span class="mh-small">Questions come from the job spec, your CV and the interviewers you picked.</span></div>
            <template v-else>
              <div style="padding:22px;border-radius:16px;background:radial-gradient(500px 200px at 50% 0%, rgba(110,75,242,0.16), transparent 70%), var(--s2);border:1px solid var(--line);text-align:center">
                <p style="margin:0;font-size:clamp(17px,1.8vw,20px);line-height:1.4;font-weight:500;text-wrap:balance">“{{ session.question }}”</p>
                <div v-if="mode === 'live'" aria-hidden="true" style="height:40px;display:flex;align-items:center;justify-content:center;gap:4px;margin-top:14px"><span v-for="n in 24" :key="n" :style="{ width: '4px', borderRadius: '4px', height: listening ? 8 + ((n * 37) % 30) + 'px' : '6px', background: listening ? (n % 7 === 3 ? 'var(--ai)' : 'var(--primary-hi)') : 'var(--line-2)', animation: listening ? `mh-twinkle ${0.6 + (n % 5) * 0.13}s ease-in-out infinite` : 'none', transition: 'height .2s' }" /></div>
              </div>
              <label class="mh-field">{{ mode === "live" ? "Transcript" : "Your answer" }}<textarea v-model="answer" class="mh-textarea" style="min-height:110px" /></label>
              <div class="mh-row" style="gap:8px;flex-wrap:wrap">
                <button v-if="mode === 'live' && speechOk" class="mh-btn" :class="listening ? 'mh-btn--danger' : ''" @click="listening ? stopListening() : startListening()"><Icon name="mic" :size="14" />{{ listening ? "Stop" : "Record answer" }}</button>
                <span v-if="mode === 'live' && !speechOk" class="mh-small">Voice capture needs Chrome or Edge — type your answer instead.</span>
                <button class="mh-btn mh-btn--primary" :disabled="mockBusy || !answer.trim()" @click="submitAnswer">{{ mockBusy ? "Scoring…" : "Submit answer" }}</button>
                <button class="mh-btn mh-btn--ghost" @click="endMock">End session</button>
              </div>
              <div v-if="session.feedback" class="mh-ai" style="display:flex;flex-direction:column;gap:10px"><div class="mh-row" style="justify-content:space-between"><span class="mh-ai-tag">Panel feedback</span><span class="mh-num" style="font-size:20px">{{ session.score }}<span class="mh-small"> / 100</span></span></div><p style="margin:0;font-size:13.5px;color:var(--tx-2)">{{ session.feedback }}</p></div>
            </template>
          </section>

          <section class="mh-card" style="display:flex;flex-direction:column;gap:14px">
            <div class="mh-row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">STAR stories for this role</h2><span class="mh-small">Linked stories travel with the opportunity; your library is shared across roles.</span></div><div class="mh-row" style="gap:8px"><button class="mh-btn mh-btn--sm" @click="libOpen = true">Browse library ({{ jobs.stories.length }})</button><button class="mh-btn mh-btn--primary mh-btn--sm" @click="storyOpen = true">+ New story</button></div></div>
            <div v-for="s in shown" :key="s.id" class="mh-well" style="display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap">
              <Ring :value="s.fit" size="sm" />
              <div style="flex:1 1 280px;min-width:0;display:flex;flex-direction:column;gap:6px"><div class="mh-row" style="gap:8px;flex-wrap:wrap"><b style="font-weight:600">{{ s.title }}</b><span :class="s.linked ? 'mh-badge is-good' : 'mh-badge is-ai'">{{ s.linked ? "Linked" : "Suggested" }}</span></div><span style="font-size:13px;color:var(--tx-2)">{{ s.short_version || s.result }}</span></div>
              <div class="mh-row" style="gap:6px"><button class="mh-btn mh-btn--sm" :class="timer?.id === s.id ? 'mh-btn--ai' : 'mh-btn--ghost'" @click="practice(s.id)">{{ timer?.id === s.id ? `■ ${Math.floor(timer.left / 60)}:${String(timer.left % 60).padStart(2, "0")}` : "▶ Practice 2 min" }}</button><button class="mh-btn mh-btn--sm" :class="s.linked ? 'mh-btn--ghost' : ''" @click="toggleLink(s)">{{ s.linked ? "Unlink" : "Link" }}</button></div>
            </div>
            <p v-if="!shown.length" class="mh-small" style="margin:0">No stories yet — write your first one.</p>
          </section>

          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:20px">
            <section class="mh-card" style="display:flex;flex-direction:column;gap:10px"><div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">Likely questions</h2><span class="mh-ai-tag">From the spec</span></div>
              <div v-for="qq in prep?.recommended_questions ?? []" :key="qq" class="mh-row" style="gap:10px;align-items:flex-start;padding:10px 0;border-top:1px solid var(--line)"><span style="flex:1;font-size:13.5px">{{ qq }}</span><a href="#mock" class="mh-btn mh-btn--ghost mh-btn--sm">Rehearse</a></div>
              <p v-if="!prep?.recommended_questions?.length" class="mh-small" style="margin:0">Pick your interviewers and generate the preparation.</p>
            </section>
            <section class="mh-card" style="display:flex;flex-direction:column;gap:10px"><h2 class="mh-h2">Questions to ask them</h2>
              <label v-for="qq in prep?.suggested_questions_to_ask ?? []" :key="qq" class="mh-row" style="gap:10px;align-items:flex-start;font-size:13.5px"><input type="checkbox" class="mh-check" style="margin-top:3px" />{{ qq }}</label>
              <template v-if="prep?.prep_tips?.length"><hr class="mh-divider" /><h3 class="mh-h3">Preparation tips</h3><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:13.5px;color:var(--tx-2)"><li v-for="t in prep.prep_tips" :key="t">{{ t }}</li></ul></template>
              <p v-if="!prep?.suggested_questions_to_ask?.length" class="mh-small" style="margin:0">Generated with the preparation.</p>
            </section>
          </div>
        </template>

        <template v-if="tab === 'people'">
          <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
            <div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">People at {{ job.company_name }}</h2><RouterLink to="/networking/contacts?add=1" class="mh-btn mh-btn--sm">+ Add contact</RouterLink></div>
            <RouterLink v-for="c in people" :key="c.id" :to="`/networking/contacts/${c.id}`" class="mh-well mh-card--lift" style="display:flex;gap:12px;align-items:center;color:inherit">
              <span class="mh-avatar" :class="avatarTint(c.display_name)">{{ initials(c.display_name) }}</span>
              <span style="flex:1;display:flex;flex-direction:column;min-width:0"><b style="font-weight:600">{{ c.display_name }}</b><span class="mh-small">{{ c.title }}</span></span>
              <span class="mh-badge is-violet">{{ stageLabel(c.stage) }}</span>
            </RouterLink>
            <p v-if="!people.length" class="mh-small" style="margin:0">No relationships at this company yet. A warm path beats a cold application — add someone you know or ask for an introduction.</p>
          </section>
        </template>

        <template v-if="tab === 'docs'">
          <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
            <h2 class="mh-h2">CV for this application</h2>
            <div class="mh-row" style="gap:8px;flex-wrap:wrap"><select v-model="cvSel" class="mh-select" style="max-width:320px"><option value="">Choose a CV</option><option v-for="c in cvs" :key="c.id" :value="c.id">{{ c.name }}</option></select><button class="mh-btn mh-btn--sm" :disabled="!cvSel" @click="linkCv">Link CV</button><button v-if="job.cv_file_path" class="mh-btn mh-btn--ghost mh-btn--sm" @click="openFile(job.cv_file_path!)">Open linked file</button><RouterLink to="/documents" class="mh-link" style="font-size:13px">Manage CVs</RouterLink></div>
          </section>
          <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
            <div class="mh-row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><h2 class="mh-h2">Cover letter</h2><button class="mh-btn mh-btn--ai mh-btn--sm" :disabled="letterBusy" @click="genLetter"><Icon name="sparkle" :size="13" />{{ letterBusy ? "Writing…" : letter ? "Regenerate" : "Generate draft" }}</button></div>
            <div v-if="letterBusy" style="display:flex;flex-direction:column;gap:8px"><div class="mh-shimmer" style="height:12px;width:90%" /><div class="mh-shimmer" style="height:12px;width:80%" /><div class="mh-shimmer" style="height:12px;width:60%" /></div>
            <textarea v-else v-model="letter" class="mh-textarea" style="min-height:260px" placeholder="Generate a tailored draft, then edit it." />
            <div class="mh-row" style="gap:8px"><button class="mh-btn mh-btn--sm" :disabled="!letter" @click="saveLetter">Save draft</button><button class="mh-btn mh-btn--ghost mh-btn--sm" :disabled="!letter" @click="copyLetter">Copy</button><button v-if="job.cover_letter_file_path" class="mh-btn mh-btn--ghost mh-btn--sm" @click="openFile(job.cover_letter_file_path!)">Open uploaded letter</button></div>
          </section>
        </template>

        <template v-if="tab === 'history'">
          <section class="mh-card"><h2 class="mh-h2" style="margin-bottom:16px">History</h2>
            <div class="mh-tl"><div v-for="e in events" :key="e.id" class="mh-tl-item"><span class="mh-tl-dot">●</span><span style="display:flex;flex-direction:column;gap:2px"><b style="font-weight:600;text-transform:capitalize">{{ evLabel(e) }}</b><span class="mh-small">{{ fmtDate(e.event_at, { time: true }) }}</span></span></div></div>
            <p v-if="!events.length" class="mh-small" style="margin:0">No events recorded yet.</p>
          </section>
        </template>
      </div>

      <aside style="flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:20px">
        <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
          <div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">Interviews</h2><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="ivDrawer = true">+ Add</button></div>
          <div v-for="i in interviews" :key="i.id" class="mh-row" style="gap:12px"><span class="mh-tl-dot" :style="{ color: i.status === 'scheduled' ? 'var(--good)' : 'var(--tx-3)' }">●</span><span style="display:flex;flex-direction:column"><b style="font-weight:600;font-size:13.5px">{{ i.interviewer }}</b><span class="mh-small">{{ fmtDate(i.starts_at, { weekday: true, time: true, tz: i.time_zone }) }} · {{ i.duration_minutes }} min · {{ i.status }}</span></span></div>
          <p v-if="!interviews.length" class="mh-small" style="margin:0">None yet.</p>
        </section>
        <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
          <h2 class="mh-h2">Next actions</h2>
          <label v-for="a in actions" :key="a.id" class="mh-row" style="gap:10px;align-items:flex-start;font-size:13.5px"><input type="checkbox" class="mh-check" style="margin-top:3px" :checked="a.completed" @change="toggleAction(a)" /><span :style="a.completed ? { color: 'var(--tx-3)', textDecoration: 'line-through' } : undefined">{{ a.title }}<span v-if="a.due_at" class="mh-small" style="display:block">Due {{ fmtDate(a.due_at) }} · {{ a.waiting_on === "company" ? "waiting on company" : "you" }}</span></span></label>
          <form class="mh-row" style="gap:6px" @submit.prevent="addAction"><input v-model="newAction" class="mh-input" style="min-height:34px" placeholder="Add an action" aria-label="New action" /><button class="mh-btn mh-btn--sm">Add</button></form>
        </section>
      </aside>
    </div>
  </div>

  <Drawer v-if="ivDrawer" title="Schedule interview" @close="ivDrawer = false">
    <label class="mh-field">Interviewer(s)<input v-model="ivForm.interviewer" class="mh-input" placeholder="e.g. Panel — CEO, CHRO, CTO" /></label>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
      <label class="mh-field">Date<input v-model="ivForm.date" type="date" class="mh-input" /></label><label class="mh-field">Start<input v-model="ivForm.time" type="time" class="mh-input" /></label>
      <label class="mh-field">Duration (min)<input v-model.number="ivForm.duration" type="number" min="5" max="480" class="mh-input" /></label><label class="mh-field">Time zone<input v-model="ivForm.tz" class="mh-input" /></label>
    </div>
    <label class="mh-field">Meeting URL<input v-model="ivForm.url" class="mh-input" placeholder="https://" /></label>
    <label class="mh-field">Notes<textarea v-model="ivForm.notes" class="mh-textarea" /></label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="ivDrawer = false">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="!ivForm.interviewer || !ivForm.date" @click="saveInterview">Save</button></div>
  </Drawer>
  <Drawer v-if="libOpen" title="STAR library" @close="libOpen = false">
    <div v-for="s in stories" :key="s.id" class="mh-well" style="display:flex;gap:12px;align-items:center"><div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px"><b style="font-weight:600;font-size:13.5px">{{ s.title }}</b><span class="mh-small">{{ s.skills.join(" · ") || s.status }}</span></div><button class="mh-btn mh-btn--sm" :class="s.linked ? 'mh-btn--ghost' : ''" @click="toggleLink(s)">{{ s.linked ? "✓ Linked" : "Link" }}</button></div>
  </Drawer>
  <Drawer v-if="storyOpen" title="New STAR story" @close="storyOpen = false">
    <label class="mh-field">Title<input v-model="storyForm.title" class="mh-input" /></label>
    <label class="mh-field">Situation<textarea v-model="storyForm.situation" class="mh-textarea" style="min-height:70px" placeholder="Context, challenge and stakes" /></label>
    <label class="mh-field">Task<textarea v-model="storyForm.task" class="mh-textarea" style="min-height:70px" placeholder="Your responsibility and the goal" /></label>
    <label class="mh-field">Action<textarea v-model="storyForm.action" class="mh-textarea" style="min-height:90px" placeholder="What you did, decisions and obstacles" /></label>
    <label class="mh-field">Result<textarea v-model="storyForm.result" class="mh-textarea" style="min-height:70px" placeholder="Verified impact and what you learned" /></label>
    <label class="mh-field">Two-minute version<textarea v-model="storyForm.short_version" class="mh-textarea" style="min-height:70px" /></label>
    <label class="mh-field">Skills (comma separated)<input v-model="storySkills" class="mh-input" /></label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="storyOpen = false">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="!storyForm.title.trim()" @click="saveStory">Save &amp; link</button></div>
  </Drawer>
</template>
