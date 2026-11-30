<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import NetTabs from "@web/components/NetTabs.vue";
import Icon from "@web/components/Icon.vue";
import { useNet, HEC_LABELS, STAGES } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { avatarTint, initials, relDays, safeUrl } from "@web/lib/format";

const net = useNet(), ui = useUi(), route = useRoute(), router = useRouter();
net.load();
const PURPOSES = [["invitation", "LinkedIn invitation"], ["first_message", "First message"], ["follow_up", "Follow-up"], ["reply", "Reply"], ["thank_you", "Thank-you"], ["intro_request", "Ask for an introduction"], ["check_in", "Check-in"]] as const;
const contactId = ref(String(route.query.contact ?? "")), purpose = ref(String(route.query.purpose ?? "")), tone = ref("warm"), lang = ref("en"), note = ref("");
const q = ref("");
const c = computed(() => net.contactById(contactId.value));
watch(c, (v) => {
  if (!v) return;
  lang.value = ["en", "fr", "pt"].includes(v.preferred_language ?? "") ? v.preferred_language! : "en";
  if (!purpose.value) { const i = STAGES.findIndex((s) => s.key === v.stage); purpose.value = i === 0 ? "invitation" : i === 2 ? "first_message" : i >= 5 ? "check_in" : "follow_up"; }
}, { immediate: true });
watch([contactId, purpose], () => router.replace({ query: { ...(contactId.value ? { contact: contactId.value } : {}), ...(purpose.value ? { purpose: purpose.value } : {}) } }));
if (route.query.target) note.value = `Introduction to ${route.query.target}`;
const meeting = computed(() => net.meetings.find((m) => m.id === route.query.meeting));
if (meeting.value?.summary) note.value = `We met for “${meeting.value.title}”. ${meeting.value.summary.slice(0, 600)}`;
const options = computed(() => { const t = q.value.toLowerCase(); return net.live.filter((x) => !x.do_not_contact && (!t || `${x.display_name} ${x.organization_name ?? ""}`.toLowerCase().includes(t))).slice(0, 30); });

