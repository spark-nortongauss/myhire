<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "@web/components/Icon.vue";
import Ring from "@web/components/Ring.vue";
import Drawer from "@web/components/Drawer.vue";
import { useJobs } from "@web/stores/jobs";
import { useNet } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { api } from "@web/lib/api";
import { companyMark, daysSince, statusBadge, statusLabel, workModeLabel } from "@web/lib/format";
import type { CvVersion, Job, JobStatus } from "@web/lib/types";

const jobs = useJobs(), net = useNet(), ui = useUi(), route = useRoute(), router = useRouter();
jobs.load(); net.load();
const view = ref<"board" | "table">("board");
const filter = ref(String(route.query.filter ?? "all"));
const q = ref(""), byMatch = ref(false), over = ref<string | null>(null), moved = ref<string | null>(null);
const selected = ref<Set<string>>(new Set());
const LANES: { key: JobStatus | "closed"; title: string; dot: string; empty: string }[] = [
  { key: "not_applied", title: "Discovered", dot: "var(--bad)", empty: "Scheduled searches drop matches here." },
  { key: "applied", title: "Applied", dot: "var(--primary-hi)", empty: "Drag a discovered role here once you apply." },
  { key: "proposal", title: "Proposal", dot: "var(--c4)", empty: "Recruiter approaches land here." },
  { key: "interview", title: "Interview", dot: "var(--good)", empty: "Your next panel will show up here." },
  { key: "offer", title: "Offer", dot: "var(--ai)", empty: "Offers land here." },
  { key: "closed", title: "Closed", dot: "var(--tx-3)", empty: "Rejected, no answer or withdrawn." },
];
const CLOSED: JobStatus[] = ["rejected", "no_answer", "withdrawn"];
const showClosed = ref(false);
const visible = computed(() => {
  const s = q.value.toLowerCase();
  let rows = jobs.jobs.filter((j) => (filter.value === "archived" ? j.archived : !j.archived) && (!s || `${j.job_title} ${j.company_name} ${j.location ?? ""}`.toLowerCase().includes(s)) &&
    (filter.value === "all" || filter.value === "archived" || (filter.value === "active" && ["applied", "proposal", "interview"].includes(j.status)) || (filter.value === "discovered" && j.status === "not_applied") || (filter.value === "interview" && j.status === "interview")));
  if (byMatch.value) rows = [...rows].sort((a, b) => (b.match_score ?? -1) - (a.match_score ?? -1));
  return rows;
});
const contactsAt = (company: string) => net.live.filter((c) => (c.organization_name ?? net.orgById(c.organization_id)?.name ?? "").toLowerCase() === company.toLowerCase()).length;
const signal = (j: Job) => {
  const d = daysSince(j.last_activity_at ?? j.applied_at ?? j.created_at) ?? 0;
  if (j.status === "not_applied") { const dd = daysSince(j.created_at) ?? 0; return { text: dd ? `Discovered ${dd}d ago` : "Discovered today", cls: dd <= 3 ? "mh-badge is-violet" : "mh-badge" }; }
  if (j.status === "applied" && d > 21) return { text: `Follow-up due · ${d}d`, cls: "mh-badge is-warn" };
  const iv = jobs.upcomingInterviews.find((i) => i.job_application_id === j.id);
  if (iv) return { text: `Interview ${new Date(iv.starts_at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric" })}`, cls: "mh-badge is-good" };
  return { text: d ? `Updated ${d}d ago` : "Updated today", cls: "mh-badge" };
};
const lanes = computed(() => LANES.map((l) => {
  const cards = visible.value.filter((j) => (l.key === "closed" ? CLOSED.includes(j.status) : j.status === l.key));
  return { ...l, cards, open: l.key !== "closed" || showClosed.value };
}));
const counts = computed(() => ({
  all: jobs.jobs.filter((j) => !j.archived).length, active: jobs.active.length, discovered: jobs.discovered.length,
  interview: jobs.jobs.filter((j) => !j.archived && j.status === "interview").length, archived: jobs.jobs.filter((j) => j.archived).length,
}));
let dragId = "";
async function move(id: string, status: JobStatus) {
  const j = jobs.byId(id); if (!j || j.status === status) return;
  try { await jobs.setStatus(id, status); moved.value = id; setTimeout(() => (moved.value = null), 500); ui.toast(`${j.company_name} → ${statusLabel[status]}`); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not update the stage.", "error"); }
}
function drop(lane: string) { over.value = null; if (dragId && lane !== "closed") move(dragId, lane as JobStatus); else if (dragId) move(dragId, "rejected"); dragId = ""; }
async function bulkArchive(archived: boolean) {
  try { await jobs.setArchived([...selected.value], archived); ui.toast(archived ? "Archived." : "Restored."); selected.value = new Set(); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not update.", "error"); }
}

// New opportunity drawer — uses the existing /api/import route (preview first, then create)
const drawer = ref(false), entry = ref<"url" | "paste">("url"), url = ref(""), pasted = ref(""), cvId = ref(""), cvs = ref<CvVersion[]>([]);
const step = ref<"input" | "busy" | "preview" | "saving">("input");
const preview = ref<{ title?: string; company?: string; location?: string; matchScore?: number | null; duplicate?: boolean; duplicateAgeDays?: number | null } | null>(null);
const importError = ref("");
async function openDrawer() {
  drawer.value = true; step.value = "input"; preview.value = null; importError.value = "";
  if (!cvs.value.length) { try { cvs.value = (await api<{ cvs: CvVersion[] }>("/api/cvs")).cvs; cvId.value = cvs.value.find((c) => c.isDefault)?.id ?? cvs.value[0]?.id ?? ""; } catch { /* optional */ } }
}
async function analyze() {
  importError.value = ""; step.value = "busy";
  try {
    const r = await api<{ preview: typeof preview.value }>("/api/import", { url: url.value, content: entry.value === "paste" ? pasted.value : "", cvId: cvId.value || undefined, previewOnly: true });
    preview.value = r.preview; step.value = "preview";
  } catch (e) { importError.value = e instanceof Error ? e.message : "Import failed."; step.value = "input"; }
}
async function create(bypass = false) {
  importError.value = ""; step.value = "saving";
  try {
    const r = await api<{ jobId: string | null }>("/api/import", { url: url.value, content: entry.value === "paste" ? pasted.value : "", cvId: cvId.value || undefined, bypassDuplicateCheck: bypass || Boolean(preview.value?.duplicate) });
    await jobs.load(true); drawer.value = false; url.value = ""; pasted.value = "";
    ui.toast("Opportunity added.");
    if (r.jobId) router.push(`/opportunities/${r.jobId}`);
  } catch (e) { importError.value = e instanceof Error ? e.message : "Could not add the opportunity."; step.value = "preview"; }
}
onMounted(() => { if (route.query.new === "1") openDrawer(); });
</script>

<template>
  <header class="mh-topbar">
    <div class="mh-row" style="gap:12px"><span class="mh-h3">Opportunities</span><span class="mh-small mh-hide-sm">{{ counts.active }} active · {{ counts.interview }} interviewing</span></div>
    <div class="mh-row" style="gap:8px">
      <label class="mh-search mh-hide-sm" style="width:280px"><span class="mh-sr">Search opportunities</span><Icon name="search" :size="15" /><input v-model="q" class="mh-input" style="min-height:34px" placeholder="Company, role, location" /></label>
      <button class="mh-btn mh-btn--primary mh-btn--sm" @click="openDrawer"><Icon name="plus" :size="14" />New opportunity</button>
    </div>
  </header>
  <div class="mh-content" style="max-width:none">
    <div class="mh-reveal" style="display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap">
      <div style="display:flex;flex-direction:column;gap:6px"><h1 class="mh-h1">Opportunities</h1><p class="mh-sub">Every role from discovery to offer. Drag a card or use “Move to” — status never changes on its own.</p></div>
      <div class="mh-seg" role="group" aria-label="View"><button :class="{ 'is-on': view === 'board' }" @click="view = 'board'"><Icon name="board" :size="14" />Board</button><button :class="{ 'is-on': view === 'table' }" @click="view = 'table'"><Icon name="list" :size="14" />Table</button></div>
    </div>
    <div class="mh-row" style="gap:8px;flex-wrap:wrap">
      <button v-for="c in ([['all','All'],['active','Active'],['discovered','Discovered'],['interview','Interviewing'],['archived','Archived']] as const)" :key="c[0]" class="mh-chip" :class="{ 'is-on': filter === c[0] }" @click="filter = c[0]">{{ c[1] }} <span class="mh-mono" style="color:var(--tx-3)">{{ counts[c[0]] }}</span></button>
      <span style="flex:1" />
      <button class="mh-btn mh-btn--ai mh-btn--sm" @click="byMatch = !byMatch"><Icon name="sparkle" :size="13" />{{ byMatch ? "Sorted by AI match" : "Sort by AI match" }}</button>
    </div>
    <p v-if="jobs.error" class="mh-error">{{ jobs.error }}</p>

    <div v-if="view === 'board'" class="mh-board mh-scroll">
      <section v-for="l in lanes" :key="l.key" class="mh-lane" :class="{ 'is-over': over === l.key }" :aria-label="l.title" @dragover.prevent="over = l.key" @dragleave="over = null" @drop.prevent="drop(l.key)">
        <div class="mh-lane-head">
          <span :style="{ width: '8px', height: '8px', borderRadius: '50%', background: l.dot }" /><span style="font-weight:600;font-size:13px">{{ l.title }}</span><span class="mh-nav-count mh-mono" style="margin-left:0">{{ l.cards.length }}</span>
          <button v-if="l.key === 'closed'" class="mh-btn mh-btn--ghost mh-btn--sm" style="margin-left:auto;min-height:26px" @click="showClosed = !showClosed">{{ showClosed ? "Hide" : "Show" }}</button>
        </div>
        <template v-if="l.open">
          <article v-for="j in l.cards" :key="j.id" class="mh-kcard" :class="{ 'is-moving': moved === j.id }" draggable="true" @dragstart="dragId = j.id">
            <div class="mh-row" style="align-items:flex-start;gap:10px">
              <span class="mh-logo mh-logo--sm">{{ companyMark(j.company_name) }}</span>
              <div style="display:flex;flex-direction:column;gap:2px;min-width:0;flex:1"><RouterLink :to="`/opportunities/${j.id}`" style="font-weight:600;font-size:13.5px;line-height:1.3;color:var(--tx-1)">{{ j.job_title }}</RouterLink><span class="mh-small mh-truncate">{{ j.company_name }}{{ j.location ? " · " + j.location : "" }}</span></div>
              <Ring v-if="j.match_score != null" :value="j.match_score" size="sm" />
            </div>
            <div class="mh-row" style="gap:6px;flex-wrap:wrap">
              <span :class="signal(j).cls">{{ signal(j).text }}</span>
              <span class="mh-badge no-dot">{{ workModeLabel[j.work_mode ?? "unknown"] ?? "Work mode TBC" }}</span>
              <RouterLink v-if="contactsAt(j.company_name)" to="/networking/contacts" class="mh-badge is-ai">{{ contactsAt(j.company_name) }} contact{{ contactsAt(j.company_name) > 1 ? "s" : "" }} inside</RouterLink>
            </div>
            <div class="mh-row" style="justify-content:space-between;padding-top:8px;border-top:1px solid var(--line);font-size:12px;gap:8px">
              <span class="mh-mono" style="color:var(--tx-3)">{{ j.salary_text || "Salary TBC" }}</span>
              <label class="mh-row" style="gap:4px"><span class="mh-sr">Move {{ j.job_title }} to</span>
                <select class="mh-select" style="min-height:28px;padding:0 6px;font-size:11.5px;width:118px" :value="j.status" @change="move(j.id, ($event.target as HTMLSelectElement).value as JobStatus)">
                  <option v-for="(label, k) in statusLabel" :key="k" :value="k">{{ label }}</option>
                </select>
              </label>
            </div>
          </article>
          <div v-if="!l.cards.length" style="border:1px dashed var(--line-2);border-radius:12px;padding:20px 14px;text-align:center" class="mh-small">{{ l.empty }}</div>
        </template>
      </section>
    </div>

    <section v-else class="mh-card mh-card--flush">
      <div v-if="selected.size" class="mh-row" style="gap:10px;padding:12px 16px;background:var(--primary-soft);flex-wrap:wrap"><b style="font-weight:600">{{ selected.size }} selected</b><span style="flex:1" /><button class="mh-btn mh-btn--sm" @click="bulkArchive(filter !== 'archived')">{{ filter === "archived" ? "Restore" : "Archive" }}</button><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="selected = new Set()">Clear</button></div>
      <div class="mh-tablewrap"><table class="mh-table">
        <thead><tr><th style="width:36px"><span class="mh-sr">Select</span></th><th>Company &amp; role</th><th>Stage</th><th>Match</th><th>Signal</th><th>Salary</th><th>Contacts</th></tr></thead>
        <tbody>
          <tr v-for="j in visible" :key="j.id">
            <td><input type="checkbox" class="mh-check" :aria-label="`Select ${j.company_name}`" :checked="selected.has(j.id)" @change="selected.has(j.id) ? selected.delete(j.id) : selected.add(j.id); selected = new Set(selected)" /></td>
            <td><RouterLink :to="`/opportunities/${j.id}`" class="mh-row" style="gap:12px;color:inherit"><span class="mh-logo mh-logo--sm">{{ companyMark(j.company_name) }}</span><span style="display:flex;flex-direction:column;min-width:0"><b style="font-weight:600">{{ j.job_title }}</b><span class="mh-small">{{ j.company_name }}{{ j.location ? " · " + j.location : "" }}</span></span></RouterLink></td>
            <td><span :class="statusBadge[j.status]">{{ statusLabel[j.status] }}</span></td>
            <td><span v-if="j.match_score != null" class="mh-row" style="gap:8px"><span class="mh-bar" style="width:56px"><i :style="{ width: j.match_score + '%', background: 'var(--ai)' }" /></span><span class="mh-mono" style="font-size:12.5px">{{ j.match_score }}</span></span><span v-else class="mh-small">—</span></td>
            <td><span :class="signal(j).cls">{{ signal(j).text }}</span></td>
            <td class="mh-mono" style="color:var(--tx-2);font-size:12.5px;white-space:nowrap">{{ j.salary_text || "—" }}</td>
            <td class="mh-mono" style="color:var(--tx-2)">{{ contactsAt(j.company_name) || "—" }}</td>
          </tr>
          <tr v-if="!visible.length"><td colspan="7"><div class="mh-empty"><b>No opportunities here</b><span class="mh-small">Adjust filters or add a new opportunity.</span></div></td></tr>
        </tbody>
      </table></div>
      <div class="mh-small" style="padding:12px 16px;display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px"><span>{{ visible.length }} opportunities</span><span>Applications older than 21 days are flagged for follow-up; their status is unchanged.</span></div>
    </section>
  </div>

  <Drawer v-if="drawer" title="New opportunity" @close="drawer = false">
    <div class="mh-seg" style="align-self:flex-start"><button :class="{ 'is-on': entry === 'url' }" @click="entry = 'url'">Import from URL</button><button :class="{ 'is-on': entry === 'paste' }" @click="entry = 'paste'">Paste description</button></div>
    <label class="mh-field">Job posting URL (required)<input v-model="url" class="mh-input" type="url" placeholder="https://" /></label>
    <label v-if="entry === 'paste'" class="mh-field">Job description<textarea v-model="pasted" class="mh-textarea" style="min-height:160px" placeholder="Paste the full posting" /></label>
    <label class="mh-field">CV to match against<select v-model="cvId" class="mh-select"><option value="">No CV</option><option v-for="c in cvs" :key="c.id" :value="c.id">{{ c.name }}{{ c.isDefault ? " (default)" : "" }}</option></select></label>
    <button v-if="step === 'input'" class="mh-btn mh-btn--ai" :disabled="!url.trim() || (entry === 'paste' && !pasted.trim())" @click="analyze"><Icon name="sparkle" :size="14" />Analyze posting</button>
    <div v-if="step === 'busy' || step === 'saving'" class="mh-ai" style="display:flex;flex-direction:column;gap:10px"><span class="mh-ai-tag">{{ step === "busy" ? "Reading the posting" : "Creating the opportunity" }}</span><span class="mh-small mh-caret">Extracting title, company, location and requirements</span><div class="mh-shimmer" style="height:12px;width:70%" /><div class="mh-shimmer" style="height:12px;width:50%" /></div>
    <div v-if="step === 'preview' && preview" class="mh-ai" style="display:flex;flex-direction:column;gap:16px">
      <div class="mh-row" style="gap:14px"><Ring :value="preview.matchScore ?? 0" :label="preview.matchScore ?? '—'" /><div style="display:flex;flex-direction:column;gap:3px"><span class="mh-ai-tag" style="align-self:flex-start">Profile match</span><b style="font-weight:600">{{ preview.title || "Role" }} · {{ preview.company || "Company" }}</b><span class="mh-small">{{ preview.location || "Location to confirm" }}</span></div></div>
      <div v-if="preview.duplicate" class="mh-well" style="display:flex;gap:10px;align-items:flex-start;background:var(--warn-soft);border-color:transparent"><Icon name="alert" :size="16" style="color:var(--warn);flex:none;margin-top:2px" /><span style="font-size:13px"><b style="color:var(--warn)">Possible duplicate.</b> You already track this role{{ preview.duplicateAgeDays != null ? ` (${preview.duplicateAgeDays} days ago)` : "" }}.</span></div>
      <div class="mh-row" style="gap:8px;justify-content:flex-end;flex-wrap:wrap"><button class="mh-btn mh-btn--ghost" @click="step = 'input'">Back</button><button class="mh-btn mh-btn--primary" @click="create(Boolean(preview.duplicate))">{{ preview.duplicate ? "Add anyway" : "Add opportunity" }}</button></div>
    </div>
    <p v-if="importError" class="mh-error" role="alert">{{ importError }}</p>
    <p class="mh-small" style="margin:0">Some sites block automated reading. If import fails, paste the description — nothing is lost.</p>
  </Drawer>
</template>
