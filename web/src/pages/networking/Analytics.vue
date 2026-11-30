<script setup lang="ts">
import { computed, ref } from "vue";
import NetTabs from "@web/components/NetTabs.vue";
import BarList from "@web/components/charts/BarList.vue";
import Columns from "@web/components/charts/Columns.vue";
import InsightsPanel from "@web/components/InsightsPanel.vue";
import { useNet, STAGES } from "@web/stores/net";
import { networkInsights } from "@web/lib/insights";

const net = useNet();
net.load();
const DAY = 86_400_000;
const range = ref(90);
const since = computed(() => Date.now() - range.value * DAY);
const acts = computed(() => net.activities.filter((a) => !a.is_draft && Date.parse(a.occurred_at) >= since.value));
const reached = (k: number) => net.live.filter((c) => STAGES.findIndex((s) => s.key === c.stage) >= k).length;
const funnel = computed(() => STAGES.map((s, i) => ({ label: s.label, value: reached(i), color: `var(--o${i + 1})`, note: i ? `${reached(i - 1) ? Math.round((reached(i) / reached(i - 1)) * 100) : 0}% from previous` : "all contacts" })));

// Response rate: contacts that received an outbound message in range and later replied.
const response = computed(() => {
  const by = new Map<string, { sent: Set<string>; replied: Set<string>; hours: number[] }>();
  const ch = (t: string) => (/email/.test(t) ? "Email" : /invitation/.test(t) ? "LinkedIn invitation" : /linkedin/.test(t) ? "LinkedIn message" : "Other");
  const sorted = [...acts.value].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
  sorted.forEach((a) => {
    if (a.direction !== "outbound" || !/sent/.test(a.type)) return;
    const k = ch(a.type); const e = by.get(k) ?? { sent: new Set(), replied: new Set(), hours: [] }; e.sent.add(a.contact_id); by.set(k, e);
    const reply = sorted.find((b) => b.contact_id === a.contact_id && b.direction === "inbound" && b.occurred_at > a.occurred_at);
    if (reply && !e.replied.has(a.contact_id)) { e.replied.add(a.contact_id); e.hours.push((Date.parse(reply.occurred_at) - Date.parse(a.occurred_at)) / 3_600_000); }
  });
  return [...by.entries()].map(([k, e]) => ({ label: k, value: e.sent.size ? Math.round((e.replied.size / e.sent.size) * 100) : 0, display: `${e.sent.size ? Math.round((e.replied.size / e.sent.size) * 100) : 0}%`, note: `${e.replied.size}/${e.sent.size} replied${e.hours.length ? ` · median ${Math.round(e.hours.sort((x, y) => x - y)[Math.floor(e.hours.length / 2)] / 24)}d` : ""}` }));
});
const sources = computed(() => { const m = new Map<string, { n: number; warm: number }>(); net.live.forEach((c) => { const k = c.source || "Unknown"; const e = m.get(k) ?? { n: 0, warm: 0 }; e.n++; if (STAGES.findIndex((s) => s.key === c.stage) >= 3) e.warm++; m.set(k, e); }); return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([k, e]) => ({ label: k, value: e.n, note: `${e.n ? Math.round((e.warm / e.n) * 100) : 0}% reach conversation` })); });
const categories = computed(() => { const m = new Map<string, number>(); net.live.forEach((c) => c.categories.forEach((k) => m.set(k, (m.get(k) ?? 0) + 1))); return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([label, value]) => ({ label, value })); });
const fitBands = computed(() => { const b = [["85–100 · highly strategic", 85, 101], ["70–84 · high", 70, 85], ["50–69 · medium", 50, 70], ["0–49 · low", 0, 50]] as const; return [...b.map(([label, lo, hi], i) => ({ label, value: net.live.filter((c) => { const f = net.fitOf(c); return f != null && f >= lo && f < hi; }).length, color: `var(--o${7 - i * 2})` })), { label: "Not scored yet", value: net.live.filter((c) => net.fitOf(c) == null).length, color: "var(--s3)" }]; });
const monthly = computed(() => {
  const labels: string[] = [], out: number[] = [], conv: number[] = [], meet: number[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date(); d.setDate(1); d.setHours(0, 0, 0, 0); d.setMonth(d.getMonth() - i); const e = new Date(d); e.setMonth(e.getMonth() + 1);
    const inM = (iso: string) => Date.parse(iso) >= d.getTime() && Date.parse(iso) < e.getTime();
    labels.push(new Intl.DateTimeFormat("en-GB", { month: "short" }).format(d));
    out.push(net.activities.filter((a) => !a.is_draft && a.direction === "outbound" && inM(a.occurred_at)).length);
    conv.push(new Set(net.activities.filter((a) => !a.is_draft && a.direction === "inbound" && inM(a.occurred_at)).map((a) => a.contact_id)).size);
    meet.push(net.meetings.filter((m) => m.status === "completed" && inM(m.starts_at)).length);
  }
  return { labels, series: [{ name: "Outreach", color: "#9887ef", values: out }, { name: "People who replied", color: "#00a888", values: conv }, { name: "Meetings held", color: "#e76624", values: meet }] };
});
const weekday = computed(() => { const n = [0, 0, 0, 0, 0, 0, 0], r = [0, 0, 0, 0, 0, 0, 0]; acts.value.forEach((a) => { const d = (new Date(a.occurred_at).getDay() + 6) % 7; if (a.direction === "outbound") n[d]++; if (a.direction === "inbound") r[d]++; }); return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, i) => ({ label, value: r[i], note: `${n[i]} sent` })); });
const tasksStats = computed(() => { const inR = net.followups.filter((t) => Date.parse(t.due_at) >= since.value && Date.parse(t.due_at) <= Date.now()); const done = inR.filter((t) => t.status === "completed").length; const onTime = inR.filter((t) => t.status === "completed" && t.completed_at && Date.parse(t.completed_at) <= Date.parse(t.due_at) + DAY).length; return { total: inR.length, done, rate: inR.length ? Math.round((done / inR.length) * 100) : null, onTime: done ? Math.round((onTime / done) * 100) : null }; });
const kpis = computed(() => [
  { label: "Relationships", value: net.live.length, note: `${reached(3)} in conversation or beyond` },
  { label: "Active relationships", value: net.live.filter((c) => c.stage === "active").length, note: "the inner ring" },
  { label: "Meetings held", value: net.meetings.filter((m) => m.status === "completed" && Date.parse(m.starts_at) >= since.value).length, note: `last ${range.value} days` },
  { label: "Follow-through", value: tasksStats.value.rate == null ? "—" : `${tasksStats.value.rate}%`, note: tasksStats.value.onTime == null ? "no tasks due yet" : `${tasksStats.value.onTime}% on time` },
  { label: "Introductions made", value: net.intros.filter((i) => ["made", "followed_up"].includes(i.status)).length, note: `${net.intros.length} tracked` },
]);
const ins = computed(() => networkInsights(net.contacts, net.activities, net.followups, net.meetings, net.orgs));
</script>
<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Analytics</h1></div><div class="mh-seg"><button v-for="r in [30, 90, 180, 365]" :key="r" :class="{ 'is-on': range === r }" @click="range = r">{{ r === 365 ? "1y" : `${r}d` }}</button></div></header>
  <div class="mh-content">
    <NetTabs />
    <div v-if="!net.loaded" class="mh-shimmer" style="height:320px;border-radius:16px" />
    <template v-else>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:14px">
        <div v-for="(k, i) in kpis" :key="k.label" class="mh-card mh-kpi mh-reveal" :style="{ '--d': i }"><span class="mh-eyebrow">{{ k.label }}</span><span class="mh-kpi-value mh-num">{{ k.value }}</span><span class="mh-small">{{ k.note }}</span></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(420px,100%),1fr));gap:20px">
        <section class="mh-card mh-reveal" style="--d:2"><h2 class="mh-h2" style="margin-bottom:4px">Relationship funnel</h2><p class="mh-small" style="margin:0 0 14px">Contacts that reached each stage (or beyond)</p><BarList :rows="funnel" :label-width="170" /></section>
        <section class="mh-card mh-reveal" style="--d:3"><h2 class="mh-h2" style="margin-bottom:4px">Momentum · 6 months</h2><p class="mh-small" style="margin:0 0 14px">Outreach, replies and meetings</p><Columns :labels="monthly.labels" :series="monthly.series" :height="180" /></section>
        <section class="mh-card mh-reveal" style="--d:4"><h2 class="mh-h2" style="margin-bottom:4px">Response rate by channel</h2><p class="mh-small" style="margin:0 0 14px">Share of people who replied after you reached out</p><BarList v-if="response.length" :rows="response" :max="100" :label-width="150" /><p v-else class="mh-small" style="margin:0">Log sent messages to see response rates.</p></section>
        <section class="mh-card mh-reveal" style="--d:5"><h2 class="mh-h2" style="margin-bottom:4px">Source effectiveness</h2><p class="mh-small" style="margin:0 0 14px">Where your contacts come from — and how many warm up</p><BarList :rows="sources" :label-width="150" /></section>
        <section class="mh-card mh-reveal" style="--d:6"><h2 class="mh-h2" style="margin-bottom:4px">Strategic fit distribution</h2><p class="mh-small" style="margin:0 0 14px">Is your network pointed at your goals?</p><BarList :rows="fitBands" :label-width="170" /></section>
        <section class="mh-card mh-reveal" style="--d:7"><h2 class="mh-h2" style="margin-bottom:4px">Best days for replies</h2><p class="mh-small" style="margin:0 0 14px">Inbound responses by weekday · last {{ range }} days</p><BarList :rows="weekday" :label-width="60" /></section>
        <section class="mh-card mh-reveal" style="--d:8"><h2 class="mh-h2" style="margin-bottom:4px">Network composition</h2><p class="mh-small" style="margin:0 0 14px">By category</p><BarList v-if="categories.length" :rows="categories" :label-width="190" /><p v-else class="mh-small" style="margin:0">Tag contacts with categories to see the mix.</p></section>
        <InsightsPanel title="What the numbers say" scope="network" :insights="ins.insights" :facts="ins.facts" source="your activity" />
      </div>
    </template>
  </div>
</template>
