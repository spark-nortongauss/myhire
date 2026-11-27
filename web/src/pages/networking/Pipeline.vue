<script setup lang="ts">
import { computed, ref } from "vue";
import NetTabs from "@web/components/NetTabs.vue";
import Ring from "@web/components/Ring.vue";
import Modal from "@web/components/Modal.vue";
import Icon from "@web/components/Icon.vue";
import { useNet, STAGES, CATEGORIES, type Contact, type Stage } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { avatarTint, daysSince, fmtDate, initials } from "@web/lib/format";

const net = useNet(), ui = useUi();
net.load();
const q = ref(""), cat = ref(""), minFit = ref(0), prio = ref(0);
const filtered = computed(() => {
  const t = q.value.trim().toLowerCase();
  return net.live.filter((c) => (!t || `${c.display_name} ${c.organization_name ?? ""} ${c.title ?? ""}`.toLowerCase().includes(t)) && (!cat.value || c.categories.includes(cat.value)) && (net.fitOf(c) ?? 0) >= minFit.value && (!prio.value || c.priority === prio.value));
});
const lanes = computed(() => STAGES.map((s) => ({ ...s, items: filtered.value.filter((c) => c.stage === s.key).sort((a, b) => a.priority - b.priority || (net.fitOf(b) ?? 0) - (net.fitOf(a) ?? 0)) })));
const nextTask = (id: string) => net.openTasks.find((t) => t.contact_id === id);
const stale = (c: Contact) => (daysSince(c.stage_changed_at) ?? 0) > 21 && !["active"].includes(c.stage);

