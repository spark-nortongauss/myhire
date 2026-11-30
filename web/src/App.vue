<script setup lang="ts">
import { computed } from "vue";
import { useRoute } from "vue-router";
import AppShell from "./components/AppShell.vue";
import { useUi } from "./stores/ui";
const route = useRoute();
const ui = useUi();
const bare = computed(() => route.meta.bare === true);
document.documentElement.dataset.theme = ui.theme;
</script>
<template>
  <RouterView v-if="bare" />
  <AppShell v-else>
    <RouterView v-slot="{ Component }"><Transition name="mh-page" mode="out-in"><component :is="Component" :key="route.path" /></Transition></RouterView>
  </AppShell>
</template>
