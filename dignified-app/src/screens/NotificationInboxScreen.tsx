import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { useAuth } from "../auth/AuthProvider";
import { notificationDestinationLabel, resolveNotificationDestination, type NotificationDestination } from "../notifications/navigation";

type NotificationItem = {
  id: string;
  notification_type: string;
  title: string;
  body: string;
  action_path: string | null;
  scheduled_for: string;
  read_at: string | null;
  created_at: string;
};

type Props = { onBack: () => void; onOpenDestination: (destination: NotificationDestination) => void };

const C = { navy: "#22283E", gold: "#F5C65C", white: "#FFFFFF", muted: "#747B89", border: "#E2E5EA", canvas: "#F7F8FA" };
const filters = [
  { key: "all", label: "All" },
  { key: "unread", label: "Unread" },
  { key: "booking", label: "Bookings" },
  { key: "gallery", label: "Gallery" },
  { key: "message", label: "Messages" },
  { key: "payment", label: "Payments" },
  { key: "news", label: "News" },
  { key: "learning", label: "Learning" }
] as const;

function notificationGroup(type: string): string {
  if (type.startsWith("booking")) return "booking";
  if (type.startsWith("gallery")) return "gallery";
  if (type === "new_message") return "message";
  if (type === "payment_update") return "payment";
  if (type === "studio_news") return "news";
  if (type.startsWith("course_") || type === "lesson_reminder" || type === "enrollment_update") return "learning";
  return "all";
}

function notificationLabel(type: string): string {
  const labels: Record<string, string> = {
    booking_reminder: "Booking reminder",
    booking_update: "Booking update",
    gallery_update: "Gallery update",
    storage_renewal: "Storage renewal",
    storage_grace: "Storage reminder",
    occasion_reminder: "Occasion reminder",
    studio_news: "Studio news",
    new_message: "New message",
    payment_update: "Payment update",
    course_announcement: "Course announcement",
    lesson_reminder: "Lesson reminder",
    enrollment_update: "Learning progress",
    course_completion: "Course completed"
  };
  return labels[type] ?? "Studio update";
}

