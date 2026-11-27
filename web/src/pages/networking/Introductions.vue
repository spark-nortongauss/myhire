<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import NetTabs from "@web/components/NetTabs.vue";
import Icon from "@web/components/Icon.vue";
import Drawer from "@web/components/Drawer.vue";
import { useNet, type Intro } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { avatarTint, fmtDate, initials } from "@web/lib/format";

const net = useNet(), ui = useUi(), route = useRoute(), router = useRouter();
net.load();
const STATUSES = [["suggested", "Suggested"], ["requested", "Requested"], ["accepted", "Accepted"], ["made", "Introduced"], ["followed_up", "Followed up"], ["declined", "Declined"], ["paused", "Paused"]] as const;
const KINDS: Record<string, string> = { suggested: "Idea", requested: "You asked", offered: "They offered", received: "Inbound" };
const open = ref(route.query.new === "1"), editing = ref<Intro | null>(null);
const blank = () => ({ connector_id: String(route.query.connector ?? ""), target_contact_id: "", target_name: "", target_org: "", kind: "requested", status: "suggested", notes: "" });
const f = ref(blank());
watch(() => route.query.new, (v) => { if (v === "1") { f.value = blank(); editing.value = null; open.value = true; } });
function edit(i: Intro) { editing.value = i; f.value = { connector_id: i.connector_id, target_contact_id: i.target_contact_id ?? "", target_name: i.target_name, target_org: i.target_org ?? "", kind: i.kind, status: i.status, notes: i.notes }; open.value = true; }
function close() { open.value = false; if (route.query.new) router.replace({ query: {} }); }
watch(() => f.value.target_contact_id, (id) => { const c = net.contactById(id); if (c) { f.value.target_name = c.display_name; f.value.target_org = c.organization_name ?? ""; } });
const busy = ref(false);
async function save() {
  const v = f.value; if (!v.connector_id || !v.target_name.trim()) return; busy.value = true;
  const now = new Date().toISOString();
  try {
    await net.saveIntro({ connector_id: v.connector_id, target_contact_id: v.target_contact_id || null, target_name: v.target_name.trim(), target_org: v.target_org.trim() || null, kind: v.kind, status: v.status, notes: v.notes, ...(v.status === "requested" && !editing.value?.requested_at ? { requested_at: now } : {}), ...(v.status === "made" && !editing.value?.made_at ? { made_at: now } : {}) }, editing.value?.id);
    if (v.status === "requested" && editing.value?.status !== "requested") await net.logActivity({ contact_id: v.connector_id, type: "introduction_requested", direction: "outbound", content: `Introduction to ${v.target_name}` }, false);
    if (v.status === "made" && editing.value?.status !== "made") await net.logActivity({ contact_id: v.connector_id, type: "introduction_received", direction: "inbound", content: `Introduced to ${v.target_name}` });
    ui.toast(editing.value ? "Introduction updated." : "Introduction tracked."); close();
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } finally { busy.value = false; }
}
async function advance(i: Intro, status: string) { editing.value = i; f.value = { connector_id: i.connector_id, target_contact_id: i.target_contact_id ?? "", target_name: i.target_name, target_org: i.target_org ?? "", kind: i.kind, status, notes: i.notes }; await save(); editing.value = null; }
async function createTarget(i: Intro) {
  const [first, ...rest] = i.target_name.split(" ");
  try { const c = await net.saveContact({ first_name: first, last_name: rest.join(" "), display_name: i.target_name, organization_name: i.target_org, source: "Introduction", introduced_by: i.connector_id, stage: "connected", connection_reason: `Introduced by ${net.contactById(i.connector_id)?.display_name ?? "a contact"}` } as never); await net.saveIntro({ connector_id: i.connector_id, target_name: i.target_name, target_contact_id: c.id }, i.id); router.push(`/networking/contacts/${c.id}`); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not create", "error"); }
}
const cols = computed(() => STATUSES.slice(0, 5).map(([k, l]) => ({ k, l, items: net.intros.filter((i) => i.status === k) })));
const closed = computed(() => net.intros.filter((i) => ["declined", "paused"].includes(i.status)));
const rate = computed(() => { const asked = net.intros.filter((i) => i.status !== "suggested").length; return asked ? Math.round((net.intros.filter((i) => ["made", "followed_up"].includes(i.status)).length / asked) * 100) : null; });
const NEXT: Record<string, [string, string]> = { suggested: ["requested", "Mark requested"], requested: ["accepted", "They agreed"], accepted: ["made", "Introduction made"], made: ["followed_up", "Followed up"] };
</script>
<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Executive networking</span><h1 class="mh-h1">Introductions</h1></div><button class="mh-btn mh-btn--primary mh-btn--sm" @click="f = blank(); editing = null; open = true"><Icon name="plus" :size="14" />Track introduction</button></header>
  <div class="mh-content">
    <NetTabs />
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(170px,100%),1fr));gap:14px">
      <div class="mh-card mh-kpi"><span class="mh-eyebrow">In motion</span><span class="mh-kpi-value mh-num">{{ net.intros.filter((i) => ["requested", "accepted"].includes(i.status)).length }}</span></div>
      <div class="mh-card mh-kpi"><span class="mh-eyebrow">Introductions made</span><span class="mh-kpi-value mh-num" style="color:var(--good)">{{ net.intros.filter((i) => ["made", "followed_up"].includes(i.status)).length }}</span></div>
      <div class="mh-card mh-kpi"><span class="mh-eyebrow">Success rate</span><span class="mh-kpi-value mh-num">{{ rate == null ? "—" : `${rate}%` }}</span></div>
      <div class="mh-card mh-kpi"><span class="mh-eyebrow">Connectors</span><span class="mh-kpi-value mh-num">{{ new Set(net.intros.map((i) => i.connector_id)).size }}</span></div>
    </div>
    <div v-if="!net.loaded" class="mh-shimmer" style="height:300px;border-radius:16px" />
    <div v-else-if="!net.intros.length" class="mh-empty"><Icon name="handshake" :size="22" /><b>No introductions yet</b><span class="mh-small" style="max-width:420px">A warm introduction converts far better than a cold message. Track who could open which door.</span></div>
    <div v-else class="mh-board" style="grid-template-columns:repeat(5,minmax(240px,1fr))">
      <section v-for="col in cols" :key="col.k" class="mh-lane" :aria-label="col.l">
        <div class="mh-lane-head"><span>{{ col.l }}</span><span class="mh-nav-count mh-mono">{{ col.items.length }}</span></div>
        <article v-for="i in col.items" :key="i.id" class="mh-kcard">
          <div class="mh-row" style="gap:8px"><span class="mh-avatar mh-avatar--sm" :class="avatarTint(net.contactById(i.connector_id)?.display_name ?? '?')">{{ initials(net.contactById(i.connector_id)?.display_name ?? "?") }}</span><Icon name="arrow" :size="12" style="color:var(--tx-3)" /><span style="flex:1;min-width:0;display:flex;flex-direction:column"><b class="mh-truncate" style="font-weight:600;font-size:13.5px">{{ i.target_name }}</b><span class="mh-small mh-truncate">{{ i.target_org }}</span></span></div>
          <span class="mh-small">Via <RouterLink :to="`/networking/contacts/${i.connector_id}`" class="mh-link">{{ net.contactById(i.connector_id)?.display_name ?? "contact" }}</RouterLink> · {{ KINDS[i.kind] }}{{ i.made_at ? ` · ${fmtDate(i.made_at)}` : i.requested_at ? ` · asked ${fmtDate(i.requested_at)}` : "" }}</span>
          <span v-if="i.notes" class="mh-small" style="display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden">{{ i.notes }}</span>
          <div class="mh-row" style="gap:6px;flex-wrap:wrap">
            <button v-if="NEXT[i.status]" class="mh-btn mh-btn--sm" @click="advance(i, NEXT[i.status][0])">{{ NEXT[i.status][1] }}</button>
            <RouterLink v-if="i.status === 'suggested'" :to="`/networking/studio?contact=${i.connector_id}&purpose=intro_request&target=${encodeURIComponent(i.target_name)}`" class="mh-btn mh-btn--ai mh-btn--sm"><Icon name="sparkle" :size="12" />Ask</RouterLink>
            <RouterLink v-if="i.target_contact_id" :to="`/networking/contacts/${i.target_contact_id}`" class="mh-btn mh-btn--ghost mh-btn--sm">Open contact</RouterLink>
            <button v-else-if="['made', 'followed_up'].includes(i.status)" class="mh-btn mh-btn--ghost mh-btn--sm" @click="createTarget(i)">Add as contact</button>
            <button class="mh-btn mh-btn--ghost mh-icon-btn mh-btn--sm" style="margin-left:auto" aria-label="Edit" @click="edit(i)"><Icon name="pencil" :size="13" /></button>
          </div>
        </article>
      </section>
    </div>
    <section v-if="closed.length" class="mh-card" style="display:flex;flex-direction:column;gap:8px"><h2 class="mh-h2">Closed</h2><button v-for="i in closed" :key="i.id" class="mh-row mh-hit" style="gap:10px;background:none;border:0;padding:8px;border-radius:10px;text-align:left;color:inherit;cursor:pointer" @click="edit(i)"><span class="mh-small" style="flex:1">{{ i.target_name }} via {{ net.contactById(i.connector_id)?.display_name }}</span><span class="mh-badge no-dot">{{ i.status }}</span></button></section>
  </div>
  <Drawer v-if="open" :title="editing ? 'Edit introduction' : 'Track introduction'" @close="close">
    <label class="mh-field">Connector (who makes the introduction)<select v-model="f.connector_id" class="mh-select"><option value="">Choose…</option><option v-for="c in net.live" :key="c.id" :value="c.id">{{ c.display_name }}{{ c.organization_name ? ` · ${c.organization_name}` : "" }}</option></select></label>
    <label class="mh-field">Target already in your network?<select v-model="f.target_contact_id" class="mh-select"><option value="">No — new person</option><option v-for="c in net.live.filter((x) => x.id !== f.connector_id)" :key="c.id" :value="c.id">{{ c.display_name }}</option></select></label>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">
      <label class="mh-field">Target name<input v-model="f.target_name" class="mh-input" /></label>
      <label class="mh-field">Target organization<input v-model="f.target_org" class="mh-input" /></label>
      <label class="mh-field">How it started<select v-model="f.kind" class="mh-select"><option v-for="(l, k) in KINDS" :key="k" :value="k">{{ l }}</option></select></label>
      <label class="mh-field">Status<select v-model="f.status" class="mh-select"><option v-for="s in STATUSES" :key="s[0]" :value="s[0]">{{ s[1] }}</option></select></label>
    </div>
    <label class="mh-field">Notes<textarea v-model="f.notes" class="mh-textarea" placeholder="Why this introduction, what to ask for" /></label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="close">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="busy || !f.connector_id || !f.target_name.trim()" @click="save">{{ busy ? "Saving…" : "Save" }}</button></div>
  </Drawer>
</template>
