import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function createBearerSupabaseClient(
  bearer: string,
  options?: { fetch?: typeof fetch }
): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) {
    throw new Error("Supabase publishable configuration is required.");
  }
  return createClient(url, publishableKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: {
      headers: { Authorization: `Bearer ${bearer}` },
      fetch: options?.fetch,
    },
  });
}