export function NotificationInboxScreen({ onBack, onOpenDestination }: Props) {
  const { user } = useAuth();
  const supabase = useMemo(() => { try { return getSupabaseClient(); } catch { return null; } }, []);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [filter, setFilter] = useState<(typeof filters)[number]["key"]>("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async (isRefresh = false) => {
    if (!user) {
      setItems([]);
      setError("Sign in to view notifications for your account.");
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (!supabase) {
      setError("The Dignified Media connection is unavailable. Please try again.");
      setLoading(false);
      setRefreshing(false);
      return;
    }
    if (isRefresh) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const { data, error: queryError } = await supabase
        .from("studio_notifications")
        .select("id,notification_type,title,body,action_path,scheduled_for,read_at,created_at")
        .eq("user_id", user.id)
        .lte("scheduled_for", new Date().toISOString())
        .order("created_at", { ascending: false })
        .limit(100);
      if (queryError) throw queryError;
      setItems((data ?? []) as NotificationItem[]);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Unable to load your notifications.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [supabase, user]);

  useEffect(() => { void load(); }, [load]);

  const markRead = async (item: NotificationItem) => {
    if (!supabase) return;
    const { error: updateError } = await supabase.rpc("mark_studio_notification_read", {
      p_notification_id: item.id
    });
    if (updateError) {
      Alert.alert("Could not update notification", updateError.message);
      return;
    }
    setItems(current => current.map(entry => entry.id === item.id
      ? { ...entry, read_at: entry.read_at ?? new Date().toISOString() }
      : entry));
  };

  const openNotification = (item: NotificationItem) => {
    if (!item.read_at) void markRead(item);
    onOpenDestination(resolveNotificationDestination(item.action_path, item.notification_type));
  };

  const markAllRead = async () => {
    const unread = items.filter(item => !item.read_at);
    if (!supabase || unread.length === 0) return;
    setMarkingAll(true);
    const results = await Promise.all(unread.map(item => supabase.rpc("mark_studio_notification_read", {
      p_notification_id: item.id
    })));
    const failed = results.filter(result => result.error);
    const completedIds = new Set(unread.filter((_item, index) => !results[index].error).map(item => item.id));
    const timestamp = new Date().toISOString();
    setItems(current => current.map(item => completedIds.has(item.id) ? { ...item, read_at: timestamp } : item));
    if (failed.length) {
      Alert.alert("Some notifications were not updated", failed[0].error?.message ?? "Please try again.");
    }
    setMarkingAll(false);
  };

  const unreadCount = items.filter(item => !item.read_at).length;
  const visibleItems = items.filter(item => {
    if (filter === "unread") return !item.read_at;
    if (filter === "all") return true;
    return notificationGroup(item.notification_type) === filter;
  });

  return <View style={s.page}>
    <View style={s.header}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel="Back to settings"><Text style={s.back}>‹  BACK</Text></Pressable>
      <Text style={s.heading}>Notifications</Text>
      <Text style={s.subtitle}>Your studio updates, booking reminders and important account messages.</Text>
      <View style={s.summary}>
        <View><Text style={s.summaryNumber}>{items.length}</Text><Text style={s.summaryLabel}>RECENT</Text></View>
        <View style={s.summaryDivider} />
        <View><Text style={s.summaryNumber}>{unreadCount}</Text><Text style={s.summaryLabel}>UNREAD</Text></View>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => void load(true)} disabled={refreshing} style={s.refreshButton}><Text style={s.refreshText}>{refreshing ? "Refreshing…" : "Refresh"}</Text></Pressable>
      </View>
      {unreadCount > 0 ? <Pressable onPress={() => void markAllRead()} disabled={markingAll} style={s.markAll}><Text style={s.markAllText}>{markingAll ? "Updating…" : "Mark all as read"}</Text></Pressable> : null}
    </View>
    <ScrollView contentContainerStyle={s.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load(true)} tintColor={C.gold} />}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.filters}>
        {filters.map(option => {
          const active = filter === option.key;
          return <Pressable key={option.key} onPress={() => setFilter(option.key)} style={[s.filter, active && s.filterActive]}>
            <Text style={[s.filterText, active && s.filterTextActive]}>{option.label}</Text>
          </Pressable>;
        })}
      </ScrollView>
      {error ? <View style={s.error}><Text style={s.errorText}>{error}</Text><Pressable onPress={() => void load()}><Text style={s.retry}>TRY AGAIN</Text></Pressable></View> : null}
      {loading && items.length === 0 ? <View style={s.empty}><ActivityIndicator color={C.gold} size="large" /><Text style={s.emptyText}>Loading your notifications…</Text></View>
        : visibleItems.length === 0 ? <View style={s.empty}><Text style={s.emptyIcon}>✦</Text><Text style={s.emptyTitle}>You’re all caught up</Text><Text style={s.emptyText}>New booking updates, gallery deliveries and studio announcements will appear here.</Text></View>
        : visibleItems.map(item => {
          const destination = resolveNotificationDestination(item.action_path, item.notification_type);
          return <View key={item.id} style={[s.card, !item.read_at && s.unreadCard]}>
            <Pressable onPress={() => openNotification(item)} accessibilityRole="button" accessibilityLabel={notificationDestinationLabel(destination) + ": " + item.title}>
              <View style={s.cardTop}>
                <Text style={s.type}>{notificationLabel(item.notification_type).toUpperCase()}</Text>
                <Text style={s.date}>{new Date(item.created_at).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" })}</Text>
              </View>
              <View style={s.titleRow}>
                <Text style={s.cardTitle}>{item.title}</Text>
                {!item.read_at ? <View style={s.unreadDot} /> : null}
              </View>
              <Text style={s.body}>{item.body}</Text>
              <Text style={s.openAction}>{notificationDestinationLabel(destination)}  →</Text>
            </Pressable>
            {!item.read_at ? <Pressable onPress={() => void markRead(item)} style={s.markRead}><Text style={s.markReadText}>Mark as read</Text></Pressable> : <Text style={s.readLabel}>READ</Text>}
          </View>;
        })}
      <Text style={s.footer}>DIGNIFIED MEDIA STUDIOS · YOUR MOMENTS, BEAUTIFULLY KEPT</Text>
    </ScrollView>
  </View>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: C.canvas },
  header: { paddingHorizontal: 22, paddingTop: 14, paddingBottom: 17, backgroundColor: C.white, borderBottomWidth: 1, borderBottomColor: C.border },
  back: { color: C.navy, fontSize: 12, fontWeight: "800", letterSpacing: 1, marginBottom: 20 },
  heading: { color: C.navy, fontSize: 30, fontWeight: "800" },
  subtitle: { color: C.muted, fontSize: 13, lineHeight: 19, marginTop: 7 },
  summary: { flexDirection: "row", alignItems: "center", gap: 18, marginTop: 18 },
  summaryNumber: { color: C.navy, fontSize: 23, fontWeight: "900" },
  summaryLabel: { color: C.muted, fontSize: 9, fontWeight: "800", letterSpacing: 1 },
  summaryDivider: { height: 34, width: 1, backgroundColor: C.border },
  refreshButton: { borderWidth: 1, borderColor: C.border, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 9 },
  refreshText: { color: C.navy, fontSize: 11, fontWeight: "800" },
  markAll: { alignSelf: "flex-start", marginTop: 13, backgroundColor: C.navy, borderRadius: 9, paddingHorizontal: 13, paddingVertical: 9 },
  markAllText: { color: C.white, fontSize: 11, fontWeight: "800" },
  content: { padding: 18, paddingBottom: 34 },
  filters: { gap: 8, paddingBottom: 15 },
  filter: { borderRadius: 22, paddingHorizontal: 13, paddingVertical: 9, borderWidth: 1, borderColor: C.border, backgroundColor: C.white },
  filterActive: { backgroundColor: C.navy, borderColor: C.navy },
  filterText: { color: C.muted, fontSize: 11, fontWeight: "800" },
  filterTextActive: { color: C.white },
  error: { backgroundColor: "#FFF7E8", borderColor: "#EAD9B5", borderWidth: 1, borderRadius: 12, padding: 14 },
  errorText: { color: "#765E2E", fontSize: 12, lineHeight: 18 },
  retry: { color: "#80612A", fontSize: 10, fontWeight: "900", marginTop: 10 },
  empty: { alignItems: "center", paddingHorizontal: 24, paddingVertical: 48 },
  emptyIcon: { color: C.gold, fontSize: 32, marginBottom: 12 },
  emptyTitle: { color: C.navy, fontSize: 20, fontWeight: "800" },
  emptyText: { color: C.muted, fontSize: 12, lineHeight: 19, textAlign: "center", marginTop: 8 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.border, borderRadius: 15, padding: 16, marginBottom: 10 },
  unreadCard: { borderColor: C.gold, backgroundColor: "#FFFCF5" },
  cardTop: { flexDirection: "row", justifyContent: "space-between", gap: 10, alignItems: "center" },
  type: { color: "#92743C", fontSize: 9, fontWeight: "900", letterSpacing: 1 },
  date: { color: C.muted, fontSize: 9 },
  titleRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 },
  cardTitle: { flex: 1, color: C.navy, fontSize: 16, fontWeight: "800" },
  unreadDot: { height: 8, width: 8, borderRadius: 4, backgroundColor: C.gold },
  body: { color: C.muted, fontSize: 12, lineHeight: 19, marginTop: 7 },
  markRead: { alignSelf: "flex-start", marginTop: 12 },
  markReadText: { color: C.navy, fontSize: 11, fontWeight: "900" },
  openAction: { color: C.navy, fontSize: 10, fontWeight: "900", marginTop: 12, letterSpacing: 0.3 },
  readLabel: { color: "#9AA1AB", fontSize: 9, fontWeight: "900", marginTop: 12 },
  footer: { color: C.muted, fontSize: 9, letterSpacing: 1.2, textAlign: "center", marginTop: 25 }
});
