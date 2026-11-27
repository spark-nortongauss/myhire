import { NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { planFollowups, reconcile, type EngineContact } from "@/lib/networking/followups";

export const dynamic = "force-dynamic";
const body = z.object({ contactIds: z.array(z.string().uuid()).min(1).max(200) }).strict();

/** Recalculates automatic follow-ups for the given contacts after a relevant interaction. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  const ids = parsed.data.contactIds;

  const [contacts, acts, meetings, intros, open, settings] = await Promise.all([
    supabase.from("net_contacts").select("id,display_name,stage,stage_changed_at,connected_at,last_interaction_at,archived,do_not_contact,status_flags,priority").eq("user_id", user.id).in("id", ids),
    supabase.from("net_activities").select("contact_id,type,direction,is_draft,occurred_at").eq("user_id", user.id).in("contact_id", ids),
    supabase.from("net_meetings").select("id,contact_id,status,starts_at,title").eq("user_id", user.id).in("contact_id", ids),
    supabase.from("net_introductions").select("id,connector_id,status,kind,made_at,target_name").eq("user_id", user.id).in("connector_id", ids),
    supabase.from("net_followups").select("id,contact_id,rule_key,is_manual").eq("user_id", user.id).in("contact_id", ids).in("status", ["open", "in_progress", "snoozed"]),
    supabase.from("net_settings").select("max_attempts,followup_rules").eq("user_id", user.id).maybeSingle(),
  ]);
  const failed = [contacts, acts, meetings, intros, open, settings].find((r) => r.error);
  if (failed) return NextResponse.json({ error: "Could not load networking data" }, { status: 500 });

  let created = 0, cancelled = 0;
  for (const c of (contacts.data ?? []) as EngineContact[]) {
    const plan = planFollowups(
      c,
      (acts.data ?? []).filter((a) => a.contact_id === c.id),
      (meetings.data ?? []).filter((m) => m.contact_id === c.id),
      (intros.data ?? []).filter((i) => i.connector_id === c.id),
      settings.data ?? {},
    );
    const diff = reconcile((open.data ?? []).filter((t) => t.contact_id === c.id), plan);
    if (diff.cancel.length) {
      const { error } = await supabase.from("net_followups").update({ status: "cancelled" }).eq("user_id", user.id).in("id", diff.cancel);
      if (!error) cancelled += diff.cancel.length;
    }
    if (diff.create.length) {
      const { error } = await supabase.from("net_followups").insert(diff.create.map((t) => ({ ...t, contact_id: c.id, user_id: user.id })));
      if (!error) created += diff.create.length;
    }
  }
  return NextResponse.json({ ok: true, created, cancelled });
}
