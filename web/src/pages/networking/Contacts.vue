<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import NetTabs from "@web/components/NetTabs.vue";
import Ring from "@web/components/Ring.vue";
import Icon from "@web/components/Icon.vue";
import Drawer from "@web/components/Drawer.vue";
import Modal from "@web/components/Modal.vue";
import ContactDrawer from "@web/components/net/ContactDrawer.vue";
import { useNet, STAGES, CATEGORIES, stageLabel, type Contact, type Stage } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { avatarTint, initials, relDays } from "@web/lib/format";
import { parseCsv, toCsv, download } from "@web/lib/csv";

const net = useNet(), ui = useUi(), route = useRoute(), router = useRouter();
net.load();
const adding = ref(route.query.add === "1"), importing = ref(route.query.import === "1");
watch(() => route.query, (qq) => { if (qq.add === "1") adding.value = true; if (qq.import === "1") importing.value = true; });
const closeAdd = () => { adding.value = false; if (route.query.add) router.replace({ query: {} }); };

const q = ref(""), stage = ref(""), cat = ref(""), hec = ref(false), review = ref(false), showArchived = ref(false), sortBy = ref<"fit" | "recent" | "name" | "stale">("fit");
const rows = computed(() => {
  const t = q.value.trim().toLowerCase();
  const list = net.contacts.filter((c) => c.archived === showArchived.value && (!t || `${c.display_name} ${c.organization_name ?? ""} ${c.title ?? ""} ${c.tags.join(" ")}`.toLowerCase().includes(t)) && (!stage.value || c.stage === stage.value) && (!cat.value || c.categories.includes(cat.value)) && (!hec.value || !!c.hec_affiliation) && (!review.value || c.status_flags.includes("unreviewed")));
  const by = { fit: (a: Contact, b: Contact) => (net.fitOf(b) ?? -1) - (net.fitOf(a) ?? -1), recent: (a: Contact, b: Contact) => (b.last_interaction_at ?? "").localeCompare(a.last_interaction_at ?? ""), name: (a: Contact, b: Contact) => a.display_name.localeCompare(b.display_name), stale: (a: Contact, b: Contact) => (a.last_interaction_at ?? "").localeCompare(b.last_interaction_at ?? "") }[sortBy.value];
  return [...list].sort(by);
});
const sel = ref<Set<string>>(new Set());
const allOn = computed(() => rows.value.length > 0 && rows.value.every((r) => sel.value.has(r.id)));
const toggleAll = () => { sel.value = allOn.value ? new Set() : new Set(rows.value.map((r) => r.id)); };
const toggle = (id: string) => { const s = new Set(sel.value); s.has(id) ? s.delete(id) : s.add(id); sel.value = s; };
const bulkStage = ref("");
async function bulkMove() { if (!bulkStage.value) return; const ids = [...sel.value]; for (const id of ids) await net.moveStage(id, bulkStage.value as Stage).catch(() => undefined); ui.toast(`${ids.length} moved.`); sel.value = new Set(); bulkStage.value = ""; }
const confirmArchive = ref(false);
async function bulkArchive() { const ids = [...sel.value]; try { await net.archive(ids, !showArchived.value); ui.toast(showArchived.value ? `${ids.length} restored.` : `${ids.length} archived — follow-ups cancelled.`); sel.value = new Set(); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not update", "error"); } confirmArchive.value = false; }

function exportCsv() {
  const list = sel.value.size ? rows.value.filter((r) => sel.value.has(r.id)) : rows.value;
  download(`myhire-contacts-${new Date().toISOString().slice(0, 10)}.csv`, toCsv(["First name", "Last name", "Title", "Organization", "Stage", "Strategic fit", "Categories", "Country", "City", "LinkedIn", "Email", "Source", "Last interaction", "Tags"],
    list.map((c) => [c.first_name, c.last_name, c.title, c.organization_name, stageLabel(c.stage), net.fitOf(c), c.categories, c.country, c.city, c.linkedin_url, c.email, c.source, c.last_interaction_at?.slice(0, 10), c.tags])));
}

// Duplicates
const norm = (s?: string | null) => (s ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
const dupes = computed(() => {
  const groups = new Map<string, Contact[]>();
  net.live.forEach((c) => { [c.linkedin_url ? "li:" + c.linkedin_url.replace(/\/+$/, "").toLowerCase() : "", c.email ? "em:" + c.email.toLowerCase() : "", "nm:" + norm(c.display_name) + norm(c.organization_name)].filter(Boolean).forEach((k) => groups.set(k, [...(groups.get(k) ?? []), c])); });
  const seen = new Set<string>(); const out: Contact[][] = [];
  groups.forEach((g) => { if (g.length < 2) return; const key = g.map((c) => c.id).sort().join(); if (!seen.has(key)) { seen.add(key); out.push(g); } });
  return out;
});
const mergeOpen = ref(false), merging = ref(false);
async function merge(g: Contact[], primary: Contact) { merging.value = true; try { for (const d of g.filter((x) => x.id !== primary.id)) await net.merge(primary.id, d.id); ui.toast(`Merged into ${primary.display_name}.`); } catch (e) { ui.toast(e instanceof Error ? e.message : "Merge failed", "error"); } finally { merging.value = false; } }

// CSV import (LinkedIn "Connections.csv" or any file with name columns)
const preview = ref<{ first_name: string; last_name: string; organization_name: string; title: string; linkedin_url: string; email: string; dup: boolean; on: boolean }[]>([]);
const importBusy = ref(false), importSource = ref("LinkedIn search"), importCat = ref("");
async function onFile(ev: Event) {
  const file = (ev.target as HTMLInputElement).files?.[0]; if (!file) return;
  if (file.size > 3 * 1024 * 1024) { ui.toast("File too large (3 MB max).", "error"); return; }
  const rowsRaw = parseCsv(await file.text());
  const hi = rowsRaw.findIndex((r) => r.some((c) => /first ?name|prénom/i.test(c)));
  if (hi < 0) { ui.toast("Couldn't find a “First Name” column.", "error"); return; }
  const h = rowsRaw[hi].map((x) => x.trim().toLowerCase());
  const col = (...names: string[]) => h.findIndex((x) => names.some((n) => x === n || x.includes(n)));
  const ix = { fn: col("first name", "prénom"), ln: col("last name", "nom"), co: col("company", "organization", "entreprise"), ti: col("position", "title", "poste"), url: col("url", "linkedin"), em: col("email") };
  const known = new Set(net.contacts.flatMap((c) => [c.linkedin_url?.replace(/\/+$/, "").toLowerCase(), norm(c.display_name)]).filter(Boolean));
  preview.value = rowsRaw.slice(hi + 1).slice(0, 2000).map((r) => {
    const g = (i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");
    const url = g(ix.url); const row = { first_name: g(ix.fn), last_name: g(ix.ln), organization_name: g(ix.co), title: g(ix.ti), linkedin_url: /^https:\/\/([a-z]+\.)?linkedin\.com\//i.test(url) ? url : "", email: g(ix.em) };
    const dup = known.has(row.linkedin_url.replace(/\/+$/, "").toLowerCase()) || known.has(norm(`${row.first_name} ${row.last_name}`));
    return { ...row, dup, on: !dup };
  }).filter((r) => r.first_name || r.last_name);
}
async function runImport() {
  importBusy.value = true;
  const rowsOn = preview.value.filter((r) => r.on);
  try {
    const n = await net.importContacts(rowsOn.map((r) => ({ first_name: r.first_name, last_name: r.last_name, display_name: `${r.first_name} ${r.last_name}`.trim(), organization_name: r.organization_name || null, title: r.title || null, linkedin_url: r.linkedin_url || null, email: r.email || null, source: importSource.value, categories: importCat.value ? [importCat.value] : [], stage: (r.linkedin_url ? "connected" : "qualified") as Stage })));
    ui.toast(`${n} contacts imported — follow-ups planned.`); importing.value = false; preview.value = []; router.replace({ query: {} });
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Import failed", "error"); } finally { importBusy.value = false; }
}
</script>

<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Contacts</h1></div>
    <div class="mh-row" style="gap:8px"><button class="mh-btn mh-btn--ghost mh-btn--sm mh-hide-sm" @click="importing = true"><Icon name="upload" :size="13" />Import</button><button class="mh-btn mh-btn--ghost mh-btn--sm mh-hide-sm" @click="exportCsv"><Icon name="download" :size="13" />Export</button></div>
  </header>
  <div class="mh-content">
    <NetTabs />
    <button v-if="dupes.length" class="mh-well mh-row" style="gap:10px;border-color:rgba(255,186,73,.35);cursor:pointer;text-align:left" @click="mergeOpen = true"><Icon name="alert" :size="16" style="color:var(--warn)" /><span style="flex:1;font-size:13.5px">{{ dupes.length }} possible duplicate{{ dupes.length > 1 ? "s" : "" }} in your network</span><span class="mh-link" style="font-size:13px">Review &amp; merge</span></button>
    <div class="mh-row" style="gap:8px;flex-wrap:wrap">
      <label class="mh-search" style="flex:1 1 240px;max-width:360px"><Icon name="search" :size="14" /><input class="mh-input" style="min-height:36px;padding-right:12px" v-model="q" placeholder="Search name, company, title, tag" aria-label="Search contacts" /></label>
      <select v-model="stage" class="mh-select" style="width:auto;min-height:36px" aria-label="Stage"><option value="">All stages</option><option v-for="s in STAGES" :key="s.key" :value="s.key">{{ s.label }}</option></select>
      <select v-model="cat" class="mh-select" style="width:auto;min-height:36px" aria-label="Category"><option value="">All categories</option><option v-for="c in CATEGORIES" :key="c">{{ c }}</option></select>
      <button class="mh-chip" :class="{ 'is-on': hec }" @click="hec = !hec">HEC</button>
      <button v-if="net.live.some((c) => c.status_flags.includes('unreviewed'))" class="mh-chip" :class="{ 'is-on': review }" @click="review = !review">To review · {{ net.live.filter((c) => c.status_flags.includes("unreviewed")).length }}</button>
      <button class="mh-chip" :class="{ 'is-on': showArchived }" @click="showArchived = !showArchived; sel = new Set()">Archived</button>
      <select v-model="sortBy" class="mh-select" style="width:auto;min-height:36px;margin-left:auto" aria-label="Sort"><option value="fit">Sort: Strategic fit</option><option value="recent">Sort: Recent interaction</option><option value="stale">Sort: Longest silence</option><option value="name">Sort: Name</option></select>
    </div>
    <div v-if="sel.size" class="mh-card mh-row" style="gap:10px;padding:10px 14px;flex-wrap:wrap;position:sticky;top:8px;z-index:5"><b class="mh-mono">{{ sel.size }}</b><span class="mh-small">selected</span><select v-model="bulkStage" class="mh-select" style="width:auto;min-height:32px"><option value="">Move to…</option><option v-for="s in STAGES" :key="s.key" :value="s.key">{{ s.label }}</option></select><button class="mh-btn mh-btn--sm" :disabled="!bulkStage" @click="bulkMove">Apply</button><button v-if="review" class="mh-btn mh-btn--sm" @click="net.markReviewed([...sel]).then(() => { ui.toast('Reviewed — follow-ups planned.'); sel = new Set(); })">Mark reviewed</button><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="exportCsv">Export</button><button class="mh-btn mh-btn--sm" :class="showArchived ? '' : 'mh-btn--danger'" @click="showArchived ? bulkArchive() : (confirmArchive = true)">{{ showArchived ? "Restore" : "Archive" }}</button><button class="mh-btn mh-btn--ghost mh-btn--sm" style="margin-left:auto" @click="sel = new Set()">Clear</button></div>

    <div v-if="!net.loaded" class="mh-shimmer" style="height:380px;border-radius:16px" />
    <div v-else-if="!rows.length" class="mh-empty"><Icon name="users" :size="22" /><b>{{ net.contacts.length ? "No contacts match" : "No contacts yet" }}</b><div class="mh-row" style="gap:8px"><button class="mh-btn mh-btn--primary mh-btn--sm" @click="adding = true">Add contact</button><button class="mh-btn mh-btn--sm" @click="importing = true">Import LinkedIn CSV</button></div></div>
    <div v-else class="mh-card mh-card--flush mh-tablewrap">
      <table class="mh-table">
        <thead><tr><th style="width:36px"><input type="checkbox" class="mh-check" :checked="allOn" aria-label="Select all" @change="toggleAll" /></th><th>Contact</th><th class="mh-hide-sm">Organization</th><th>Stage</th><th style="width:70px">Fit</th><th class="mh-hide-sm">Last interaction</th><th class="mh-hide-sm">Next step</th></tr></thead>
        <tbody>
          <tr v-for="c in rows" :key="c.id" class="mh-hit" :class="{ 'is-on': sel.has(c.id) }" @click="router.push(`/networking/contacts/${c.id}`)">
            <td @click.stop><input type="checkbox" class="mh-check" :checked="sel.has(c.id)" :aria-label="`Select ${c.display_name}`" @change="toggle(c.id)" /></td>
            <td><span class="mh-row" style="gap:10px"><span class="mh-avatar mh-avatar--sm" :class="avatarTint(c.display_name)">{{ initials(c.display_name) }}</span><span style="display:flex;flex-direction:column;min-width:0"><RouterLink :to="`/networking/contacts/${c.id}`" class="mh-truncate" style="font-weight:600;color:inherit" @click.stop>{{ c.display_name }}</RouterLink><span class="mh-small mh-truncate">{{ c.title }}</span></span><span v-if="c.hec_affiliation?.startsWith('emba')" class="mh-badge is-violet no-dot mh-hide-sm">EMBA</span><span v-if="c.do_not_contact" class="mh-badge is-bad no-dot">DNC</span><span v-if="c.status_flags.includes('unreviewed')" class="mh-badge is-warn no-dot mh-hide-sm">Review</span></span></td>
            <td class="mh-hide-sm"><RouterLink v-if="c.organization_id" :to="`/networking/organizations/${c.organization_id}`" class="mh-link" @click.stop>{{ c.organization_name }}</RouterLink><span v-else>{{ c.organization_name || "—" }}</span></td>
            <td><span class="mh-badge no-dot">{{ STAGES.find((s) => s.key === c.stage)?.short }}</span></td>
            <td><Ring :value="net.fitOf(c) ?? 0" :label="net.fitOf(c) ?? '—'" size="sm" /></td>
            <td class="mh-hide-sm mh-small">{{ relDays(c.last_interaction_at) }}</td>
            <td class="mh-hide-sm mh-small mh-truncate" style="max-width:240px">{{ net.openTasks.find((t) => t.contact_id === c.id)?.title ?? "—" }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>

  <ContactDrawer v-if="adding" @close="closeAdd" @saved="(c) => router.push(`/networking/contacts/${c.id}`)" />
  <Modal v-if="confirmArchive" :title="`Archive ${sel.size} contact${sel.size > 1 ? 's' : ''}?`" text="Archived contacts leave the pipeline and their open follow-ups are cancelled. History is kept and you can restore them anytime." cta="Archive" danger @close="confirmArchive = false" @confirm="bulkArchive" />
  <Drawer v-if="mergeOpen" title="Possible duplicates" wide @close="mergeOpen = false">
    <p class="mh-small" style="margin:0">Pick the record to keep. Activities, meetings, introductions and job links move to it; empty fields are filled; the other record is archived.</p>
    <div v-for="(g, i) in dupes" :key="i" class="mh-well" style="display:flex;flex-direction:column;gap:8px">
      <div v-for="c in g" :key="c.id" class="mh-row" style="gap:10px"><span class="mh-avatar mh-avatar--sm" :class="avatarTint(c.display_name)">{{ initials(c.display_name) }}</span><span style="flex:1;min-width:0;display:flex;flex-direction:column"><b style="font-weight:600;font-size:13.5px">{{ c.display_name }}</b><span class="mh-small mh-truncate">{{ c.title }} · {{ c.organization_name }} · {{ stageLabel(c.stage) }} · {{ net.activities.filter((a) => a.contact_id === c.id).length }} activities</span></span><button class="mh-btn mh-btn--sm" :disabled="merging" @click="merge(g, c)">Keep this</button></div>
    </div>
    <p v-if="!dupes.length" class="mh-small">No duplicates left.</p>
  </Drawer>
  <Drawer v-if="importing" title="Import contacts" wide @close="importing = false; preview = []; router.replace({ query: {} })">
    <p class="mh-small" style="margin:0">LinkedIn → Settings → Data privacy → Get a copy of your data → Connections. Any CSV with First Name / Last Name columns works.</p>
    <label class="mh-field">CSV file<input type="file" accept=".csv,text/csv" class="mh-input" style="padding:8px" @change="onFile" /></label>
    <p class="mh-small" style="margin:0">Contacts scoring 70+ get follow-ups right away; the rest land in “To review” so your action center stays focused.</p>
    <template v-if="preview.length">
      <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
        <label class="mh-field">Source<select v-model="importSource" class="mh-select"><option>LinkedIn search</option><option>HEC alumni network</option><option>EMBA cohort</option><option>Event</option><option>Former colleague</option><option>Other</option></select></label>
        <label class="mh-field">Category<select v-model="importCat" class="mh-select"><option value="">None</option><option v-for="c in CATEGORIES" :key="c">{{ c }}</option></select></label>
      </div>
      <div class="mh-row" style="justify-content:space-between"><span class="mh-small">{{ preview.filter((r) => r.on).length }} of {{ preview.length }} selected · {{ preview.filter((r) => r.dup).length }} already in MyHire</span><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="preview.forEach((r) => (r.on = !r.dup))">Select new only</button></div>
      <div class="mh-tablewrap" style="max-height:360px;overflow:auto"><table class="mh-table"><thead><tr><th style="width:36px"></th><th>Name</th><th>Company</th><th>Position</th></tr></thead><tbody>
        <tr v-for="(r, i) in preview.slice(0, 500)" :key="i" :style="{ opacity: r.on ? 1 : 0.5 }"><td><input v-model="r.on" type="checkbox" class="mh-check" :aria-label="`Import ${r.first_name} ${r.last_name}`" /></td><td>{{ r.first_name }} {{ r.last_name }}<span v-if="r.dup" class="mh-badge is-warn no-dot" style="margin-left:6px">exists</span></td><td>{{ r.organization_name }}</td><td class="mh-small">{{ r.title }}</td></tr>
      </tbody></table></div>
      <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--primary" :disabled="importBusy || !preview.some((r) => r.on)" @click="runImport">{{ importBusy ? "Importing…" : `Import ${preview.filter((r) => r.on).length}` }}</button></div>
    </template>
  </Drawer>
</template>
