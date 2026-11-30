<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import NetTabs from "@web/components/NetTabs.vue";
import Icon from "@web/components/Icon.vue";
import Columns from "@web/components/charts/Columns.vue";
import LogDrawer from "@web/components/net/LogDrawer.vue";
import { useNet, ACTIVITY_TYPES } from "@web/stores/net";
import { avatarTint, fmtDate, initials } from "@web/lib/format";
import { toCsv, download } from "@web/lib/csv";

const net = useNet(), route = useRoute(), router = useRouter();
net.load();
const logging = ref(route.query.log === "1");
watch(() => route.query.log, (v) => { if (v === "1") logging.value = true; });
const closeLog = () => { logging.value = false; if (route.query.log) router.replace({ query: {} }); };
const dir = ref(""), type = ref(""), q = ref(""), range = ref(30), showDrafts = ref(false);
const list = computed(() => {
  const since = Date.now() - range.value * 86_400_000, t = q.value.trim().toLowerCase();
  return net.activities.filter((a) => a.is_draft === showDrafts.value && Date.parse(a.occurred_at) >= since && (!dir.value || a.direction === dir.value) && (!type.value || a.type === type.value) && (!t || `${net.contactById(a.contact_id)?.display_name ?? ""} ${a.content} ${a.subject ?? ""}`.toLowerCase().includes(t)));
});
const days = computed(() => { const m = new Map<string, typeof list.value>(); list.value.forEach((a) => { const k = a.occurred_at.slice(0, 10); m.set(k, [...(m.get(k) ?? []), a]); }); return [...m.entries()]; });
const weeks = computed(() => {
  const labels: string[] = [], out: number[] = [], inn: number[] = [];
  for (let w = 7; w >= 0; w--) {
    const end = Date.now() - w * 7 * 86_400_000, start = end - 7 * 86_400_000;
    const wk = net.activities.filter((a) => !a.is_draft && Date.parse(a.occurred_at) >= start && Date.parse(a.occurred_at) < end);
    labels.push(fmtDate(new Date(start).toISOString())); out.push(wk.filter((a) => a.direction === "outbound").length); inn.push(wk.filter((a) => a.direction === "inbound").length);
  }
  return { labels, series: [{ name: "You reached out", color: "#9887ef", values: out }, { name: "They responded", color: "#00a888", values: inn }] };
});
const dayLabel = (d: string) => { const t = new Date().toISOString().slice(0, 10), y = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10); return d === t ? "Today" : d === y ? "Yesterday" : fmtDate(d, { weekday: true }); };
function exportCsv() { download(`myhire-activities-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(["Date", "Contact", "Type", "Direction", "Subject", "Content", "Outcome"], list.value.map((a) => [a.occurred_at, net.contactById(a.contact_id)?.display_name, ACTIVITY_TYPES[a.type] ?? a.type, a.direction, a.subject, a.content, a.outcome]))); }
</script>
<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Activities</h1></div><div class="mh-row" style="gap:8px"><button class="mh-btn mh-btn--ghost mh-btn--sm mh-hide-sm" @click="exportCsv"><Icon name="download" :size="13" />Export</button><button class="mh-btn mh-btn--primary mh-btn--sm" @click="logging = true"><Icon name="pencil" :size="13" />Log interaction</button></div></header>
  <div class="mh-content">
    <NetTabs />
    <section class="mh-card mh-reveal"><div class="mh-row" style="justify-content:space-between;margin-bottom:12px"><h2 class="mh-h2">Outreach vs. responses · 8 weeks</h2></div><Columns :labels="weeks.labels" :series="weeks.series" :height="150" /></section>
    <div class="mh-row" style="gap:8px;flex-wrap:wrap">
      <label class="mh-search" style="flex:1 1 220px;max-width:320px"><Icon name="search" :size="14" /><input class="mh-input" style="min-height:36px;padding-right:12px" v-model="q" placeholder="Search activity" aria-label="Search activity" /></label>
      <div class="mh-seg"><button :class="{ 'is-on': !dir }" @click="dir = ''">All</button><button :class="{ 'is-on': dir === 'outbound' }" @click="dir = 'outbound'">Outbound</button><button :class="{ 'is-on': dir === 'inbound' }" @click="dir = 'inbound'">Inbound</button><button :class="{ 'is-on': dir === 'internal' }" @click="dir = 'internal'">Notes</button></div>
      <select v-model="type" class="mh-select" style="width:auto;min-height:36px" aria-label="Type"><option value="">All types</option><option v-for="(l, k) in ACTIVITY_TYPES" :key="k" :value="k">{{ l }}</option></select>
      <select v-model.number="range" class="mh-select" style="width:auto;min-height:36px" aria-label="Range"><option :value="7">Last 7 days</option><option :value="30">Last 30 days</option><option :value="90">Last 90 days</option><option :value="3650">All time</option></select>
      <button class="mh-chip" :class="{ 'is-on': showDrafts }" @click="showDrafts = !showDrafts">Drafts</button>
    </div>
    <div v-if="!net.loaded" class="mh-shimmer" style="height:300px;border-radius:16px" />
    <div v-else-if="!days.length" class="mh-empty"><Icon name="wave" :size="22" /><b>No activity in this window</b><button class="mh-btn mh-btn--primary mh-btn--sm" @click="logging = true">Log an interaction</button></div>
    <section v-for="[d, items] in days" :key="d" class="mh-card" style="display:flex;flex-direction:column;gap:4px">
      <span class="mh-eyebrow" style="margin-bottom:6px">{{ dayLabel(d) }} · {{ items.length }}</span>
      <div v-for="a in items" :key="a.id" class="mh-row" style="gap:12px;padding:10px 0;border-top:1px solid var(--line);align-items:flex-start">
        <RouterLink :to="`/networking/contacts/${a.contact_id}`" class="mh-avatar mh-avatar--sm" :class="avatarTint(net.contactById(a.contact_id)?.display_name ?? '?')">{{ initials(net.contactById(a.contact_id)?.display_name ?? "?") }}</RouterLink>
        <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">
          <span class="mh-row" style="gap:8px;flex-wrap:wrap"><RouterLink :to="`/networking/contacts/${a.contact_id}`" style="font-weight:600;font-size:13.5px;color:inherit">{{ net.contactById(a.contact_id)?.display_name ?? "Contact" }}</RouterLink><span class="mh-badge no-dot" :class="a.direction === 'inbound' ? 'is-good' : a.direction === 'internal' ? '' : 'is-violet'">{{ ACTIVITY_TYPES[a.type] ?? a.type }}</span><span class="mh-small">{{ fmtDate(a.occurred_at, { time: true }) }}</span></span>
          <span v-if="a.subject" style="font-size:13px;font-weight:500">{{ a.subject }}</span>
          <span v-if="a.content" style="font-size:13px;color:var(--tx-2);white-space:pre-wrap">{{ a.content }}</span>
          <span v-if="a.outcome" class="mh-small">Outcome: {{ a.outcome }}</span>
        </div>
      </div>
    </section>
  </div>
  <LogDrawer v-if="logging" @close="closeLog" />
</template>
