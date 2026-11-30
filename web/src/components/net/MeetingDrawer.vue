<script setup lang="ts">
import { computed, ref } from "vue";
import Drawer from "@web/components/Drawer.vue";
import { useNet, MEETING_TYPES, type Meeting } from "@web/stores/net";
import { useJobs } from "@web/stores/jobs";
import { useUi } from "@web/stores/ui";
const props = defineProps<{ meeting?: Meeting | null; contactId?: string | null }>();
const emit = defineEmits<{ close: []; saved: [m: Meeting] }>();
const net = useNet(), jobs = useJobs(), ui = useUi();
jobs.load();
const m = props.meeting;
const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris";
const local = (iso?: string) => { const d = iso ? new Date(iso) : new Date(Date.now() + 2 * 86_400_000); if (!iso) d.setHours(10, 0, 0, 0); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
const c0 = net.contactById(m?.contact_id ?? props.contactId);
const f = ref({ contact_id: m?.contact_id ?? props.contactId ?? "", title: m?.title ?? (c0 ? `Conversation with ${c0.display_name}` : ""), meeting_type: m?.meeting_type ?? "introductory_call", channel: m?.channel ?? "video", location: m?.location ?? "", meeting_url: m?.meeting_url ?? "", starts: local(m?.starts_at), duration_minutes: m?.duration_minutes ?? 30, time_zone: m?.time_zone ?? tz, objective: m?.objective ?? "", agenda: m?.agenda ?? "", questions: m?.questions ?? "", job_application_id: m?.job_application_id ?? "" });
const contact = computed(() => net.contactById(f.value.contact_id));
const busy = ref(false);
async function save() {
  const v = f.value; if (!v.title.trim() || !v.starts) return; busy.value = true;
  try {
    const saved = await net.saveMeeting({ contact_id: v.contact_id || null, organization_id: contact.value?.organization_id ?? null, title: v.title.trim(), meeting_type: v.meeting_type, channel: v.channel, location: v.location || null, meeting_url: v.meeting_url && /^https:\/\//i.test(v.meeting_url) ? v.meeting_url : null, starts_at: new Date(v.starts).toISOString(), duration_minutes: Number(v.duration_minutes), time_zone: v.time_zone, objective: v.objective, agenda: v.agenda, questions: v.questions, job_application_id: v.job_application_id || null, ...(m ? {} : { status: "scheduled" }) }, m?.id);
    ui.toast(m ? "Meeting updated." : "Meeting scheduled — prep reminder planned."); emit("saved", saved); emit("close");
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } finally { busy.value = false; }
}
</script>
<template>
  <Drawer :title="meeting ? 'Edit meeting' : 'Schedule meeting'" @close="emit('close')">
    <label class="mh-field">With<select v-model="f.contact_id" class="mh-select"><option value="">No contact</option><option v-for="c in net.live" :key="c.id" :value="c.id">{{ c.display_name }}{{ c.organization_name ? ` · ${c.organization_name}` : "" }}</option></select></label>
    <label class="mh-field">Title<input v-model="f.title" class="mh-input" /></label>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
      <label class="mh-field">Type<select v-model="f.meeting_type" class="mh-select"><option v-for="(l, k) in MEETING_TYPES" :key="k" :value="k">{{ l }}</option></select></label>
      <label class="mh-field">Format<select v-model="f.channel" class="mh-select"><option value="video">Video</option><option value="phone">Phone</option><option value="in_person">In person</option><option value="coffee">Coffee</option></select></label>
      <label class="mh-field">Starts<input v-model="f.starts" type="datetime-local" class="mh-input" /></label>
      <label class="mh-field">Duration (min)<input v-model.number="f.duration_minutes" type="number" min="10" max="480" class="mh-input" /></label>
      <label class="mh-field">Time zone<input v-model="f.time_zone" class="mh-input" /></label>
      <label v-if="f.channel === 'video'" class="mh-field">Meeting link<input v-model="f.meeting_url" class="mh-input" placeholder="https://" /></label>
      <label v-else class="mh-field">Location<input v-model="f.location" class="mh-input" /></label>
    </div>
    <label class="mh-field">Related opportunity<select v-model="f.job_application_id" class="mh-select"><option value="">None</option><option v-for="j in jobs.jobs.filter((x) => !x.archived)" :key="j.id" :value="j.id">{{ j.company_name }} — {{ j.job_title }}</option></select></label>
    <label class="mh-field">Objective<input v-model="f.objective" class="mh-input" placeholder="What a great outcome looks like" /></label>
    <label class="mh-field">Agenda<textarea v-model="f.agenda" class="mh-textarea" style="min-height:70px" /></label>
    <label class="mh-field">Questions to ask<textarea v-model="f.questions" class="mh-textarea" style="min-height:70px" /></label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="emit('close')">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="busy || !f.title.trim() || !f.starts" @click="save">{{ busy ? "Saving…" : "Save" }}</button></div>
  </Drawer>
</template>
