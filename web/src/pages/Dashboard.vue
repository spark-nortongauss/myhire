<script setup lang="ts">
import { computed, ref } from "vue";
import Icon from "@web/components/Icon.vue";
import Ring from "@web/components/Ring.vue";
import Spark from "@web/components/charts/Spark.vue";
import Columns from "@web/components/charts/Columns.vue";
import BarList from "@web/components/charts/BarList.vue";
import InsightsPanel from "@web/components/InsightsPanel.vue";
import { useJobs } from "@web/stores/jobs";
import { useNet, MEETING_TYPES } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { companyMark, daysSince, fmtDate, greeting, statusBadge, statusLabel } from "@web/lib/format";
import { jobInsights, networkInsights } from "@web/lib/insights";

const jobs = useJobs(), net = useNet(), ui = useUi();
jobs.load(); net.load();
const tab = ref<"jobs" | "net">("jobs");
const range = ref<30 | 90 | 365>(90);
const DAY = 86_400_000;
const inRange = (iso: string | null | undefined, days: number, offset = 0) => !!iso && Date.now() - Date.parse(iso) <= (days + offset) * DAY && Date.now() - Date.parse(iso) > offset * DAY;
const first = computed(() => (net.profileName || "").split(" ")[0] || "there");
const live = computed(() => jobs.jobs.filter((j) => !j.archived));