const contextChips = computed(() => {
  const v = c.value; if (!v) return [] as string[];
  const out: string[] = [];
  if (v.hec_affiliation) out.push(`Both connected to HEC Paris (${HEC_LABELS[v.hec_affiliation]})`);
  if (v.shared_context) out.push(v.shared_context.slice(0, 190));
  if (v.relationship_objective) out.push(`My objective: ${v.relationship_objective}`.slice(0, 190));
  if (v.connection_reason) out.push(`Why I reached out: ${v.connection_reason}`.slice(0, 190));
  const g = net.settings?.career_goals as { transition?: string } | undefined; if (g?.transition) out.push(`My context: ${g.transition}`.slice(0, 190));
  return out;
});
const picked = ref<Set<string>>(new Set());
watch(contextChips, (cs) => { picked.value = new Set(cs.slice(0, 2)); }, { immediate: true });
const custom = ref("");
const drafts = ref<string[]>([]), limit = ref(300), aiOn = ref(true), busy = ref(false), chosen = ref(0);
async function generate() {
  if (!c.value || !purpose.value) return; busy.value = true;
  try {
    const ctx = [...picked.value, ...(custom.value.trim() ? [custom.value.trim().slice(0, 200)] : [])].slice(0, 8);
    const r = await net.draft(c.value.id, purpose.value, tone.value, lang.value, ctx, note.value.trim() || undefined);
    drafts.value = r.drafts; limit.value = r.limit; aiOn.value = r.ai; chosen.value = 0;
    if (!r.ai) ui.toast("AI is unavailable — a simple template was used.", "error");
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not draft", "error"); } finally { busy.value = false; }
}
async function copy(i: number) { try { await navigator.clipboard.writeText(drafts.value[i]); ui.toast("Copied — paste it into LinkedIn or your email."); } catch { ui.toast("Copy blocked by the browser.", "error"); } }
const SENT: Record<string, string> = { invitation: "invitation_sent", email: "email_sent", linkedin: "linkedin_message_sent" };
const channel = ref<"linkedin" | "email">("linkedin");
watch(purpose, (p) => { if (p === "thank_you" || p === "intro_request") channel.value = c.value?.preferred_channel === "linkedin" ? "linkedin" : "email"; });
async function saveDraft(i: number) { if (!c.value) return; await net.logActivity({ contact_id: c.value.id, type: purpose.value === "invitation" ? "invitation_sent" : SENT[channel.value], direction: "outbound", is_draft: true, content: drafts.value[i], channel: channel.value }, false).then(() => ui.toast("Saved as draft on the contact.")).catch((e) => ui.toast(e.message, "error")); }
async function markSent(i: number) {
  if (!c.value) return;
  const type = purpose.value === "invitation" ? "invitation_sent" : SENT[channel.value];
  try {
    await net.logActivity({ contact_id: c.value.id, type, direction: "outbound", content: drafts.value[i], channel: purpose.value === "invitation" ? "linkedin" : channel.value }, purpose.value !== "invitation" || c.value.stage !== "qualified");
    if (purpose.value === "invitation" && c.value.stage === "qualified") await net.moveStage(c.value.id, "invited");
    const open = net.openTasks.find((t) => t.contact_id === c.value!.id && t.status !== "snoozed" && Date.parse(t.due_at) <= Date.now() + 86_400_000);
    if (open) await net.setTask(open.id, { status: "completed", completed_at: new Date().toISOString(), outcome: "Message sent" });
    ui.toast("Logged as sent — next follow-up planned.");
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not log", "error"); }
}
const recent = computed(() => (c.value ? net.activities.filter((a) => a.contact_id === c.value!.id && !a.is_draft).slice(0, 4) : []));
</script>

<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Message Studio</h1></div><span class="mh-small mh-hide-sm">Drafts only — you review, copy and send them yourself.</span></header>
  <div class="mh-content">
    <NetTabs />
    <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
      <aside class="mh-card" style="flex:1 1 300px;min-width:0;display:flex;flex-direction:column;gap:14px">
        <template v-if="!c">
          <h2 class="mh-h2">Who are you writing to?</h2>
          <label class="mh-search"><Icon name="search" :size="14" /><input class="mh-input" style="min-height:36px;padding-right:12px" v-model="q" placeholder="Search your network" aria-label="Search contacts" /></label>
          <div style="display:flex;flex-direction:column;gap:2px;max-height:460px;overflow:auto"><button v-for="x in options" :key="x.id" class="mh-nav-item" style="height:auto;padding:8px" @click="contactId = x.id"><span class="mh-avatar mh-avatar--sm" :class="avatarTint(x.display_name)">{{ initials(x.display_name) }}</span><span class="mh-nav-label" style="display:flex;flex-direction:column;align-items:flex-start"><span>{{ x.display_name }}</span><span class="mh-small">{{ x.organization_name }}</span></span></button></div>
        </template>
        <template v-else>
          <div class="mh-row" style="gap:12px"><span class="mh-avatar mh-avatar--lg" :class="avatarTint(c.display_name)">{{ initials(c.display_name) }}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column"><RouterLink :to="`/networking/contacts/${c.id}`" style="font-weight:600;color:inherit">{{ c.display_name }}</RouterLink><span class="mh-small mh-truncate">{{ c.title }} · {{ c.organization_name }}</span></span><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="contactId = ''; drafts = []">Change</button></div>
          <label class="mh-field">Purpose<select v-model="purpose" class="mh-select"><option v-for="p in PURPOSES" :key="p[0]" :value="p[0]">{{ p[1] }}</option></select></label>
          <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">
            <label class="mh-field">Tone<select v-model="tone" class="mh-select"><option value="warm">Warm</option><option value="formal">Formal</option><option value="brief">Brief</option></select></label>
            <label class="mh-field">Language<select v-model="lang" class="mh-select"><option value="en">English</option><option value="fr">Français</option><option value="pt">Português</option></select></label>
          </div>
          <label v-if="purpose !== 'invitation'" class="mh-field">Channel<select v-model="channel" class="mh-select"><option value="linkedin">LinkedIn message</option><option value="email">Email</option></select></label>
          <div style="display:flex;flex-direction:column;gap:8px"><span class="mh-label">Context to use</span><label v-for="x in contextChips" :key="x" class="mh-row" style="gap:8px;align-items:flex-start;font-size:13px"><input type="checkbox" class="mh-check" style="margin-top:2px" :checked="picked.has(x)" @change="picked = picked.has(x) ? new Set([...picked].filter((y) => y !== x)) : new Set([...picked, x])" />{{ x }}</label><input v-model="custom" class="mh-input" placeholder="Add a detail (e.g. their recent post on EU AI rules)" maxlength="200" /></div>
          <label class="mh-field">Note for the AI<textarea v-model="note" class="mh-textarea" style="min-height:70px" maxlength="1000" placeholder="Anything specific to mention or avoid" /></label>
          <button class="mh-btn mh-btn--ai" :disabled="busy || !purpose" @click="generate"><Icon name="sparkle" :size="14" />{{ busy ? "Drafting…" : drafts.length ? "Regenerate" : "Draft 3 versions" }}</button>
          <div v-if="recent.length" style="display:flex;flex-direction:column;gap:6px;border-top:1px solid var(--line);padding-top:12px"><span class="mh-eyebrow">Recent with {{ c.first_name || c.display_name.split(" ")[0] }}</span><span v-for="a in recent" :key="a.id" class="mh-small">{{ a.type.replace(/_/g, " ") }} · {{ relDays(a.occurred_at) }}</span></div>
        </template>
      </aside>

      <section style="flex:999 1 520px;min-width:0;display:flex;flex-direction:column;gap:14px">
        <div v-if="busy" style="display:flex;flex-direction:column;gap:14px"><div v-for="n in 3" :key="n" class="mh-card" style="display:flex;flex-direction:column;gap:8px"><div class="mh-shimmer" style="height:12px;width:92%" /><div class="mh-shimmer" style="height:12px;width:84%" /><div class="mh-shimmer" style="height:12px;width:58%" /></div></div>
        <template v-else-if="drafts.length">
          <article v-for="(d, i) in drafts" :key="i" class="mh-card mh-reveal" :style="{ '--d': i, display: 'flex', flexDirection: 'column', gap: '12px', outline: chosen === i ? '1px solid var(--ai)' : 'none' }" @click="chosen = i">
            <div class="mh-row" style="justify-content:space-between"><span class="mh-ai-tag">{{ aiOn ? `Version ${i + 1}` : "Template" }}</span><span class="mh-mono mh-small" :style="{ color: drafts[i].length > limit ? 'var(--bad)' : undefined }">{{ drafts[i].length }} / {{ limit }}</span></div>
            <textarea v-model="drafts[i]" class="mh-textarea" :style="{ minHeight: purpose === 'invitation' ? '96px' : '170px', fontSize: '14px', lineHeight: '1.6' }" :aria-label="`Draft ${i + 1}`" />
            <div class="mh-row" style="gap:8px;flex-wrap:wrap">
              <button class="mh-btn mh-btn--primary mh-btn--sm" @click.stop="copy(i)"><Icon name="copy" :size="13" />Copy</button>
              <a v-if="safeUrl(c?.linkedin_url) && (purpose === 'invitation' || channel === 'linkedin')" :href="safeUrl(c!.linkedin_url)!" target="_blank" rel="noopener noreferrer" class="mh-btn mh-btn--ghost mh-btn--sm">Open LinkedIn <Icon name="external" :size="12" /></a>
              <a v-else-if="c?.email && channel === 'email'" :href="`mailto:${c.email}?body=${encodeURIComponent(drafts[i])}`" class="mh-btn mh-btn--ghost mh-btn--sm">Open in mail</a>
              <span style="flex:1" />
              <button class="mh-btn mh-btn--ghost mh-btn--sm" @click.stop="saveDraft(i)">Save draft</button>
              <button class="mh-btn mh-btn--sm" @click.stop="markSent(i)"><Icon name="check" :size="13" />I sent this</button>
            </div>
          </article>
        </template>
        <div v-else class="mh-empty" style="padding:56px 24px"><Icon name="message" :size="24" /><b>{{ c ? "Choose the context, then draft" : "Pick a contact to start" }}</b><span class="mh-small" style="max-width:420px">Three distinct versions, grounded in your real history with this person. Invitations stay under LinkedIn's 300-character limit.</span></div>
      </section>
    </div>
  </div>
</template>
