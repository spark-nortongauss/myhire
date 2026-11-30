<script setup lang="ts">
import { computed } from "vue";
import { useRoute, useRouter } from "vue-router";
import Icon from "./Icon.vue";
import Logo from "./Logo.vue";
import { useUi } from "@web/stores/ui";
import { useJobs } from "@web/stores/jobs";
import { useNet } from "@web/stores/net";
import { supabase } from "@web/lib/supabase";
import { initials } from "@web/lib/format";

const ui = useUi();
const jobs = useJobs();
const net = useNet();
const route = useRoute();
const router = useRouter();
jobs.load();
net.loadSummary();

const nav = computed(() => [
  { to: "/", label: "Command Center", icon: "dashboard", match: (p: string) => p === "/" },
  { to: "/opportunities", label: "Opportunities", icon: "briefcase", count: jobs.active.length || null, match: (p: string) => p.startsWith("/opportunities") },
  { to: "/discover", label: "Discover", icon: "compass", count: jobs.discovered.length ? `${jobs.discovered.length} new` : null, match: (p: string) => p.startsWith("/discover") },
  { to: "/networking", label: "Networking", icon: "network", count: net.dueCount || null, hot: true, match: (p: string) => p.startsWith("/networking") },
]);
const lib = computed(() => [{ to: "/documents", label: "Documents", icon: "file", match: (p: string) => p.startsWith("/documents") }]);
const tabs = computed(() => [
  { to: "/", label: "Home", icon: "dashboard", match: (p: string) => p === "/" },
  { to: "/opportunities", label: "Roles", icon: "briefcase", match: (p: string) => p.startsWith("/opportunities") },
  { to: "/networking", label: "Network", icon: "network", count: net.dueCount, match: (p: string) => p.startsWith("/networking") },
  { to: "/discover", label: "Discover", icon: "compass", match: (p: string) => p.startsWith("/discover") },
  { to: "/settings", label: "More", icon: "more", match: (p: string) => p.startsWith("/settings") || p.startsWith("/documents") },
]);
const name = computed(() => net.profileName || "My account");
async function signOut() { await supabase.auth.signOut(); router.replace("/login"); }
</script>