const funnel = computed(() => {
  const set = live.value.filter((j) => j.status !== "not_applied" && inRange(j.applied_at ?? j.created_at, range.value));
  const ivIds = new Set(jobs.interviews.map((i) => i.job_application_id));
  const replied = set.filter((j) => ["proposal", "interview", "offer", "rejected"].includes(j.status) || ivIds.has(j.id));
  const interview = set.filter((j) => ["interview", "offer"].includes(j.status) || ivIds.has(j.id));
  const offer = set.filter((j) => j.status === "offer");
  const rows = [["Applied", set.length], ["Replied", replied.length], ["Interview", interview.length], ["Offer", offer.length]] as const;
  const colors = ["var(--o3)", "var(--o4)", "var(--o6)", "var(--o7)"];
  return rows.map(([label, value], i) => ({ label, value, color: colors[i], note: i ? `${rows[i - 1][1] ? Math.round((value / rows[i - 1][1]) * 100) : 0}% of previous stage` : "Applications sent in period" }));
});
const responseRate = computed(() => { const f = funnel.value; return f[0].value ? Math.round((f[1].value / f[0].value) * 100) : 0; });
const weeks = computed(() => {
  const labels: string[] = [], apps: number[] = [], touches: number[] = [];
  for (let w = 11; w >= 0; w--) {
    const end = Date.now() - w * 7 * DAY, start = end - 7 * DAY;
    labels.push(`W-${w}`);
    apps.push(live.value.filter((j) => j.applied_at && Date.parse(j.applied_at) > start && Date.parse(j.applied_at) <= end).length);
    touches.push(net.activities.filter((a) => !a.is_draft && a.direction === "outbound" && Date.parse(a.occurred_at) > start && Date.parse(a.occurred_at) <= end).length);
  }
  labels[11] = "This week";
  return { labels, series: [{ name: "Applications sent", color: "var(--c1)", values: apps }, { name: "Networking touches", color: "var(--c2)", values: touches }] };
});
const kpis = computed(() => [
  { label: "Active opportunities", value: jobs.active.length, note: `${live.value.filter((j) => j.status !== "not_applied" && inRange(j.applied_at, 30)).length} applied in 30 days`, href: "/opportunities", how: "Applied, Proposal or Interview, not archived. Discovered roles are excluded.", spark: weeks.value.series[0].values },
  { label: "Response rate", value: responseRate.value + "%", note: `last ${range.value === 365 ? "year" : range.value + " days"}`, href: "/opportunities", how: "Share of applications sent in the period that received any reply (including rejections) or an interview.", spark: [] },
  { label: "Interviews scheduled", value: jobs.upcomingInterviews.length, note: jobs.upcomingInterviews[0] ? `next ${fmtDate(jobs.upcomingInterviews[0].starts_at, { weekday: true, time: true, tz: jobs.upcomingInterviews[0].time_zone })}` : "none upcoming", href: "/opportunities", how: "Upcoming interviews with status Scheduled.", spark: [] },
  { label: "Discovered to decide", value: jobs.discovered.length, note: "from scheduled searches", href: "/opportunities?filter=discovered", how: "Roles imported as Not applied — apply or dismiss.", spark: [] },
]);
const attention = computed(() => {
  const rows = live.value.filter((j) => (j.status === "applied" && (daysSince(j.last_activity_at ?? j.applied_at) ?? 0) > 21) || j.status === "not_applied" || j.status === "interview");
  return rows.sort((a, b) => (a.status === "interview" ? -1 : 0) - (b.status === "interview" ? -1 : 0)).slice(0, 6).map((j) => ({
    ...j, signal: j.status === "not_applied" ? (j.match_score ? `Match ${j.match_score}%` : "Decide") : j.status === "interview" ? "Interview stage" : `${daysSince(j.last_activity_at ?? j.applied_at)} days, no reply`,
    signalCls: j.status === "not_applied" ? "mh-badge is-ai" : j.status === "interview" ? "mh-badge is-good" : "mh-badge is-warn",
  }));
});
const today = computed(() => {
  const end = new Date(); end.setHours(23, 59, 59, 999);
  const acts = jobs.actions.filter((a) => !a.completed && (!a.due_at || Date.parse(a.due_at) <= end.getTime())).slice(0, 4).map((a) => ({ id: a.id, kind: "Opportunity", badge: "mh-badge is-violet", title: a.title, meta: jobs.byId(a.job_application_id)?.company_name ?? "", done: () => jobs.workspace("actions", { job_application_id: a.job_application_id, title: a.title, due_at: a.due_at, waiting_on: a.waiting_on, completed: true }, a.id) }));
  const tasks = net.openTasks.filter((t) => t.status !== "snoozed" && Date.parse(t.due_at) <= end.getTime()).slice(0, 5).map((t) => ({ id: t.id, kind: Date.parse(t.due_at) < Date.now() - DAY ? "Overdue" : "Networking", badge: Date.parse(t.due_at) < Date.now() - DAY ? "mh-badge is-bad" : "mh-badge is-ai", title: t.title, meta: net.contactById(t.contact_id)?.organization_name ?? "", done: () => net.completeTask(t) }));
  return [...tasks, ...acts];
});
const busyIds = ref<Set<string>>(new Set());
async function complete(item: { id: string; done: () => Promise<unknown> }) {
  busyIds.value.add(item.id);
  try { await item.done(); ui.toast("Done — nice."); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not update.", "error"); }
  finally { busyIds.value.delete(item.id); }
}
const agenda = computed(() => {
  const iv = jobs.upcomingInterviews.slice(0, 4).map((i) => ({ when: i.starts_at, tz: i.time_zone, title: `${jobs.byId(i.job_application_id)?.company_name ?? "Interview"} — ${i.interviewer}`, kind: "Interview", badge: "mh-badge is-good", to: `/opportunities/${i.job_application_id}?tab=prep`, color: "var(--good)" }));
  const mt = net.meetings.filter((m) => m.status === "scheduled" && Date.parse(m.starts_at) > Date.now()).slice(0, 4).map((m) => ({ when: m.starts_at, tz: m.time_zone, title: m.title, kind: MEETING_TYPES[m.meeting_type] ?? "Meeting", badge: "mh-badge is-ai", to: `/networking/meetings/${m.id}`, color: "var(--ai)" }));
  return [...iv, ...mt].sort((a, b) => a.when.localeCompare(b.when)).slice(0, 5);
});
const topDiscovered = computed(() => [...jobs.discovered].sort((a, b) => (b.match_score ?? 0) - (a.match_score ?? 0)).slice(0, 3));
const jobAi = computed(() => jobInsights(jobs.jobs, jobs.interviews, net.contacts));
const netAi = computed(() => networkInsights(net.contacts, net.activities, net.followups, net.meetings, net.orgs));

// Networking tab
const nlive = computed(() => net.live);
const netKpis = computed(() => {
  const a = net.activities.filter((x) => !x.is_draft);
  const inv = a.filter((x) => x.type === "invitation_sent").length, acc = a.filter((x) => x.type === "connection_accepted").length;
  const firstMsgs = a.filter((x) => ["linkedin_message_sent", "email_sent"].includes(x.type)).length, replies = a.filter((x) => ["linkedin_message_received", "email_received"].includes(x.type)).length;
  return [
    ["Total contacts", nlive.value.length, "/networking/contacts"], ["Qualified", nlive.value.filter((c) => c.fit_score != null).length, "/networking/contacts"],
    ["Invitations sent", inv, "/networking/pipeline"], ["Acceptance rate", inv ? Math.round((acc / inv) * 100) + "%" : "—", "/networking/analytics"],
    ["Response rate", firstMsgs ? Math.round((Math.min(replies, firstMsgs) / firstMsgs) * 100) + "%" : "—", "/networking/analytics"],
    ["Meetings completed", net.meetings.filter((m) => m.status === "completed").length, "/networking/meetings"],
    ["Active relationships", nlive.value.filter((c) => c.stage === "active").length, "/networking/pipeline"],
    ["Introductions received", net.intros.filter((i) => ["received", "offered"].includes(i.kind) || i.status === "made").length, "/networking/introductions"],
    ["Mentorships", nlive.value.filter((c) => c.categories.includes("Potential Mentor") && ["met", "active"].includes(c.stage)).length, "/networking/contacts"],
    ["Opportunities generated", new Set(net.links.map((l) => l.job_application_id)).size, "/opportunities"],
    ["Overdue follow-ups", net.openTasks.filter((t) => Date.parse(t.due_at) < Date.now()).length, "/networking/follow-ups"],
  ].map(([label, value, href]) => ({ label: label as string, value, href: href as string }));
});
const growth = computed(() => {
  const labels: string[] = [], total: number[] = [], conv: number[] = [], meet: number[] = [];
  for (let w = 11; w >= 0; w--) {
    const end = Date.now() - w * 7 * DAY, start = end - 7 * DAY; labels.push(w ? `W-${w}` : "This week");
    total.push(net.contacts.filter((c) => Date.parse(c.created_at) <= end).length);
    conv.push(net.activities.filter((a) => !a.is_draft && /received/.test(a.type) && Date.parse(a.occurred_at) > start && Date.parse(a.occurred_at) <= end).length);
    meet.push(net.meetings.filter((m) => m.status === "completed" && Date.parse(m.starts_at) > start && Date.parse(m.starts_at) <= end).length);
  }
  return { labels, total, conv, meet };
});
const dist = ref<"industry" | "seniority" | "country">("industry");
const distRows = computed(() => {
  const m = new Map<string, number>();
  nlive.value.forEach((c) => { const k = (c[dist.value] as string | null)?.trim() || "Unknown"; m.set(k, (m.get(k) ?? 0) + 1); });
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([label, value]) => ({ label, value, color: "var(--c4)", note: `${Math.round((value / Math.max(1, nlive.value.length)) * 100)}% of network` }));
});
const sources = computed(() => {
  const m = new Map<string, { n: number; met: number }>();
  nlive.value.forEach((c) => { const k = c.source || "Unknown"; const e = m.get(k) ?? { n: 0, met: 0 }; e.n++; if (["met", "active"].includes(c.stage)) e.met++; m.set(k, e); });
  return [...m.entries()].map(([label, v]) => ({ label, value: Math.round((v.met / v.n) * 100), display: Math.round((v.met / v.n) * 100) + "%", note: `${v.n} contacts → ${v.met} meetings`, color: "var(--c1)" })).sort((a, b) => b.value - a.value).slice(0, 6);
});
const coverage = computed(() => net.orgs.filter((o) => o.target_status === "target").map((o) => {
  const cs = nlive.value.filter((c) => c.organization_id === o.id);
  return { ...o, exec: cs.filter((c) => /c-level|chief|vp|vice|director|head|managing|general manager|country/i.test(`${c.seniority ?? ""} ${c.title ?? ""}`)).length, ops: cs.filter((c) => /operation|infrastructure|engineering|service/i.test(`${c.functional_area ?? ""} ${c.title ?? ""}`)).length, hec: cs.filter((c) => c.hec_affiliation).length, rec: cs.filter((c) => c.categories.some((k) => /recruit|headhunt|search/i.test(k))).length, apps: live.value.filter((j) => j.company_name.toLowerCase() === o.name.toLowerCase()).length };
}).slice(0, 8));
</script>

