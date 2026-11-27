<script setup lang="ts">
import { computed } from "vue";
const props = withDefaults(defineProps<{ values: number[]; w?: number; h?: number; color?: string }>(), { w: 96, h: 32, color: "var(--primary-hi)" });
const pts = computed(() => {
  const v = props.values.length ? props.values : [0, 0]; const mx = Math.max(...v), mn = Math.min(...v), span = mx - mn || 1;
  return v.map((x, i) => `${(i / Math.max(1, v.length - 1)) * props.w},${props.h - 3 - ((x - mn) / span) * (props.h - 6)}`).join(" ");
});
</script>
<template><svg :width="w" :height="h" :viewBox="`0 0 ${w} ${h}`" aria-hidden="true" style="overflow:visible"><polyline :points="pts" fill="none" :stroke="color" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" class="mh-draw" /></svg></template>
