import * as Linking from "expo-linking";
import { getSupabaseClient } from "@dignified/shared/supabase";

const inFlight = new Map<string, Promise<boolean>>();
const completed = new Set<string>();

function readParam(value: unknown): string | undefined {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return undefined;
}

function callbackParams(url: string) {
  const parsed = Linking.parse(url);
  const queryFromLinking = parsed.queryParams ?? {};
  const hashIndex = url.indexOf("#");
  const withoutHash = hashIndex >= 0 ? url.slice(0, hashIndex) : url;
  const queryIndex = withoutHash.indexOf("?");
  const query = new URLSearchParams(queryIndex >= 0 ? withoutHash.slice(queryIndex + 1) : "");
  const fragment = new URLSearchParams(hashIndex >= 0 ? url.slice(hashIndex + 1).replace(/^\?/, "") : "");

  return (name: string) =>
    readParam(queryFromLinking[name]) ?? query.get(name) ?? fragment.get(name) ?? undefined;
}

/**
 * Completes Supabase PKCE callbacks from Google OAuth and email links.
 * Some native browser implementations return the redirect URL directly, while
 * Android may dismiss the Custom Tab after delivering the URL through Linking.
 * The in-flight map prevents both paths from exchanging a one-time code twice.
 */
export function completeSupabaseAuthCallback(url: string): Promise<boolean> {
  if (completed.has(url)) return Promise.resolve(true);
  const existing = inFlight.get(url);
  if (existing) return existing;

  const operation = (async () => {
    const getParam = callbackParams(url);
    const providerError = getParam("error_description") ?? getParam("error");
    if (providerError) throw new Error(providerError);

    const code = getParam("code");
    const supabase = getSupabaseClient();

    if (code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) throw error;
      completed.add(url);
      if (completed.size > 30) completed.clear();
      return true;
    }

    // Support legacy/implicit callbacks as a compatibility fallback. New app
    // sign-ins use PKCE and should return an authorization code instead.
    const access_token = getParam("access_token");
    const refresh_token = getParam("refresh_token");
    if (access_token && refresh_token) {
      const { error } = await supabase.auth.setSession({ access_token, refresh_token });
      if (error) throw error;
      completed.add(url);
      if (completed.size > 30) completed.clear();
      return true;
    }

    return false;
  })();

  inFlight.set(url, operation);
  return operation.finally(() => inFlight.delete(url));
}
