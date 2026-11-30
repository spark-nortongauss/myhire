<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "@web/components/Icon.vue";
import { supabase, currentUserId } from "@web/lib/supabase";
import { useNet } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { DEFAULT_WEIGHTS, FIT_LABELS, type FitKey, type FitWeights } from "@shared/networking/fit";
import { RULES } from "@shared/networking/followups";

const net = useNet(), ui = useUi(), router = useRouter(), route = useRoute();
const SECTIONS = [["profile", "Profile"], ["goals", "Career goals"], ["fit", "Strategic Fit"], ["followups", "Follow-up rules"], ["appearance", "Appearance"], ["account", "Account"]] as const;
const section = ref<string>(SECTIONS.some((s) => s[0] === route.query.section) ? String(route.query.section) : "profile");

// Profile
const profile = ref({ full_name: "", locale: "en-GB" }), email = ref(""), savingProfile = ref(false);
onMounted(async () => {
  const uid = await currentUserId();
  const [{ data }, { data: u }] = await Promise.all([supabase.from("user_profiles").select("full_name,locale").eq("id", uid).maybeSingle(), supabase.auth.getUser()]);
  if (data) profile.value = { full_name: data.full_name ?? "", locale: data.locale ?? "en-GB" };
  email.value = u.user?.email ?? "";
  await net.load();
});
async function saveProfile() {
  if (profile.value.full_name.trim().length < 2) { ui.toast("Please enter at least 2 characters.", "error"); return; }
  savingProfile.value = true;
  const uid = await currentUserId();
  const { error } = await supabase.from("user_profiles").upsert({ id: uid, full_name: profile.value.full_name.trim(), locale: profile.value.locale }, { onConflict: "id" });
  savingProfile.value = false;
  if (error) ui.toast("Could not save your profile.", "error"); else { net.profileName = profile.value.full_name.trim(); ui.toast("Profile saved."); }
}

// Career goals + weekly goals
const list = (v: unknown) => (Array.isArray(v) ? (v as string[]).join(", ") : "");
const weights = ref<FitWeights>({ ...DEFAULT_WEIGHTS });
const rules = ref<Record<string, { enabled: boolean; days: number }>>({});
const goals = ref({ roles: "", sectors: "", geographies: "", home_country: "France", europe_ok: true, transition: "", invitations: 10, conversations: 5, meetings: 3, max_attempts: 2 });
watch(() => net.settings, (s) => {
  const g = (s?.career_goals ?? {}) as Record<string, unknown>;
  goals.value = { roles: list(g.roles), sectors: list(g.sectors), geographies: list(g.geographies), home_country: String(g.home_country ?? "France"), europe_ok: g.europe_ok !== false, transition: String(g.transition ?? ""),
    invitations: s?.weekly_goals?.invitations ?? 10, conversations: s?.weekly_goals?.conversations ?? 5, meetings: s?.weekly_goals?.meetings ?? 3, max_attempts: s?.max_attempts ?? 2 };
  weights.value = { ...DEFAULT_WEIGHTS, ...(s?.fit_weights ?? {}) };
  rules.value = Object.fromEntries(Object.entries(RULES).map(([k, r]) => [k, { enabled: s?.followup_rules?.[k]?.enabled !== false, days: s?.followup_rules?.[k]?.days ?? r.days }]));
}, { immediate: true });
const split = (v: string) => v.split(",").map((x) => x.trim()).filter(Boolean);
const saving = ref(false);
async function saveGoals() {
  saving.value = true;
  try {
    const g = goals.value;
    await net.saveSettings({ career_goals: { ...(net.settings?.career_goals ?? {}), roles: split(g.roles), sectors: split(g.sectors), geographies: split(g.geographies), home_country: g.home_country.trim(), europe_ok: g.europe_ok, transition: g.transition.trim() },
      weekly_goals: { invitations: Math.max(0, +g.invitations), conversations: Math.max(0, +g.conversations), meetings: Math.max(0, +g.meetings) }, max_attempts: Math.min(5, Math.max(1, +g.max_attempts)) });
    const n = await net.rescoreAll(); ui.toast(n ? `Goals saved · ${n} fit scores refreshed.` : "Goals saved.");
  } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } finally { saving.value = false; }
}

// Fit weights
const total = computed(() => Object.values(weights.value).reduce((a, b) => a + Number(b), 0));
const keys = Object.keys(DEFAULT_WEIGHTS) as FitKey[];
async function saveWeights() {
  if (total.value !== 100) { ui.toast("Weights must add up to 100.", "error"); return; }
  saving.value = true;
  try { await net.saveSettings({ fit_weights: Object.fromEntries(keys.map((k) => [k, Number(weights.value[k])])) as FitWeights }); const n = await net.rescoreAll(); ui.toast(`Weights saved · ${n} contacts re-scored.`); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } finally { saving.value = false; }
}
function normalise() {
  const t = total.value || 1; const next = Object.fromEntries(keys.map((k) => [k, Math.round((weights.value[k] / t) * 100)])) as FitWeights;
  const diff = 100 - Object.values(next).reduce((a, b) => a + b, 0); next[keys[0]] += diff; weights.value = next;
}

