<script setup lang="ts">
import { computed, ref } from "vue";
import Drawer from "@web/components/Drawer.vue";
import { useNet, ACTIVITY_TYPES, STAGES, type Stage } from "@web/stores/net";
import { useUi } from "@web/stores/ui";

const props = defineProps<{ contactId?: string | null; type?: string }>();
const emit = defineEmits<{ close: [] }>();
const net = useNet(), ui = useUi();
const QUICK = ["invitation_sent", "connection_accepted", "linkedin_message_sent", "linkedin_message_received", "email_sent", "email_received", "phone_call", "video_call", "coffee_meeting", "event_interaction", "note"];
const INBOUND = ["connection_accepted", "linkedin_message_received", "email_received", "introduction_received", "referral_received"];
const ADVANCE: Record<string, Stage> = { invitation_sent: "invited", connection_accepted: "connected", linkedin_message_received: "conversation", email_received: "conversation", phone_call: "conversation", video_call: "met", coffee_meeting: "met", in_person_meeting: "met" };
const now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
const f = ref({ contact_id: props.contactId ?? "", type: props.type ?? "linkedin_message_sent", subject: "", content: "", outcome: "", occurred_at: now.toISOString().slice(0, 16), next_action: "", advance: true });
const q = ref("");
const options = computed(() => { const t = q.value.toLowerCase(); return net.live.filter((c) => !t || `${c.display_name} ${c.organization_name ?? ""}`.toLowerCase().includes(t)).slice(0, 40); });
const target = computed(() => net.contactById(f.value.contact_id));
const nextStage = computed(() => { const s = ADVANCE[f.value.type]; const c = target.value; if (!s || !c) return null; return STAGES.findIndex((x) => x.key === s) > STAGES.findIndex((x) => x.key === c.stage) ? s : null; });
const busy = ref(false);
async function save() {
  if (!f.value.contact_id) return; busy.value = true;
  try {
    const c = target.value!;
    await net.logActivity({ contact_id: c.id, organization_id: c.organization_id, type: f.value.type, direction: INBOUND.includes(f.value.type) ? "inbound" : f.value.type === "note" ? "internal" : "outbound", channel: /linkedin|invitation|connection/.test(f.value.type) ? "linkedin" : /email/.test(f.value.type) ? "email" : null, subject: f.value.subject || null, content: f.value.content, outcome: f.value.outcome || null, occurred_at: new Date(f.value.occurred_at).toISOString(), next_action: f.value.next_action || null }, !(nextStage.value && f.value.advance));
    if (nextStage.value && f.value.advance) await net.moveStage(c.id, nextStage.value);
    ui.toast("Logged — follow-ups updated."); emit("close");
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not log", "error"); } finally { busy.value = false; }
}
</script>
<template>
  <Drawer title="Log interaction" @close="emit('close')">
    <template v-if="!contactId">
      <label class="mh-field">Contact<input v-model="q" class="mh-input" placeholder="Search your network" /></label>
      <div style="display:flex;flex-direction:column;gap:4px;max-height:200px;overflow:auto">
        <button v-for="c in options" :key="c.id" class="mh-nav-item" :class="{ 'is-active': f.contact_id === c.id }" @click="f.contact_id = c.id"><span class="mh-nav-label">{{ c.display_name }}<span class="mh-small"> · {{ c.organization_name }}</span></span></button>
      </div>
    </template>
    <p v-else class="mh-small" style="margin:0">With <b style="color:var(--tx-1)">{{ target?.display_name }}</b></p>
    <div class="mh-row" style="gap:6px;flex-wrap:wrap"><button v-for="t in QUICK" :key="t" type="button" class="mh-chip" :class="{ 'is-on': f.type === t }" @click="f.type = t">{{ ACTIVITY_TYPES[t] }}</button></div>
    <label class="mh-field">Other type<select v-model="f.type" class="mh-select"><option v-for="(l, k) in ACTIVITY_TYPES" :key="k" :value="k">{{ l }}</option></select></label>
    <label class="mh-field">When<input v-model="f.occurred_at" type="datetime-local" class="mh-input" /></label>
    <label class="mh-field">Subject<input v-model="f.subject" class="mh-input" /></label>
    <label class="mh-field">What happened<textarea v-model="f.content" class="mh-textarea" placeholder="Key points, tone, what they said" /></label>
    <label class="mh-field">Outcome<input v-model="f.outcome" class="mh-input" placeholder="e.g. Agreed to a call next week" /></label>
    <label class="mh-field">Next action<input v-model="f.next_action" class="mh-input" /></label>
    <label v-if="nextStage" class="mh-row mh-well" style="gap:8px;font-size:13.5px"><input v-model="f.advance" type="checkbox" class="mh-check" />Move to “{{ STAGES.find((s) => s.key === nextStage)?.label }}”</label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="emit('close')">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="busy || !f.contact_id" @click="save">{{ busy ? "Saving…" : "Log" }}</button></div>
  </Drawer>
</template>
