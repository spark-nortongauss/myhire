<script setup lang="ts">
import { computed, ref } from "vue";
import { useRoute } from "vue-router";
import Icon from "@web/components/Icon.vue";
import Ring from "@web/components/Ring.vue";
import OrgDrawer from "@web/components/net/OrgDrawer.vue";
import ContactDrawer from "@web/components/net/ContactDrawer.vue";
import { useNet, STAGES, stageLabel } from "@web/stores/net";
import { useJobs } from "@web/stores/jobs";
import { avatarTint, companyMark, fmtDate, initials, relDays, safeUrl, statusLabel, statusBadge } from "@web/lib/format";

const route = useRoute(), net = useNet(), jobs = useJobs();
net.load(); jobs.load();
const id = computed(() => String(route.params.id));
const o = computed(() => net.orgById(id.value));
const same = (a?: string | null, b?: string | null) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
const people = computed(() => (o.value ? net.live.filter((c) => c.organization_id === id.value || (!c.organization_id && same(c.organization_name, o.value!.name))) : []).sort((a, b) => STAGES.findIndex((s) => s.key === b.stage) - STAGES.findIndex((s) => s.key === a.stage)));
const roles = computed(() => (o.value ? jobs.jobs.filter((j) => !j.archived && same(j.company_name, o.value!.name)) : []));
const meetings = computed(() => net.meetings.filter((m) => m.organization_id === id.value || people.value.some((p) => p.id === m.contact_id)).sort((a, b) => b.starts_at.localeCompare(a.starts_at)));
const intros = computed(() => (o.value ? net.intros.filter((i) => same(i.target_org, o.value!.name)) : []));
const LEVELS = [["Executive", /c-level|chief|board|president|managing director/i], ["VP", /vp|vice president/i], ["Director / Head", /director|head/i], ["Manager & other", /.*/]] as const;
const FUNCS = ["Operations", "Engineering", "Infrastructure", "General Management", "Technology", "Strategy", "Finance", "HR / Talent", "Other"];
const level = (s?: string | null) => (s ? LEVELS.findIndex(([, r]) => r.test(s)) : 3);
const func = (f?: string | null) => (f && FUNCS.includes(f) ? f : f ? "Other" : "Other");
const matrix = computed(() => FUNCS.map((f) => ({ f, cells: LEVELS.map((_, li) => people.value.filter((p) => func(p.functional_area) === f && level(p.seniority) === li)) })).filter((r) => r.cells.some((c) => c.length) || ["Operations", "General Management", "HR / Talent"].includes(r.f)));
const warm = computed(() => people.value.filter((c) => STAGES.findIndex((s) => s.key === c.stage) >= 3));
const coverage = computed(() => Math.min(100, people.value.length * 12 + warm.value.length * 18 + people.value.filter((c) => level(c.seniority) <= 2).length * 10));
const gaps = computed(() => {
  const g: string[] = [];
  if (!people.value.some((p) => level(p.seniority) <= 1)) g.push("No executive or VP contact yet — the decision makers for a senior hire.");
  if (!people.value.some((p) => /hr|talent/i.test(p.functional_area ?? ""))) g.push("No HR / talent acquisition contact — ask who runs executive hiring.");
  if (!people.value.some((p) => /operations/i.test(p.functional_area ?? ""))) g.push("No one in Operations — your target function.");
  if (people.value.length && !warm.value.length) g.push("Contacts exist but none in conversation — start with the highest-fit one.");
  if (roles.value.length && !warm.value.length) g.push(`${roles.value.length} open role${roles.value.length > 1 ? "s" : ""} here and no warm path — ask for an introduction.`);
  return g;
});
const editing = ref(false), adding = ref(false);
const STATUS: Record<string, string> = { target: "Target company", watching: "Watching", search_firm: "Executive search firm", not_target: "Not a target" };
</script>

