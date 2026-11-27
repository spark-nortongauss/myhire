import { createBrowserClient } from "@supabase/ssr";

const url = import.meta.env.NEXT_PUBLIC_SUPABASE_URL;
const anon = import.meta.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

/** Cookie-based browser client: the same session the Next.js API routes and middleware read. */
export const supabase = createBrowserClient(url ?? "https://invalid.local", anon ?? "missing");
export const supabaseReady = Boolean(url && anon);

export async function currentUserId(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Your session has expired. Please sign in again.");
  return data.user.id;
}
