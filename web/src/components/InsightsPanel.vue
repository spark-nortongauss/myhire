<script setup lang="ts">
import { ref, watch } from "vue";
import Icon from "./Icon.vue";
import { api } from "@web/lib/api";
import type { Insight } from "@web/lib/insights";
import { useUi } from "@web/stores/ui";

const props = defineProps<{ title: string; scope: "jobs" | "network"; insights: Insight[]; facts: string[]; source: string }>();
const ui = useUi();
const ai = ref<Insight[] | null>(null), busy = ref(false), stamp = ref("");
watch(() => props.facts.join("|"), () => { ai.value = null; });
async function generate() {
  busy.value = true;
  try {
    const r = await api<{ insights: Insight[] }>("/api/ai/insights", { scope: props.scope, facts: props.facts });
    ai.value = r.insights.map((x, i) => ({ ...x, href: props.insights[i]?.href ?? x.href }));
    stamp.value = new Date().toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  } catch (e) { ui.toast(e instanceof Error ? e.message : "AI is unavailable right now.", "error"); }
  finally { busy.value = false; }
}
</script>
<template>
  <section class="mh-ai mh-reveal" style="--d:1;display:flex;flex-direction:column;gap:18px" :aria-label="title">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap">
      <div class="mh-row" style="gap:12px;flex-wrap:wrap"><span class="mh-ai-tag"><Icon name="sparkle" :size="11" />{{ title }}</span><span class="mh-small">{{ busy ? "Reading your data…" : ai ? `AI · generated ${stamp} from ${source}` : `Computed from ${source}` }}</span></div>
      <button class="mh-btn mh-btn--ghost mh-btn--sm" :disabled="busy" @click="generate"><Icon name="refresh" :size="14" />{{ ai ? "Regenerate" : "Sharpen with AI" }}</button>
    </div>
    <div v-if="busy" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:14px">
      <div v-for="n in 3" :key="n" style="display:flex;flex-direction:column;gap:10px"><div class="mh-shimmer" style="height:12px;width:40%" /><div class="mh-shimmer" style="height:18px;width:85%" /><div class="mh-shimmer" style="height:62px" /></div>
    </div>
    <div v-else style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:14px">
      <article v-for="(i, n) in ai ?? insights" :key="i.title" class="mh-well mh-reveal" :style="{ '--d': n + 2, display: 'flex', flexDirection: 'column', gap: '10px', background: 'var(--s2)' }">
        <span class="mh-eyebrow" style="color:var(--ai)">{{ i.kind }}</span>
        <h3 class="mh-h3" style="font-size:15.5px">{{ i.title }}</h3>
        <p class="mh-sub" style="font-size:13px">{{ i.body }}</p>
        <RouterLink v-if="i.href" :to="i.href" class="mh-btn mh-btn--ai mh-btn--sm" style="align-self:flex-start;margin-top:auto">{{ i.action ?? "Open" }}</RouterLink>
      </article>
    </div>
  </section>
</template>
