<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute } from "vue-router";
import Icon from "@web/components/Icon.vue";
import Modal from "@web/components/Modal.vue";
import MeetingDrawer from "@web/components/net/MeetingDrawer.vue";
import { useNet, MEETING_TYPES, stageLabel } from "@web/stores/net";
import { useJobs } from "@web/stores/jobs";
import { useUi } from "@web/stores/ui";
import { avatarTint, fmtDate, initials, safeUrl } from "@web/lib/format";

const route = useRoute(), net = useNet(), jobs = useJobs(), ui = useUi();
net.load(); jobs.load();
const id = computed(() => String(route.params.id));
const m = computed(() => net.meetings.find((x) => x.id === id.value));
const c = computed(() => net.contactById(m.value?.contact_id));
const job = computed(() => (m.value?.job_application_id ? jobs.byId(m.value.job_application_id) : undefined));
const past = computed(() => !!m.value && Date.parse(m.value.starts_at) < Date.now());
const editing = ref(false), cancelAsk = ref(false), prepBusy = ref(false), saving = ref(false);
const PREP = [["background", "Background"], ["shared", "What you share"], ["objectives", "Your objectives"], ["talking_points", "Talking points"], ["questions", "Questions to ask"], ["collaboration", "Ways to add value"]] as const;
async function prep() { prepBusy.value = true; try { await net.generatePrep(id.value); ui.toast("Briefing ready."); } catch (e) { ui.toast(e instanceof Error ? e.message : "AI unavailable", "error"); } finally { prepBusy.value = false; } }
const out = ref({ summary: "", learnings: "", commitments: "", possible_intros: "" });
watch(m, (v) => { if (v) out.value = { summary: v.summary ?? "", learnings: v.learnings ?? "", commitments: v.commitments ?? "", possible_intros: v.possible_intros ?? "" }; }, { immediate: true });
async function complete() {
  if (!m.value) return; saving.value = true;
  try { await net.saveMeeting({ title: m.value.title, starts_at: m.value.starts_at, contact_id: m.value.contact_id, ...out.value, status: "completed" }, id.value); ui.toast(c.value ? "Outcome saved — thank-you reminder planned." : "Outcome saved."); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } finally { saving.value = false; }
}
async function cancel() { if (!m.value) return; await net.saveMeeting({ title: m.value.title, starts_at: m.value.starts_at, contact_id: m.value.contact_id, status: "cancelled" }, id.value).then(() => ui.toast("Meeting cancelled.")).catch((e) => ui.toast(e.message, "error")); cancelAsk.value = false; }
const introLines = computed(() => out.value.possible_intros.split(/\n|;/).map((x) => x.trim()).filter(Boolean));
const added = ref<Set<string>>(new Set());
async function addIntro(line: string) {
  if (!c.value) return; const [name, org] = line.split(/\s+(?:at|@|—|-)\s+/);
  try { await net.saveIntro({ connector_id: c.value.id, target_name: name.trim(), target_org: org?.trim() || null, kind: "offered", status: "suggested", notes: `From “${m.value?.title}”` }); added.value = new Set([...added.value, line]); ui.toast("Introduction tracked."); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); }
}
function downloadIcs() {
  if (!m.value) return;
  const s = new Date(m.value.starts_at), e = new Date(s.getTime() + m.value.duration_minutes * 60_000), f = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (t: string) => t.replace(/[\\,;]/g, (x) => "\\" + x).replace(/\n/g, "\\n");
  const body = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MyHire//EN", "BEGIN:VEVENT", `UID:${m.value.id}@myhire`, `DTSTAMP:${f(new Date())}`, `DTSTART:${f(s)}`, `DTEND:${f(e)}`, `SUMMARY:${esc(m.value.title)}`, `DESCRIPTION:${esc([m.value.objective, m.value.agenda].filter(Boolean).join("\n\n"))}`, m.value.meeting_url ? `URL:${m.value.meeting_url}` : "", m.value.location ? `LOCATION:${esc(m.value.location)}` : "", "END:VEVENT", "END:VCALENDAR"].filter(Boolean).join("\r\n");
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([body], { type: "text/calendar" })); a.download = `${m.value.title}.ics`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
</script>