// Follow-up rules
async function saveRules() {
  saving.value = true;
  try { await net.saveSettings({ followup_rules: Object.fromEntries(Object.entries(rules.value).map(([k, r]) => [k, { enabled: r.enabled, days: Math.max(0, Math.round(+r.days)) }])) }); await net.recalc(net.live.map((c) => c.id)); ui.toast("Rules saved · follow-ups recalculated."); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Could not save", "error"); } finally { saving.value = false; }
}

async function signOut() { await supabase.auth.signOut(); router.replace("/login"); }
</script>

<template>
  <header class="mh-topbar"><div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Workspace</span><h1 class="mh-h1">Settings</h1></div></header>
  <div class="mh-content">
    <div style="display:flex;flex-wrap:wrap;gap:20px;align-items:flex-start">
      <nav class="mh-card" style="flex:1 1 220px;max-width:280px;padding:10px;display:flex;flex-direction:column;gap:2px" aria-label="Settings sections">
        <button v-for="s in SECTIONS" :key="s[0]" class="mh-nav-item" :class="{ 'is-active': section === s[0] }" :aria-current="section === s[0] ? 'page' : undefined" @click="section = s[0]"><span class="mh-nav-label">{{ s[1] }}</span></button>
      </nav>
      <div style="flex:999 1 560px;min-width:0;display:flex;flex-direction:column;gap:20px">
        <section v-if="section === 'profile'" class="mh-card mh-reveal" style="display:flex;flex-direction:column;gap:14px;max-width:640px">
          <h2 class="mh-h2">Profile</h2>
          <label class="mh-field">Full name<input v-model="profile.full_name" class="mh-input" autocomplete="name" /></label>
          <label class="mh-field">Email<input :value="email" class="mh-input" disabled /></label>
          <label class="mh-field">Date & number format<select v-model="profile.locale" class="mh-select"><option value="en-GB">English (UK)</option><option value="en-US">English (US)</option><option value="fr-FR">Français</option><option value="pt-BR">Português (Brasil)</option></select></label>
          <button class="mh-btn mh-btn--primary" style="align-self:flex-start" :disabled="savingProfile" @click="saveProfile">Save profile</button>
        </section>

        <section v-if="section === 'goals'" class="mh-card mh-reveal" style="display:flex;flex-direction:column;gap:14px;max-width:760px">
          <div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Career goals</h2><span class="mh-small">They shape Strategic Fit, AI drafts and insights.</span></div>
          <label class="mh-field">Target roles<input v-model="goals.roles" class="mh-input" placeholder="COO, Operations Director, VP Supply Chain" /></label>
          <label class="mh-field">Target sectors<input v-model="goals.sectors" class="mh-input" placeholder="Industrial, Energy, Logistics" /></label>
          <label class="mh-field">Target geographies<input v-model="goals.geographies" class="mh-input" placeholder="Paris, Lyon, Geneva" /></label>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:12px">
            <label class="mh-field">Home market (country)<input v-model="goals.home_country" class="mh-input" /></label>
            <label class="mh-row" style="gap:8px;font-size:13.5px;align-self:end;min-height:40px"><input v-model="goals.europe_ok" type="checkbox" class="mh-check" />Europe-wide roles are relevant</label>
          </div>
          <label class="mh-field">Transition narrative<textarea v-model="goals.transition" class="mh-textarea" placeholder="e.g. Moving from Brazil-based operations leadership into a French executive role" /></label>
          <hr class="mh-divider" />
          <h3 class="mh-h3">Weekly networking goals</h3>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(150px,100%),1fr));gap:12px">
            <label class="mh-field">Invitations<input v-model.number="goals.invitations" type="number" min="0" max="100" class="mh-input mh-mono" /></label>
            <label class="mh-field">Conversations<input v-model.number="goals.conversations" type="number" min="0" max="100" class="mh-input mh-mono" /></label>
            <label class="mh-field">Meetings<input v-model.number="goals.meetings" type="number" min="0" max="50" class="mh-input mh-mono" /></label>
            <label class="mh-field">Follow-up attempts<input v-model.number="goals.max_attempts" type="number" min="1" max="5" class="mh-input mh-mono" /></label>
          </div>
          <button class="mh-btn mh-btn--primary" style="align-self:flex-start" :disabled="saving" @click="saveGoals">{{ saving ? "Saving…" : "Save goals" }}</button>
        </section>

        <section v-if="section === 'fit'" class="mh-card mh-reveal" style="display:flex;flex-direction:column;gap:16px;max-width:760px">
          <div class="mh-row" style="justify-content:space-between;gap:10px;flex-wrap:wrap"><div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Strategic Fit weights</h2><span class="mh-small">Unknown data is never scored — the score is normalised over what is known, with a confidence level.</span></div><span class="mh-badge mh-mono" :class="total === 100 ? 'is-good' : 'is-warn'">Total {{ total }} / 100</span></div>
          <div v-for="k in keys" :key="k" style="display:grid;grid-template-columns:minmax(0,1fr) 180px 56px;gap:14px;align-items:center">
            <label :for="`w-${k}`" style="font-size:13.5px;font-weight:500">{{ FIT_LABELS[k] }}</label>
            <input :id="`w-${k}`" v-model.number="weights[k]" type="range" min="0" max="50" step="1" style="accent-color:var(--primary-hi)" />
            <span class="mh-mono" style="text-align:right">{{ weights[k] }}</span>
          </div>
          <div class="mh-row" style="gap:8px"><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="normalise">Balance to 100</button><button class="mh-btn mh-btn--ghost mh-btn--sm" @click="weights = { ...DEFAULT_WEIGHTS }">Reset defaults</button><span style="flex:1" /><button class="mh-btn mh-btn--primary" :disabled="saving || total !== 100" @click="saveWeights">{{ saving ? "Re-scoring…" : "Save & re-score" }}</button></div>
        </section>

        <section v-if="section === 'followups'" class="mh-card mh-reveal" style="display:flex;flex-direction:column;gap:12px;max-width:860px">
          <div style="display:flex;flex-direction:column;gap:4px"><h2 class="mh-h2">Follow-up rules</h2><span class="mh-small">MyHire suggests the next step — nothing is ever sent automatically.</span></div>
          <div class="mh-tablewrap"><table class="mh-table"><thead><tr><th>Trigger</th><th style="width:120px">Delay</th><th style="width:90px">Active</th></tr></thead><tbody>
            <tr v-for="(r, k) in RULES" :key="k"><td>{{ r.label }}</td><td><span class="mh-row" style="gap:6px"><input v-model.number="rules[k].days" type="number" min="0" max="120" class="mh-input mh-mono" style="width:64px;min-height:32px" :aria-label="`${r.label} delay`" /><span class="mh-small">{{ r.business ? "bd" : "d" }}</span></span></td><td><input v-model="rules[k].enabled" type="checkbox" class="mh-check" :aria-label="`${r.label} active`" /></td></tr>
          </tbody></table></div>
          <button class="mh-btn mh-btn--primary" style="align-self:flex-start" :disabled="saving" @click="saveRules">{{ saving ? "Recalculating…" : "Save & recalculate" }}</button>
        </section>

        <section v-if="section === 'appearance'" class="mh-card mh-reveal" style="display:flex;flex-direction:column;gap:14px;max-width:640px">
          <h2 class="mh-h2">Appearance</h2>
          <div class="mh-row" style="gap:12px;flex-wrap:wrap">
            <button v-for="t in (['dark','light'] as const)" :key="t" class="mh-card mh-card--lift" :style="{ padding: '14px', width: '200px', display: 'flex', flexDirection: 'column', gap: '10px', cursor: 'pointer', outline: ui.theme === t ? '2px solid var(--primary-hi)' : 'none', textAlign: 'left' }" :aria-pressed="ui.theme === t" @click="ui.setTheme(t, $event)">
              <span :style="{ height: '74px', borderRadius: '10px', background: t === 'dark' ? 'linear-gradient(135deg,#0b0b12,#1a1530)' : 'linear-gradient(135deg,#f7f6fb,#e9e4ff)', border: '1px solid var(--line)' }" />
              <b style="font-weight:600;text-transform:capitalize">{{ t }}</b>
            </button>
          </div>
          <label class="mh-row" style="gap:8px;font-size:13.5px"><input type="checkbox" class="mh-check" :checked="ui.collapsed" @change="ui.toggleSidebar()" />Collapse the sidebar by default</label>
        </section>

        <section v-if="section === 'account'" class="mh-card mh-reveal" style="display:flex;flex-direction:column;gap:14px;max-width:640px">
          <h2 class="mh-h2">Account</h2>
          <div class="mh-well" style="display:flex;gap:12px;align-items:center"><Icon name="download" :size="18" /><span style="flex:1;display:flex;flex-direction:column"><b style="font-weight:600">Chrome extension</b><span class="mh-small">Capture roles from any job board straight into your pipeline.</span></span><a href="/api/chrome-plugin-download" download class="mh-btn mh-btn--sm">Download</a></div>
          <div class="mh-well" style="display:flex;gap:12px;align-items:center"><Icon name="back" :size="18" /><span style="flex:1;display:flex;flex-direction:column"><b style="font-weight:600">Classic MyHire</b><span class="mh-small">The previous interface stays available during the transition.</span></span><a href="/dashboard" class="mh-btn mh-btn--sm">Open</a></div>
          <button class="mh-btn mh-btn--danger" style="align-self:flex-start" @click="signOut"><Icon name="logout" :size="14" />Sign out</button>
        </section>
      </div>
    </div>
  </div>
</template>
