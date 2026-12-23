import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, SafeAreaView, ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { theme } from "@dignified/shared/theme";

type SharedGallery = { title: string; photos: { id: string; preview_url: string | null }[] };
export default function SharedGalleryScreen() {
  const params = useLocalSearchParams<{ token: string }>();
  const token = Array.isArray(params.token) ? params.token[0] : params.token;
  const supabase = useMemo(() => { try { return getSupabaseClient(); } catch { return null; } }, []);
  const [gallery, setGallery] = useState<SharedGallery | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    if (!supabase || !token) { setError("This gallery link is not valid."); setLoading(false); return; }
    void supabase.functions.invoke("gallery-sharing", { body: { action: "access", token } })
      .then(({ data, error: invokeError }) => {
        if (!active) return;
        if (invokeError || data?.error) setError(data?.error || invokeError?.message || "This gallery is unavailable.");
        else setGallery({ title: data.title, photos: data.photos || [] });
      })
      .catch(() => { if (active) setError("This gallery could not be loaded."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [supabase, token]);
  return <SafeAreaView style={styles.page}><ScrollView contentContainerStyle={styles.body}>
    <Text style={styles.brand}>DIGNIFIED MEDIA</Text><Text style={styles.title}>A private gallery</Text>
    {loading ? <ActivityIndicator color={theme.colors.gold} size="large" /> : error ? <Text style={styles.copy}>{error}</Text> : <>
      <Text style={styles.copy}>{gallery?.title || "Shared photographs"}</Text>
      <View style={styles.grid}>{gallery?.photos.map(photo => photo.preview_url ? <Image key={photo.id} source={{ uri: photo.preview_url }} style={styles.photo} resizeMode="cover" /> : null)}</View>
      <Text style={styles.copy}>This private preview link may expire. Original downloads remain protected by the studio.</Text>
    </>}
  </ScrollView></SafeAreaView>;
}
const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: theme.colors.canvas }, body: { padding: 20, paddingTop: 36 },
  brand: { color: theme.colors.gold, fontSize: 10, fontWeight: "900", letterSpacing: 2 },
  title: { color: theme.colors.navy, fontSize: 30, fontWeight: "700", marginTop: 12 },
  copy: { color: theme.colors.muted, fontSize: 13, lineHeight: 20, marginTop: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginTop: 20 },
  photo: { width: "48%", height: 180, borderRadius: 10, backgroundColor: theme.colors.ash }
});