const dragging = ref<string | null>(null), over = ref<Stage | null>(null);
function onDrop(stage: Stage) { const id = dragging.value; dragging.value = null; over.value = null; if (id) request(id, stage); }
const pending = ref<{ id: string; stage: Stage } | null>(null), busy = ref(false);
function request(id: string, stage: Stage) {
  const c = net.contactById(id); if (!c || c.stage === stage) return;
  const back = STAGES.findIndex((s) => s.key === stage) < STAGES.findIndex((s) => s.key === c.stage);
  if (stage === "active" || back) pending.value = { id, stage }; else move(id, stage);
}
async function move(id: string, stage: Stage) {
  busy.value = true;
  try { await net.moveStage(id, stage); ui.toast(`Moved to ${STAGES.find((s) => s.key === stage)?.label}.`); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not move", "error"); }
  finally { busy.value = false; pending.value = null; }
}
const pc = computed(() => (pending.value ? net.contactById(pending.value.id) : null));
const conv = (i: number) => { if (i === 0) return null; const reached = (k: number) => net.live.filter((c) => STAGES.findIndex((s) => s.key === c.stage) >= k).length; const a = reached(i - 1); return a ? Math.round((reached(i) / a) * 100) : null; };
</script>

<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Relationship pipeline</h1></div></header>
  <div class="mh-content">
    <NetTabs />
    <div class="mh-row" style="gap:8px;flex-wrap:wrap">
      <label class="mh-search" style="flex:1 1 240px;max-width:360px"><Icon name="search" :size="14" /><input class="mh-input" style="min-height:36px;padding-right:12px" v-model="q" placeholder="Search name, company, title" aria-label="Search contacts" /></label>
      <select v-model="cat" class="mh-select" style="width:auto;min-height:36px" aria-label="Category"><option value="">All categories</option><option v-for="c in CATEGORIES" :key="c">{{ c }}</option></select>
      <select v-model.number="minFit" class="mh-select" style="width:auto;min-height:36px" aria-label="Minimum fit"><option :value="0">Any fit</option><option :value="50">Fit ≥ 50</option><option :value="70">Fit ≥ 70</option><option :value="85">Fit ≥ 85</option></select>
      <div class="mh-seg"><button :class="{ 'is-on': !prio }" @click="prio = 0">All</button><button :class="{ 'is-on': prio === 1 }" @click="prio = 1">High priority</button></div>
      <span class="mh-small" style="margin-left:auto">{{ filtered.length }} contacts · drag cards or use “Move to”</span>
    </div>
    <div v-if="!net.loaded" class="mh-shimmer" style="height:420px;border-radius:16px" />
    <div v-else class="mh-board" style="grid-template-columns:repeat(7,minmax(240px,1fr))">
      <section v-for="(l, i) in lanes" :id="l.key" :key="l.key" class="mh-lane" :class="{ 'is-over': over === l.key }" :aria-label="l.label" @dragover.prevent="over = l.key" @dragleave="over = over === l.key ? null : over" @drop.prevent="onDrop(l.key)">
        <div class="mh-lane-head"><span class="mh-row" style="gap:8px"><span :style="{ width: '8px', height: '8px', borderRadius: '50%', background: `var(--o${i + 1})` }" />{{ l.label }}</span><span class="mh-row" style="gap:6px"><span v-if="conv(i) != null" class="mh-small mh-mono" :title="`${conv(i)}% of contacts reaching the previous stage reach this one`">{{ conv(i) }}%</span><span class="mh-nav-count mh-mono">{{ l.items.length }}</span></span></div>
        <article v-for="c in l.items" :key="c.id" class="mh-kcard" :class="{ 'is-moving': dragging === c.id }" draggable="true" @dragstart="dragging = c.id" @dragend="dragging = null; over = null">
          <div class="mh-row" style="gap:10px;align-items:flex-start">
            <span class="mh-avatar mh-avatar--sm" :class="avatarTint(c.display_name)">{{ initials(c.display_name) }}</span>
            <RouterLink :to="`/networking/contacts/${c.id}`" style="flex:1;min-width:0;display:flex;flex-direction:column;color:inherit"><b class="mh-truncate" style="font-weight:600;font-size:13.5px">{{ c.display_name }}</b><span class="mh-small mh-truncate">{{ c.title }}</span><span class="mh-small mh-truncate">{{ c.organization_name }}</span></RouterLink>
            <Ring :value="net.fitOf(c) ?? 0" :label="net.fitOf(c) ?? '—'" size="sm" />
          </div>
          <div class="mh-row" style="gap:6px;flex-wrap:wrap">
            <span v-if="c.priority === 1" class="mh-badge is-hot no-dot">High</span>
            <span v-if="c.hec_affiliation?.startsWith('emba')" class="mh-badge is-violet no-dot">HEC EMBA</span>
            <span v-if="stale(c)" class="mh-badge is-warn no-dot">{{ daysSince(c.stage_changed_at) }}d in stage</span>
            <span v-if="c.do_not_contact" class="mh-badge is-bad no-dot">Do not contact</span>
          </div>
          <div v-if="nextTask(c.id)" class="mh-small" style="display:flex;gap:6px;align-items:center"><Icon name="clock" :size="12" />{{ nextTask(c.id)!.title }} · {{ fmtDate(nextTask(c.id)!.due_at) }}</div>
          <select class="mh-select" style="min-height:30px;font-size:12px" :aria-label="`Move ${c.display_name} to`" :value="c.stage" :disabled="busy" @change="request(c.id, ($event.target as HTMLSelectElement).value as Stage)"><option v-for="s in STAGES" :key="s.key" :value="s.key">{{ s.key === c.stage ? `Stage: ${s.short}` : `Move to ${s.short}` }}</option></select>
        </article>
        <p v-if="!l.items.length" class="mh-small" style="margin:8px 4px;text-align:center">Drop here</p>
      </section>
    </div>
  </div>
  <Modal v-if="pending && pc" :title="pending.stage === 'active' ? 'Mark as active relationship?' : 'Move back a stage?'" :text="pending.stage === 'active' ? `${pc.display_name} becomes an active relationship — MyHire will suggest a check-in if you go quiet for 45 days.` : `${pc.display_name} moves back to “${STAGES.find((s) => s.key === pending!.stage)?.label}”. Planned follow-ups will be recalculated.`" cta="Confirm" :busy="busy" @close="pending = null" @confirm="move(pending.id, pending.stage)" />
</template>
