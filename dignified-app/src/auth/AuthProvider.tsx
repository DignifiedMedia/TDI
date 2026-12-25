import React, { createContext, useContext, useEffect, useState } from "react";
import { AppState, type AppStateStatus } from "react-native";
import * as Linking from "expo-linking";
import type { Session, User } from "@supabase/supabase-js";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { completeSupabaseAuthCallback } from "./completeAuthCallback";
import { registerStudioPushDevice } from "../notifications/pushRegistration";

type AuthValue = {
  session: Session | null;
  user: User | null;
  loading: boolean;
  authError: string | null;
  recoveryRequired: boolean;
  clearRecovery: () => void;
};
const AuthContext = createContext<AuthValue>({ session: null, user: null, loading: true, authError: null, recoveryRequired: false, clearRecovery: () => undefined });

export function AuthProvider({ children }: React.PropsWithChildren) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [recoveryRequired, setRecoveryRequired] = useState(false);

  useEffect(() => {
    let alive = true;
    let initialised = false;
    let authEventObserved = false;
    let unsubscribe: (() => void) | undefined;
    let removeUrlListener: (() => void) | undefined;

    const handleCallback = async (url: string) => {
      try {
        await completeSupabaseAuthCallback(url);
      } catch (error) {
        if (alive) setAuthError(error instanceof Error ? error.message : "The sign-in link could not be completed.");
      }
    };

    try {
      const supabase = getSupabaseClient();
      const { data } = supabase.auth.onAuthStateChange((event, nextSession) => {
        authEventObserved = true;
        if (!alive) return;
        setSession(nextSession);
        if (event === "PASSWORD_RECOVERY") setRecoveryRequired(true);
        if (event === "SIGNED_OUT") setRecoveryRequired(false);
        if (nextSession) setAuthError(null);
        if (initialised) setLoading(false);
      });
      unsubscribe = () => data.subscription.unsubscribe();

      const urlSubscription = Linking.addEventListener("url", ({ url }) => { void handleCallback(url); });
      removeUrlListener = () => urlSubscription.remove();

      const initialise = async () => {
        const [sessionResult, initialUrl] = await Promise.all([
          supabase.auth.getSession(),
          Linking.getInitialURL().catch(() => null)
        ]);
        if (initialUrl) await handleCallback(initialUrl);
        if (sessionResult.error) throw sessionResult.error;
        if (!alive) return;
        // A callback or auth event may have refreshed the session while getSession
        // was resolving. Never replace that newer value with an older snapshot.
        if (!authEventObserved) setSession(sessionResult.data.session);
        initialised = true;
        setLoading(false);
      };

      void initialise().catch(error => {
        if (!alive) return;
        // A failed restore is not an instruction to sign out. Keep any session
        // already delivered by the auth listener and retry when the app resumes.
        setAuthError(error instanceof Error ? error.message : "Unable to restore your sign-in session.");
        initialised = true;
        setLoading(false);
      });
    } catch (error) {
      setSession(null);
      setAuthError(error instanceof Error ? error.message : "Supabase authentication is not configured.");
      setLoading(false);
    }

    return () => {
      alive = false;
      unsubscribe?.();
      removeUrlListener?.();
    };
  }, []);

  // Native apps must pause Supabase's refresh timer while backgrounded and
  // restart it as soon as they become active. Refresh the stored session on
  // foregrounding so an expired access token can rotate before protected
  // screens make requests.
  useEffect(() => {
    let supabase;
    try {
      supabase = getSupabaseClient();
    } catch {
      return;
    }

    const handleAppState = (state: AppStateStatus) => {
      if (state === "active") {
        void supabase.auth.startAutoRefresh();
        void supabase.auth.getSession().catch(() => {
          // Preserve the current UI state during transient network/storage errors.
          // The SDK will retry refresh on its next scheduled cycle.
        });
      } else {
        void supabase.auth.stopAutoRefresh();
      }
    };

    handleAppState(AppState.currentState ?? "active");
    const subscription = AppState.addEventListener("change", handleAppState);
    return () => {
      subscription.remove();
      void supabase.auth.stopAutoRefresh();
    };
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
        // Push registration must never block sign-in or session restoration.
      }
    })();
    return () => { active = false; };
  }, [session?.user?.id]);

  return <AuthContext.Provider value={{ session, user: session?.user ?? null, loading, authError, recoveryRequired, clearRecovery: () => setRecoveryRequired(false) }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
