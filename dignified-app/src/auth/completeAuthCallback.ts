import * as Linking from "expo-linking";
import { getSupabaseClient } from "@dignified/shared/supabase";

const inFlight = new Map<string, Promise<boolean>>();
const completed = new Set<string>();

function readParam(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return undefined;
}

/**
 * Completes Supabase PKCE callbacks opened from an email link or an OAuth browser.
 * The in-flight map prevents the app-link listener and the browser result handler
 * from trying to exchange the same one-time authorization code twice.
 */
export function completeSupabaseAuthCallback(url: string): Promise<boolean> {
  if (completed.has(url)) return Promise.resolve(true);
  const existing = inFlight.get(url);
  if (existing) return existing;

  const operation = (async () => {
    const params = Linking.parse(url).queryParams ?? {};
    const providerError = readParam(params.error_description) ?? readParam(params.error);
    if (providerError) throw new Error(providerError);

    const code = readParam(params.code);
    const supabase = getSupabaseClient();
    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
      completed.add(url);
      if (completed.size > 20) completed.clear();
      return true;
    }

    const access_token = readParam(params.access_token);
    const refresh_token = readParam(params.refresh_token);
    if (access_token && refresh_token) {
      const { error } = await supabase.auth.setSession({ access_token, refresh_token });
      if (error) throw error;
      completed.add(url);
      if (completed.size > 20) completed.clear();
      return true;
    }

    return false;
  })();

  inFlight.set(url, operation);
  return operation.finally(() => inFlight.delete(url));
}
