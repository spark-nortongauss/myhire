<script setup lang="ts">
/** Grouped columns over time (≤ 3 series, one shared axis). Legend + per-column tooltip. */
import { computed } from "vue";
const props = defineProps<{ labels: string[]; series: { name: string; color: string; values: number[] }[]; height?: number }>();
const max = computed(() => Math.max(1, ...props.series.flatMap((s) => s.values)));
</script>
<template>
  <div>
    <div class="mh-legend" style="margin-bottom:12px"><span v-for="s in series" :key="s.name"><span class="mh-key" :style="{ background: s.color }" />{{ s.name }}</span></div>
    <div :style="{ height: (height ?? 180) + 'px', display: 'grid', gridTemplateColumns: `repeat(${labels.length}, minmax(0,1fr))`, gap: '6px', alignItems: 'end', borderBottom: '1px solid var(--line-2)', background: 'repeating-linear-gradient(to top, var(--grid) 0 1px, transparent 1px 45px)' }">
      <button v-for="(l, i) in labels" :key="l + i" class="mh-hit" style="height:100%;align-items:flex-end;gap:2px" :aria-label="`${l}: ${series.map((s) => s.name + ' ' + s.values[i]).join(', ')}`">
        <span v-for="s in series" :key="s.name" class="mh-col-bar" :style="{ display: 'block', width: 88 / series.length + '%', height: (s.values[i] / max) * 100 + '%', minHeight: s.values[i] ? '2px' : '0', background: s.color, borderRadius: '3px 3px 0 0', '--d': i }" />
        <span class="mh-tip"><span class="mh-mono" style="color:var(--tx-3);font-size:11px">{{ l }}</span><span v-for="s in series" :key="s.name"><span class="mh-key" :style="{ background: s.color }" />{{ s.name }} <b class="mh-mono">{{ s.values[i] }}</b></span></span>
      </button>
    </div>
    <div class="mh-small mh-mono" style="display:flex;justify-content:space-between;margin-top:6px;font-size:11px"><span>{{ labels[0] }}</span><span>{{ labels[Math.floor(labels.length / 2)] }}</span><span>{{ labels[labels.length - 1] }}</span></div>
  </div>
</template>
