<script setup lang="ts">
import { computed, ref } from "vue";
import Icon from "@web/components/Icon.vue";
import { useNet, type Followup } from "@web/stores/net";
import { useUi } from "@web/stores/ui";
import { avatarTint, fmtDate, initials } from "@web/lib/format";

const props = defineProps<{ task: Followup; showContact?: boolean }>();
const net = useNet(), ui = useUi();
const c = computed(() => net.contactById(props.task.contact_id));
const overdue = computed(() => Date.parse(props.task.due_at) < new Date().setHours(0, 0, 0, 0));
const today = computed(() => !overdue.value && Date.parse(props.task.due_at) <= new Date().setHours(23, 59, 59, 999));
const busy = ref(false), menu = ref(false);
async function run(fn: () => Promise<unknown>, msg: string) { busy.value = true; try { await fn(); ui.toast(msg); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not update", "error"); } finally { busy.value = false; menu.value = false; } }
const studio = computed(() => `/networking/studio?contact=${props.task.contact_id}&purpose=${/invitation|qualified/.test(props.task.rule_key ?? "") ? "invitation" : /reply/.test(props.task.rule_key ?? "") ? "reply" : /thanks/.test(props.task.rule_key ?? "") ? "thank_you" : /dormant/.test(props.task.rule_key ?? "") ? "check_in" : "follow_up"}`);
</script>
<template>
  <div class="mh-row" style="gap:12px;padding:12px 0;border-top:1px solid var(--line);align-items:flex-start" :style="{ opacity: busy ? 0.5 : 1 }">
    <input type="checkbox" class="mh-check" style="margin-top:4px" :aria-label="`Complete ${task.title}`" :disabled="busy" @change="run(() => net.completeTask(task), 'Done — next step planned.')" />
    <RouterLink v-if="showContact && c" :to="`/networking/contacts/${c.id}`" class="mh-avatar mh-avatar--sm" :class="avatarTint(c.display_name)" :aria-label="c.display_name">{{ initials(c.display_name) }}</RouterLink>
    <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">
      <span style="font-size:13.5px;font-weight:500">{{ task.title }}</span>
      <span class="mh-small"><template v-if="showContact && c">{{ c.display_name }} · {{ c.organization_name }} · </template><span :style="{ color: overdue ? 'var(--bad)' : today ? 'var(--warn)' : undefined }">{{ overdue ? "Overdue · " : today ? "Today · " : "" }}{{ fmtDate(task.due_at) }}</span><template v-if="task.recommended_channel"> · {{ task.recommended_channel }}</template><template v-if="task.status === 'snoozed'"> · snoozed</template></span>
    </div>
    <RouterLink :to="studio" class="mh-btn mh-btn--ai mh-btn--sm mh-hide-sm"><Icon name="sparkle" :size="12" />Draft</RouterLink>
    <div style="position:relative">
      <button class="mh-btn mh-btn--ghost mh-icon-btn mh-btn--sm" aria-label="More actions" :aria-expanded="menu" @click="menu = !menu"><Icon name="more" :size="15" /></button>
      <div v-if="menu" class="mh-card" style="position:absolute;right:0;top:34px;z-index:20;padding:6px;min-width:190px;display:flex;flex-direction:column;gap:2px" @mouseleave="menu = false">
        <button class="mh-nav-item" @click="run(() => net.snooze(task, 1), 'Snoozed to tomorrow.')"><span class="mh-nav-label">Snooze 1 day</span></button>
        <button class="mh-nav-item" @click="run(() => net.snooze(task, 3), 'Snoozed 3 days.')"><span class="mh-nav-label">Snooze 3 days</span></button>
        <button class="mh-nav-item" @click="run(() => net.snooze(task, 7), 'Snoozed a week.')"><span class="mh-nav-label">Snooze 1 week</span></button>
        <button class="mh-nav-item" @click="run(() => net.setTask(task.id, { status: 'skipped', completed_at: new Date().toISOString() }), 'Skipped.')"><span class="mh-nav-label">Skip this step</span></button>
        <button class="mh-nav-item" @click="run(() => net.pauseContact(task.contact_id), 'Contact paused — no more follow-ups.')"><span class="mh-nav-label">Pause this contact</span></button>
      </div>
    </div>
  </div>
</template>
