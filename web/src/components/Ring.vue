<script setup lang="ts">
withDefaults(defineProps<{ value: number; label?: string | number; size?: "sm" | "md" | "lg"; color?: string; px?: number }>(), { size: "md", color: "var(--ai)" });
</script>
<template>
  <span class="mh-ring" :class="size === 'sm' ? 'mh-ring--sm' : size === 'lg' ? 'mh-ring--lg' : ''" :style="{ '--v': Math.max(0, Math.min(100, value)), '--c': color, ...(px ? { width: px + 'px', height: px + 'px' } : {}) }" role="img" :aria-label="`${label ?? value}`"><span :style="px ? { fontSize: Math.round(px / 3.6) + 'px' } : undefined">{{ label ?? value }}</span></span>
</template>
