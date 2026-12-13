import { ActivityIndicator, View } from "react-native";
import { useAuth } from "../src/auth/AuthProvider";
import { AuthScreen } from "../src/screens/AuthScreen";
import { CustomerHome } from "../src/screens/CustomerHome";

export default function Index() {
  const { user, loading } = useAuth();
  if (loading) return <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><ActivityIndicator color="#B38A48" /></View>;
  if (!process.env.EXPO_PUBLIC_SUPABASE_URL || !(process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY)) return <AuthScreen configurationMissing />;
  return user ? <CustomerHome /> : <AuthScreen />;
}
