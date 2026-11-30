<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import Icon from "@web/components/Icon.vue";
import Drawer from "@web/components/Drawer.vue";
import Modal from "@web/components/Modal.vue";
import { supabase, currentUserId } from "@web/lib/supabase";
import { api } from "@web/lib/api";
import { useJobs } from "@web/stores/jobs";
import { useUi } from "@web/stores/ui";
import { companyMark, fmtDate } from "@web/lib/format";
import type { CvVersion } from "@web/lib/types";

const jobs = useJobs(), ui = useUi();
jobs.load();
const cvs = ref<CvVersion[]>([]), loading = ref(true), busy = ref(false), error = ref("");
async function reload() { try { cvs.value = (await api<{ cvs: CvVersion[] }>("/api/cvs")).cvs; error.value = ""; } catch (e) { error.value = e instanceof Error ? e.message : "Could not load CVs."; } finally { loading.value = false; } }
onMounted(reload);

const usage = computed(() => {
  const m = new Map<string, number>();
  for (const j of jobs.jobs) {
    const vid = (j.ai_insights_json as Record<string, unknown> | null)?.cv_version_id as string | undefined;
    const cv = cvs.value.find((c) => c.id === vid || (c.filePath && c.filePath === j.cv_file_path));
    if (cv) m.set(cv.id, (m.get(cv.id) ?? 0) + 1);
  }
  return m;
});
const responseRate = (cvId: string) => {
  const linked = jobs.jobs.filter((j) => { const vid = (j.ai_insights_json as Record<string, unknown> | null)?.cv_version_id; const cv = cvs.value.find((c) => c.id === cvId); return vid === cvId || (cv?.filePath && cv.filePath === j.cv_file_path); });
  const applied = linked.filter((j) => j.status !== "not_applied");
  if (applied.length < 3) return null;
  return Math.round((applied.filter((j) => ["proposal", "interview", "offer"].includes(j.status)).length / applied.length) * 100);
};

async function uploadPdf(id: string, file: File) {
  if (!/\.pdf$/i.test(file.name) || (file.type && file.type !== "application/pdf")) throw new Error("Only PDF files are allowed.");
  if (file.size > 5 * 1024 * 1024) throw new Error("CV file must be 5 MB or smaller.");
  const uid = await currentUserId();
  const filePath = `${uid}/cv-versions/${id}/${crypto.randomUUID()}.pdf`;
  const { error: e } = await supabase.storage.from("job-files").upload(filePath, file, { contentType: "application/pdf" });
  if (e) throw new Error(e.message);
  return { filePath, fileName: file.name, fileSize: file.size };
}