<template>
  <header class="mh-topbar">
    <nav class="mh-row mh-small" aria-label="Breadcrumb" style="gap:8px"><RouterLink to="/networking/organizations" style="color:var(--tx-2)">Organizations</RouterLink><span aria-hidden="true">/</span><span class="mh-truncate" style="color:var(--tx-1)">{{ o?.name }}</span></nav>
    <div v-if="o" class="mh-row" style="gap:8px"><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="editing = true"><Icon name="pencil" :size="13" />Edit</button><button class="mh-btn mh-btn--primary mh-btn--sm" @click="adding = true"><Icon name="plus" :size="13" />Add person</button></div>
  </header>
  <div v-if="!o" class="mh-content"><div v-if="!net.loaded" class="mh-shimmer" style="height:160px" /><div v-else class="mh-empty"><b>Organization not found</b><RouterLink to="/networking/organizations" class="mh-link">Back</RouterLink></div></div>
  <div v-else class="mh-content">
    <section class="mh-reveal" style="display:flex;gap:20px;align-items:flex-start;flex-wrap:wrap">
      <span class="mh-logo" style="width:64px;height:64px;font-size:18px;border-radius:16px">{{ companyMark(o.name) }}</span>
      <div style="flex:1 1 380px;min-width:0;display:flex;flex-direction:column;gap:8px">
        <h1 class="mh-h1">{{ o.name }}</h1>
        <p class="mh-sub">{{ [o.industry, o.headquarters, o.company_size ? `${o.company_size} employees` : ""].filter(Boolean).join(" · ") || "Add industry and headquarters" }}</p>
        <div class="mh-row" style="gap:8px;flex-wrap:wrap"><span class="mh-badge is-violet no-dot">{{ STATUS[o.target_status] }}</span><span v-for="c in o.countries" :key="c" class="mh-badge no-dot">{{ c }}</span><a v-if="safeUrl(o.website)" :href="safeUrl(o.website)!" target="_blank" rel="noopener noreferrer" class="mh-link" style="font-size:13px">Website <Icon name="external" :size="11" /></a><a v-if="safeUrl(o.linkedin_url)" :href="safeUrl(o.linkedin_url)!" target="_blank" rel="noopener noreferrer" class="mh-link" style="font-size:13px">LinkedIn <Icon name="external" :size="11" /></a></div>
      </div>
      <div class="mh-card" style="flex:0 1 320px;padding:16px;display:flex;gap:14px;align-items:center"><Ring :value="coverage" :label="`${coverage}%`" size="lg" :px="84" :color="coverage >= 60 ? 'var(--good)' : 'var(--primary-hi)'" /><div style="display:flex;flex-direction:column;gap:3px"><span class="mh-eyebrow">Network coverage</span><b style="font-weight:600">{{ people.length }} contacts · {{ warm.length }} warm</b><span class="mh-small">{{ roles.length }} open role{{ roles.length === 1 ? "" : "s" }} tracked</span></div></div>
    </section>

    <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
      <div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:20px">
        <section class="mh-card mh-reveal" style="--d:1;display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Coverage map</h2><span class="mh-small">Who you know, by function and seniority</span></div>
          <div class="mh-tablewrap"><table class="mh-table" style="min-width:520px"><thead><tr><th>Function</th><th v-for="l in LEVELS" :key="l[0]">{{ l[0] }}</th></tr></thead><tbody>
            <tr v-for="r in matrix" :key="r.f"><td style="font-weight:500">{{ r.f }}</td><td v-for="(cell, ci) in r.cells" :key="ci"><div class="mh-row" style="gap:4px;flex-wrap:wrap"><RouterLink v-for="p in cell" :key="p.id" :to="`/networking/contacts/${p.id}`" class="mh-avatar mh-avatar--sm mh-tipwrap" :class="avatarTint(p.display_name)" :style="{ outline: STAGES.findIndex((s) => s.key === p.stage) >= 3 ? '2px solid var(--good)' : 'none', outlineOffset: '1px' }">{{ initials(p.display_name) }}<span class="mh-tip">{{ p.display_name }} · {{ stageLabel(p.stage) }}</span></RouterLink><span v-if="!cell.length" style="color:var(--tx-3)">·</span></div></td></tr>
          </tbody></table></div>
          <span class="mh-small"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;outline:2px solid var(--good);margin-right:6px" />In conversation or further</span>
        </section>

        <section class="mh-card" style="display:flex;flex-direction:column;gap:6px">
          <h2 class="mh-h2" style="margin-bottom:8px">People</h2>
          <RouterLink v-for="p in people" :key="p.id" :to="`/networking/contacts/${p.id}`" class="mh-row mh-hit" style="gap:12px;padding:10px;border-radius:12px;color:inherit"><span class="mh-avatar mh-avatar--sm" :class="avatarTint(p.display_name)">{{ initials(p.display_name) }}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column"><b class="mh-truncate" style="font-weight:600;font-size:13.5px">{{ p.display_name }}</b><span class="mh-small mh-truncate">{{ p.title }}</span></span><span class="mh-badge no-dot mh-hide-sm">{{ stageLabel(p.stage) }}</span><span class="mh-small mh-hide-sm" style="width:90px;text-align:right">{{ relDays(p.last_interaction_at) }}</span><Ring :value="net.fitOf(p) ?? 0" :label="net.fitOf(p) ?? '—'" size="sm" /></RouterLink>
          <p v-if="!people.length" class="mh-small" style="margin:0">No contacts here yet.</p>
        </section>
      </div>
      <aside style="flex:1 1 320px;min-width:0;display:flex;flex-direction:column;gap:20px">
        <section v-if="gaps.length" class="mh-ai" style="display:flex;flex-direction:column;gap:10px"><span class="mh-ai-tag">Coverage gaps</span><div v-for="g in gaps" :key="g" class="mh-row" style="gap:8px;align-items:flex-start;font-size:13.5px"><Icon name="info" :size="14" style="margin-top:2px;flex:none" />{{ g }}</div></section>
        <section class="mh-card" style="display:flex;flex-direction:column;gap:10px">
          <h2 class="mh-h2">Open roles</h2>
          <RouterLink v-for="j in roles" :key="j.id" :to="`/opportunities/${j.id}`" class="mh-row" style="gap:10px;color:inherit"><span style="flex:1;min-width:0;display:flex;flex-direction:column"><span class="mh-truncate" style="font-size:13.5px;font-weight:500">{{ j.job_title }}</span><span class="mh-small">{{ j.location }}</span></span><span :class="statusBadge[j.status]">{{ statusLabel[j.status] }}</span></RouterLink>
          <p v-if="!roles.length" class="mh-small" style="margin:0">No roles tracked at {{ o.name }}.</p>
        </section>
        <section class="mh-card" style="display:flex;flex-direction:column;gap:10px">
          <h2 class="mh-h2">Meetings</h2>
          <RouterLink v-for="m in meetings.slice(0, 5)" :key="m.id" :to="`/networking/meetings/${m.id}`" class="mh-row" style="gap:10px;color:inherit"><Icon name="calendar" :size="14" /><span style="flex:1;min-width:0;display:flex;flex-direction:column"><span class="mh-truncate" style="font-size:13.5px">{{ m.title }}</span><span class="mh-small">{{ fmtDate(m.starts_at) }} · {{ m.status }}</span></span></RouterLink>
          <p v-if="!meetings.length" class="mh-small" style="margin:0">None yet.</p>
        </section>
        <section v-if="intros.length" class="mh-card" style="display:flex;flex-direction:column;gap:10px"><h2 class="mh-h2">Introduction paths</h2><div v-for="i in intros" :key="i.id" class="mh-small">Via <b style="color:var(--tx-1)">{{ net.contactById(i.connector_id)?.display_name }}</b> → {{ i.target_name }} · {{ i.status }}</div></section>
        <section v-if="o.notes" class="mh-card" style="display:flex;flex-direction:column;gap:8px"><h2 class="mh-h2">Notes</h2><p style="margin:0;font-size:13.5px;color:var(--tx-2);white-space:pre-wrap">{{ o.notes }}</p></section>
      </aside>
    </div>
  </div>
  <OrgDrawer v-if="editing && o" :org="o" @close="editing = false" />
  <ContactDrawer v-if="adding && o" :preset-org="o.id" @close="adding = false" />
</template>
