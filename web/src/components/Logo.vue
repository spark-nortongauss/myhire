<template>
  <svg :width="size" :height="size" viewBox="0 0 34 34" aria-hidden="true"><rect x="0.5" y="0.5" width="33" height="33" rx="10" fill="#6E4BF2" /><path d="M9 23V12l8 7 8-7v11" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" /><circle cx="25" cy="12" r="2.6" fill="#4FE3D1" /></svg>
</template>
<script setup lang="ts">withDefaults(defineProps<{ size?: number }>(), { size: 30 });</script>
