import React, { createContext, useContext, useEffect, useState } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient } from "../../vendor/shared/supabase/client";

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
      const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        if (!alive) return;
        setSession(nextSession);
        setLoading(false);
      });
      unsubscribe = () => data.subscription.unsubscribe();

      void supabase.auth.getSession()
        .then(({ data: sessionData, error }) => {
          if (error) throw error;
          if (alive) {
            setSession(sessionData.session);
            setLoading(false);
          }
        })
        .catch(() => {
          if (alive) {
            setSession(null);
            setLoading(false);
          }
        });
    } catch {
      setSession(null);
      setLoading(false);
    }

    return () => {
      alive = false;
      unsubscribe?.();
    };
  }, []);

  return <AuthContext.Provider value={{ session, user: session?.user ?? null, loading }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
