<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";
import { useRoute, useRouter } from "vue-router";
import ParticleField from "@web/components/ParticleField.vue";
import Icon from "@web/components/Icon.vue";
import Logo from "@web/components/Logo.vue";
import { supabase, supabaseReady } from "@web/lib/supabase";
import { useUi } from "@web/stores/ui";

const ui = useUi();
const route = useRoute();
const router = useRouter();
const mode = ref<"link" | "password">("link");
const email = ref(""), password = ref(""), busy = ref(false), error = ref(""), sent = ref(false), cooldown = ref(0);
const form = ref(0), locked = ref(false), cycleKey = ref(0);
let cycle: number | undefined, tick: number | undefined;
const next = computed(() => { const n = String(route.query.next ?? "/"); return n.startsWith("/") && !n.startsWith("//") && !/[\\\r\n]/.test(n) ? n : "/"; });
const pillars = [
  { icon: "network", title: "Network", text: "Every relationship mapped by community and fit.", color: "#4FE3D1" },
  { icon: "funnel", title: "Opportunities", text: "Relationships become roles, discovery to offer.", color: "#B9A8FF" },
  { icon: "wave", title: "Interviews", text: "Rehearse with an AI panel until it lands.", color: "#B9A8FF" },
];
const startCycle = () => { clearInterval(cycle); cycle = window.setInterval(() => { if (!locked.value) { form.value = (form.value + 1) % 3; cycleKey.value++; } }, 7000); };
const pick = (i: number) => { form.value = i; locked.value = true; cycleKey.value++; };
const release = () => { locked.value = false; startCycle(); };
onMounted(() => { startCycle(); if (route.query.error) error.value = "This link has expired, was already used or was opened in another browser. Request a new one here."; });
onBeforeUnmount(() => { clearInterval(cycle); clearInterval(tick); });

async function submit() {
  if (busy.value || (mode.value === "link" && cooldown.value)) return;
  error.value = ""; busy.value = true;
  try {
    if (!supabaseReady) throw new Error("Sign-in is unavailable. Please try again in a few minutes.");
    if (mode.value === "password") {
      const { error: e } = await supabase.auth.signInWithPassword({ email: email.value.trim(), password: password.value });
      if (e) throw new Error("Invalid email or password.");
      router.replace(next.value);
    } else {
      const { error: e } = await supabase.auth.signInWithOtp({
        email: email.value.trim(),
        options: { shouldCreateUser: false, emailRedirectTo: `${location.origin}/auth/callback?next=${encodeURIComponent("/v2" + (next.value === "/" ? "" : next.value))}` },
      });
      if (e) throw new Error(e.status === 429 ? "Please wait a minute before requesting another link." : "We couldn't send the link. Check your account email and try again.");
      sent.value = true; cooldown.value = 60;
      clearInterval(tick); tick = window.setInterval(() => { cooldown.value = Math.max(0, cooldown.value - 1); if (!cooldown.value) clearInterval(tick); }, 1000);
    }
  } catch (e) { error.value = e instanceof Error ? e.message : "Could not sign in."; }
  finally { busy.value = false; }
}
</script>

