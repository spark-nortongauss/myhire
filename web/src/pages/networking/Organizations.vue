<script setup lang="ts">
import { computed, ref } from "vue";
import { useRouter } from "vue-router";
import NetTabs from "@web/components/NetTabs.vue";
import Icon from "@web/components/Icon.vue";
import OrgDrawer from "@web/components/net/OrgDrawer.vue";
import { useNet, STAGES, type Org } from "@web/stores/net";
import { useJobs } from "@web/stores/jobs";
import { companyMark } from "@web/lib/format";

const net = useNet(), jobs = useJobs(), router = useRouter();
net.load(); jobs.load();
const adding = ref(false), q = ref(""), status = ref(""), sortBy = ref<"coverage" | "name" | "priority">("priority");
const STATUS: Record<string, string> = { target: "Target", watching: "Watching", search_firm: "Search firm", not_target: "Not a target" };
const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const stats = (o: Org) => {
  const people = net.live.filter((c) => c.organization_id === o.id || (!c.organization_id && same(c.organization_name, o.name)));
  const warm = people.filter((c) => STAGES.findIndex((s) => s.key === c.stage) >= 3).length;
  const senior = people.filter((c) => /c-level|vp|director|head|board/i.test(c.seniority ?? "")).length;
  const roles = jobs.jobs.filter((j) => !j.archived && same(j.company_name, o.name)).length;
  const coverage = Math.min(100, people.length * 12 + warm * 18 + senior * 10);
  return { people: people.length, warm, senior, roles, coverage };
};
const rows = computed(() => {
  const t = q.value.trim().toLowerCase();
  const list = net.orgs.filter((o) => (!t || `${o.name} ${o.industry ?? ""}`.toLowerCase().includes(t)) && (!status.value || o.target_status === status.value)).map((o) => ({ o, s: stats(o) }));
  return list.sort((a, b) => (sortBy.value === "name" ? a.o.name.localeCompare(b.o.name) : sortBy.value === "coverage" ? b.s.coverage - a.s.coverage : a.o.priority - b.o.priority || b.s.coverage - a.s.coverage));
});
const unlinked = computed(() => { const names = new Set(net.orgs.map((o) => o.name.toLowerCase())); const m = new Map<string, number>(); net.live.forEach((c) => { const n = c.organization_name?.trim(); if (n && !c.organization_id && !names.has(n.toLowerCase())) m.set(n, (m.get(n) ?? 0) + 1); }); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8); });
const preset = ref("");
async function linkPeople(orgId: string, name: string) { for (const c of net.live.filter((x) => !x.organization_id && same(x.organization_name, name))) await net.patchContact(c.id, { organization_id: orgId }); }
</script>
<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Organizations</h1></div><button class="mh-btn mh-btn--primary mh-btn--sm" @click="preset = ''; adding = true"><Icon name="plus" :size="14" />Add organization</button></header>
  <div class="mh-content">
    <NetTabs />
    <div v-if="unlinked.length" class="mh-well" style="display:flex;flex-direction:column;gap:8px"><span class="mh-small">Companies in your contacts that aren't tracked yet — add them to see coverage:</span><div class="mh-row" style="gap:6px;flex-wrap:wrap"><button v-for="[n, k] in unlinked" :key="n" class="mh-chip" @click="preset = n; adding = true">+ {{ n }} · {{ k }}</button></div></div>
    <div class="mh-row" style="gap:8px;flex-wrap:wrap">
      <label class="mh-search" style="flex:1 1 240px;max-width:360px"><Icon name="search" :size="14" /><input class="mh-input" style="min-height:36px;padding-right:12px" v-model="q" placeholder="Search organizations" aria-label="Search organizations" /></label>
      <div class="mh-seg"><button :class="{ 'is-on': !status }" @click="status = ''">All</button><button v-for="(l, k) in STATUS" :key="k" :class="{ 'is-on': status === k }" @click="status = String(k)">{{ l }}</button></div>
      <select v-model="sortBy" class="mh-select" style="width:auto;min-height:36px;margin-left:auto" aria-label="Sort"><option value="priority">Sort: Priority</option><option value="coverage">Sort: Coverage</option><option value="name">Sort: Name</option></select>
    </div>
    <div v-if="!net.loaded" class="mh-shimmer" style="height:300px;border-radius:16px" />
    <div v-else-if="!rows.length" class="mh-empty"><Icon name="building" :size="22" /><b>No organizations yet</b><span class="mh-small">Track target companies and search firms to see who you know inside each one.</span></div>
    <div v-else style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr));gap:16px">
      <RouterLink v-for="({ o, s }, i) in rows" :key="o.id" :to="`/networking/organizations/${o.id}`" class="mh-card mh-card--lift mh-reveal" :style="{ '--d': Math.min(i, 9), display: 'flex', flexDirection: 'column', gap: '12px', color: 'inherit' }">
        <div class="mh-row" style="gap:12px"><span class="mh-logo">{{ companyMark(o.name) }}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column"><b class="mh-truncate" style="font-weight:600">{{ o.name }}</b><span class="mh-small mh-truncate">{{ [o.industry, o.headquarters].filter(Boolean).join(" · ") || "Details to add" }}</span></span><span class="mh-badge no-dot" :class="o.target_status === 'target' ? 'is-violet' : o.target_status === 'search_firm' ? 'is-ai' : ''">{{ STATUS[o.target_status] }}</span></div>
        <div style="display:flex;flex-direction:column;gap:6px"><span class="mh-row" style="justify-content:space-between"><span class="mh-eyebrow">Network coverage</span><span class="mh-mono" style="font-size:12.5px">{{ s.coverage }}%</span></span><span style="height:6px;border-radius:99px;background:var(--s3);overflow:hidden"><span :style="{ display: 'block', height: '100%', width: s.coverage + '%', background: s.coverage >= 60 ? 'var(--good)' : s.coverage >= 30 ? 'var(--primary-hi)' : 'var(--warn)', borderRadius: '99px' }" /></span></div>
        <div class="mh-row" style="gap:14px;flex-wrap:wrap"><span class="mh-small"><b class="mh-mono" style="color:var(--tx-1)">{{ s.people }}</b> contacts</span><span class="mh-small"><b class="mh-mono" style="color:var(--tx-1)">{{ s.warm }}</b> in conversation+</span><span class="mh-small"><b class="mh-mono" style="color:var(--tx-1)">{{ s.senior }}</b> senior</span><span v-if="s.roles" class="mh-small"><b class="mh-mono" style="color:var(--good)">{{ s.roles }}</b> roles</span></div>
      </RouterLink>
    </div>
  </div>
  <OrgDrawer v-if="adding" :name="preset" @close="adding = false" @saved="async (o) => { if (preset) await linkPeople(o.id, preset); router.push(`/networking/organizations/${o.id}`); }" />
</template>
