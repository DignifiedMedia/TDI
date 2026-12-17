import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Alert, Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { getSupabaseClient } from "../../vendor/shared/supabase/client";
import { useAuth } from "../auth/AuthProvider";
import { CustomerHome } from "./CustomerHome";

type Tab = "Home" | "Gallery" | "Chat" | "Profile";
type Gallery = { id: string; title: string; delivered_at: string | null; booking_id: string };
type Conversation = { id: string; created_at: string; human_handoff: boolean };
type Message = { id: string; body: string | null; sender_id: string | null; created_at: string };

const navy = "#17243D";
const gold = "#B38A48";

export function CustomerApp({ guestMode = false, onExitGuest }: { guestMode?: boolean; onExitGuest?: () => void }) {
  const [tab, setTab] = useState<Tab>("Home");
  const { user } = useAuth();
  const [galleries, setGalleries] = useState<Gallery[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConversation, setActiveConversation] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadGalleries = useCallback(async () => {
    if (!user) { setGalleries([]); return; }
    setLoading(true);
    const { data, error } = await getSupabaseClient().from("galleries")
      .select("id,title,delivered_at,booking_id").eq("client_id", user.id)
      .order("delivered_at", { ascending: false, nullsFirst: false });
    if (error) Alert.alert("Gallery unavailable", error.message);
    else setGalleries((data ?? []) as Gallery[]);
    setLoading(false);
  }, [user]);

  const loadConversations = useCallback(async () => {
    if (!user) { setConversations([]); return; }
    setLoading(true);
    const { data, error } = await getSupabaseClient().from("conversations")
      .select("id,created_at,human_handoff").eq("client_id", user.id)
      .eq("brand", "studio").order("created_at", { ascending: false });
    if (error) Alert.alert("Chat unavailable", error.message);
    else {
      const rows = (data ?? []) as Conversation[];
      setConversations(rows);
      if (!activeConversation && rows.length) setActiveConversation(rows[0].id);
    }
    setLoading(false);
  }, [user, activeConversation]);

  const loadMessages = useCallback(async () => {
    if (!activeConversation) { setMessages([]); return; }
    const { data, error } = await getSupabaseClient().from("messages")
      .select("id,body,sender_id,created_at").eq("conversation_id", activeConversation)
      .order("created_at", { ascending: true }).limit(100);
    if (error) Alert.alert("Messages unavailable", error.message);
    else setMessages((data ?? []) as Message[]);
  }, [activeConversation]);

  useEffect(() => { if (tab === "Gallery") void loadGalleries(); }, [tab, loadGalleries]);
  useEffect(() => { if (tab === "Chat") void loadConversations(); }, [tab, loadConversations]);
  useEffect(() => { if (tab === "Chat") void loadMessages(); }, [tab, loadMessages]);

  async function startConversation() {
    if (!user) { Alert.alert("Sign in required", "Sign in to contact the studio."); return; }
    setBusy(true);
    const { data, error } = await getSupabaseClient().from("conversations")
      .insert({ client_id: user.id, brand: "studio" }).select("id").single();
    setBusy(false);
    if (error) { Alert.alert("Could not start chat", error.message); return; }
    setActiveConversation(data.id);
    await loadConversations();
  }

  async function sendMessage() {
    if (!user || !activeConversation || !draft.trim()) return;
    setBusy(true);
    const body = draft.trim();
    const { error } = await getSupabaseClient().from("messages")
      .insert({ conversation_id: activeConversation, sender_id: user.id, body });
    setBusy(false);
    if (error) { Alert.alert("Message not sent", error.message); return; }
    setDraft("");
    await loadMessages();
  }

  const displayName = user?.user_metadata?.display_name || user?.user_metadata?.full_name || user?.email?.split("@")[0] || "Guest";

  return <SafeAreaView style={s.page}>
    <View style={s.content}>
      {tab === "Home" && <CustomerHome guestMode={guestMode} onExitGuest={onExitGuest} />}
      {tab === "Gallery" && <ScrollView contentContainerStyle={s.body}>
        <Text style={s.brand}>DIGNIFIED MEDIA</Text><Text style={s.heading}>Your gallery</Text>
        <Text style={s.muted}>Delivered photographs from your completed sessions appear here.</Text>
        {!user ? <Empty title="Sign in to view your photos" body="Your private galleries are linked to your account." /> :
          loading ? <ActivityIndicator color={gold} style={s.loader} /> :
          galleries.length === 0 ? <Empty title="No galleries yet" body="When the studio delivers your photographs, they will appear here." /> :
          galleries.map(g => <View key={g.id} style={s.card}><Text style={s.cardTitle}>{g.title}</Text><Text style={s.muted}>{g.delivered_at ? "Delivered " + new Date(g.delivered_at).toLocaleDateString() : "Preparing your gallery"}</Text><Text style={s.small}>Gallery access is private to your account.</Text></View>)}
        <Pressable onPress={loadGalleries} style={s.outline}><Text style={s.outlineText}>Refresh gallery</Text></Pressable>
      </ScrollView>}
      {tab === "Chat" && <ScrollView contentContainerStyle={s.body}>
        <Text style={s.brand}>DIGNIFIED MEDIA</Text><Text style={s.heading}>Studio chat</Text>
        <Text style={s.muted}>Contact our team about bookings, sessions and delivered photos.</Text>
        {!user ? <Empty title="Sign in to chat" body="Your conversations are private to your account." /> : <>
          <Pressable onPress={startConversation} disabled={busy} style={s.primary}><Text style={s.primaryText}>{busy ? "Please wait…" : "Start a conversation"}</Text></Pressable>
          {conversations.map(c => <Pressable key={c.id} onPress={() => setActiveConversation(c.id)} style={[s.card, activeConversation === c.id && s.selected]}><Text style={s.cardTitle}>Conversation · {new Date(c.created_at).toLocaleDateString()}</Text><Text style={s.small}>{c.human_handoff ? "Team member assigned" : "Studio support"}</Text></Pressable>)}
          {activeConversation && <View style={s.chatBox}><Text style={s.cardTitle}>Messages</Text>
            {messages.map(m => <View key={m.id} style={[s.bubble, m.sender_id === user.id && s.ownBubble]}><Text style={s.message}>{m.body || "Attachment"}</Text><Text style={s.small}>{new Date(m.created_at).toLocaleString()}</Text></View>)}
            <TextInput value={draft} onChangeText={setDraft} placeholder="Write a message…" multiline style={s.input} />
            <Pressable onPress={sendMessage} disabled={busy || !draft.trim()} style={[s.primary, (!draft.trim() || busy) && s.disabled]}><Text style={s.primaryText}>Send message</Text></Pressable>
            <Pressable onPress={loadMessages} style={s.outline}><Text style={s.outlineText}>Refresh messages</Text></Pressable>
          </View>}
        </>}
      </ScrollView>}
      {tab === "Profile" && <ScrollView contentContainerStyle={s.body}>
        <Text style={s.brand}>DIGNIFIED MEDIA</Text><Text style={s.heading}>Your profile</Text>
        <View style={s.card}><Text style={s.field}>Name</Text><Text style={s.cardTitle}>{displayName}</Text><Text style={s.field}>Email</Text><Text style={s.cardTitle}>{user?.email || "Guest browsing"}</Text><Text style={s.field}>Account</Text><Text style={s.cardTitle}>{user ? "Signed in" : "Guest"}</Text></View>
        <Text style={s.muted}>Your account keeps your bookings, conversations and delivered galleries together.</Text>
        <Pressable onPress={async () => { if (guestMode) onExitGuest?.(); else await getSupabaseClient().auth.signOut(); }} style={s.outline}><Text style={s.outlineText}>{guestMode ? "Exit guest mode" : "Sign out"}</Text></Pressable>
      </ScrollView>}
    </View>
    <View style={s.tabBar}>{(["Home", "Gallery", "Chat", "Profile"] as Tab[]).map(item =>
      <Pressable key={item} onPress={() => setTab(item)} style={s.tab}>
        <Text style={[s.tabIcon, tab === item && s.activeTab]}>{item === "Home" ? "⌂" : item === "Gallery" ? "▧" : item === "Chat" ? "◌" : "◎"}</Text>
        <Text style={[s.tabText, tab === item && s.activeTab]}>{item}</Text>
      </Pressable>)}</View>
  </SafeAreaView>;
}