<template>
  <div class="mh" :data-theme="ui.theme">
    <a class="mh-sr" href="#main" style="position:fixed;left:8px;top:8px;z-index:90">Skip to content</a>
    <div class="mh-shell">
      <div class="mh-side-slot" style="background: var(--s1); border-right: 1px solid var(--line)">
        <div class="mh-side-full" :class="{ 'is-collapsed': ui.collapsed }" style="display:flex;flex-direction:column;gap:18px;padding:18px 14px 20px;position:sticky;top:0;min-height:100vh">
          <div class="mh-side-brand" style="display:flex;align-items:center;gap:10px;padding:2px 2px 2px 6px">
            <RouterLink to="/" aria-label="MyHire home" style="display:flex;flex:none"><Logo /></RouterLink>
            <span class="mh-hide-collapsed" style="font-size:17px;font-weight:600;letter-spacing:-0.02em;flex:1">MyHire</span>
            <button type="button" class="mh-btn mh-btn--ghost mh-icon-btn mh-btn--sm mh-theme-btn" :aria-label="ui.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'" :title="ui.theme === 'dark' ? 'Light mode' : 'Dark mode'" @click="ui.toggleTheme($event)"><Icon :name="ui.theme === 'dark' ? 'sun' : 'moon'" :size="17" /></button>
            <button class="mh-btn mh-btn--ghost mh-icon-btn mh-btn--sm mh-collapse-btn" :aria-label="ui.collapsed ? 'Expand sidebar' : 'Collapse sidebar'" :aria-expanded="!ui.collapsed" @click="ui.toggleSidebar()"><Icon name="panel" :size="17" /></button>
          </div>
          <nav class="mh-nav" aria-label="Main">
            <span class="mh-eyebrow mh-nav-label">Workspace</span>
            <RouterLink v-for="n in nav" :key="n.to" :to="n.to" class="mh-nav-item" :class="{ 'is-active': n.match(route.path) }" :aria-current="n.match(route.path) ? 'page' : undefined">
              <Icon :name="n.icon" /><span class="mh-label">{{ n.label }}</span>
              <span v-if="n.count" class="mh-nav-count mh-mono" :class="{ 'is-hot': n.hot }">{{ n.count }}</span>
            </RouterLink>
            <span class="mh-eyebrow mh-nav-label" style="margin-top:10px">Library</span>
            <RouterLink v-for="n in lib" :key="n.to" :to="n.to" class="mh-nav-item" :class="{ 'is-active': n.match(route.path) }"><Icon :name="n.icon" /><span class="mh-label">{{ n.label }}</span></RouterLink>
          </nav>
          <div style="flex:1 1 auto;min-height:16px" />
          <RouterLink v-if="net.goals" to="/networking" class="mh-card mh-card--lift mh-hide-collapsed" style="padding:14px;display:flex;flex-direction:column;gap:11px;background:var(--s2);align-self:stretch">
            <div class="mh-row" style="justify-content:space-between"><span class="mh-eyebrow">This week</span><span class="mh-small mh-mono">W{{ net.week }}</span></div>
            <div v-for="(g, i) in net.goals" :key="g.label" style="display:flex;flex-direction:column;gap:6px">
              <div class="mh-row" style="justify-content:space-between;font-size:12px"><span style="color:var(--tx-2)">{{ g.label }}</span><span class="mh-mono">{{ g.done }} / {{ g.target }}</span></div>
              <div class="mh-bar"><i :style="{ width: Math.min(100, (g.done / Math.max(1, g.target)) * 100) + '%', '--d': i, background: i === 1 ? 'var(--ai)' : undefined }" /></div>
            </div>
          </RouterLink>
          <nav class="mh-nav" aria-label="Account">
            <RouterLink to="/settings" class="mh-nav-item" :class="{ 'is-active': route.path.startsWith('/settings') }"><Icon name="sliders" /><span class="mh-label">Settings</span></RouterLink>
          </nav>
          <div class="mh-side-user" style="display:flex;align-items:center;gap:10px;padding:12px 6px 0;border-top:1px solid var(--line);align-self:stretch">
            <RouterLink to="/settings" class="mh-avatar" :aria-label="'Account: ' + name">{{ initials(name) }}</RouterLink>
            <div class="mh-hide-collapsed" style="display:flex;flex-direction:column;min-width:0;flex:1"><span class="mh-truncate" style="font-weight:600;font-size:13px">{{ name }}</span><span class="mh-truncate mh-small" style="font-size:11.5px">{{ net.targetLine }}</span></div>
            <button class="mh-btn mh-btn--ghost mh-icon-btn mh-btn--sm mh-hide-collapsed" aria-label="Sign out" @click="signOut"><Icon name="logout" :size="16" /></button>
          </div>
        </div>
        <nav class="mh-tabbar" aria-label="Main" style="grid-template-columns:repeat(6,minmax(0,1fr))">
          <RouterLink v-for="t in tabs" :key="t.to" :to="t.to" :class="{ 'is-active': t.match(route.path) }" :aria-current="t.match(route.path) ? 'page' : undefined">
            <Icon :name="t.icon" :size="20" />{{ t.label }}
            <span v-if="t.count" class="mh-mono" style="position:absolute;top:9px;left:calc(50% + 6px);min-width:16px;height:16px;padding:0 4px;border-radius:999px;background:var(--bad);color:#fff;font-size:10px;display:grid;place-items:center">{{ t.count }}</span>
          </RouterLink>
          <button type="button" class="mh-theme-btn" style="min-height:60px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-size:10.5px;font-weight:500;font-family:inherit;color:var(--tx-3);background:transparent;border:0;cursor:pointer" :aria-label="ui.theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'" @click="ui.toggleTheme($event)"><Icon :name="ui.theme === 'dark' ? 'sun' : 'moon'" :size="20" />{{ ui.theme === "dark" ? "Light" : "Dark" }}</button>
        </nav>
      </div>
      <main id="main" class="mh-main mh-atmos">
        <slot />
      </main>
    </div>
    <div aria-live="polite" style="position:fixed;right:16px;bottom:16px;z-index:80;display:flex;flex-direction:column;gap:8px;max-width:min(380px, calc(100vw - 32px))">
      <div v-for="t in ui.toasts" :key="t.id" class="mh-card mh-reveal" style="padding:12px 14px;display:flex;gap:10px;align-items:center;box-shadow:var(--shadow)" :style="{ borderColor: t.kind === 'error' ? 'color-mix(in srgb, var(--bad) 45%, transparent)' : 'var(--line-2)' }">
        <Icon :name="t.kind === 'error' ? 'alert' : 'check'" :size="16" :style="{ color: t.kind === 'error' ? 'var(--bad)' : 'var(--good)' }" /><span style="font-size:13.5px">{{ t.text }}</span>
      </div>
    </div>
  </div>
</template>
