<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "@web/components/Icon.vue";
import Ring from "@web/components/Ring.vue";
import Modal from "@web/components/Modal.vue";
import Drawer from "@web/components/Drawer.vue";
import ContactDrawer from "@web/components/net/ContactDrawer.vue";
import LogDrawer from "@web/components/net/LogDrawer.vue";
import TaskRow from "@web/components/net/TaskRow.vue";
import { useNet, STAGES, ACTIVITY_TYPES, MEETING_TYPES, HEC_LABELS, stageLabel, type Stage } from "@web/stores/net";
import { useJobs } from "@web/stores/jobs";
import { useUi } from "@web/stores/ui";
import { avatarTint, companyMark, fmtDate, initials, relDays, safeUrl, statusLabel } from "@web/lib/format";

const route = useRoute(), router = useRouter(), net = useNet(), jobs = useJobs(), ui = useUi();
net.load(); jobs.load();
const id = computed(() => String(route.params.id));
const c = computed(() => net.contactById(id.value));
const org = computed(() => net.orgById(c.value?.organization_id));
const tab = ref("overview");
watch(id, () => { tab.value = "overview"; });
const fit = computed(() => (c.value ? net.scored(c.value) : null));
// Show the live score (same function as on save) so the ring always matches the breakdown below it.
const shown = computed(() => (c.value ? c.value.fit_override ?? (fit.value?.knownShare ? fit.value.score : null) : null));
const stageIdx = computed(() => STAGES.findIndex((s) => s.key === c.value?.stage));
const acts = computed(() => net.activities.filter((a) => a.contact_id === id.value));
const real = computed(() => acts.value.filter((a) => !a.is_draft));
const drafts = computed(() => acts.value.filter((a) => a.is_draft));
const tasks = computed(() => net.openTasks.filter((t) => t.contact_id === id.value));
const doneTasks = computed(() => net.followups.filter((t) => t.contact_id === id.value && ["completed", "skipped"].includes(t.status)).slice(-6).reverse());
const meetings = computed(() => net.meetings.filter((m) => m.contact_id === id.value).sort((a, b) => b.starts_at.localeCompare(a.starts_at)));
const intros = computed(() => net.intros.filter((i) => i.connector_id === id.value || i.target_contact_id === id.value));
const links = computed(() => net.links.filter((l) => l.contact_id === id.value).map((l) => ({ ...l, job: jobs.byId(l.job_application_id) })).filter((l) => l.job));
const timeline = computed(() => [
  ...real.value.map((a) => ({ id: a.id, at: a.occurred_at, kind: "act" as const, title: ACTIVITY_TYPES[a.type] ?? a.type, body: a.content || a.subject || "", dir: a.direction, outcome: a.outcome })),
  ...meetings.value.map((m) => ({ id: m.id, at: m.starts_at, kind: "meet" as const, title: `${MEETING_TYPES[m.meeting_type] ?? "Meeting"} · ${m.status}`, body: m.title, dir: "meeting", outcome: m.summary })),
].sort((a, b) => b.at.localeCompare(a.at)));
const colleagues = computed(() => (c.value?.organization_id ? net.live.filter((x) => x.organization_id === c.value!.organization_id && x.id !== id.value) : []));