function Empty({ title, body }: { title: string; body: string }) {
  return <View style={s.empty}><Text style={s.cardTitle}>{title}</Text><Text style={s.muted}>{body}</Text></View>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#F7F7F5" }, content: { flex: 1 }, body: { padding: 22, paddingBottom: 32 },
  brand: { color: navy, fontSize: 13, fontWeight: "900", letterSpacing: 2 }, heading: { color: navy, fontSize: 28, fontWeight: "700", marginTop: 24, marginBottom: 8 },
  muted: { color: "#737985", fontSize: 14, lineHeight: 21, marginTop: 6 }, small: { color: "#9297A0", fontSize: 11, marginTop: 7 },
  loader: { marginTop: 30 }, card: { backgroundColor: "#FFF", borderColor: "#E2E4E7", borderWidth: 1, borderRadius: 14, padding: 16, marginTop: 14 },
  cardTitle: { color: navy, fontSize: 15, fontWeight: "700" }, field: { color: "#8A8F99", fontSize: 12, marginTop: 14, marginBottom: 5 },
  empty: { backgroundColor: "#FFF", borderColor: "#E2E4E7", borderWidth: 1, borderRadius: 14, padding: 18, marginTop: 20 },
  outline: { borderColor: "#D8DCE2", borderWidth: 1, borderRadius: 11, padding: 14, alignItems: "center", marginTop: 14 },
  outlineText: { color: navy, fontWeight: "700" }, primary: { backgroundColor: navy, borderRadius: 11, padding: 14, alignItems: "center", marginTop: 16 },
  primaryText: { color: "#FFF", fontWeight: "700" }, selected: { borderColor: gold, backgroundColor: "#FBF8F1" },
  chatBox: { marginTop: 20, backgroundColor: "#FFF", padding: 14, borderRadius: 14, borderColor: "#E2E4E7", borderWidth: 1 },
  bubble: { backgroundColor: "#F1F2F4", padding: 11, borderRadius: 12, marginTop: 10, alignSelf: "flex-start", maxWidth: "90%" },
  ownBubble: { backgroundColor: "#F7F0E3", alignSelf: "flex-end" }, message: { color: navy, fontSize: 14 }, input: { borderWidth: 1, borderColor: "#E0E2E5", borderRadius: 10, padding: 12, marginTop: 14, color: navy, minHeight: 48 },
  disabled: { opacity: 0.5 }, tabBar: { flexDirection: "row", backgroundColor: "#FFF", borderTopWidth: 1, borderTopColor: "#E4E5E7", paddingTop: 8, paddingBottom: 5 },
  tab: { flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 4 }, tabIcon: { color: "#8B9099", fontSize: 22, lineHeight: 25 },
  tabText: { color: "#8B9099", fontSize: 10, fontWeight: "600", marginTop: 2 }, activeTab: { color: gold, fontWeight: "800" }
});
