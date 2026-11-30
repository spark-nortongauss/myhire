<script setup lang="ts">
import { useRoute } from "vue-router";
import Icon from "./Icon.vue";
import { useNet } from "@web/stores/net";
const route = useRoute();
const net = useNet();
defineEmits<{ add: [] }>();
const tabs = [
  { to: "/networking", label: "Overview", exact: true }, { to: "/networking/pipeline", label: "Pipeline" }, { to: "/networking/contacts", label: "Contacts" },
  { to: "/networking/organizations", label: "Organizations" }, { to: "/networking/activities", label: "Activities" }, { to: "/networking/follow-ups", label: "Follow-ups", due: true },
  { to: "/networking/meetings", label: "Meetings" }, { to: "/networking/introductions", label: "Introductions" }, { to: "/networking/map", label: "Map" },
  { to: "/networking/studio", label: "Studio" }, { to: "/networking/analytics", label: "Analytics" },
];
const on = (t: { to: string; exact?: boolean }) => (t.exact ? route.path === t.to : route.path.startsWith(t.to));
</script>
<template>
  <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap-reverse;border-bottom:1px solid var(--line)">
    <nav class="mh-tabs" aria-label="Networking" style="border-bottom:0;flex:1 0 auto;max-width:100%">
      <RouterLink v-for="t in tabs" :key="t.to" :to="t.to" class="mh-tab" style="padding-left:10px;padding-right:10px" :class="{ 'is-on': on(t) }" :aria-current="on(t) ? 'page' : undefined">
        {{ t.label }}<span v-if="t.label === 'Contacts' && net.live.length" class="mh-nav-count mh-mono">{{ net.live.length }}</span><span v-if="t.due && net.dueCount" class="mh-nav-count is-hot mh-mono">{{ net.dueCount }}</span>
      </RouterLink>
    </nav>
    <div style="display:flex;gap:8px;padding-bottom:8px;margin-left:auto">
      <RouterLink to="/networking/activities?log=1" class="mh-btn mh-btn--sm"><Icon name="pencil" :size="14" />Quick log</RouterLink>
      <RouterLink to="/settings?section=fit" class="mh-btn mh-btn--ghost mh-icon-btn mh-btn--sm" aria-label="Networking settings"><Icon name="sliders" :size="15" /></RouterLink>
      <RouterLink to="/networking/contacts?add=1" class="mh-btn mh-btn--primary mh-btn--sm"><Icon name="plus" :size="14" />Add contact</RouterLink>
    </div>
  </div>
</template>
