<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "@web/components/Icon.vue";
import Ring from "@web/components/Ring.vue";
import { supabase, currentUserId } from "@web/lib/supabase";
import { api, ApiError } from "@web/lib/api";
import { useJobs } from "@web/stores/jobs";
import { useUi } from "@web/stores/ui";
import { companyMark, fmtDate, safeUrl } from "@web/lib/format";
import type { CvVersion } from "@web/lib/types";

interface Search { id: string; keywords: string; status: string; error: string | null; country: string | null; location: string | null; remote_only: boolean; date_posted: string; total_results: number; created_at: string; }
interface Result { id: string; job_title: string | null; employer_name: string | null; employer_logo: string | null; job_publisher: string | null; job_employment_type: string | null; job_is_remote: boolean | null; job_location: string | null; job_posted_at: string | null; job_salary: string | null; job_description: string | null; job_apply_link: string | null; job_google_link: string | null; match_score: number | null; }

const route = useRoute(), router = useRouter(), jobs = useJobs(), ui = useUi();
jobs.load();
const cvs = ref<CvVersion[]>([]), searches = ref<Search[]>([]), results = ref<Result[]>([]);
const active = ref<string>(String(route.query.search ?? "")), busy = ref(false), loadingResults = ref(false);
const form = ref({ cvId: "", roleKeywords: "", country: "FR", location: "", remoteOnly: false, datePosted: "week", employmentTypes: ["FULLTIME"] as string[] });
const DATES = [["today", "Today"], ["3days", "3 days"], ["week", "This week"], ["month", "This month"], ["all", "Any time"]];
const TYPES = [["FULLTIME", "Full-time"], ["CONTRACTOR", "Contract"], ["PARTTIME", "Part-time"]];

async function loadSearches() {
  const uid = await currentUserId();
  const { data } = await supabase.from("job_finder_searches").select("id,keywords,status,error,country,location,remote_only,date_posted,total_results,created_at").eq("user_id", uid).order("created_at", { ascending: false }).limit(20);
  searches.value = (data ?? []) as Search[];
  if (!active.value && searches.value[0]) active.value = searches.value[0].id;
}
async function loadResults(id: string) {
  if (!id) { results.value = []; return; }
  loadingResults.value = true;
  const uid = await currentUserId();
  const { data } = await supabase.from("job_finder_results").select("id,job_title,employer_name,employer_logo,job_publisher,job_employment_type,job_is_remote,job_location,job_posted_at,job_salary,job_description,job_apply_link,job_google_link,match_score").eq("user_id", uid).eq("search_id", id).order("match_score", { ascending: false, nullsFirst: false });
  results.value = (data ?? []) as Result[]; loadingResults.value = false;
}
watch(active, (id) => { loadResults(id); if (route.query.search !== id) router.replace({ query: id ? { search: id } : {} }); });
onMounted(async () => {
  try { cvs.value = (await api<{ cvs: CvVersion[] }>("/api/cvs")).cvs; form.value.cvId = cvs.value.find((c) => c.isDefault)?.id ?? cvs.value[0]?.id ?? ""; } catch { /* no CV yet */ }
  await loadSearches(); if (active.value) loadResults(active.value);
});

