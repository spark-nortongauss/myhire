<script setup lang="ts">
import { onBeforeUnmount, onMounted } from "vue";
defineProps<{ title: string; text?: string; cta?: string; danger?: boolean; busy?: boolean }>();
const emit = defineEmits<{ close: []; confirm: [] }>();
const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") emit("close"); };
onMounted(() => document.addEventListener("keydown", onKey));
onBeforeUnmount(() => document.removeEventListener("keydown", onKey));
</script>
<template>
  <Teleport to=".mh">
    <div class="mh-modal-back">
      <button class="scrim" aria-label="Cancel" @click="emit('close')" />
      <div class="mh-card mh-modal mh-reveal" role="alertdialog" aria-modal="true" :aria-label="title">
        <h2 class="mh-h2">{{ title }}</h2>
        <p v-if="text" class="mh-sub" style="font-size:13.5px">{{ text }}</p>
        <slot />
        <div v-if="cta" class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="emit('close')">Cancel</button><button class="mh-btn" :class="danger ? 'mh-btn--danger' : 'mh-btn--primary'" :disabled="busy" @click="emit('confirm')">{{ cta }}</button></div>
      </div>
    </div>
  </Teleport>
</template>
