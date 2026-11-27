<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
import Icon from "./Icon.vue";
defineProps<{ title: string; wide?: boolean }>();
const emit = defineEmits<{ close: [] }>();
const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") emit("close"); };
onMounted(() => document.addEventListener("keydown", onKey));
onBeforeUnmount(() => document.removeEventListener("keydown", onKey));
</script>
<template>
  <Teleport to=".mh">
    <div class="mh-drawer-back">
      <button class="scrim" aria-label="Close" @click="emit('close')" />
      <aside class="mh-drawer" role="dialog" aria-modal="true" :aria-label="title" :style="wide ? { width: 'min(680px, 100%)' } : undefined">
        <div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">{{ title }}</h2><button class="mh-btn mh-btn--ghost mh-icon-btn mh-btn--sm" aria-label="Close" @click="emit('close')"><Icon name="x" :size="16" /></button></div>
        <slot />
      </aside>
    </div>
  </Teleport>
</template>
