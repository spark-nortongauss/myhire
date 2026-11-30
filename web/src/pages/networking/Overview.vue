<script setup lang="ts">
import { computed, ref } from "vue";
import Icon from "@web/components/Icon.vue";
import Ring from "@web/components/Ring.vue";
import NetTabs from "@web/components/NetTabs.vue";
import InsightsPanel from "@web/components/InsightsPanel.vue";
import TaskRow from "@web/components/net/TaskRow.vue";
import LogDrawer from "@web/components/net/LogDrawer.vue";
import { useNet, STAGES, MEETING_TYPES } from "@web/stores/net";
import { networkInsights } from "@web/lib/insights";
import { avatarTint, fmtDate, initials, relDays } from "@web/lib/format";

const net = useNet();
net.load();
const endToday = () => new Date().setHours(23, 59, 59, 999);
const due = computed(() => net.openTasks.filter((t) => t.status !== "snoozed" && Date.parse(t.due_at) <= endToday()));
const upcoming = computed(() => net.openTasks.filter((t) => Date.parse(t.due_at) > endToday()).slice(0, 6));
const meetings = computed(() => net.meetings.filter((m) => m.status === "scheduled" && Date.parse(m.starts_at) >= Date.now() - 3_600_000).slice(0, 4));
const stageCounts = computed(() => STAGES.map((s) => ({ ...s, n: net.live.filter((c) => c.stage === s.key).length })));
const maxStage = computed(() => Math.max(1, ...stageCounts.value.map((s) => s.n)));
const untouched = computed(() => net.live.filter((c) => c.stage === "qualified" && !c.do_not_contact && (net.fitOf(c) ?? 0) >= 70).sort((a, b) => (net.fitOf(b) ?? 0) - (net.fitOf(a) ?? 0)).slice(0, 5));
const replies = computed(() => net.live.filter((c) => { const last = net.activities.find((a) => a.contact_id === c.id && !a.is_draft && a.direction !== "internal"); return last?.direction === "inbound"; }).slice(0, 5));
const recent = computed(() => net.activities.filter((a) => !a.is_draft).slice(0, 8));
const ins = computed(() => networkInsights(net.contacts, net.activities, net.followups, net.meetings, net.orgs));
const logOpen = ref(false);
const greet = computed(() => { const h = new Date().getHours(); return h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening"; });
</script>

<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking · {{ net.targetLine }}</span><h1 class="mh-h1">{{ greet }}{{ net.profileName ? `, ${net.profileName.split(" ")[0]}` : "" }}</h1></div></header>
  <div class="mh-content">
    <NetTabs />
    <div v-if="net.error" class="mh-error" role="alert">{{ net.error }} <button class="mh-btn mh-btn--sm" @click="net.load(true)">Retry</button></div>
    <div v-if="!net.loaded" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:16px"><div v-for="n in 3" :key="n" class="mh-shimmer" style="height:200px;border-radius:16px" /></div>
    <template v-else>
      <div v-if="!net.live.length" class="mh-empty mh-reveal" style="padding:48px"><Icon name="network" :size="26" /><b>Start your executive network</b><span class="mh-small" style="max-width:420px">Add the people who matter for your next role — MyHire scores their strategic fit and plans every follow-up so no relationship goes cold.</span><div class="mh-row" style="gap:8px"><RouterLink to="/networking/contacts?add=1" class="mh-btn mh-btn--primary">Add first contact</RouterLink><RouterLink to="/networking/contacts?import=1" class="mh-btn">Import CSV</RouterLink></div></div>
      <template v-else>
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:14px">
          <div v-for="(g, i) in net.goals ?? []" :key="g.label" class="mh-card mh-kpi mh-reveal" :style="{ '--d': i, display: 'flex', flexDirection: 'row', gap: '14px', alignItems: 'center', textAlign: 'left' }">
            <Ring :value="g.target ? Math.round((g.done / g.target) * 100) : 0" :label="`${g.done}/${g.target}`" size="sm" :color="g.done >= g.target ? 'var(--good)' : 'var(--primary-hi)'" />
            <div style="display:flex;flex-direction:column;gap:2px"><span class="mh-eyebrow">{{ g.label }} this week</span><span class="mh-small">{{ g.done >= g.target ? "Goal reached" : `${g.target - g.done} to go` }}</span></div>
          </div>
          <div class="mh-card mh-kpi mh-reveal" style="--d:3;display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Due today</span><span class="mh-kpi-value mh-num" :style="{ color: due.length ? 'var(--warn)' : undefined }">{{ due.length }}</span><span class="mh-small">{{ net.openTasks.length }} open follow-ups</span></div>
        </div>

        <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
          <div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:20px">
            <section class="mh-card mh-reveal" style="--d:2">
              <div class="mh-row" style="justify-content:space-between;margin-bottom:4px"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Action center</h2><span class="mh-small">Suggested next steps — nothing is sent automatically</span></div><RouterLink to="/networking/follow-ups" class="mh-link" style="font-size:13px">All follow-ups</RouterLink></div>
              <TaskRow v-for="t in due" :key="t.id" :task="t" show-contact />
              <div v-if="!due.length" class="mh-row" style="gap:10px;padding:16px 0;border-top:1px solid var(--line)"><Icon name="check" :size="16" style="color:var(--good)" /><span class="mh-small">You're clear for today.{{ upcoming.length ? " Next up below." : "" }}</span></div>
              <template v-if="upcoming.length"><span class="mh-eyebrow" style="display:block;margin-top:14px">Coming up</span><TaskRow v-for="t in upcoming" :key="t.id" :task="t" show-contact /></template>
            </section>

            <section class="mh-card mh-reveal" style="--d:3">
              <div class="mh-row" style="justify-content:space-between;margin-bottom:14px"><h2 class="mh-h2">Pipeline</h2><RouterLink to="/networking/pipeline" class="mh-link" style="font-size:13px">Open board</RouterLink></div>
              <div style="display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:8px;align-items:end;height:150px">
                <RouterLink v-for="(s, i) in stageCounts" :key="s.key" :to="`/networking/pipeline#${s.key}`" class="mh-tipwrap" style="display:flex;flex-direction:column;gap:6px;align-items:stretch;height:100%;justify-content:flex-end;color:inherit">
                  <span class="mh-mono" style="font-size:13px;text-align:center">{{ s.n }}</span>
                  <span :style="{ height: Math.max(4, (s.n / maxStage) * 100) + 'px', borderRadius: '8px 8px 3px 3px', background: `var(--o${Math.min(7, i + 1)})`, transition: 'height .6s cubic-bezier(.22,1,.36,1)' }" />
                  <span class="mh-small mh-truncate" style="text-align:center;font-size:11px">{{ s.short }}</span>
                  <span class="mh-tip">{{ s.label }} · {{ s.n }}</span>
                </RouterLink>
              </div>
            </section>

            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:20px">
              <section class="mh-card mh-reveal" style="--d:4;display:flex;flex-direction:column;gap:10px">
                <h2 class="mh-h2">High fit, not yet approached</h2>
                <RouterLink v-for="c in untouched" :key="c.id" :to="`/networking/contacts/${c.id}`" class="mh-row" style="gap:10px;color:inherit"><span class="mh-avatar mh-avatar--sm" :class="avatarTint(c.display_name)">{{ initials(c.display_name) }}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column"><b class="mh-truncate" style="font-weight:600;font-size:13.5px">{{ c.display_name }}</b><span class="mh-small mh-truncate">{{ c.title }} · {{ c.organization_name }}</span></span><Ring :value="net.fitOf(c) ?? 0" size="sm" /></RouterLink>
                <p v-if="!untouched.length" class="mh-small" style="margin:0">Every high-fit contact has been approached.</p>
              </section>
              <section class="mh-card mh-reveal" style="--d:5;display:flex;flex-direction:column;gap:10px">
                <h2 class="mh-h2">Waiting on your reply</h2>
                <RouterLink v-for="c in replies" :key="c.id" :to="`/networking/studio?contact=${c.id}&purpose=reply`" class="mh-row" style="gap:10px;color:inherit"><span class="mh-avatar mh-avatar--sm" :class="avatarTint(c.display_name)">{{ initials(c.display_name) }}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column"><b class="mh-truncate" style="font-weight:600;font-size:13.5px">{{ c.display_name }}</b><span class="mh-small">{{ relDays(c.last_interaction_at) }}</span></span><span class="mh-badge is-ai">Draft reply</span></RouterLink>
                <p v-if="!replies.length" class="mh-small" style="margin:0">No one is waiting on you.</p>
              </section>
            </div>
          </div>

          <aside style="flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:20px">
            <InsightsPanel title="Network insights" scope="network" :insights="ins.insights" :facts="ins.facts" source="your activity" />
            <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
              <div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">Upcoming meetings</h2><RouterLink to="/networking/meetings?new=1" class="mh-btn mh-btn--ghost mh-btn--sm">+ Schedule</RouterLink></div>
              <RouterLink v-for="m in meetings" :key="m.id" :to="`/networking/meetings/${m.id}`" class="mh-well mh-card--lift" style="display:flex;flex-direction:column;gap:4px;color:inherit">
                <span class="mh-row" style="justify-content:space-between;gap:8px"><b class="mh-truncate" style="font-weight:600;font-size:13.5px">{{ m.title }}</b><span v-if="m.ai_prep" class="mh-ai-tag">Prep ready</span></span>
                <span class="mh-small">{{ fmtDate(m.starts_at, { weekday: true, time: true, tz: m.time_zone }) }} · {{ MEETING_TYPES[m.meeting_type] ?? m.meeting_type }}</span>
              </RouterLink>
              <p v-if="!meetings.length" class="mh-small" style="margin:0">Nothing scheduled.</p>
            </section>
            <section class="mh-card" style="display:flex;flex-direction:column;gap:4px">
              <div class="mh-row" style="justify-content:space-between;margin-bottom:8px"><h2 class="mh-h2">Recent activity</h2><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="logOpen = true">+ Log</button></div>
              <div class="mh-tl"><div v-for="a in recent" :key="a.id" class="mh-tl-item"><span class="mh-tl-dot" :style="{ color: a.direction === 'inbound' ? 'var(--good)' : 'var(--primary-hi)' }">●</span><span style="display:flex;flex-direction:column;gap:1px;min-width:0"><RouterLink :to="`/networking/contacts/${a.contact_id}`" class="mh-truncate" style="font-weight:600;font-size:13px;color:inherit">{{ net.contactById(a.contact_id)?.display_name ?? "Contact" }}</RouterLink><span class="mh-small">{{ a.type.replace(/_/g, " ") }} · {{ relDays(a.occurred_at) }}</span></span></div></div>
              <p v-if="!recent.length" class="mh-small" style="margin:0">No activity yet.</p>
            </section>
          </aside>
        </div>
      </template>
    </template>
  </div>
  <LogDrawer v-if="logOpen" @close="logOpen = false" />
</template>