<template>
  <header class="mh-topbar">
    <nav class="mh-row mh-small" aria-label="Breadcrumb" style="gap:8px"><RouterLink to="/networking/meetings" style="color:var(--tx-2)">Meetings</RouterLink><span aria-hidden="true">/</span><span class="mh-truncate" style="color:var(--tx-1)">{{ m?.title }}</span></nav>
    <div v-if="m" class="mh-row" style="gap:8px"><button class="mh-btn mh-btn--ghost mh-btn--sm mh-hide-sm" @click="downloadIcs"><Icon name="download" :size="13" />Add to calendar</button><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="editing = true"><Icon name="pencil" :size="13" />Edit</button><a v-if="safeUrl(m.meeting_url) && !past" :href="safeUrl(m.meeting_url)!" target="_blank" rel="noopener noreferrer" class="mh-btn mh-btn--primary mh-btn--sm">Join <Icon name="external" :size="12" /></a></div>
  </header>
  <div v-if="!m" class="mh-content"><div v-if="!net.loaded" class="mh-shimmer" style="height:160px" /><div v-else class="mh-empty"><b>Meeting not found</b><RouterLink to="/networking/meetings" class="mh-link">Back</RouterLink></div></div>
  <div v-else class="mh-content">
    <section class="mh-reveal" style="display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap">
      <div style="flex:1 1 420px;min-width:0;display:flex;flex-direction:column;gap:8px">
        <span class="mh-eyebrow">{{ MEETING_TYPES[m.meeting_type] }} · {{ m.channel?.replace("_", " ") }}</span>
        <h1 class="mh-h1">{{ m.title }}</h1>
        <p class="mh-sub">{{ fmtDate(m.starts_at, { weekday: true, time: true, tz: m.time_zone }) }} · {{ m.duration_minutes }} min · {{ m.time_zone }}{{ m.location ? ` · ${m.location}` : "" }}</p>
        <div class="mh-row" style="gap:8px"><span class="mh-badge" :class="m.status === 'completed' ? 'is-good' : m.status === 'cancelled' ? '' : past ? 'is-warn' : 'is-violet'">{{ m.status === "scheduled" && past ? "Outcome to record" : m.status }}</span><RouterLink v-if="job" :to="`/opportunities/${job.id}`" class="mh-badge no-dot">{{ job.company_name }} — {{ job.job_title }}</RouterLink></div>
      </div>
      <RouterLink v-if="c" :to="`/networking/contacts/${c.id}`" class="mh-card mh-card--lift" style="flex:0 1 320px;padding:16px;display:flex;gap:12px;align-items:center;color:inherit"><span class="mh-avatar mh-avatar--lg" :class="avatarTint(c.display_name)">{{ initials(c.display_name) }}</span><span style="display:flex;flex-direction:column;gap:2px;min-width:0"><b style="font-weight:600">{{ c.display_name }}</b><span class="mh-small mh-truncate">{{ c.title }} · {{ c.organization_name }}</span><span class="mh-small">{{ stageLabel(c.stage) }}</span></span></RouterLink>
    </section>

    <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
      <div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:20px">
        <section class="mh-card mh-reveal" style="--d:1;display:flex;flex-direction:column;gap:14px">
          <div class="mh-row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">AI briefing</h2><span class="mh-small">{{ m.ai_prep_at ? `Generated ${fmtDate(m.ai_prep_at, { time: true })}` : "Built from the contact's profile, your history and your goals" }}</span></div><button class="mh-btn mh-btn--ai mh-btn--sm" :disabled="prepBusy || !c" @click="prep"><Icon name="sparkle" :size="13" />{{ prepBusy ? "Preparing…" : m.ai_prep ? "Refresh" : "Generate briefing" }}</button></div>
          <div v-if="prepBusy" style="display:flex;flex-direction:column;gap:8px"><div v-for="n in 5" :key="n" class="mh-shimmer" :style="{ height: '12px', width: 95 - n * 9 + '%' }" /></div>
          <div v-else-if="m.ai_prep" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(280px,100%),1fr));gap:14px">
            <div v-for="p in PREP" :key="p[0]" class="mh-well" style="display:flex;flex-direction:column;gap:8px"><span class="mh-eyebrow">{{ p[1] }}</span><ul style="margin:0;padding-left:18px;display:flex;flex-direction:column;gap:6px;font-size:13.5px;color:var(--tx-2)"><li v-for="(x, i) in m.ai_prep[p[0]] ?? []" :key="i">{{ x }}</li></ul></div>
          </div>
          <p v-else class="mh-small" style="margin:0">{{ c ? "Generate a one-page briefing before you go in." : "Link a contact to generate a briefing." }}</p>
        </section>

        <section class="mh-card" style="display:flex;flex-direction:column;gap:14px">
          <div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">{{ m.status === "completed" ? "Outcome" : "Record the outcome" }}</h2><span v-if="!past && m.status === 'scheduled'" class="mh-small">Available after the meeting</span></div>
          <label class="mh-field">Summary<textarea v-model="out.summary" class="mh-textarea" style="min-height:90px" placeholder="What was discussed" /></label>
          <label class="mh-field">Key learnings<textarea v-model="out.learnings" class="mh-textarea" style="min-height:70px" placeholder="Market insight, hiring signals, advice" /></label>
          <label class="mh-field">Commitments<textarea v-model="out.commitments" class="mh-textarea" style="min-height:60px" placeholder="What you promised and what they offered" /></label>
          <label class="mh-field">Possible introductions (one per line, “Name at Company”)<textarea v-model="out.possible_intros" class="mh-textarea" style="min-height:60px" /></label>
          <div v-if="introLines.length && m.status === 'completed'" class="mh-row" style="gap:6px;flex-wrap:wrap"><button v-for="l in introLines" :key="l" class="mh-chip" :disabled="added.has(l)" @click="addIntro(l)">{{ added.has(l) ? "✓" : "+" }} {{ l }}</button></div>
          <div class="mh-row" style="gap:8px;flex-wrap:wrap"><button class="mh-btn mh-btn--primary" :disabled="saving || m.status === 'cancelled'" @click="complete">{{ m.status === "completed" ? "Update outcome" : "Mark completed" }}</button><RouterLink v-if="m.status === 'completed' && c && !c.do_not_contact" :to="`/networking/studio?contact=${c.id}&purpose=thank_you&meeting=${m.id}`" class="mh-btn mh-btn--ai"><Icon name="sparkle" :size="13" />Draft thank-you</RouterLink><button v-if="m.status === 'scheduled'" class="mh-btn mh-btn--ghost" style="margin-left:auto" @click="cancelAsk = true">Cancel meeting</button></div>
        </section>
      </div>
      <aside style="flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:20px">
        <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
          <h2 class="mh-h2">Plan</h2>
          <div><span class="mh-eyebrow">Objective</span><p style="margin:5px 0 0;font-size:13.5px">{{ m.objective || "—" }}</p></div>
          <div><span class="mh-eyebrow">Agenda</span><p style="margin:5px 0 0;font-size:13.5px;white-space:pre-wrap;color:var(--tx-2)">{{ m.agenda || "—" }}</p></div>
          <div><span class="mh-eyebrow">Your questions</span><p style="margin:5px 0 0;font-size:13.5px;white-space:pre-wrap;color:var(--tx-2)">{{ m.questions || "—" }}</p></div>
          <button class="mh-btn mh-btn--ghost mh-btn--sm" style="align-self:flex-start" @click="editing = true">Edit plan</button>
        </section>
        <section v-if="c" class="mh-card" style="display:flex;flex-direction:column;gap:8px">
          <h2 class="mh-h2">Last interactions</h2>
          <div v-for="a in net.activities.filter((x) => x.contact_id === c!.id && !x.is_draft).slice(0, 4)" :key="a.id" class="mh-small"><b style="color:var(--tx-1);font-weight:500">{{ a.type.replace(/_/g, " ") }}</b> · {{ fmtDate(a.occurred_at) }}<span v-if="a.content" style="display:block" class="mh-truncate">{{ a.content }}</span></div>
        </section>
      </aside>
    </div>
  </div>
  <MeetingDrawer v-if="editing && m" :meeting="m" @close="editing = false" />
  <Modal v-if="cancelAsk" title="Cancel this meeting?" text="The meeting stays in history as cancelled and its prep reminder is removed." cta="Cancel meeting" danger @close="cancelAsk = false" @confirm="cancel" />
</template>
