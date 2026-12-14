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
    try {
      const supabase = getSupabaseClient();
      supabase.auth.getSession().then(({ data }) => { if (alive) { setSession(data.session); setLoading(false); } }).catch(() => { if (alive) setLoading(false); });
      const { data } = supabase.auth.onAuthStateChange((_event, next) => { if (alive) { setSession(next); setLoading(false); } });
      return () => { alive = false; data.subscription.unsubscribe(); };
    } catch { setLoading(false); return () => { alive = false; }; }
  }, []);
  return <AuthContext.Provider value={{ session, user: session?.user ?? null, loading }}>{children}</AuthContext.Provider>;
}
export const useAuth = () => useContext(AuthContext);
