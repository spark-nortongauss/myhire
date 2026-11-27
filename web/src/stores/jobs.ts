import { defineStore } from "pinia";
import { supabase, currentUserId } from "@web/lib/supabase";
import { api } from "@web/lib/api";
import type { Action, Interview, Job, JobStatus, Story, StoryLink } from "@web/lib/types";

export const useJobs = defineStore("jobs", {
  state: () => ({
    jobs: [] as Job[],
    interviews: [] as Interview[],
    actions: [] as Action[],
    stories: [] as Story[],
    links: [] as StoryLink[],
    loaded: false,
    loading: false,
    error: "" as string,
  }),
  getters: {
    byId: (s) => (id: string) => s.jobs.find((j) => j.id === id),
    active: (s) => s.jobs.filter((j) => !j.archived && ["applied", "proposal", "interview"].includes(j.status)),
    discovered: (s) => s.jobs.filter((j) => !j.archived && j.status === "not_applied"),
    upcomingInterviews: (s) => s.interviews.filter((i) => i.status === "scheduled" && Date.parse(i.starts_at) >= Date.now()).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
  },
  actions: {
    async load(force = false) {
      if (this.loading || (this.loaded && !force)) return;
      this.loading = true; this.error = "";
      try {
        const uid = await currentUserId();
        const [jobs, iv, ac, st, ln] = await Promise.all([
          supabase.from("v_job_applications_enriched").select("*").eq("user_id", uid).order("created_at", { ascending: false }),
          supabase.from("job_interviews").select("*").eq("user_id", uid).order("starts_at"),
          supabase.from("job_actions").select("*").eq("user_id", uid).order("created_at"),
          supabase.from("star_stories").select("*").eq("user_id", uid).order("updated_at", { ascending: false }),
          supabase.from("job_star_stories").select("*").eq("user_id", uid),
        ]);
        const err = [jobs, iv, ac, st, ln].find((r) => r.error)?.error;
        if (err) throw new Error("Could not load your workspace. Please retry.");
        this.jobs = (jobs.data ?? []) as Job[];
        this.interviews = (iv.data ?? []) as Interview[];
        this.actions = (ac.data ?? []) as Action[];
        this.stories = (st.data ?? []) as Story[];
        this.links = (ln.data ?? []) as StoryLink[];
        this.loaded = true;
      } catch (e) {
        this.error = e instanceof Error ? e.message : "Could not load your workspace.";
      } finally { this.loading = false; }
    },
    async setStatus(id: string, status: JobStatus) {
      const job = this.byId(id); if (!job) return;
      const prev = job.status; job.status = status;
      try { await api("/api/jobs/update-status", { id, status }); }
      catch (e) { job.status = prev; throw e; }
    },
    async updateDetails(id: string, payload: Partial<Job> & Record<string, unknown>) {
      await api("/api/jobs/update-details", { id, payload });
      const job = this.byId(id); if (job) Object.assign(job, payload);
    },
    async setArchived(ids: string[], archived: boolean) {
      const { error } = await supabase.from("job_applications").update({ archived }).in("id", ids);
      if (error) throw new Error(error.message);
      this.jobs.forEach((j) => { if (ids.includes(j.id)) j.archived = archived; });
    },
    /** Workspace mutations go through the existing validated /api/workspace route. */
    async workspace(resource: "interviews" | "actions" | "stories" | "links", data: unknown, id?: string, remove = false) {
      const res = await fetch("/api/workspace", {
        method: remove ? "DELETE" : id ? "PATCH" : "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ resource, ...(id ? { id } : {}), ...(!remove ? { data } : {}) }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(body.error ?? "Could not save.");
      await this.load(true);
      return body;
    },
  },
});