const editing = ref(false), logging = ref(false), archiveAsk = ref(false), stageAsk = ref<Stage | null>(null), busy = ref(false);
async function setStage(s: Stage) { if (!c.value || s === c.value.stage) return; if (s === "active" || STAGES.findIndex((x) => x.key === s) < stageIdx.value) { stageAsk.value = s; return; } await doStage(s); }
async function doStage(s: Stage) { busy.value = true; try { await net.moveStage(id.value, s); ui.toast(`Moved to ${stageLabel(s)}.`); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not move", "error"); } finally { busy.value = false; stageAsk.value = null; } }
async function archive() { try { await net.archive([id.value], !c.value!.archived); ui.toast(c.value!.archived ? "Archived." : "Restored."); archiveAsk.value = false; if (c.value!.archived) router.push("/networking/contacts"); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not update", "error"); } }
async function toggleFlag(flag: string) { if (!c.value) return; const has = c.value.status_flags.includes(flag); await net.patchContact(id.value, { status_flags: has ? c.value.status_flags.filter((f) => f !== flag) : [...c.value.status_flags, flag] }); await net.recalc([id.value]); ui.toast(has ? "Follow-ups resumed." : "Paused — no follow-ups planned."); }
const override = ref<number | null>(null);
watch(c, (v) => { override.value = v?.fit_override ?? null; }, { immediate: true });
async function saveOverride(clear = false) { await net.patchContact(id.value, { fit_override: clear ? null : override.value }).then(() => ui.toast(clear ? "Back to the calculated score." : "Manual score saved.")).catch((e) => ui.toast(e.message, "error")); }
const notes = ref(""); watch(c, (v) => { if (v) notes.value = v.notes; }, { immediate: true });
async function saveNotes() { await net.patchContact(id.value, { notes: notes.value }).then(() => ui.toast("Notes saved.")).catch((e) => ui.toast(e.message, "error")); }

const taskOpen = ref(false), task = ref({ title: "", due: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10), channel: "LinkedIn" });
async function addTask() { try { await net.addTask({ contact_id: id.value, title: task.value.title, due_at: new Date(`${task.value.due}T09:00:00`).toISOString(), recommended_channel: task.value.channel, task_type: "follow_up", priority: c.value?.priority ?? 2 }); taskOpen.value = false; task.value.title = ""; ui.toast("Task added."); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not add", "error"); } }
const linkOpen = ref(false), linkJob = ref(""), linkRel = ref("insight");
const jobOptions = computed(() => jobs.jobs.filter((j) => !j.archived).sort((a, b) => Number((b.company_name ?? "").toLowerCase() === (c.value?.organization_name ?? "").toLowerCase()) - Number((a.company_name ?? "").toLowerCase() === (c.value?.organization_name ?? "").toLowerCase())));
async function doLink() { if (!linkJob.value) return; try { await net.linkJob(id.value, linkJob.value, linkRel.value); linkOpen.value = false; ui.toast("Linked to the opportunity."); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not link", "error"); } }
const REL: Record<string, string> = { source: "Source of the opening", referral: "Referral", insight: "Insight", hiring_manager: "Hiring manager", interviewer: "Interviewer" };
const bg = computed(() => (c.value?.background ?? {}) as { countries_worked?: string[]; international_transition?: boolean | null; initial_education_country?: string });
const TABS = computed(() => [["overview", "Overview"], ["timeline", `Timeline · ${timeline.value.length}`], ["followups", `Follow-ups · ${tasks.value.length}`], ["opps", `Opportunities · ${links.value.length}`], ["intros", `Introductions · ${intros.value.length}`]] as const);
</script>

<template>
  <header class="mh-topbar">
    <nav class="mh-row mh-small" aria-label="Breadcrumb" style="gap:8px"><RouterLink to="/networking/contacts" style="color:var(--tx-2)">Contacts</RouterLink><span aria-hidden="true">/</span><span class="mh-truncate" style="color:var(--tx-1)">{{ c?.display_name }}</span></nav>
    <div v-if="c" class="mh-row" style="gap:8px">
      <button class="mh-btn mh-btn--sm" @click="logging = true"><Icon name="pencil" :size="13" />Log</button>
      <RouterLink :to="`/networking/meetings?new=1&contact=${c.id}`" class="mh-btn mh-btn--sm mh-hide-sm"><Icon name="calendar" :size="13" />Meeting</RouterLink>
      <RouterLink v-if="!c.do_not_contact" :to="`/networking/studio?contact=${c.id}`" class="mh-btn mh-btn--ai mh-btn--sm"><Icon name="sparkle" :size="13" />Draft message</RouterLink>
    </div>
  </header>
  <div v-if="!c" class="mh-content"><div v-if="!net.loaded" class="mh-shimmer" style="height:160px" /><div v-else class="mh-empty"><b>Contact not found</b><RouterLink to="/networking/contacts" class="mh-link">Back to contacts</RouterLink></div></div>
  <div v-else class="mh-content">
    <section class="mh-reveal" style="display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap">
      <span class="mh-avatar mh-avatar--xl" :class="avatarTint(c.display_name)">{{ initials(c.display_name) }}</span>
      <div style="flex:1 1 380px;min-width:0;display:flex;flex-direction:column;gap:8px">
        <h1 class="mh-h1">{{ c.display_name }}</h1>
        <p class="mh-sub">{{ c.title || "Title unknown" }} · <RouterLink v-if="org" :to="`/networking/organizations/${org.id}`" class="mh-link">{{ org.name }}</RouterLink><span v-else>{{ c.organization_name || "Organization unknown" }}</span>{{ c.city || c.country ? ` · ${[c.city, c.country].filter(Boolean).join(", ")}` : "" }}</p>
        <div class="mh-row" style="gap:6px;flex-wrap:wrap">
          <span v-if="c.priority === 1" class="mh-badge is-hot no-dot">High priority</span>
          <span v-if="c.hec_affiliation" class="mh-badge is-violet no-dot">{{ HEC_LABELS[c.hec_affiliation] }}{{ c.hec_cohort ? ` · ${c.hec_cohort}` : "" }}</span>
          <span v-for="k in c.categories" :key="k" class="mh-badge no-dot">{{ k }}</span>
          <span v-if="c.do_not_contact" class="mh-badge is-bad">Do not contact</span>
          <span v-if="c.status_flags.includes('on_hold')" class="mh-badge is-warn">Paused</span>
          <button v-if="c.status_flags.includes('unreviewed')" class="mh-badge is-warn" style="cursor:pointer;border:0" @click="net.markReviewed([c.id]).then(() => ui.toast('Reviewed — follow-ups planned.'))">To review · mark reviewed</button>
          <span v-if="c.archived" class="mh-badge">Archived</span>
        </div>
        <div class="mh-row" style="gap:10px;flex-wrap:wrap">
          <a v-if="safeUrl(c.linkedin_url)" :href="safeUrl(c.linkedin_url)!" target="_blank" rel="noopener noreferrer" class="mh-link" style="font-size:13px"><Icon name="linkedin" :size="13" /> LinkedIn</a>
          <a v-if="c.email" :href="`mailto:${c.email}`" class="mh-link" style="font-size:13px"><Icon name="mail" :size="13" /> {{ c.email }}</a>
          <span class="mh-small">Last interaction {{ relDays(c.last_interaction_at).toLowerCase() }}</span>
        </div>
      </div>
      <div class="mh-card" style="flex:0 1 300px;padding:16px;display:flex;gap:14px;align-items:center">
        <Ring :value="shown ?? 0" :label="shown ?? '—'" size="lg" :px="84" />
        <div style="display:flex;flex-direction:column;gap:3px"><span class="mh-eyebrow">Strategic fit{{ c.fit_override != null ? " · manual" : "" }}</span><b style="font-weight:600">{{ fit?.knownShare ? fit.label : "Not enough data" }}</b><span class="mh-small">{{ fit?.confidence }} confidence</span></div>
      </div>
    </section>

    <section class="mh-card mh-reveal" style="--d:1;padding:14px 18px" aria-label="Relationship stage">
      <ol style="list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(110px,100%),1fr));gap:8px">
        <li v-for="(s, i) in STAGES" :key="s.key"><button style="width:100%;display:flex;flex-direction:column;gap:7px;background:none;border:0;padding:0;cursor:pointer;text-align:left;color:inherit" :disabled="busy" :aria-pressed="c.stage === s.key" :title="`Move to ${s.label}`" @click="setStage(s.key)"><span :style="{ height: '4px', borderRadius: '999px', background: i < stageIdx ? `var(--o${i + 1})` : i === stageIdx ? 'var(--good)' : 'var(--s3)' }" /><span style="font-size:12.5px;font-weight:600" :style="{ color: i > stageIdx ? 'var(--tx-3)' : undefined }">{{ s.short }}</span></button></li>
      </ol>
      <span class="mh-small" style="display:block;margin-top:8px">In “{{ stageLabel(c.stage) }}” since {{ fmtDate(c.stage_changed_at) }}</span>
    </section>

    <div class="mh-tabs" role="tablist"><button v-for="t in TABS" :key="t[0]" role="tab" class="mh-tab" :class="{ 'is-on': tab === t[0] }" :aria-selected="tab === t[0]" @click="tab = t[0]">{{ t[1] }}</button></div>

    <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
      <div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:20px">
        <template v-if="tab === 'overview'">
          <section class="mh-card" style="display:flex;flex-direction:column;gap:14px">
            <div class="mh-row" style="justify-content:space-between;flex-wrap:wrap;gap:8px"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Why this fit score</h2><span class="mh-small">Unknown criteria are excluded and lower the confidence — they never count as zero.</span></div><span class="mh-badge" :class="fit?.confidence === 'High' ? 'is-good' : fit?.confidence === 'Medium' ? 'is-warn' : ''">{{ fit?.confidence }} confidence · {{ Math.round((fit?.knownShare ?? 0) * 100) }}% known</span></div>
            <div v-for="l in fit?.breakdown ?? []" :key="l.key" style="display:grid;grid-template-columns:minmax(0,190px) minmax(0,1fr) 64px;gap:12px;align-items:center">
              <span style="font-size:13px;font-weight:500">{{ l.label }}</span>
              <span style="display:flex;flex-direction:column;gap:4px;min-width:0"><span style="height:6px;border-radius:99px;background:var(--s3);overflow:hidden"><span :style="{ display: 'block', height: '100%', width: l.points == null ? '0%' : (l.points / l.max) * 100 + '%', background: l.points == null ? 'transparent' : 'var(--primary-hi)', borderRadius: '99px' }" /></span><span class="mh-small mh-truncate" :title="l.reason">{{ l.reason }}</span></span>
              <span class="mh-mono" style="text-align:right;font-size:12.5px" :style="{ color: l.points == null ? 'var(--tx-3)' : undefined }">{{ l.points == null ? "unknown" : `${Math.round(l.points)}/${l.max}` }}</span>
            </div>
            <p v-if="fit?.missing.length" class="mh-well mh-small" style="margin:0">To sharpen the score, add: {{ fit.missing.join(", ") }}. <button class="mh-link" style="background:none;border:0;padding:0;cursor:pointer;font-size:inherit" @click="editing = true">Complete profile</button></p>
            <div class="mh-row" style="gap:8px;flex-wrap:wrap"><label class="mh-row" style="gap:8px;font-size:13px">Manual score<input v-model.number="override" type="number" min="0" max="100" class="mh-input mh-mono" style="width:76px;min-height:32px" /></label><button class="mh-btn mh-btn--sm" :disabled="override == null" @click="saveOverride()">Save</button><button v-if="c.fit_override != null" class="mh-btn mh-btn--ghost mh-btn--sm" @click="saveOverride(true)">Use calculated</button></div>
          </section>
          <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
            <h2 class="mh-h2">Relationship</h2>
            <dl style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:14px;margin:0">
              <div><dt class="mh-eyebrow">Why connect</dt><dd style="margin:5px 0 0;font-size:13.5px">{{ c.connection_reason || "—" }}</dd></div>
              <div><dt class="mh-eyebrow">Shared context</dt><dd style="margin:5px 0 0;font-size:13.5px">{{ c.shared_context || "—" }}</dd></div>
              <div><dt class="mh-eyebrow">Objective</dt><dd style="margin:5px 0 0;font-size:13.5px">{{ c.relationship_objective || "—" }}</dd></div>
              <div><dt class="mh-eyebrow">Source</dt><dd style="margin:5px 0 0;font-size:13.5px">{{ c.source || "—" }}</dd></div>
              <div><dt class="mh-eyebrow">Functional area · seniority</dt><dd style="margin:5px 0 0;font-size:13.5px">{{ [c.functional_area, c.seniority].filter(Boolean).join(" · ") || "—" }}</dd></div>
              <div><dt class="mh-eyebrow">International path</dt><dd style="margin:5px 0 0;font-size:13.5px">{{ bg.international_transition ? "Built a career in a new country" : bg.countries_worked?.length ? bg.countries_worked.join(", ") : "—" }}</dd></div>
            </dl>
          </section>
          <section class="mh-card" style="display:flex;flex-direction:column;gap:10px">
            <h2 class="mh-h2">Private notes</h2>
            <textarea v-model="notes" class="mh-textarea" style="min-height:120px" aria-label="Private notes" />
            <button class="mh-btn mh-btn--sm" style="align-self:flex-start" :disabled="notes === c.notes" @click="saveNotes">Save notes</button>
          </section>
        </template>

        <section v-if="tab === 'timeline'" class="mh-card">
          <div class="mh-row" style="justify-content:space-between;margin-bottom:14px"><h2 class="mh-h2">Timeline</h2><button class="mh-btn mh-btn--sm" @click="logging = true">+ Log interaction</button></div>
          <div class="mh-tl"><div v-for="e in timeline" :key="e.id" class="mh-tl-item"><span class="mh-tl-dot" :style="{ color: e.dir === 'inbound' ? 'var(--good)' : e.dir === 'meeting' ? 'var(--ai)' : e.dir === 'internal' ? 'var(--tx-3)' : 'var(--primary-hi)' }">●</span>
            <span style="display:flex;flex-direction:column;gap:3px;min-width:0"><span class="mh-row" style="gap:8px;flex-wrap:wrap"><b style="font-weight:600;font-size:13.5px">{{ e.title }}</b><span class="mh-small">{{ fmtDate(e.at, { time: true }) }}</span></span><RouterLink v-if="e.kind === 'meet'" :to="`/networking/meetings/${e.id}`" class="mh-link" style="font-size:13px">{{ e.body }}</RouterLink><span v-else-if="e.body" style="font-size:13px;color:var(--tx-2);white-space:pre-wrap">{{ e.body }}</span><span v-if="e.outcome" class="mh-small">Outcome: {{ e.outcome }}</span></span></div></div>
          <p v-if="!timeline.length" class="mh-small" style="margin:0">Nothing logged yet.</p>
        </section>

        <template v-if="tab === 'followups'">
          <section class="mh-card">
            <div class="mh-row" style="justify-content:space-between;margin-bottom:4px"><h2 class="mh-h2">Next steps</h2><button class="mh-btn mh-btn--sm" @click="taskOpen = true">+ Add task</button></div>
            <TaskRow v-for="t in tasks" :key="t.id" :task="t" />
            <p v-if="!tasks.length" class="mh-small" style="margin:10px 0 0">{{ c.do_not_contact || c.status_flags.includes("on_hold") ? "Follow-ups are paused for this contact." : "No open follow-ups." }}</p>
          </section>
          <section v-if="doneTasks.length" class="mh-card" style="display:flex;flex-direction:column;gap:8px"><h2 class="mh-h2">Recently done</h2><div v-for="t in doneTasks" :key="t.id" class="mh-row mh-small" style="gap:8px"><Icon name="check" :size="13" />{{ t.title }} · {{ t.status }} {{ fmtDate(t.completed_at) }}</div></section>
          <section v-if="drafts.length" class="mh-card" style="display:flex;flex-direction:column;gap:10px"><h2 class="mh-h2">Saved drafts</h2><div v-for="d in drafts" :key="d.id" class="mh-well" style="font-size:13px;white-space:pre-wrap">{{ d.content }}</div></section>
        </template>

        <section v-if="tab === 'opps'" class="mh-card" style="display:flex;flex-direction:column;gap:12px">
          <div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">Linked opportunities</h2><button class="mh-btn mh-btn--sm" @click="linkOpen = true">+ Link opportunity</button></div>
          <RouterLink v-for="l in links" :key="l.job_application_id" :to="`/opportunities/${l.job_application_id}`" class="mh-well mh-card--lift mh-row" style="gap:12px;color:inherit"><span class="mh-logo mh-logo--sm">{{ companyMark(l.job!.company_name) }}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column"><b class="mh-truncate" style="font-weight:600;font-size:13.5px">{{ l.job!.job_title }}</b><span class="mh-small">{{ l.job!.company_name }} · {{ statusLabel[l.job!.status] }}</span></span><span class="mh-badge is-violet no-dot">{{ REL[l.relation] }}</span></RouterLink>
          <p v-if="!links.length" class="mh-small" style="margin:0">Link roles this person sourced, referred or can give insight on.</p>
        </section>

        <section v-if="tab === 'intros'" class="mh-card" style="display:flex;flex-direction:column;gap:12px">
          <div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">Introductions</h2><RouterLink :to="`/networking/introductions?new=1&connector=${c.id}`" class="mh-btn mh-btn--sm">+ Ask for an introduction</RouterLink></div>
          <div v-for="i in intros" :key="i.id" class="mh-well mh-row" style="gap:12px"><Icon name="handshake" :size="16" /><span style="flex:1;display:flex;flex-direction:column"><b style="font-weight:600;font-size:13.5px">{{ i.connector_id === c.id ? `To ${i.target_name}` : `Via ${net.contactById(i.connector_id)?.display_name}` }}</b><span class="mh-small">{{ i.target_org }} · {{ i.kind }} · {{ i.status }}</span></span></div>
          <p v-if="!intros.length" class="mh-small" style="margin:0">No introductions yet.</p>
        </section>
      </div>

      <aside style="flex:1 1 300px;min-width:0;display:flex;flex-direction:column;gap:20px">
        <section class="mh-card" style="display:flex;flex-direction:column;gap:8px">
          <h2 class="mh-h2" style="margin-bottom:4px">Next step</h2>
          <template v-if="tasks[0]"><b style="font-weight:600;font-size:14px">{{ tasks[0].title }}</b><span class="mh-small">Due {{ fmtDate(tasks[0].due_at) }} · {{ tasks[0].recommended_channel }}</span><RouterLink v-if="!c.do_not_contact" :to="`/networking/studio?contact=${c.id}`" class="mh-btn mh-btn--ai mh-btn--sm" style="align-self:flex-start;margin-top:6px"><Icon name="sparkle" :size="12" />Draft it</RouterLink></template>
          <span v-else class="mh-small">Nothing planned.</span>
        </section>
        <section class="mh-card" style="display:flex;flex-direction:column;gap:10px">
          <h2 class="mh-h2">Meetings</h2>
          <RouterLink v-for="m in meetings.slice(0, 4)" :key="m.id" :to="`/networking/meetings/${m.id}`" class="mh-row" style="gap:10px;color:inherit"><Icon name="calendar" :size="14" /><span style="flex:1;min-width:0;display:flex;flex-direction:column"><span class="mh-truncate" style="font-size:13.5px;font-weight:500">{{ m.title }}</span><span class="mh-small">{{ fmtDate(m.starts_at, { time: true, tz: m.time_zone }) }} · {{ m.status }}</span></span></RouterLink>
          <RouterLink :to="`/networking/meetings?new=1&contact=${c.id}`" class="mh-link" style="font-size:13px">+ Schedule a meeting</RouterLink>
        </section>
        <section v-if="colleagues.length" class="mh-card" style="display:flex;flex-direction:column;gap:10px">
          <h2 class="mh-h2">Also at {{ org?.name }}</h2>
          <RouterLink v-for="x in colleagues.slice(0, 5)" :key="x.id" :to="`/networking/contacts/${x.id}`" class="mh-row" style="gap:10px;color:inherit"><span class="mh-avatar mh-avatar--sm" :class="avatarTint(x.display_name)">{{ initials(x.display_name) }}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column"><span class="mh-truncate" style="font-size:13.5px;font-weight:500">{{ x.display_name }}</span><span class="mh-small mh-truncate">{{ x.title }}</span></span></RouterLink>
        </section>
        <section class="mh-card" style="display:flex;flex-direction:column;gap:6px">
          <button class="mh-nav-item" @click="editing = true"><Icon name="pencil" :size="14" /><span class="mh-nav-label">Edit contact</span></button>
          <button class="mh-nav-item" @click="toggleFlag('on_hold')"><Icon name="clock" :size="14" /><span class="mh-nav-label">{{ c.status_flags.includes("on_hold") ? "Resume follow-ups" : "Pause follow-ups" }}</span></button>
          <button class="mh-nav-item" @click="archiveAsk = true"><Icon name="trash" :size="14" /><span class="mh-nav-label">{{ c.archived ? "Restore contact" : "Archive contact" }}</span></button>
        </section>
      </aside>
    </div>
  </div>

  <ContactDrawer v-if="editing && c" :contact="c" @close="editing = false" />
  <LogDrawer v-if="logging && c" :contact-id="c.id" @close="logging = false" />
  <Modal v-if="archiveAsk && c" :title="c.archived ? 'Restore contact?' : `Archive ${c.display_name}?`" :text="c.archived ? 'The contact returns to your pipeline and follow-ups are planned again.' : 'Open follow-ups are cancelled. History is kept and you can restore anytime.'" :cta="c.archived ? 'Restore' : 'Archive'" :danger="!c.archived" @close="archiveAsk = false" @confirm="archive" />
  <Modal v-if="stageAsk && c" :title="stageAsk === 'active' ? 'Mark as active relationship?' : 'Move back a stage?'" :text="`${c.display_name} moves to “${stageLabel(stageAsk)}”. Follow-ups are recalculated.`" cta="Confirm" :busy="busy" @close="stageAsk = null" @confirm="doStage(stageAsk!)" />
  <Drawer v-if="taskOpen" title="Add follow-up task" @close="taskOpen = false">
    <label class="mh-field">Task<input v-model="task.title" class="mh-input" placeholder="e.g. Send the article on EU data-center policy" /></label>
    <label class="mh-field">Due<input v-model="task.due" type="date" class="mh-input" /></label>
    <label class="mh-field">Channel<select v-model="task.channel" class="mh-select"><option>LinkedIn</option><option>Email</option><option>Phone</option><option>In person</option></select></label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="taskOpen = false">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="!task.title.trim()" @click="addTask">Add</button></div>
  </Drawer>
  <Drawer v-if="linkOpen" title="Link an opportunity" @close="linkOpen = false">
    <label class="mh-field">Opportunity<select v-model="linkJob" class="mh-select"><option value="">Choose…</option><option v-for="j in jobOptions" :key="j.id" :value="j.id">{{ j.company_name }} — {{ j.job_title }}</option></select></label>
    <label class="mh-field">Their role<select v-model="linkRel" class="mh-select"><option v-for="(l, k) in REL" :key="k" :value="k">{{ l }}</option></select></label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="linkOpen = false">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="!linkJob" @click="doLink">Link</button></div>
  </Drawer>
</template>
