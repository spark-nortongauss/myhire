<script setup lang="ts">
import { computed, ref } from "vue";
import NetTabs from "@web/components/NetTabs.vue";
import Ring from "@web/components/Ring.vue";
import Icon from "@web/components/Icon.vue";
import NetworkGraph from "@web/components/net/NetworkGraph.vue";
import { useNet, STAGES, CATEGORIES, stageLabel } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { avatarTint, initials, relDays } from "@web/lib/format";

const net = useNet(), ui = useUi();
net.load();
const cat = ref(""), minFit = ref(0), q = ref(""), selected = ref<string | null>(null);
const live = computed(() => net.live);
const dim = computed(() => {
  const t = q.value.trim().toLowerCase();
  if (!cat.value && !minFit.value && !t) return new Set<string>();
  return new Set(live.value.filter((c) => (cat.value && !c.categories.includes(cat.value)) || (net.fitOf(c) ?? 0) < minFit.value || (t && !`${c.display_name} ${c.organization_name ?? ""}`.toLowerCase().includes(t))).map((c) => c.id));
});
const sel = computed(() => net.contactById(selected.value));
const counts = computed(() => STAGES.map((s, i) => ({ ...s, i, n: live.value.filter((c) => c.stage === s.key).length })));
</script>
<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Network map</h1></div><span class="mh-small mh-hide-sm">Closer to the centre = warmer relationship · scroll to zoom, drag to pan</span></header>
  <div class="mh-content">
    <NetTabs />
    <div class="mh-row" style="gap:8px;flex-wrap:wrap">
      <label class="mh-search" style="flex:1 1 220px;max-width:320px"><Icon name="search" :size="14" /><input class="mh-input" style="min-height:36px;padding-right:12px" v-model="q" placeholder="Highlight a person or company" aria-label="Highlight" /></label>
      <select v-model="cat" class="mh-select" style="width:auto;min-height:36px" aria-label="Category"><option value="">All categories</option><option v-for="c in CATEGORIES" :key="c">{{ c }}</option></select>
      <select v-model.number="minFit" class="mh-select" style="width:auto;min-height:36px" aria-label="Minimum fit"><option :value="0">Any fit</option><option :value="70">Fit ≥ 70</option><option :value="85">Fit ≥ 85</option></select>
      <div class="mh-row" style="gap:10px;margin-left:auto;flex-wrap:wrap"><span v-for="s in counts" :key="s.key" class="mh-row mh-small" style="gap:5px"><span :style="{ width: '9px', height: '9px', borderRadius: '50%', background: `var(--o${s.i + 1})` }" />{{ s.short }} {{ s.n }}</span></div>
    </div>
    <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:stretch">
      <section class="mh-card mh-card--flush" style="flex:999 1 560px;min-width:0;position:relative;height:clamp(460px,68vh,980px);overflow:hidden;background:radial-gradient(60% 60% at 50% 50%, rgba(110,75,242,.10), transparent 70%), var(--s1)">
        <div v-if="!net.loaded" class="mh-shimmer" style="position:absolute;inset:0" />
        <div v-else-if="!live.length" class="mh-empty" style="position:absolute;inset:0;justify-content:center"><Icon name="network" :size="24" /><b>Your map appears as you add contacts</b><RouterLink to="/networking/contacts?add=1" class="mh-btn mh-btn--primary mh-btn--sm">Add contact</RouterLink></div>
        <NetworkGraph v-else :contacts="live" :orgs="net.orgs" :intros="net.intros" :fit-of="net.fitOf" :dim="dim" :theme="ui.theme" :selected="selected" @select="(id) => (selected = id)" />
        <div class="mh-row mh-small" style="position:absolute;left:14px;bottom:12px;gap:14px;pointer-events:none;flex-wrap:wrap"><span class="mh-row" style="gap:6px"><span style="width:18px;height:2px;background:var(--ai)" />warm path</span><span class="mh-row" style="gap:6px"><span style="width:18px;height:2px;background:var(--o4)" />introduction</span><span>dot size = strategic fit</span></div>
      </section>
      <aside class="mh-card" style="flex:1 1 300px;min-width:0;display:flex;flex-direction:column;gap:14px">
        <template v-if="sel">
          <div class="mh-row" style="gap:12px"><span class="mh-avatar mh-avatar--lg" :class="avatarTint(sel.display_name)">{{ initials(sel.display_name) }}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column"><b style="font-weight:600">{{ sel.display_name }}</b><span class="mh-small mh-truncate">{{ sel.title }}</span><span class="mh-small mh-truncate">{{ sel.organization_name }}</span></span><Ring :value="net.fitOf(sel) ?? 0" :label="net.fitOf(sel) ?? '—'" size="sm" /></div>
          <div class="mh-row" style="gap:6px;flex-wrap:wrap"><span class="mh-badge is-violet no-dot">{{ stageLabel(sel.stage) }}</span><span class="mh-badge no-dot">Last touch {{ relDays(sel.last_interaction_at).toLowerCase() }}</span></div>
          <p v-if="sel.connection_reason" class="mh-small" style="margin:0">{{ sel.connection_reason }}</p>
          <div v-if="net.openTasks.find((t) => t.contact_id === sel!.id)" class="mh-well" style="font-size:13px"><span class="mh-eyebrow" style="display:block;margin-bottom:4px">Next step</span>{{ net.openTasks.find((t) => t.contact_id === sel!.id)!.title }}</div>
          <div class="mh-row" style="gap:8px;flex-wrap:wrap"><RouterLink :to="`/networking/contacts/${sel.id}`" class="mh-btn mh-btn--sm">Open profile</RouterLink><RouterLink v-if="!sel.do_not_contact" :to="`/networking/studio?contact=${sel.id}`" class="mh-btn mh-btn--ai mh-btn--sm"><Icon name="sparkle" :size="12" />Draft</RouterLink><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="selected = null">Clear</button></div>
        </template>
        <template v-else>
          <h2 class="mh-h2">Reading the map</h2>
          <p class="mh-small" style="margin:0">Each ring is a pipeline stage — the inner ring is your active relationships. Organizations sit on the edge; their people fan inward as relationships warm up.</p>
          <div style="display:flex;flex-direction:column;gap:8px"><span class="mh-eyebrow">Largest clusters</span><span v-for="o in net.orgs.map((o) => ({ o, n: live.filter((c) => c.organization_id === o.id).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 6)" :key="o.o.id" class="mh-row" style="justify-content:space-between;font-size:13px"><RouterLink :to="`/networking/organizations/${o.o.id}`" class="mh-link">{{ o.o.name }}</RouterLink><span class="mh-mono">{{ o.n }}</span></span></div>
          <span class="mh-small">Click a dot to see the person here.</span>
        </template>
      </aside>
    </div>
  </div>
</template>
