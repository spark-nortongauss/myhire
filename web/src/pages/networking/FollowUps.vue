<script setup lang="ts">
import { computed, ref } from "vue";
import NetTabs from "@web/components/NetTabs.vue";
import Icon from "@web/components/Icon.vue";
import TaskRow from "@web/components/net/TaskRow.vue";
import { useNet } from "@web/stores/net";
import { useUi } from "@web/stores/ui";

const net = useNet(), ui = useUi();
net.load();
const channel = ref(""), onlyHigh = ref(false);
const DAY = 86_400_000;
const sod = () => new Date().setHours(0, 0, 0, 0);
const tasks = computed(() => net.openTasks.filter((t) => (!channel.value || (t.recommended_channel ?? "").toLowerCase() === channel.value) && (!onlyHigh.value || t.priority === 1)));
const groups = computed(() => {
  const s = sod();
  const g = { overdue: [] as typeof tasks.value, today: [] as typeof tasks.value, week: [] as typeof tasks.value, later: [] as typeof tasks.value, snoozed: [] as typeof tasks.value, review: [] as typeof tasks.value };
  tasks.value.forEach((t) => { const d = Date.parse(t.due_at); if (t.rule_key === "paused_review") g.review.push(t); else if (t.status === "snoozed") g.snoozed.push(t); else if (d < s) g.overdue.push(t); else if (d < s + DAY) g.today.push(t); else if (d < s + 7 * DAY) g.week.push(t); else g.later.push(t); });
  return g;
});
const SECTIONS = [["overdue", "Overdue", "var(--bad)"], ["today", "Today", "var(--warn)"], ["week", "Next 7 days", "var(--primary-hi)"], ["later", "Later", "var(--tx-3)"], ["review", "Paused — needs your review", "var(--tx-3)"], ["snoozed", "Snoozed", "var(--tx-3)"]] as const;
const completedWeek = computed(() => net.followups.filter((t) => t.status === "completed" && t.completed_at && Date.parse(t.completed_at) >= Date.now() - 7 * DAY).length);
const busy = ref(false);
async function recalcAll() { busy.value = true; await net.recalc(net.live.map((c) => c.id)); busy.value = false; ui.toast("Follow-ups recalculated from your latest activity."); }
</script>
<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Follow-ups</h1></div><button class="mh-btn mh-btn--ghost mh-btn--sm" :disabled="busy" @click="recalcAll"><Icon name="refresh" :size="13" />{{ busy ? "Recalculating…" : "Recalculate" }}</button></header>
  <div class="mh-content">
    <NetTabs />
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr));gap:14px">
      <div class="mh-card mh-kpi"><span class="mh-eyebrow">Overdue</span><span class="mh-kpi-value mh-num" :style="{ color: groups.overdue.length ? 'var(--bad)' : undefined }">{{ groups.overdue.length }}</span></div>
      <div class="mh-card mh-kpi"><span class="mh-eyebrow">Due today</span><span class="mh-kpi-value mh-num">{{ groups.today.length }}</span></div>
      <div class="mh-card mh-kpi"><span class="mh-eyebrow">Next 7 days</span><span class="mh-kpi-value mh-num">{{ groups.week.length }}</span></div>
      <div class="mh-card mh-kpi"><span class="mh-eyebrow">Done this week</span><span class="mh-kpi-value mh-num" style="color:var(--good)">{{ completedWeek }}</span></div>
    </div>
    <div class="mh-row" style="gap:8px;flex-wrap:wrap"><div class="mh-seg"><button :class="{ 'is-on': !channel }" @click="channel = ''">All channels</button><button :class="{ 'is-on': channel === 'linkedin' }" @click="channel = 'linkedin'">LinkedIn</button><button :class="{ 'is-on': channel === 'email' }" @click="channel = 'email'">Email</button></div><button class="mh-chip" :class="{ 'is-on': onlyHigh }" @click="onlyHigh = !onlyHigh">High priority only</button><span class="mh-small" style="margin-left:auto">Suggestions only — MyHire never sends anything for you.</span></div>
    <div v-if="!net.loaded" class="mh-shimmer" style="height:300px;border-radius:16px" />
    <div v-else-if="!tasks.length" class="mh-empty"><Icon name="check" :size="22" /><b>All caught up</b><span class="mh-small">New steps appear as you log interactions and move contacts.</span></div>
    <template v-for="s in SECTIONS" :key="s[0]">
      <section v-if="groups[s[0]].length" class="mh-card mh-reveal">
        <div class="mh-row" style="gap:8px;margin-bottom:4px"><span :style="{ width: '8px', height: '8px', borderRadius: '50%', background: s[2] }" /><h2 class="mh-h2">{{ s[1] }}</h2><span class="mh-nav-count mh-mono">{{ groups[s[0]].length }}</span></div>
        <TaskRow v-for="t in groups[s[0]]" :key="t.id" :task="t" show-contact />
      </section>
    </template>
  </div>
</template>
