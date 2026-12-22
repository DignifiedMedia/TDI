import React, { createContext, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { registerStudioPushDevice } from "../notifications/pushRegistration";

type AuthValue = { session: Session | null; user: User | null; loading: boolean };
const AuthContext = createContext<AuthValue>({ session: null, user: null, loading: true });

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    let unsubscribe: (() => void) | undefined;
    try {
      const supabase = getSupabaseClient();
      const { data } = supabase.auth.onAuthStateChange((_event, next) => {
        if (alive) { setSession(next); setLoading(false); }
      });
      unsubscribe = () => data.subscription.unsubscribe();
      void supabase.auth.getSession().then(({ data: result, error }) => {
        if (error) throw error;
        if (alive) { setSession(result.session); setLoading(false); }
      }).catch(() => { if (alive) { setSession(null); setLoading(false); } });
    } catch { setSession(null); setLoading(false); }
    return () => { alive = false; unsubscribe?.(); };
  }, []);
  useEffect(() => {
    const userId = session?.user?.id;
    if (!userId) return;
    let active = true;
    void (async () => {
      try {
        const supabase = getSupabaseClient();
        const { data, error } = await supabase.from("studio_notification_preferences")
          .select("push_enabled").eq("user_id", userId).maybeSingle();
        if (!active || error || data?.push_enabled !== true) return;
        await registerStudioPushDevice(userId);
      } catch {
        // Sign-in must not be blocked by an unavailable notification service.
      }
    })();
    return () => { active = false; };
  }, [session?.user?.id]);
  return <AuthContext.Provider value={{ session, user: session?.user ?? null, loading }}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