<template>
  <div class="mh" :data-theme="ui.theme" style="min-height:100vh;display:flex;flex-wrap:wrap;background:var(--bg)">
    <section class="mh-login-hero" style="flex:1 1 600px;min-height:860px;position:relative;overflow:hidden;display:flex;flex-direction:column;gap:20px;padding:32px 48px;border-right:1px solid var(--line);background:radial-gradient(800px 460px at 55% 34%, rgba(110,75,242,0.16), transparent 70%), var(--bg)">
      <div class="mh-reveal" style="position:relative;z-index:2;display:flex;align-items:center;gap:12px">
        <Logo :size="34" /><span style="font-size:20px;font-weight:600;letter-spacing:-0.02em">MyHire</span><span class="mh-badge is-violet no-dot" style="margin-left:6px">Executive</span>
      </div>
      <div class="mh-login-stage" style="position:relative;flex:1 1 auto;min-height:340px;margin:0 -48px">
        <ParticleField :form="form" :theme="ui.theme" />
      </div>
      <div style="position:relative;z-index:2;display:flex;flex-direction:column;gap:16px">
        <span class="mh-eyebrow mh-reveal" style="--d:1;color:var(--ai)">Executive career OS</span>
        <h1 class="mh-reveal" style="--d:2;margin:0;font-size:clamp(38px,4.2vw,54px);line-height:1.02;letter-spacing:-0.045em;font-weight:600;text-wrap:balance;max-width:680px">Run your career like an operation.</h1>
        <p class="mh-reveal mh-sub" style="--d:3;font-size:16px;max-width:600px">Map your network, turn relationships into opportunities and walk into every interview prepared — one command center for your next executive role.</p>
        <div class="mh-reveal mh-login-cards" role="group" aria-label="What MyHire does" style="--d:4;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(180px,100%),1fr));gap:10px;margin-top:6px">
          <button v-for="(p, i) in pillars" :key="p.title" type="button" @mouseenter="pick(i)" @focus="pick(i)" @click="pick(i)" @mouseleave="release" @blur="release"
            :style="{ position: 'relative', display: 'flex', flexDirection: 'column', gap: '7px', textAlign: 'left', padding: '14px 14px 16px', borderRadius: '14px', cursor: 'pointer', font: 'inherit', color: 'var(--tx-1)', backdropFilter: 'blur(8px)', transition: 'border-color .25s, background .25s, transform .25s', border: form === i ? '1px solid var(--primary-line)' : '1px solid var(--line)', background: form === i ? 'color-mix(in srgb, var(--primary) 14%, transparent)' : 'color-mix(in srgb, var(--s1) 55%, transparent)', transform: form === i ? 'translateY(-2px)' : 'none' }">
            <span class="mh-row" style="justify-content:space-between"><Icon :name="p.icon" :size="20" :style="{ color: p.color }" /><span class="mh-mono" style="font-size:11px;color:var(--tx-3)">0{{ i + 1 }}</span></span>
            <span style="font-weight:600;font-size:13.5px">{{ p.title }}</span>
            <span class="mh-small" style="line-height:1.45">{{ p.text }}</span>
            <span style="position:absolute;left:14px;right:14px;bottom:0;height:2px;border-radius:2px;background:var(--line);overflow:hidden">
              <i v-if="form === i" :key="cycleKey" :style="{ display: 'block', height: '100%', background: 'var(--ai)', transformOrigin: 'left', animation: 'mh-grow-x 7s linear both', animationPlayState: locked ? 'paused' : 'running' }" />
            </span>
          </button>
        </div>
      </div>
      <div class="mh-small mh-login-foot" style="position:relative;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:16px;flex-wrap:wrap">
        <span class="mh-row"><span class="mh-live-dot" />All systems operational</span>
        <a href="/" style="color:var(--tx-3)">Classic MyHire</a>
      </div>
    </section>

    <section class="mh-login-form" style="flex:1 1 420px;min-height:640px;display:flex;align-items:center;justify-content:center;padding:40px 24px;position:relative">
      <button class="mh-btn mh-btn--ghost mh-icon-btn" style="position:absolute;top:24px;right:24px" :aria-label="ui.theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'" @click="ui.toggleTheme($event)"><Icon :name="ui.theme === 'dark' ? 'sun' : 'moon'" /></button>
      <form class="mh-reveal" style="--d:2;width:100%;max-width:400px;display:flex;flex-direction:column;gap:24px" @submit.prevent="submit">
        <div style="display:flex;flex-direction:column;gap:8px"><h2 class="mh-h1" style="font-size:28px">Welcome back</h2><p class="mh-sub">Sign in to your command center.</p></div>
        <div class="mh-seg" role="tablist" aria-label="Sign-in method" style="align-self:flex-start">
          <button type="button" role="tab" :aria-selected="mode === 'link'" :class="{ 'is-on': mode === 'link' }" @click="mode = 'link'"><Icon name="mail" :size="14" />Magic link</button>
          <button type="button" role="tab" :aria-selected="mode === 'password'" :class="{ 'is-on': mode === 'password' }" @click="mode = 'password'"><Icon name="lock" :size="14" />Password</button>
        </div>
        <div style="display:flex;flex-direction:column;gap:14px">
          <label class="mh-field">Work email<input v-model="email" class="mh-input" type="email" required placeholder="you@company.com" autocomplete="email" /></label>
          <label v-if="mode === 'password'" class="mh-field">Password<input v-model="password" class="mh-input" type="password" required autocomplete="current-password" /></label>
          <button class="mh-btn mh-btn--primary" style="min-height:46px;font-size:14.5px" :disabled="busy || (mode === 'link' && cooldown > 0)">
            {{ busy ? "Please wait…" : mode === "password" ? "Sign in" : cooldown ? `Resend in ${cooldown}s` : "Send magic link" }}<Icon name="arrow" :size="16" class="mh-nudge" />
          </button>
          <p v-if="sent && mode === 'link'" class="mh-small" style="margin:0;color:var(--good)">Check your inbox — the link signs you in on this browser.</p>
          <p v-else-if="mode === 'link'" class="mh-small" style="margin:0;display:flex;gap:8px"><Icon name="info" :size="15" style="flex:none;margin-top:2px" />We email a one-time link. It expires after use and works in the browser you request it from.</p>
          <p v-if="error" role="alert" class="mh-error" style="margin:0">{{ error }}</p>
        </div>
        <hr class="mh-divider" />
        <div class="mh-row mh-small" style="justify-content:space-between;flex-wrap:wrap"><span>Access is by invitation.</span></div>
      </form>
    </section>
  </div>
</template>