<template>
  <header class="mh-topbar">
    <div class="mh-row" style="gap:12px"><span class="mh-h3">Command Center</span><span class="mh-small mh-mono mh-hide-sm">{{ new Date().toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" }) }}</span></div>
    <div class="mh-row" style="gap:8px"><RouterLink to="/opportunities?new=1" class="mh-btn mh-btn--primary mh-btn--sm"><Icon name="plus" :size="14" />New opportunity</RouterLink></div>
  </header>
  <div class="mh-content">
    <div class="mh-reveal" style="display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap">
      <div style="display:flex;flex-direction:column;gap:6px"><h1 class="mh-h1">{{ greeting() }}, {{ first }}.</h1><p class="mh-sub">{{ today.length ? `${today.length} move${today.length > 1 ? "s" : ""} will push your search forward today.` : "Nothing urgent today — a good moment to build relationships." }}</p></div>
      <div class="mh-seg" role="group" aria-label="Period"><button :class="{ 'is-on': range === 30 }" @click="range = 30">30 days</button><button :class="{ 'is-on': range === 90 }" @click="range = 90">90 days</button><button :class="{ 'is-on': range === 365 }" @click="range = 365">12 months</button></div>
    </div>
    <p v-if="jobs.error || net.error" class="mh-error" role="alert">{{ jobs.error || net.error }}</p>

    <div class="mh-tabs" role="tablist" aria-label="Dashboards">
      <button role="tab" class="mh-tab" :class="{ 'is-on': tab === 'jobs' }" :aria-selected="tab === 'jobs'" @click="tab = 'jobs'"><Icon name="briefcase" :size="15" />Job search</button>
      <button role="tab" class="mh-tab" :class="{ 'is-on': tab === 'net' }" :aria-selected="tab === 'net'" @click="tab = 'net'"><Icon name="network" :size="15" />Networking<span v-if="net.dueCount" class="mh-nav-count is-hot mh-mono">{{ net.dueCount }} due</span></button>
    </div>

    <template v-if="tab === 'jobs'">
      <InsightsPanel title="Daily briefing" scope="jobs" :insights="jobAi.insights" :facts="jobAi.facts" :source="`${jobs.jobs.length} opportunities and ${jobs.interviews.length} interviews`" />
      <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr));gap:14px" aria-label="Key metrics">
        <RouterLink v-for="(k, i) in kpis" :key="k.label" :to="k.href" class="mh-card mh-card--lift mh-kpi mh-reveal" :style="{ '--d': i + 2, color: 'inherit' }">
          <div class="mh-row" style="justify-content:space-between"><span class="mh-eyebrow">{{ k.label }}</span><span class="mh-tipwrap" tabindex="0" :aria-label="k.how" style="display:inline-flex;color:var(--tx-3)"><Icon name="info" :size="14" /><span class="mh-tip" style="white-space:normal;width:220px;left:auto;right:-8px;transform:none;color:var(--tx-2)">{{ k.how }}</span></span></div>
          <div class="mh-row" style="justify-content:space-between;align-items:flex-end"><div style="display:flex;flex-direction:column;gap:8px"><span class="mh-kpi-value">{{ k.value }}</span><span class="mh-small">{{ k.note }}</span></div><Spark v-if="k.spark.length" :values="k.spark" /></div>
        </RouterLink>
      </section>
      <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
        <div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:20px">
          <section class="mh-card mh-reveal" style="--d:3"><div class="mh-card-head"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Search funnel</h2><span class="mh-small">Applications sent in the period · stage reached</span></div></div><BarList :rows="funnel" :label-width="100" /></section>
          <section class="mh-card mh-reveal" style="--d:4"><div class="mh-card-head"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Weekly momentum</h2><span class="mh-small">Last 12 weeks · count per week</span></div></div><Columns :labels="weeks.labels" :series="weeks.series" /></section>
          <section class="mh-card mh-card--flush mh-reveal" style="--d:5">
            <div class="mh-card-head" style="padding:20px 20px 0"><h2 class="mh-h2">Needs attention</h2><RouterLink to="/opportunities" class="mh-link" style="font-size:13px">All opportunities →</RouterLink></div>
            <div class="mh-tablewrap"><table class="mh-table"><thead><tr><th>Opportunity</th><th>Stage</th><th>Signal</th><th><span class="mh-sr">Open</span></th></tr></thead><tbody>
              <tr v-for="j in attention" :key="j.id"><td><RouterLink :to="`/opportunities/${j.id}`" class="mh-row" style="gap:12px;color:inherit"><span class="mh-logo mh-logo--sm">{{ companyMark(j.company_name) }}</span><span style="display:flex;flex-direction:column;min-width:0"><b style="font-weight:600">{{ j.job_title }}</b><span class="mh-small">{{ j.company_name }}{{ j.location ? " · " + j.location : "" }}</span></span></RouterLink></td><td><span :class="statusBadge[j.status]">{{ statusLabel[j.status] }}</span></td><td><span :class="j.signalCls">{{ j.signal }}</span></td><td><span class="mh-row-go">→</span></td></tr>
              <tr v-if="!attention.length"><td colspan="4" class="mh-small">All clear.</td></tr>
            </tbody></table></div>
          </section>
        </div>
        <aside style="flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:20px">
          <section class="mh-card mh-reveal" style="--d:3">
            <div class="mh-card-head" style="margin-bottom:10px"><h2 class="mh-h2">Today</h2><span class="mh-small mh-mono">~{{ today.length * 4 }} min</span></div>
            <ul style="list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:4px">
              <li v-for="t in today" :key="t.id" class="mh-row" style="align-items:flex-start;gap:12px;padding:9px 8px;border-radius:10px">
                <button :aria-label="`Mark done: ${t.title}`" :disabled="busyIds.has(t.id)" style="width:22px;height:22px;margin-top:1px;border-radius:7px;border:1.5px solid var(--line-2);background:transparent;cursor:pointer;flex:none" @click="complete(t)" />
                <span style="display:flex;flex-direction:column;gap:3px;min-width:0"><span>{{ t.title }}</span><span class="mh-row" style="gap:8px"><span :class="t.badge">{{ t.kind }}</span><span class="mh-small">{{ t.meta }}</span></span></span>
              </li>
              <li v-if="!today.length" class="mh-small">Nothing due today.</li>
            </ul>
          </section>
          <section class="mh-card mh-reveal" style="--d:4">
            <div class="mh-card-head"><h2 class="mh-h2">Up next</h2></div>
            <div class="mh-tl">
              <RouterLink v-for="g in agenda" :key="g.to + g.when" :to="g.to" class="mh-tl-item" style="color:inherit">
                <span class="mh-tl-dot" :style="{ color: g.color }"><span style="width:8px;height:8px;border-radius:50%;background:currentColor" /></span>
                <span style="display:flex;flex-direction:column;gap:4px;min-width:0"><span class="mh-mono mh-small" style="color:var(--tx-2)">{{ fmtDate(g.when, { weekday: true, time: true, tz: g.tz }) }}</span><span style="font-weight:600">{{ g.title }}</span><span :class="g.badge" style="align-self:flex-start">{{ g.kind }}</span></span>
              </RouterLink>
              <p v-if="!agenda.length" class="mh-small" style="margin:0">No interviews or meetings scheduled.</p>
            </div>
          </section>
          <RouterLink v-if="topDiscovered.length" to="/opportunities?filter=discovered" class="mh-card mh-card--lift mh-reveal" style="--d:5;display:flex;flex-direction:column;gap:14px;color:inherit">
            <div class="mh-row" style="justify-content:space-between"><span class="mh-eyebrow">Discovered</span><span class="mh-badge is-ai">{{ jobs.discovered.length }} to decide</span></div>
            <div v-for="j in topDiscovered" :key="j.id" class="mh-row" style="gap:12px"><Ring :value="j.match_score ?? 0" :label="j.match_score ?? '—'" size="sm" /><span style="display:flex;flex-direction:column;min-width:0"><b class="mh-truncate" style="font-weight:600">{{ j.job_title }}</b><span class="mh-small">{{ j.company_name }}</span></span></div>
          </RouterLink>
        </aside>
      </div>
    </template>

    <template v-else>
      <InsightsPanel title="Networking intelligence" scope="network" :insights="netAi.insights" :facts="netAi.facts" :source="`${net.live.length} contacts and ${net.activities.length} interactions`" />
      <section style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(176px,100%),1fr));gap:12px" aria-label="Networking KPIs">
        <RouterLink v-for="(k, i) in netKpis" :key="k.label" :to="k.href" class="mh-card mh-card--lift mh-reveal" :style="{ '--d': i % 6, color: 'inherit', padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: '8px' }"><span class="mh-eyebrow" style="font-size:10px">{{ k.label }}</span><span class="mh-kpi-value" style="font-size:24px">{{ k.value }}</span></RouterLink>
      </section>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(460px,100%),1fr));gap:20px">
        <section class="mh-card mh-reveal"><div class="mh-card-head"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Network growth</h2><span class="mh-small">Total contacts at the end of each week</span></div></div><Columns :labels="growth.labels" :series="[{ name: 'Total contacts', color: 'var(--c1)', values: growth.total }]" /></section>
        <section class="mh-card mh-reveal"><div class="mh-card-head"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Conversations &amp; meetings</h2><span class="mh-small">Per week · last 12 weeks</span></div></div><Columns :labels="growth.labels" :series="[{ name: 'Replies received', color: 'var(--c2)', values: growth.conv }, { name: 'Meetings held', color: 'var(--c3)', values: growth.meet }]" /></section>
        <section class="mh-card mh-reveal"><div class="mh-card-head"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Source effectiveness</h2><span class="mh-small">Share of contacts that reached a meeting</span></div></div><BarList :rows="sources" /></section>
        <section class="mh-card mh-reveal"><div class="mh-card-head"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Who is in your network</h2><span class="mh-small">{{ net.live.length }} contacts</span></div><div class="mh-seg"><button :class="{ 'is-on': dist === 'industry' }" @click="dist = 'industry'">Industry</button><button :class="{ 'is-on': dist === 'seniority' }" @click="dist = 'seniority'">Seniority</button><button :class="{ 'is-on': dist === 'country' }" @click="dist = 'country'">Geography</button></div></div><BarList :rows="distRows" /></section>
      </div>
      <section class="mh-card mh-card--flush mh-reveal">
        <div class="mh-card-head" style="padding:20px 20px 0"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Target company coverage</h2><span class="mh-small">Known relationships by type — not a share of the company</span></div><RouterLink to="/networking/organizations" class="mh-link" style="font-size:13px">All organizations →</RouterLink></div>
        <div class="mh-tablewrap"><table class="mh-table"><thead><tr><th>Organization</th><th>Executive</th><th>Operations</th><th>HEC</th><th>Recruiting</th><th>Applications</th></tr></thead><tbody>
          <tr v-for="o in coverage" :key="o.id"><td><RouterLink :to="`/networking/organizations/${o.id}`" class="mh-row" style="gap:10px;color:inherit"><span class="mh-logo mh-logo--sm">{{ companyMark(o.name) }}</span><b style="font-weight:600">{{ o.name }}</b></RouterLink></td><td class="mh-mono" :style="{ color: o.exec ? undefined : 'var(--bad)' }">{{ o.exec }}</td><td class="mh-mono">{{ o.ops }}</td><td class="mh-mono">{{ o.hec }}</td><td class="mh-mono">{{ o.rec }}</td><td class="mh-mono">{{ o.apps }}</td></tr>
          <tr v-if="!coverage.length"><td colspan="6" class="mh-small">Mark organizations as targets to track coverage.</td></tr>
        </tbody></table></div>
      </section>
    </template>
  </div>
</template>
