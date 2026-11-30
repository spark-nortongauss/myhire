export type JobStatus = "not_applied" | "applied" | "proposal" | "interview" | "offer" | "rejected" | "no_answer" | "withdrawn";

export interface Job {
  id: string;
  user_id: string;
  job_title: string;
  company_name: string;
  status: JobStatus;
  archived: boolean;
  location: string | null;
  country: string | null;
  work_mode: string | null;
  platform: string | null;
  industry: string | null;
  salary_text: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_currency: string | null;
  match_score: number | null;
  applied_at: string | null;
  created_at: string;
  last_activity_at: string | null;
  status_updated_at: string | null;
  job_url: string | null;
  brief_description: string | null;
  job_description: string | null;
  notes: string | null;
  cv_id?: string | null;
  cv_file_path: string | null;
  cover_letter_file_path: string | null;
  ai_insights_json: Record<string, unknown> | null;
}

export interface Interview { id: string; job_application_id: string; interviewer: string; starts_at: string; duration_minutes: number; time_zone: string; meeting_url: string; notes: string; status: "scheduled" | "completed" | "cancelled"; }
export interface Action { id: string; job_application_id: string; title: string; due_at: string | null; waiting_on: "me" | "company"; completed: boolean; }
export interface Story { id: string; title: string; situation: string; task: string; action: string; result: string; short_version: string; skills: string[]; principles: string[]; language: "pt" | "en" | "fr"; status: "draft" | "ready"; }
export interface StoryLink { id: string; job_application_id: string; story_id: string; }
export interface JobEvent { id: string; event_type?: string; event_at: string; payload?: Record<string, unknown> | null; [k: string]: unknown; }
export interface CvVersion { id: string; name: string; summary: string; skills: string; fileName?: string | null; filePath?: string | null; fileSize?: number | null; isDefault: boolean; }
