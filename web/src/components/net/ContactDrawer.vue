<script setup lang="ts">
import { computed, ref } from "vue";
import Drawer from "@web/components/Drawer.vue";
import Ring from "@web/components/Ring.vue";
import { useNet, STAGES, CATEGORIES, HEC_LABELS, type Contact, type Stage } from "@web/stores/net";
import { useUi } from "@web/stores/ui";

const props = defineProps<{ contact?: Contact | null; presetOrg?: string | null }>();
const emit = defineEmits<{ close: []; saved: [c: Contact] }>();
const net = useNet(), ui = useUi();
const c = props.contact;
const bg = (c?.background ?? {}) as { international_transition?: boolean | null; countries_worked?: string[]; initial_education_country?: string; hec_none?: boolean };
const f = ref({
  first_name: c?.first_name ?? "", last_name: c?.last_name ?? "", title: c?.title ?? "", organization_id: c?.organization_id ?? props.presetOrg ?? "", organization_name: c?.organization_name ?? "",
  functional_area: c?.functional_area ?? "", seniority: c?.seniority ?? "", industry: c?.industry ?? "", country: c?.country ?? "", city: c?.city ?? "",
  linkedin_url: c?.linkedin_url ?? "", email: c?.email ?? "", phone: c?.phone ?? "", preferred_language: c?.preferred_language ?? "en", preferred_channel: c?.preferred_channel ?? "linkedin",
  hec_affiliation: c?.hec_affiliation ?? "", hec_cohort: c?.hec_cohort ?? "", hec_none: bg.hec_none ?? false,
  intl: bg.international_transition == null ? "" : bg.international_transition ? "yes" : "no", countries_worked: (bg.countries_worked ?? []).join(", "), initial_education_country: bg.initial_education_country ?? "",
  categories: [...(c?.categories ?? [])], source: c?.source ?? "", connection_reason: c?.connection_reason ?? "", shared_context: c?.shared_context ?? "", relationship_objective: c?.relationship_objective ?? "",
  priority: c?.priority ?? 2, stage: (c?.stage ?? "qualified") as Stage, notes: c?.notes ?? "", tags: (c?.tags ?? []).join(", "), do_not_contact: c?.do_not_contact ?? false,
});
const SOURCES = ["LinkedIn search", "HEC alumni network", "EMBA cohort", "Event", "Introduction", "Headhunter", "Former colleague", "Inbound", "Other"];
const SENIORITY = ["C-level", "VP", "Director", "Head of", "Senior Manager", "Manager", "Individual contributor", "Board member"];
const FUNCTIONS = ["Operations", "Engineering", "Infrastructure", "General Management", "Service Delivery", "Transformation", "Technology", "Strategy", "Finance", "Executive Search", "HR / Talent", "Sales", "Business Development", "Marketing"];
const split = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);
const payload = computed(() => {
  const v = f.value, org = net.orgById(v.organization_id || null);
  return {
    first_name: v.first_name.trim(), last_name: v.last_name.trim(), display_name: `${v.first_name} ${v.last_name}`.trim(), title: v.title.trim() || null,
    organization_id: v.organization_id || null, organization_name: org?.name ?? (v.organization_name.trim() || null),
    functional_area: v.functional_area || null, seniority: v.seniority || null, industry: v.industry.trim() || org?.industry || null, country: v.country.trim() || null, city: v.city.trim() || null,
    linkedin_url: v.linkedin_url.trim() || null, email: v.email.trim() || null, phone: v.phone.trim() || null, preferred_language: v.preferred_language, preferred_channel: v.preferred_channel,
    hec_affiliation: v.hec_affiliation || null, hec_cohort: v.hec_cohort.trim() || null,
    background: { ...(c?.background ?? {}), international_transition: v.intl === "" ? null : v.intl === "yes", countries_worked: split(v.countries_worked), initial_education_country: v.initial_education_country.trim() || null, hec_none: !v.hec_affiliation && v.hec_none },
    categories: v.categories, source: v.source || null, connection_reason: v.connection_reason.trim() || null, shared_context: v.shared_context.trim() || null, relationship_objective: v.relationship_objective.trim() || null,
    priority: v.priority, notes: v.notes, tags: split(v.tags), do_not_contact: v.do_not_contact, ...(c ? {} : { stage: v.stage }),
  };
});
const preview = computed(() => net.scored(payload.value as never));
const dupes = computed(() => {
  if (c) return [];
  const p = payload.value, name = p.display_name.toLowerCase();
  return net.contacts.filter((x) => (name.length > 3 && x.display_name.toLowerCase() === name) || (p.linkedin_url && x.linkedin_url && x.linkedin_url.replace(/\/$/, "") === p.linkedin_url.replace(/\/$/, "")) || (p.email && x.email?.toLowerCase() === p.email.toLowerCase()));
});
const busy = ref(false);
const valid = computed(() => payload.value.display_name.length > 0 && (!payload.value.linkedin_url || /^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(payload.value.linkedin_url)));
async function save() {
  if (!valid.value) return; busy.value = true;
  try { const saved = await net.saveContact(payload.value as never, c?.id); ui.toast(c ? "Contact updated." : "Contact added — follow-ups planned."); emit("saved", saved); emit("close"); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save the contact", "error"); } finally { busy.value = false; }
}
const toggleCat = (k: string) => { f.value.categories = f.value.categories.includes(k) ? f.value.categories.filter((x) => x !== k) : [...f.value.categories, k]; };
</script>

<template>
  <Drawer :title="contact ? `Edit ${contact.display_name}` : 'Add contact'" wide @close="emit('close')">
    <div v-if="dupes.length" class="mh-well" style="border-color:rgba(255,186,73,.4)"><b style="font-weight:600">Possible duplicate</b><span class="mh-small" style="display:block">Already in your network: <RouterLink v-for="d in dupes" :key="d.id" :to="`/networking/contacts/${d.id}`" class="mh-link" @click="emit('close')">{{ d.display_name }} </RouterLink></span></div>
    <div class="mh-ai" style="display:flex;gap:14px;align-items:center">
      <Ring :value="preview.knownShare ? preview.score : 0" :label="preview.knownShare ? preview.score : '—'" />
      <div style="display:flex;flex-direction:column;gap:3px"><span class="mh-ai-tag">Strategic Fit preview</span><b style="font-weight:600">{{ preview.knownShare ? preview.label : "Not enough data yet" }} · {{ preview.confidence }} confidence</b><span class="mh-small">{{ preview.missing.length ? `Unknown: ${preview.missing.join(", ")}` : "All criteria known" }}</span></div>
    </div>
    <h3 class="mh-h3">Identity</h3>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
      <label class="mh-field">First name<input v-model="f.first_name" class="mh-input" autocomplete="off" /></label>
      <label class="mh-field">Last name<input v-model="f.last_name" class="mh-input" autocomplete="off" /></label>
      <label class="mh-field" style="grid-column:span 2">Current title<input v-model="f.title" class="mh-input" placeholder="e.g. Chief Operating Officer" /></label>
      <label class="mh-field">Organization<select v-model="f.organization_id" class="mh-select"><option value="">Not in my list</option><option v-for="o in net.orgs" :key="o.id" :value="o.id">{{ o.name }}</option></select></label>
      <label v-if="!f.organization_id" class="mh-field">Company name<input v-model="f.organization_name" class="mh-input" /></label>
      <label class="mh-field">Functional area<select v-model="f.functional_area" class="mh-select"><option value="">Unknown</option><option v-for="x in FUNCTIONS" :key="x">{{ x }}</option></select></label>
      <label class="mh-field">Seniority<select v-model="f.seniority" class="mh-select"><option value="">Unknown</option><option v-for="x in SENIORITY" :key="x">{{ x }}</option></select></label>
      <label class="mh-field">Industry<input v-model="f.industry" class="mh-input" placeholder="e.g. Data centers" /></label>
      <label class="mh-field">Country<input v-model="f.country" class="mh-input" placeholder="France" /></label>
      <label class="mh-field">City<input v-model="f.city" class="mh-input" placeholder="Paris" /></label>
    </div>
    <h3 class="mh-h3">Channels</h3>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
      <label class="mh-field" style="grid-column:span 2">LinkedIn URL<input v-model="f.linkedin_url" class="mh-input" placeholder="https://www.linkedin.com/in/…" inputmode="url" /></label>
      <label class="mh-field">Email<input v-model="f.email" type="email" class="mh-input" /></label>
      <label class="mh-field">Phone<input v-model="f.phone" class="mh-input" /></label>
      <label class="mh-field">Language<select v-model="f.preferred_language" class="mh-select"><option value="en">English</option><option value="fr">French</option><option value="pt">Portuguese</option></select></label>
      <label class="mh-field">Preferred channel<select v-model="f.preferred_channel" class="mh-select"><option value="linkedin">LinkedIn</option><option value="email">Email</option><option value="phone">Phone</option><option value="in_person">In person</option></select></label>
    </div>
    <h3 class="mh-h3">Background</h3>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
      <label class="mh-field">HEC affiliation<select v-model="f.hec_affiliation" class="mh-select"><option value="">None / unknown</option><option v-for="(l, k) in HEC_LABELS" :key="k" :value="k">{{ l }}</option></select></label>
      <label v-if="f.hec_affiliation" class="mh-field">Cohort / year<input v-model="f.hec_cohort" class="mh-input" /></label>
      <label v-else class="mh-row" style="gap:8px;font-size:13px;align-self:end;min-height:40px"><input v-model="f.hec_none" type="checkbox" class="mh-check" />Verified: no HEC affiliation</label>
      <label class="mh-field">International career move<select v-model="f.intl" class="mh-select"><option value="">Unknown</option><option value="yes">Yes — built a career in a new country</option><option value="no">No (verified)</option></select></label>
      <label class="mh-field">Countries worked in<input v-model="f.countries_worked" class="mh-input" placeholder="Brazil, France" /></label>
      <label class="mh-field">Country of first education<input v-model="f.initial_education_country" class="mh-input" /></label>
    </div>
    <h3 class="mh-h3">Relationship</h3>
    <div class="mh-row" style="gap:6px;flex-wrap:wrap"><button v-for="k in CATEGORIES" :key="k" type="button" class="mh-chip" :class="{ 'is-on': f.categories.includes(k) }" @click="toggleCat(k)">{{ k }}</button></div>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
      <label class="mh-field">Source<select v-model="f.source" class="mh-select"><option value="">Unknown</option><option v-for="s in SOURCES" :key="s">{{ s }}</option></select></label>
      <label class="mh-field">Priority<select v-model.number="f.priority" class="mh-select"><option :value="1">High</option><option :value="2">Medium</option><option :value="3">Low</option></select></label>
      <label v-if="!contact" class="mh-field">Starting stage<select v-model="f.stage" class="mh-select"><option v-for="s in STAGES" :key="s.key" :value="s.key">{{ s.label }}</option></select></label>
      <label class="mh-field">Tags<input v-model="f.tags" class="mh-input" placeholder="comma separated" /></label>
      <label class="mh-field" style="grid-column:span 2">Why connect<textarea v-model="f.connection_reason" class="mh-textarea" style="min-height:64px" placeholder="What makes this person relevant to your goals" /></label>
      <label class="mh-field" style="grid-column:span 2">Shared context<textarea v-model="f.shared_context" class="mh-textarea" style="min-height:64px" placeholder="Common school, employer, event, people…" /></label>
      <label class="mh-field" style="grid-column:span 2">Relationship objective<input v-model="f.relationship_objective" class="mh-input" placeholder="e.g. Market insight on data-center operations in France" /></label>
      <label class="mh-field" style="grid-column:span 2">Notes<textarea v-model="f.notes" class="mh-textarea" style="min-height:80px" /></label>
    </div>
    <label class="mh-row" style="gap:8px;font-size:13.5px"><input v-model="f.do_not_contact" type="checkbox" class="mh-check" />Do not contact (no follow-ups, no drafts)</label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end;position:sticky;bottom:-24px;padding:12px 0;background:var(--s1)"><button class="mh-btn mh-btn--ghost" @click="emit('close')">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="busy || !valid" @click="save">{{ busy ? "Saving…" : contact ? "Save changes" : "Add contact" }}</button></div>
  </Drawer>
</template>