async function run() {
  if (!form.value.cvId || form.value.roleKeywords.trim().length < 2) return;
  busy.value = true;
  try {
    const r = await api<{ searchId: string; totalResults: number }>("/api/job-finder/search", { ...form.value, roleKeywords: form.value.roleKeywords.trim(), country: form.value.country.trim(), location: form.value.location.trim() || undefined });
    ui.toast(`${r.totalResults} roles found.`); await loadSearches(); active.value = r.searchId;
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Search failed", "error"); } finally { busy.value = false; }
}

const sort = ref<"match" | "recent">("match"), remoteOnly = ref(false), q = ref("");
const known = computed(() => new Set(jobs.jobs.map((j) => (j.job_url ?? "").split("?")[0]).filter(Boolean)));
const isSaved = (r: Result) => !!r.job_apply_link && known.value.has(r.job_apply_link.split("?")[0]);
const shown = computed(() => {
  const term = q.value.trim().toLowerCase();
  const list = results.value.filter((r) => (!remoteOnly.value || r.job_is_remote) && (!term || `${r.job_title} ${r.employer_name} ${r.job_location}`.toLowerCase().includes(term)));
  return sort.value === "match" ? list : [...list].sort((a, b) => (b.job_posted_at ?? "").localeCompare(a.job_posted_at ?? ""));
});
const avg = computed(() => { const m = results.value.map((r) => r.match_score).filter((x): x is number => x != null); return m.length ? Math.round(m.reduce((a, b) => a + b, 0) / m.length) : null; });
const strong = computed(() => results.value.filter((r) => (r.match_score ?? 0) >= 70).length);

const open = ref<string | null>(null), saving = ref<string | null>(null);
async function save(r: Result, bypass = false) {
  const url = safeUrl(r.job_apply_link) ?? safeUrl(r.job_google_link); if (!url) { ui.toast("This listing has no link to import.", "error"); return; }
  saving.value = r.id;
  try {
    const content = `Job title: ${r.job_title ?? ""}\nCompany: ${r.employer_name ?? ""}\nLocation: ${r.job_location ?? ""}\n\n${r.job_description ?? ""}`.slice(0, 30000);
    const res = await api<{ ok: boolean; jobId: string }>("/api/import", { url, cvId: form.value.cvId || undefined, content, bypassDuplicateCheck: bypass });
    await jobs.load(true); ui.toast("Saved to your pipeline as Discovered.");
    if (res.jobId) router.push(`/opportunities/${res.jobId}`);
  } catch (e) {
    if (e instanceof ApiError && e.status === 409) { if (confirm("This role is already in your pipeline. Save a second copy anyway?")) return save(r, true); }
    else ui.toast(e instanceof Error ? e.message : "Could not save", "error");
  } finally { saving.value = null; }
}
const label = (m: number | null) => (m == null ? "—" : m >= 80 ? "Strong" : m >= 60 ? "Good" : "Partial");
</script>

<template>
  <header class="mh-topbar">
    <div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Search the market</span><h1 class="mh-h1">Discover roles</h1></div>
    <RouterLink to="/opportunities?new=1" class="mh-btn mh-btn--sm"><Icon name="plus" :size="14" />Paste a link instead</RouterLink>
  </header>
  <div class="mh-content">
    <form class="mh-card mh-reveal" style="display:flex;flex-direction:column;gap:14px" @submit.prevent="run">
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(200px,100%),1fr));gap:12px">
        <label class="mh-field mh-span-2" style="grid-column:span 2">Role or keywords<input v-model="form.roleKeywords" class="mh-input" placeholder="e.g. COO, Operations Director, Supply chain VP" required minlength="2" /></label>
        <label class="mh-field">Match against CV<select v-model="form.cvId" class="mh-select" required><option value="" disabled>Choose a CV</option><option v-for="c in cvs" :key="c.id" :value="c.id">{{ c.name }}{{ c.isDefault ? " · default" : "" }}</option></select></label>
        <label class="mh-field">Country (ISO)<input v-model="form.country" class="mh-input mh-mono" maxlength="2" placeholder="FR" style="text-transform:uppercase" /></label>
        <label class="mh-field">City or region<input v-model="form.location" class="mh-input" placeholder="Paris" /></label>
      </div>
      <div class="mh-row" style="gap:14px;flex-wrap:wrap;justify-content:space-between">
        <div class="mh-row" style="gap:6px;flex-wrap:wrap">
          <button v-for="d in DATES" :key="d[0]" type="button" class="mh-chip" :class="{ 'is-on': form.datePosted === d[0] }" @click="form.datePosted = d[0]">{{ d[1] }}</button>
          <span style="width:1px;height:20px;background:var(--line)" aria-hidden="true" />
          <button v-for="t in TYPES" :key="t[0]" type="button" class="mh-chip" :class="{ 'is-on': form.employmentTypes.includes(t[0]) }" @click="form.employmentTypes = form.employmentTypes.includes(t[0]) ? form.employmentTypes.filter((x) => x !== t[0]) : [...form.employmentTypes, t[0]]">{{ t[1] }}</button>
          <label class="mh-row" style="gap:6px;font-size:13px"><input v-model="form.remoteOnly" type="checkbox" class="mh-check" />Remote only</label>
        </div>
        <button class="mh-btn mh-btn--primary" :disabled="busy || !form.cvId || form.roleKeywords.trim().length < 2"><Icon name="search" :size="14" />{{ busy ? "Searching the market…" : "Search" }}</button>
      </div>
      <p v-if="!cvs.length" class="mh-small" style="margin:0">Add a CV in <RouterLink to="/documents" class="mh-link">Documents</RouterLink> first — results are scored against it.</p>
    </form>

    <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
      <aside class="mh-card" style="flex:1 1 260px;min-width:0;display:flex;flex-direction:column;gap:6px;padding:14px">
        <span class="mh-eyebrow" style="padding:4px 6px 8px">Recent searches</span>
        <button v-for="s in searches" :key="s.id" class="mh-nav-item" :class="{ 'is-active': active === s.id }" style="flex-direction:column;align-items:flex-start;gap:2px;height:auto;padding:10px" @click="active = s.id">
          <span class="mh-truncate" style="font-weight:600;max-width:100%">{{ s.keywords }}</span>
          <span class="mh-small">{{ fmtDate(s.created_at) }} · {{ s.status === "completed" ? `${s.total_results} roles` : s.status }}{{ s.location ? ` · ${s.location}` : s.country ? ` · ${s.country}` : "" }}</span>
        </button>
        <p v-if="!searches.length" class="mh-small" style="margin:6px">Your searches will appear here.</p>
      </aside>

      <section style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:14px">
        <div v-if="results.length" class="mh-row" style="gap:10px;flex-wrap:wrap;justify-content:space-between">
          <div class="mh-row" style="gap:16px"><span class="mh-small"><b class="mh-num" style="font-size:18px;color:var(--tx-1)">{{ results.length }}</b> roles</span><span class="mh-small"><b class="mh-num" style="font-size:18px;color:var(--good)">{{ strong }}</b> strong matches</span><span v-if="avg != null" class="mh-small">avg match <b class="mh-mono" style="color:var(--tx-1)">{{ avg }}%</b></span></div>
          <div class="mh-row" style="gap:8px;flex-wrap:wrap"><input v-model="q" class="mh-input" style="min-height:34px;width:200px" placeholder="Filter results" aria-label="Filter results" /><label class="mh-row" style="gap:6px;font-size:13px"><input v-model="remoteOnly" type="checkbox" class="mh-check" />Remote</label><div class="mh-seg"><button :class="{ 'is-on': sort === 'match' }" @click="sort = 'match'">Best match</button><button :class="{ 'is-on': sort === 'recent' }" @click="sort = 'recent'">Newest</button></div></div>
        </div>
        <template v-if="loadingResults"><div v-for="n in 4" :key="n" class="mh-shimmer" style="height:96px;border-radius:16px" /></template>
        <article v-for="(r, i) in shown" v-else :key="r.id" class="mh-card mh-card--lift mh-reveal" :style="{ '--d': Math.min(i, 8), padding: '16px 18px', display: 'flex', flexDirection: 'column', gap: '10px' }">
          <div class="mh-row" style="gap:14px;align-items:flex-start">
            <img v-if="safeUrl(r.employer_logo)" :src="safeUrl(r.employer_logo)!" alt="" class="mh-logo" style="object-fit:contain;background:#fff;padding:4px" loading="lazy" referrerpolicy="no-referrer" />
            <span v-else class="mh-logo">{{ companyMark(r.employer_name ?? "?") }}</span>
            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">
              <b style="font-weight:600;font-size:15px">{{ r.job_title }}</b>
              <span class="mh-small">{{ r.employer_name }} · {{ r.job_location || "Location TBC" }}{{ r.job_is_remote ? " · Remote" : "" }}{{ r.job_posted_at ? ` · ${r.job_posted_at}` : "" }}{{ r.job_publisher ? ` · via ${r.job_publisher}` : "" }}</span>
              <span v-if="r.job_salary" class="mh-mono" style="font-size:12.5px;color:var(--tx-2)">{{ r.job_salary }}</span>
            </div>
            <div class="mh-row" style="gap:10px"><div style="display:flex;flex-direction:column;align-items:flex-end;gap:2px" class="mh-hide-sm"><span class="mh-eyebrow">{{ label(r.match_score) }}</span></div><Ring :value="r.match_score ?? 0" :label="r.match_score ?? '—'" size="sm" /></div>
          </div>
          <p v-if="open === r.id" style="margin:0;font-size:13.5px;color:var(--tx-2);line-height:1.65;white-space:pre-wrap;max-height:360px;overflow:auto">{{ r.job_description }}</p>
          <div class="mh-row" style="gap:8px;flex-wrap:wrap">
            <button class="mh-btn mh-btn--ghost mh-btn--sm" @click="open = open === r.id ? null : r.id">{{ open === r.id ? "Hide description" : "Read description" }}</button>
            <a v-if="safeUrl(r.job_apply_link)" :href="safeUrl(r.job_apply_link)!" target="_blank" rel="noopener noreferrer" class="mh-btn mh-btn--ghost mh-btn--sm">Open listing <Icon name="external" :size="12" /></a>
            <span style="flex:1" />
            <span v-if="isSaved(r)" class="mh-badge is-good">In pipeline</span>
            <button v-else class="mh-btn mh-btn--primary mh-btn--sm" :disabled="saving === r.id" @click="save(r)">{{ saving === r.id ? "Saving…" : "Save to pipeline" }}</button>
          </div>
        </article>
        <div v-if="!loadingResults && active && !shown.length" class="mh-empty"><b>No roles here</b><span class="mh-small">{{ searches.find((s) => s.id === active)?.error || "Try broader keywords or a longer time window." }}</span></div>
        <div v-if="!active && !loadingResults" class="mh-empty"><Icon name="search" :size="22" /><b>Search the market</b><span class="mh-small">Describe the role you want; every result is scored against your CV.</span></div>
      </section>
    </div>
  </div>
</template>