const drawer = ref(false), editing = ref<CvVersion | null>(null);
const form = ref({ name: "", summary: "", skills: "" }), file = ref<File | null>(null);
function openNew() { editing.value = null; form.value = { name: "", summary: "", skills: "" }; file.value = null; drawer.value = true; }
function openEdit(c: CvVersion) { editing.value = c; form.value = { name: c.name, summary: c.summary, skills: c.skills }; file.value = null; drawer.value = true; }
async function save() {
  busy.value = true;
  const id = editing.value?.id ?? crypto.randomUUID();
  let attachment: { filePath?: string; fileName?: string; fileSize?: number } = {};
  try {
    if (file.value) attachment = await uploadPdf(id, file.value);
    const name = form.value.name.trim() || file.value?.name.replace(/\.pdf$/i, "") || "CV profile";
    if (editing.value) {
      // The CV route only inserts; profile edits go straight to user_cvs under its owner-only RLS policy.
      const { error: e } = await supabase.from("user_cvs").update({ name, parsed_text: form.value.summary.trim(), parsed_skills: form.value.skills.split(/[,\n]/).map((x) => x.trim()).filter(Boolean) }).eq("id", id);
      if (e) throw new Error("Could not update the CV.");
      if (attachment.filePath) await api("/api/cvs", { action: "attach-file", id, ...attachment }, "PATCH");
    } else await api("/api/cvs", { id, ...form.value, name, ...attachment, isDefault: cvs.value.length === 0 });
    drawer.value = false; ui.toast(editing.value ? "CV updated." : "CV saved to your account."); await reload();
  } catch (e) {
    if (attachment.filePath) await supabase.storage.from("job-files").remove([attachment.filePath]);
    ui.toast(e instanceof Error ? e.message : "Could not save the CV.", "error");
  } finally { busy.value = false; }
}
async function setDefault(c: CvVersion) { try { await api("/api/cvs", { action: "set-default", id: c.id }, "PATCH"); await reload(); ui.toast(`${c.name} is now your default CV.`); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not update", "error"); } }
async function replaceFile(c: CvVersion, ev: Event) {
  const f = (ev.target as HTMLInputElement).files?.[0]; if (!f) return;
  busy.value = true;
  try { const a = await uploadPdf(c.id, f); try { await api("/api/cvs", { action: "attach-file", id: c.id, ...a }, "PATCH"); } catch (e) { await supabase.storage.from("job-files").remove([a.filePath]); throw e; } await reload(); ui.toast("PDF attached."); }
  catch (e) { ui.toast(e instanceof Error ? e.message : "Upload failed", "error"); } finally { busy.value = false; (ev.target as HTMLInputElement).value = ""; }
}
async function openFile(path?: string | null) { if (!path) return; const { data } = await supabase.storage.from("job-files").createSignedUrl(path, 120); if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener,noreferrer"); else ui.toast("Could not open the file.", "error"); }
const toDelete = ref<CvVersion | null>(null);
async function remove() { const c = toDelete.value; if (!c) return; try { await api("/api/cvs", { id: c.id }, "DELETE"); toDelete.value = null; await reload(); ui.toast("CV deleted."); } catch (e) { ui.toast(e instanceof Error ? e.message : "Could not delete", "error"); } }

const letters = computed(() => jobs.jobs.filter((j) => !j.archived && ((j.ai_insights_json as Record<string, unknown> | null)?.cover_letter_draft || j.cover_letter_file_path)).slice(0, 30));
const fmtSize = (n?: number | null) => (n ? `${(n / 1024 / 1024).toFixed(n > 1024 * 1024 ? 1 : 2)} MB` : "");
</script>

<template>
  <header class="mh-topbar">
    <div style="display:flex;flex-direction:column;gap:4px"><span class="mh-eyebrow">Your materials</span><h1 class="mh-h1">Documents</h1></div>
    <button class="mh-btn mh-btn--primary mh-btn--sm" @click="openNew"><Icon name="plus" :size="14" />New CV version</button>
  </header>
  <div class="mh-content">
    <div v-if="error" class="mh-error" role="alert">{{ error }} <button class="mh-btn mh-btn--sm" @click="reload">Retry</button></div>
    <section style="display:flex;flex-direction:column;gap:14px">
      <div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">CV versions</h2><span class="mh-small">Used for matching, cover letters and interview prep</span></div>
      <div v-if="loading" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr));gap:16px"><div v-for="n in 3" :key="n" class="mh-shimmer" style="height:180px;border-radius:16px" /></div>
      <div v-else-if="!cvs.length" class="mh-empty"><Icon name="file" :size="22" /><b>No CV versions yet</b><span class="mh-small">Create your first profile — every search and letter is tailored from it.</span><button class="mh-btn mh-btn--primary mh-btn--sm" @click="openNew">Create CV version</button></div>
      <div v-else style="display:grid;grid-template-columns:repeat(auto-fill,minmax(min(320px,100%),1fr));gap:16px">
        <article v-for="(c, i) in cvs" :key="c.id" class="mh-card mh-card--lift mh-reveal" :style="{ '--d': i, display: 'flex', flexDirection: 'column', gap: '12px' }">
          <div class="mh-row" style="gap:12px;align-items:flex-start">
            <span class="mh-logo" style="background:linear-gradient(135deg,var(--primary),#3c2a8a);color:#fff"><Icon name="file" :size="18" /></span>
            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px"><b style="font-weight:600">{{ c.name }}</b><span class="mh-small">{{ c.fileName ? `${c.fileName} · ${fmtSize(c.fileSize)}` : "No PDF attached" }}</span></div>
            <span v-if="c.isDefault" class="mh-badge is-violet">Default</span>
          </div>
          <p style="margin:0;font-size:13px;color:var(--tx-2);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden">{{ c.summary || "No summary yet — add one so matching and letters can use it." }}</p>
          <div class="mh-row" style="gap:6px;flex-wrap:wrap"><span v-for="s in c.skills.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 6)" :key="s" class="mh-badge no-dot">{{ s }}</span></div>
          <div class="mh-row" style="gap:16px;padding-top:4px;border-top:1px solid var(--line)"><span class="mh-small"><b class="mh-mono" style="color:var(--tx-1)">{{ usage.get(c.id) ?? 0 }}</b> applications</span><span v-if="responseRate(c.id) != null" class="mh-small"><b class="mh-mono" style="color:var(--good)">{{ responseRate(c.id) }}%</b> reached interview</span></div>
          <div class="mh-row" style="gap:6px;flex-wrap:wrap">
            <button v-if="c.filePath" class="mh-btn mh-btn--ghost mh-btn--sm" @click="openFile(c.filePath)">Open PDF</button>
            <label class="mh-btn mh-btn--ghost mh-btn--sm" style="cursor:pointer"><Icon name="upload" :size="13" />{{ c.filePath ? "Replace PDF" : "Attach PDF" }}<input type="file" accept="application/pdf,.pdf" class="mh-sr" :disabled="busy" @change="replaceFile(c, $event)" /></label>
            <button class="mh-btn mh-btn--ghost mh-btn--sm" @click="openEdit(c)">Edit</button>
            <button v-if="!c.isDefault" class="mh-btn mh-btn--ghost mh-btn--sm" @click="setDefault(c)">Set default</button>
            <span style="flex:1" />
            <button class="mh-btn mh-btn--ghost mh-icon-btn mh-btn--sm" :aria-label="`Delete ${c.name}`" @click="toDelete = c"><Icon name="trash" :size="14" /></button>
          </div>
        </article>
      </div>
    </section>

    <section class="mh-card" style="display:flex;flex-direction:column;gap:12px">
      <div class="mh-row" style="justify-content:space-between"><h2 class="mh-h2">Cover letters</h2><span class="mh-small">Generated or uploaded per opportunity</span></div>
      <RouterLink v-for="j in letters" :key="j.id" :to="`/opportunities/${j.id}?tab=docs`" class="mh-row mh-card--lift" style="gap:12px;padding:10px;border-radius:12px;color:inherit">
        <span class="mh-logo mh-logo--sm">{{ companyMark(j.company_name) }}</span>
        <span style="flex:1;min-width:0;display:flex;flex-direction:column"><b class="mh-truncate" style="font-weight:600;font-size:13.5px">{{ j.job_title }}</b><span class="mh-small">{{ j.company_name }} · updated {{ fmtDate(j.last_activity_at ?? j.created_at) }}</span></span>
        <span class="mh-badge" :class="j.cover_letter_file_path ? 'is-good' : 'is-ai'">{{ j.cover_letter_file_path ? "File uploaded" : "AI draft" }}</span>
      </RouterLink>
      <p v-if="!letters.length" class="mh-small" style="margin:0">No letters yet. Open an opportunity → Documents → Generate draft.</p>
    </section>
  </div>

  <Drawer v-if="drawer" :title="editing ? 'Edit CV version' : 'New CV version'" @close="drawer = false">
    <label class="mh-field">Version name<input v-model="form.name" class="mh-input" placeholder="e.g. COO — Industrial, EN" /></label>
    <label class="mh-field">PDF (up to 5 MB){{ editing?.fileName ? ` · current: ${editing.fileName}` : "" }}<input type="file" accept="application/pdf,.pdf" class="mh-input" style="padding:8px" @change="file = ($event.target as HTMLInputElement).files?.[0] ?? null" /></label>
    <label class="mh-field">Profile summary<textarea v-model="form.summary" class="mh-textarea" style="min-height:160px" placeholder="The narrative used for matching and cover letters" /></label>
    <label class="mh-field">Core skills (comma separated)<textarea v-model="form.skills" class="mh-textarea" style="min-height:80px" /></label>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="drawer = false">Cancel</button><button class="mh-btn mh-btn--primary" :disabled="busy || (!form.name.trim() && !file)" @click="save">{{ busy ? "Saving…" : "Save" }}</button></div>
  </Drawer>
  <Modal v-if="toDelete" title="Delete CV version?" @close="toDelete = null">
    <p style="margin:0;color:var(--tx-2)">“{{ toDelete.name }}” will be removed from your account. Applications that used it keep their attached file.</p>
    <div class="mh-row" style="gap:8px;justify-content:flex-end"><button class="mh-btn mh-btn--ghost" @click="toDelete = null">Cancel</button><button class="mh-btn mh-btn--danger" @click="remove">Delete</button></div>
  </Modal>
</template>
