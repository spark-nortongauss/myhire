<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import NetTabs from "@web/components/NetTabs.vue";
import Icon from "@web/components/Icon.vue";
import MeetingDrawer from "@web/components/net/MeetingDrawer.vue";
import { useNet, MEETING_TYPES } from "@web/stores/net";
import { avatarTint, fmtDate, initials } from "@web/lib/format";

const net = useNet(), route = useRoute(), router = useRouter();
net.load();
const adding = ref(route.query.new === "1"), preset = ref(String(route.query.contact ?? ""));
watch(() => route.query, (qq) => { if (qq.new === "1") { adding.value = true; preset.value = String(qq.contact ?? ""); } });
const close = () => { adding.value = false; if (route.query.new) router.replace({ query: {} }); };
const view = ref<"upcoming" | "past">("upcoming");
const now = () => Date.now() - 3_600_000;
const list = computed(() => view.value === "upcoming" ? net.meetings.filter((m) => m.status === "scheduled" && Date.parse(m.starts_at) >= now()).sort((a, b) => a.starts_at.localeCompare(b.starts_at)) : net.meetings.filter((m) => m.status !== "scheduled" || Date.parse(m.starts_at) < now()).sort((a, b) => b.starts_at.localeCompare(a.starts_at)));
const needsOutcome = computed(() => net.meetings.filter((m) => m.status === "scheduled" && Date.parse(m.starts_at) < now()));
const strip = computed(() => Array.from({ length: 14 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); const k = d.toISOString().slice(0, 10); return { d, k, items: net.meetings.filter((m) => m.status === "scheduled" && new Date(m.starts_at).toDateString() === d.toDateString()) }; }));
const fmtStrip = (d: Date) => new Intl.DateTimeFormat("en-GB", { weekday: "short", day: "numeric" }).format(d);
</script>
<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Meetings</h1></div><button class="mh-btn mh-btn--primary mh-btn--sm" @click="preset = ''; adding = true"><Icon name="calendar" :size="13" />Schedule</button></header>
  <div class="mh-content">
    <NetTabs />
    <section class="mh-card mh-reveal" style="padding:14px"><div style="display:grid;grid-template-columns:repeat(14,minmax(56px,1fr));gap:6px;overflow-x:auto">
      <div v-for="s in strip" :key="s.k" :style="{ padding: '10px 6px', borderRadius: '12px', background: s.items.length ? 'rgba(110,75,242,.14)' : 'var(--s2)', border: '1px solid var(--line)', display: 'flex', flexDirection: 'column', gap: '6px', alignItems: 'center', minHeight: '76px' }">
        <span class="mh-small" style="font-size:11px">{{ fmtStrip(s.d) }}</span>
        <RouterLink v-for="m in s.items" :key="m.id" :to="`/networking/meetings/${m.id}`" class="mh-tipwrap" :style="{ width: '8px', height: '8px', borderRadius: '50%', background: m.ai_prep ? 'var(--ai)' : 'var(--primary-hi)' }"><span class="mh-tip">{{ fmtDate(m.starts_at, { time: true, tz: m.time_zone }) }} · {{ m.title }}</span></RouterLink>
      </div>
    </div></section>
    <div v-if="needsOutcome.length" class="mh-well mh-row" style="gap:10px;border-color:rgba(255,186,73,.35)"><Icon name="alert" :size="16" style="color:var(--warn)" /><span style="flex:1;font-size:13.5px">{{ needsOutcome.length }} past meeting{{ needsOutcome.length > 1 ? "s" : "" }} without an outcome — capture learnings while they're fresh.</span><RouterLink :to="`/networking/meetings/${needsOutcome[0].id}`" class="mh-link" style="font-size:13px">Record outcome</RouterLink></div>
    <div class="mh-seg" style="align-self:flex-start"><button :class="{ 'is-on': view === 'upcoming' }" @click="view = 'upcoming'">Upcoming</button><button :class="{ 'is-on': view === 'past' }" @click="view = 'past'">Past</button></div>
    <div v-if="!net.loaded" class="mh-shimmer" style="height:240px;border-radius:16px" />
    <div v-else-if="!list.length" class="mh-empty"><Icon name="calendar" :size="22" /><b>{{ view === "upcoming" ? "No meetings scheduled" : "No past meetings" }}</b><button class="mh-btn mh-btn--primary mh-btn--sm" @click="adding = true">Schedule a meeting</button></div>
    <div v-else style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(340px,100%),1fr));gap:16px">
      <RouterLink v-for="(m, i) in list" :key="m.id" :to="`/networking/meetings/${m.id}`" class="mh-card mh-card--lift mh-reveal" :style="{ '--d': Math.min(i, 8), display: 'flex', flexDirection: 'column', gap: '10px', color: 'inherit' }">
        <div class="mh-row" style="justify-content:space-between;gap:8px"><span class="mh-eyebrow">{{ fmtDate(m.starts_at, { weekday: true, time: true, tz: m.time_zone }) }} · {{ m.duration_minutes }} min</span><span v-if="m.status === 'completed'" class="mh-badge is-good">Completed</span><span v-else-if="m.status === 'cancelled'" class="mh-badge">Cancelled</span><span v-else-if="m.ai_prep" class="mh-ai-tag">Prep ready</span></div>
        <b style="font-weight:600;font-size:15px">{{ m.title }}</b>
        <div v-if="net.contactById(m.contact_id)" class="mh-row" style="gap:8px"><span class="mh-avatar mh-avatar--sm" :class="avatarTint(net.contactById(m.contact_id)!.display_name)">{{ initials(net.contactById(m.contact_id)!.display_name) }}</span><span class="mh-small">{{ net.contactById(m.contact_id)!.display_name }} · {{ net.contactById(m.contact_id)!.organization_name }}</span></div>
        <span class="mh-small">{{ MEETING_TYPES[m.meeting_type] }}{{ m.objective ? ` · ${m.objective}` : "" }}</span>
      </RouterLink>
    </div>
  </div>
  <MeetingDrawer v-if="adding" :contact-id="preset || null" @close="close" @saved="(m) => router.push(`/networking/meetings/${m.id}`)" />
</template>
