import { useEffect, useState } from "react";
import { useAuth } from "../src/auth/AuthProvider";
import { AuthScreen } from "../src/screens/AuthScreen";
import { CustomerHome } from "../src/screens/CustomerHome";
import { BrandSplash } from "../src/components/BrandSplash";

export default function Index() {
  const { user, loading } = useAuth();
  const [showSplash, setShowSplash] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setShowSplash(false), 1500);
    return () => clearTimeout(timer);
  }, []);

  if (showSplash || loading) return <BrandSplash />;
  if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !(process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY)) return <AuthScreen configurationMissing />;
  return user ? <CustomerHome /> : <AuthScreen />;
}
