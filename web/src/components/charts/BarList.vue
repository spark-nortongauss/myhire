<script setup lang="ts">
/** Horizontal bars: magnitude by category. Single series, labelled values, hover tooltip. */
defineProps<{ rows: { label: string; value: number; color?: string; note?: string; display?: string }[]; max?: number; labelWidth?: number; unit?: string }>();
</script>
<template>
  <div style="display:flex;flex-direction:column;gap:10px">
    <div v-for="(r, i) in rows" :key="r.label" class="mh-tipwrap" tabindex="0" :style="{ display: 'grid', gridTemplateColumns: `${labelWidth ?? 150}px minmax(0,1fr) 48px`, gap: '12px', alignItems: 'center' }">
      <span style="font-size:13px;color:var(--tx-2)" class="mh-truncate">{{ r.label }}</span>
      <div style="height:16px;border-radius:4px;background:var(--s2);overflow:hidden">
        <div class="mh-col-bar" :style="{ height: '100%', width: (max || Math.max(...rows.map((x) => x.value), 1)) ? (r.value / (max || Math.max(...rows.map((x) => x.value), 1))) * 100 + '%' : '0%', background: r.color ?? 'var(--c1)', borderRadius: '0 4px 4px 0', transformOrigin: 'left', animationName: 'mh-grow-x', '--d': i }" />
      </div>
      <span class="mh-num" style="text-align:right">{{ r.display ?? r.value }}{{ unit ?? "" }}</span>
      <span class="mh-tip" style="left:50%">{{ r.label }} · {{ r.display ?? r.value }}{{ unit ?? "" }}<span v-if="r.note" class="mh-small">{{ r.note }}</span></span>
    </div>
    <p v-if="!rows.length" class="mh-small" style="margin:0">No data yet.</p>
  </div>
</template>
