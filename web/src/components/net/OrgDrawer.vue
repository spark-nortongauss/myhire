<script setup lang="ts">
import { ref } from "vue";
import Drawer from "@web/components/Drawer.vue";
import { useNet, type Org } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
const props = defineProps<{ org?: Org | null; name?: string }>();
const emit = defineEmits<{ close: []; saved: [o: Org] }>();
const net = useNet(), ui = useUi();
const o = props.org;
const f = ref({ name: o?.name ?? props.name ?? "", website: o?.website ?? "", linkedin_url: o?.linkedin_url ?? "", industry: o?.industry ?? "", headquarters: o?.headquarters ?? "", countries: (o?.countries ?? []).join(", "), company_size: o?.company_size ?? "", target_status: o?.target_status ?? "target", priority: o?.priority ?? 2, notes: o?.notes ?? "" });
const busy = ref(false);
const url = (v: string) => (v.trim() ? (/^https?:\/\//i.test(v.trim()) ? v.trim() : `https://${v.trim()}`) : null);
async function save() {
  const v = f.value; if (!v.name.trim()) return; busy.value = true;
  try {
    const saved = await net.saveOrg({ name: v.name.trim(), website: url(v.website), linkedin_url: url(v.linkedin_url), industry: v.industry.trim() || null, headquarters: v.headquarters.trim() || null, countries: v.countries.split(",").map((x) => x.trim()).filter(Boolean), company_size: v.company_size || null, target_status: v.target_status, priority: v.priority, notes: v.notes }, o?.id);
    ui.toast(o ? "Organization updated." : "Organization added."); emit("saved", saved); emit("close");
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } finally { busy.value = false; }
}
</script>
<template>
  <Drawer :title="org ? `Edit ${org.name}` : 'Add organization'" @close="emit('close')">
    <label class="mh-field">Name<input v-model="f.name" class="mh-input" /></label>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
      <label class="mh-field">Status<select v-model="f.target_status" class="mh-select"><option value="target">Target company</option><option value="watching">Watching</option><option value="search_firm">Executive search firm</option><option value="not_target">Not a target</option></select></label>
      <label class="mh-field">Priority<select v-model.number="f.priority" class="mh-select"><option :value="1">High</option><option :value="2">Medium</option><option :value="3">Low</option></select></label>
      <label class="mh-field">Industry<input v-model="f.industry" class="mh-input" /></label>
      <label class="mh-field">Size<select v-model="f.company_size" class="mh-select"><option value="">Unknown</option><option>1–50</option><option>51–200</option><option>201–1,000</option><option>1,001–5,000</option><option>5,001–10,000</option><option>10,000+</option></select></label>
      <label class="mh-field">Headquarters<input v-model="f.headquarters" class="mh-input" /></label>
      <label class="mh-field">Countries of operation<input v-model="f.countries" class="mh-input" placeholder="France, Germany" /></label>
      <label class="mh-field">Website<input v-model="f.website" class="mh-input" inputmode="url" /></label>
      <label class="mh-field">LinkedIn page<input v-model="f.linkedin_url" class="mh-input" inputmode="url" /></label>
    </div>
    <label class="mh-field">Notes<textarea v-model="f.notes" class="mh-textarea" placeholder="Why this company, open questions, recent news" /></label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="emit('close')">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="busy || !f.name.trim()" @click="save">{{ busy ? "Saving…" : "Save" }}</button></div>
  </Drawer>
</template>
