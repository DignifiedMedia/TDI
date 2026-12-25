import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, ImageBackground, Pressable, RefreshControl, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import * as ImagePicker from "expo-image-picker";
import { Image as CachedImage } from "expo-image";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Video, ResizeMode } from "expo-av";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { useAuth } from "../auth/AuthProvider";
import { BrandLogo } from "../components/BrandLogo";

type FeedPost = {
  id: string; title: string | null; caption: string | null; post_type: string; status: string;
  visibility: "public" | "unlisted"; allow_comments?: boolean;
  is_featured: boolean; published_at: string | null; category?: { name: string; slug: string } | null;
  media?: { storage_path: string; alt_text: string; media_type: string; sort_order: number }[];
};
const FeedVideo = (props: any) => React.createElement(Video as any, props);
// expo-image native typings can mismatch workspace React peer types; keep the runtime component unchanged.
const CachedImageComponent = CachedImage as unknown as React.ComponentType<any>;
const B = { navy: "#22283E", gold: "#F5C65C", white: "#FFFFFF", ash: "#E9EBEF", ink: "#22283E", muted: "#747B89", line: "#E2E5EA" };
const inspiration = [
  { title: "Portraits", category: "portraits", image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=900&auto=format&fit=crop&q=85" },
  { title: "Weddings", category: "weddings", image: "https://images.unsplash.com/photo-1519741497674-611481863552?w=900&auto=format&fit=crop&q=85" },
  { title: "Birthdays", category: "birthdays", image: "https://images.unsplash.com/photo-1530103862676-de8c9debad1a?w=900&auto=format&fit=crop&q=85" },
  { title: "Maternity", category: "maternity", image: "https://images.unsplash.com/photo-1511895426328-dc8714191300?w=900&auto=format&fit=crop&q=85" },
];
const postCategorySlug = (post: FeedPost) => post.category?.slug ?? "";
const heroImage = "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=1400&auto=format&fit=crop&q=88";

export function HomeFeedScreen({ onBook, onSignIn }: { onBook: () => void; onSignIn: () => void }) {
  const { user } = useAuth();
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [liked, setLiked] = useState<string[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [category, setCategory] = useState("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [selectedAsset, setSelectedAsset] = useState<ImagePicker.ImagePickerAsset | null>(null);
  const [contributionTitle, setContributionTitle] = useState("");
  const [contributionCaption, setContributionCaption] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [search, setSearch] = useState("");
  const [mySubmissions, setMySubmissions] = useState<{id:string;post_id:string;reviewed_at:string|null;consent_withdrawn_at:string|null;change_request_note:string|null;moderation_note:string|null;post?:{title:string|null;status:string}|null}[]>([]);
  const [sections, setSections] = useState<{id:string;slug:string;title:string;subtitle:string|null;layout:string;sort_order:number}[]>([]);
  const [selectedPost, setSelectedPost] = useState<FeedPost|null>(null);
  const [comments, setComments] = useState<{id:string;body:string;created_at:string}[]>([]);
  const [commentDraft, setCommentDraft] = useState("");
  const supabase = useMemo(() => { try { return getSupabaseClient(); } catch { return null; } }, []);

  const requireSignIn = (message: string) => Alert.alert("Sign in required", message, [{ text: "Not now", style: "cancel" }, { text: "Sign in", onPress: onSignIn }]);

  const load = useCallback(async () => {
    try {
      const cached = await AsyncStorage.getItem("dignified-media-public-feed-v2");
      if (cached) {
        const cachedPosts = JSON.parse(cached) as FeedPost[];
        setPosts(Array.isArray(cachedPosts)
          ? cachedPosts.filter(post => post.status === "published" && post.visibility === "public")
          : []);
      }
    } catch { /* ignore invalid offline cache */ }
    if (!supabase) { setError("Connect the Supabase project to load studio publications."); setLoading(false); return; }
    try {
      setError("");
      let query = supabase.from("feed_posts").select("id,title,caption,post_type,status,visibility,is_featured,allow_comments,published_at,category:feed_categories(name,slug),media:feed_media(storage_path,alt_text,media_type,sort_order)")
        .eq("brand", "studio").eq("status", "published").eq("visibility", "public").order("is_featured", { ascending: false }).order("published_at", { ascending: false }).range(0, 29);
      const { data, error: queryError } = await query;
      if (queryError) throw queryError;
      setPosts((data ?? []) as unknown as FeedPost[]);
      void AsyncStorage.setItem("dignified-media-public-feed-v2", JSON.stringify(data ?? []));
      setHasMore((data ?? []).length === 30);
      const [mine, configuredSections] = await Promise.all([
        user ? supabase.from("feed_submissions").select("id,post_id,reviewed_at,consent_withdrawn_at,change_request_note,moderation_note,post:feed_posts(title,status)").eq("submitted_by",user.id).order("created_at",{ascending:false}).limit(10) : Promise.resolve({data:[],error:null}),
        supabase.from("feed_sections").select("id,slug,title,subtitle,layout,sort_order").eq("brand","studio").eq("is_active",true).order("sort_order")
      ]);
      if (!mine.error) setMySubmissions((mine.data ?? []) as any);
      if (!configuredSections.error) setSections((configuredSections.data ?? []) as any);
      if (user) {
        const [likes, saves] = await Promise.all([
          supabase.from("feed_likes").select("post_id").eq("user_id", user.id),
          supabase.from("feed_saves").select("post_id").eq("user_id", user.id),
        ]);
        if (!likes.error) setLiked((likes.data ?? []).map((x: any) => x.post_id));
        if (!saves.error) setSaved((saves.data ?? []).map((x: any) => x.post_id));
      }
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load studio publications."); }
    finally { setLoading(false); setRefreshing(false); }
  }, [supabase, user]);

  const loadMore = useCallback(async () => {
    if (!supabase || loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const { data, error: nextError } = await supabase.from("feed_posts")
        .select("id,title,caption,post_type,status,visibility,is_featured,published_at,category:feed_categories(name,slug),media:feed_media(storage_path,alt_text,media_type,sort_order)")
        .eq("brand", "studio").eq("status", "published").eq("visibility", "public")
        .order("is_featured", { ascending: false }).order("published_at", { ascending: false })
        .range(posts.length, posts.length + 29);
      if (nextError) throw nextError;
      const next = (data ?? []) as unknown as FeedPost[];
      setPosts(current => { const combined=[...current,...next]; void AsyncStorage.setItem("dignified-media-public-feed-v2",JSON.stringify(combined)); return combined; });
      setHasMore(next.length === 30);
    } catch (e) { setError(e instanceof Error ? e.message : "Unable to load more publications."); }
    finally { setLoadingMore(false); }
  }, [supabase, loadingMore, hasMore, posts.length]);
  useEffect(() => { void load(); }, [load]);
  // Scheduled studio publications become public in the database without a customer action.
  // Refresh the public feed periodically while this screen is mounted so new work appears
  // for customers who keep the app open.
  useEffect(() => {
    if (!supabase) return;
    const refreshTimer = setInterval(() => { void load(); }, 60_000);
    return () => clearInterval(refreshTimer);
  }, [supabase, load]);
  useEffect(() => {
    if (!supabase || !selectedPost?.allow_comments) { setComments([]); return; }
    let active = true;
    void supabase.from("feed_comments").select("id,body,created_at").eq("post_id",selectedPost.id).eq("status","visible").order("created_at",{ascending:true}).limit(50)
      .then(({data,error}) => { if(active && !error) setComments(data ?? []); });
    return () => { active = false; };
  }, [supabase, selectedPost?.id, selectedPost?.allow_comments]);
  const addComment = async () => {
    if (!user) { requireSignIn("Sign in to comment on this publication."); return; }
    if (!supabase || !selectedPost || !commentDraft.trim()) return;
    const {error:commentError}=await supabase.from("feed_comments").insert({post_id:selectedPost.id,user_id:user.id,body:commentDraft.trim(),status:"pending"});
    if(commentError) Alert.alert("Comment not submitted",commentError.message);
    else {setCommentDraft("");Alert.alert("Comment submitted","Your comment will appear after studio moderation.");}
  };
  const publicUrl = (path: string, mediaType: string) => supabase?.storage.from("feed-media").getPublicUrl(path, mediaType === "image" ? { transform: { width: 720, quality: 82 } } : undefined).data.publicUrl ?? "";
  const toggle = async (postId: string, kind: "like" | "save") => {
    if (!user) { requireSignIn("Sign in to appreciate and save studio photography."); return; }
    if (!supabase) { Alert.alert("Feed unavailable", "The studio connection is not available. Please try again."); return; }
    const current = kind === "like" ? liked : saved;
    const exists = current.includes(postId);
    const table = kind === "like" ? "feed_likes" : "feed_saves";
    const update = (items: string[]) => kind === "like" ? setLiked(items) : setSaved(items);
    update(exists ? current.filter(x => x !== postId) : [...current, postId]);
    const result = exists
      ? await supabase.from(table).delete().eq("post_id", postId).eq("user_id", user.id)
      : await supabase.from(table).insert({ post_id: postId, user_id: user.id });
    if (result.error) { update(current); Alert.alert("Could not update", result.error.message); }
    else { await supabase.from("feed_analytics").insert({post_id:postId,user_id:user.id,event_type:kind}); }
  };
  const track = async (postId: string | null, eventType: "view" | "share" | "booking_click") => {
    if (!supabase || !user) return;
    const { error: trackError } = await supabase.from("feed_analytics").insert({ post_id: postId, user_id: user.id, event_type: eventType });
    if (trackError) console.warn("Feed analytics:", trackError.message);
  };
  const share = async (post: FeedPost) => { try { await Share.share({ message: [post.title, post.caption].filter(Boolean).join("\n") + "\nDignified Media" }); await track(post.id,"share"); } catch { Alert.alert("Share unavailable", "Please try again."); } };
  const report = (post: FeedPost) => {
    if (!user) { requireSignIn("Sign in to report a publication."); return; }
    if (!supabase) { Alert.alert("Report unavailable", "The studio connection is not available. Please try again."); return; }
    Alert.alert("Report publication","Choose a reason",[
      {text:"Cancel",style:"cancel"},
      ...["Privacy concern","Misleading content","Copyright concern","Inappropriate content"].map(reason=>({
        text:reason,onPress:()=>{void (async()=>{const result=await supabase.from("feed_reports").insert({post_id:post.id,reporter_id:user.id,reason});if(result.error)Alert.alert("Report failed",result.error.message);else Alert.alert("Report received","Our studio team will review this publication.");})();}
      }))
    ]);
  };
  const refresh = () => { setRefreshing(true); void load(); };
  const chooseContribution = async () => {
    if (!user) { requireSignIn("Sign in to submit a photograph for studio review."); return; }
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) { Alert.alert("Photo access needed", "Allow photo library access to choose a photograph."); return; }
    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ImagePicker.MediaTypeOptions.All, quality: 0.9, videoMaxDuration: 60 });
    if (!result.canceled) setSelectedAsset(result.assets[0]);
  };
  const submitContribution = () => {
    if (!user) { requireSignIn("Sign in to submit a photograph for studio review."); return; }
    if (!supabase || !selectedAsset) { Alert.alert("Choose a photograph", "Select a photograph before submitting."); return; }
    Alert.alert("Public display consent", "I confirm that I own this photograph or have permission to share it, and I consent to its public display on the Dignified Media feed if approved.", [
      { text: "Cancel", style: "cancel" },
      { text: "I agree & submit", onPress: () => { void (async () => {
        setSubmitting(true);
        let postId = "";
        let storagePath = "";
        try {
          const asset = selectedAsset;
          if (asset.fileSize && asset.fileSize > 15 * 1024 * 1024) throw new Error("Please choose media under 15 MB.");
          const ext = (asset.fileName?.split(".").pop() || (asset.type === "video" ? "mp4" : "jpg")).replace(/[^a-z0-9]/gi, "").toLowerCase();
          storagePath = user.id + "/" + Date.now() + "." + (ext || "jpg");
          const response = await fetch(asset.uri);
          const blob = await response.blob();
          const upload = await supabase.storage.from("feed-submissions").upload(storagePath, blob, { contentType: asset.mimeType || "image/jpeg", upsert: false });
          if (upload.error) throw upload.error;
          const created = await supabase.from("feed_posts").insert({
            brand: "studio", created_by: user.id, source: "client", post_type: "photography",
            title: contributionTitle.trim() || "A moment from our community",
            caption: contributionCaption.trim(), status: "pending_review", allow_likes: true, allow_saves: true
          }).select("id").single();
          if (created.error) throw created.error;
          postId = created.data.id;
          const media = await supabase.from("feed_media").insert({ post_id: postId, storage_path: storagePath, alt_text: contributionTitle.trim() || "Client-submitted photograph", media_type: asset.type === "video" ? "video" : "image" });
          if (media.error) throw media.error;
          const submission = await supabase.from("feed_submissions").insert({ post_id: postId, submitted_by: user.id, consent_public: true, consent_confirmed_at: new Date().toISOString() });
          if (submission.error) throw submission.error;
          setSelectedAsset(null); setContributionTitle(""); setContributionCaption("");
          Alert.alert("Submitted for review", "Thank you. Your contribution will appear publicly only after studio approval.");
          await load();
        } catch (e) {
          if (postId) await supabase.from("feed_posts").delete().eq("id", postId);
          if (storagePath) await supabase.storage.from("feed-submissions").remove([storagePath]);
          Alert.alert("Submission failed", e instanceof Error ? e.message : "Please try again.");
        } finally { setSubmitting(false); }
      })(); } }
    ]);
  };
  const categories = ["all","portraits","weddings","birthdays","events","maternity","newborn","studio"];
  const visiblePosts = posts.filter(p => (category === "all" || postCategorySlug(p) === category) && (!search.trim() || [p.title,p.caption,p.category?.name].some(v => v?.toLowerCase().includes(search.trim().toLowerCase()))));
  const withdraw = async (submissionId:string) => { if (!supabase) return; const {data,error:withdrawError}=await supabase.functions.invoke("withdraw-feed-submission",{body:{submission_id:submissionId}}); if(withdrawError) Alert.alert("Unable to withdraw",withdrawError.message); else {Alert.alert("Consent withdrawn","Your contribution has been removed from public display and its feed media has been deleted."); await load();} };
  const renderPostImage = (post: FeedPost, index: number) => {
    const media = [...(post.media ?? [])].sort((a,b) => a.sort_order-b.sort_order)[0];
    const uri = media ? publicUrl(media.storage_path, media.media_type) : "";
    if (!uri) return <View style={[styles.postImage, styles.imageFallback]}><Text style={styles.fallbackText}>DIGNIFIED MEDIA</Text></View>;
    const imageStyle = [styles.postImage, index % 3 === 0 && styles.tallImage];
    return media?.media_type === "video"
      ? <FeedVideo source={{ uri }} style={imageStyle} useNativeControls resizeMode={ResizeMode.COVER} shouldPlay={false} />
      : <CachedImageComponent source={{ uri }} style={imageStyle} contentFit="cover" cachePolicy="disk" transition={180} accessibilityLabel={media?.alt_text || post.title || "Dignified Media photograph"} />;
  };

  return <View style={{flex:1,backgroundColor:B.white}}><ScrollView style={styles.page} contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}
    refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={B.gold} />} scrollEventThrottle={400} onScroll={({ nativeEvent }) => { const nearBottom = nativeEvent.layoutMeasurement.height + nativeEvent.contentOffset.y >= nativeEvent.contentSize.height - 520; if (nearBottom) void loadMore(); }}>
    <View style={styles.header}>
      <BrandLogo size={42} accessibilityLabel="Dignified Media logo" />
      <View style={{ flex: 1 }}><Text style={styles.brand}>DIGNIFIED MEDIA</Text><Text style={styles.tagline}>CAPTURE YOUR BEAUTY</Text></View>
      <View style={styles.headerIcon}><Text style={styles.headerGlyph}>⌕</Text></View>
      <View style={styles.headerIcon}><Text style={styles.headerGlyph}>♧</Text></View>
    </View>

    <Text style={styles.welcome}>WELCOME{user?.user_metadata?.full_name ? ", " + String(user.user_metadata.full_name).split(" ")[0].toUpperCase() : ""}</Text>
    <Text style={styles.heading}>Every moment deserves to be timeless.</Text>
    <Text style={styles.intro}>Discover our photography, explore inspiration and create memories worth keeping.</Text>

    <ImageBackground source={{ uri: heroImage }} imageStyle={styles.heroImage} style={styles.hero}>
      <View style={styles.heroShade} />
      <View style={styles.heroCopy}><Text style={styles.heroEyebrow}>YOUR STORY. OUR LENS.</Text><Text style={styles.heroTitle}>Make your next moment timeless.</Text>
        <Pressable onPress={() => { void track(null,"booking_click"); onBook(); }} style={styles.heroButton}><Text style={styles.heroButtonText}>BOOK A SHOOT  →</Text></Pressable></View>
    </ImageBackground>

    <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>Explore services</Text><Text style={styles.sectionHint}>FIND YOUR MOMENT</Text></View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.services}>
      {inspiration.map(item => <Pressable key={item.category} onPress={() => { setCategory(item.category); }} style={styles.service}>
        <CachedImageComponent source={{ uri: item.image }} style={styles.serviceImage} contentFit="cover" cachePolicy="disk" transition={180} /><Text style={styles.serviceName}>{item.title}</Text>
      </Pressable>)}
    </ScrollView>

    <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{sections.find(s=>s.slug==="featured")?.title || "Featured collections"}</Text><Text style={styles.sectionHint}>THE STUDIO EDIT</Text></View>
    {posts.filter(p => p.is_featured).slice(0,1).map(post => <Pressable key={post.id} onPress={() => {setSelectedPost(post);void track(post.id,"view");}} style={styles.featured}>
      {renderPostImage(post,0)}<View style={styles.featuredCaption}><Text style={styles.featuredTitle}>{post.title || "The Art of Portraiture"}</Text><Text style={styles.featuredText} numberOfLines={2}>{post.caption || "Curated photographs from our studio."}</Text></View>
    </Pressable>)}
    {!posts.some(p => p.is_featured) && <View style={styles.editorialPlaceholder}><Text style={styles.editorialKicker}>THE DIGNIFIED EDIT</Text><Text style={styles.editorialTitle}>Beautifully captured. Timelessly remembered.</Text><Text style={styles.editorialText}>Our featured studio collections will appear here.</Text></View>}

    {user ? <View style={styles.contributeCard}>
      <Text style={styles.contributeEyebrow}>BE PART OF OUR STORY</Text>
      <Text style={styles.contributeTitle}>Share a moment with Dignified Media.</Text>
      <Text style={styles.contributeCopy}>Client photographs are reviewed by our studio team before they can appear publicly.</Text>
      <TextInput value={contributionTitle} onChangeText={setContributionTitle} placeholder="Give your photograph a title (optional)" placeholderTextColor={B.muted} style={styles.contributeInput} />
      <TextInput value={contributionCaption} onChangeText={setContributionCaption} placeholder="Add a short caption (optional)" placeholderTextColor={B.muted} style={[styles.contributeInput,{height:72,textAlignVertical:"top"}]} multiline />
      {selectedAsset ? (selectedAsset.type === "video" ? <FeedVideo source={{uri:selectedAsset.uri}} style={styles.selectedPreview} useNativeControls resizeMode={ResizeMode.COVER} shouldPlay={false}/> : <CachedImageComponent source={{uri:selectedAsset.uri}} style={styles.selectedPreview} contentFit="cover" cachePolicy="disk" transition={180} />) : null}
      <View style={{flexDirection:"row",gap:9,flexWrap:"wrap"}}>
        <Pressable onPress={() => void chooseContribution()} style={styles.chooseButton}><Text style={styles.chooseButtonText}>{selectedAsset ? "CHANGE PHOTOGRAPH" : "CHOOSE PHOTOGRAPH"}</Text></Pressable>
        {selectedAsset ? <Pressable disabled={submitting} onPress={submitContribution} style={styles.submitButton}><Text style={styles.submitButtonText}>{submitting ? "SUBMITTING…" : "SUBMIT FOR REVIEW"}</Text></Pressable> : null}
      </View>
    </View> : null}

    {mySubmissions.length > 0 ? <View style={styles.mySubmissions}>
      <Text style={styles.sectionTitle}>Your contributions</Text>
      {mySubmissions.map(item => <View key={item.id} style={styles.submissionRow}>
        <View style={{flex:1}}><Text style={styles.postTitle}>{item.post?.title || "Your submission"}</Text><Text style={styles.postCaption}>{item.post?.status || "Pending review"}</Text>{item.change_request_note ? <Text style={styles.changeNote}>Studio request: {item.change_request_note}</Text> : null}</View>
        {!item.consent_withdrawn_at ? <Pressable onPress={() => Alert.alert("Withdraw consent?","Your contribution will be removed from public display.",[{text:"Cancel",style:"cancel"},{text:"Withdraw",style:"destructive",onPress:()=>void withdraw(item.id)}])}><Text style={styles.withdrawText}>WITHDRAW</Text></Pressable> : <Text style={styles.postCaption}>WITHDRAWN</Text>}
      </View>)}
    </View> : null}
    <View style={styles.sectionHeader}><Text style={styles.sectionTitle}>{sections.find(s=>s.slug==="latest")?.title || "Latest photography"}</Text><Text style={styles.sectionHint}>{visiblePosts.length} PUBLICATIONS</Text></View>
    <TextInput value={search} onChangeText={setSearch} placeholder="Search portraits, weddings and stories" placeholderTextColor={B.muted} style={styles.searchInput} accessibilityLabel="Search photography" />
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
      {categories.map(item => <Pressable key={item} onPress={() => setCategory(item)} style={[styles.filter,category===item&&styles.filterActive]}><Text style={[styles.filterText,category===item&&styles.filterTextActive]}>{item==="all"?"All":item[0].toUpperCase()+item.slice(1)}</Text></Pressable>)}
    </ScrollView>
    {loading ? <ActivityIndicator color={B.gold} style={{ margin: 28 }} /> : null}
    {!!error && <View style={styles.notice}><Text style={styles.noticeText}>{error}</Text><Pressable onPress={() => void load()}><Text style={styles.retry}>RETRY</Text></Pressable></View>}
    {!loading && posts.length === 0 && <View style={styles.empty}><Text style={styles.emptyTitle}>A beautiful story is coming.</Text><Text style={styles.emptyText}>New studio photography and approved client highlights will appear here.</Text></View>}
    <View style={styles.grid}>
      {visiblePosts.filter(p => !p.is_featured).map((post,index) => <View key={post.id} style={styles.postCard}>
        <Pressable onPress={() => {setSelectedPost(post);void track(post.id,"view");}}>
          {renderPostImage(post,index)}
          <Text style={styles.postTitle} numberOfLines={1}>{post.title || post.category?.name || "Studio moment"}</Text>
          {!!post.caption && <Text style={styles.postCaption} numberOfLines={2}>{post.caption}</Text>}
        </Pressable>
        <View style={styles.actions}>
          <Pressable onPress={() => void toggle(post.id,"like")} style={styles.action}><Text style={[styles.actionText,liked.includes(post.id)&&styles.actionSelected]}>{liked.includes(post.id)?"♥":"♡"} Appreciate</Text></Pressable>
          <Pressable onPress={() => void toggle(post.id,"save")} style={styles.action}><Text style={[styles.actionText,saved.includes(post.id)&&styles.actionSelected]}>{saved.includes(post.id)?"▣":"▢"} Save</Text></Pressable>
          <Pressable onPress={() => void share(post)} style={styles.action}><Text style={styles.actionText}>↗</Text></Pressable>
          <Pressable onPress={() => report(post)} style={styles.action}><Text style={styles.actionText}>Report</Text></Pressable>
        </View>
      </View>)}
    </View>

    {loadingMore ? <ActivityIndicator color={B.gold} style={{ margin: 18 }} /> : null}
    <View style={styles.review}><Text style={styles.reviewTitle}>{sections.find(s=>s.slug==="client-experiences")?.title || "Client experiences"}</Text><Text style={styles.reviewText}>Every session is personal. Explore our approved client highlights and discover what your own experience could become.</Text></View>
    <View style={styles.updates}><Text style={styles.editorialKicker}>BEHIND THE LENS</Text><Text style={styles.reviewTitle}>{sections.find(s=>s.slug==="studio-updates")?.title || "Studio updates"}</Text><Text style={styles.reviewText}>Photography tips, studio news, announcements and special offers from Dignified Media.</Text></View>
    <View style={styles.closing}><Text style={styles.closingTitle}>Let's create something beautiful.</Text><Text style={styles.closingText}>Your next unforgettable moment starts here.</Text><Pressable onPress={onBook} style={styles.closingButton}><Text style={styles.closingButtonText}>RESERVE YOUR SESSION</Text></Pressable></View>
  
    {selectedPost ? <View style={styles.detailOverlay}>
      <View style={styles.detailCard}>
        <Pressable onPress={()=>setSelectedPost(null)} style={{alignSelf:"flex-end",padding:8}}><Text style={styles.detailClose}>CLOSE ✕</Text></Pressable>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{gap:10}}>
          {[...(selectedPost.media ?? [])].sort((a,b)=>a.sort_order-b.sort_order).map((media,index)=>{
            const uri=publicUrl(media.storage_path,media.media_type);
            return media.media_type==="video"
              ? <FeedVideo key={media.storage_path} source={{uri}} style={{width:260,height:300,borderRadius:12}} useNativeControls resizeMode={ResizeMode.COVER} shouldPlay={false}/>
              : <CachedImageComponent key={media.storage_path} source={{uri}} style={{width:260,height:300,borderRadius:12,backgroundColor:B.ash}} contentFit="cover" cachePolicy="disk" transition={180} accessibilityLabel={media.alt_text || selectedPost.title || "Dignified Media collection image"}/>;
          })}
        </ScrollView>
        <Text style={styles.detailTitle}>{selectedPost.title || "Dignified Media collection"}</Text>
        <Text style={styles.detailCopy}>{selectedPost.caption || ""}</Text>
        <View style={{flexDirection:"row",gap:18,marginTop:14}}>
          <Pressable onPress={()=>void toggle(selectedPost.id,"like")}><Text style={styles.actionText}>♡ Appreciate</Text></Pressable>
          <Pressable onPress={()=>void toggle(selectedPost.id,"save")}><Text style={styles.actionText}>▢ Save</Text></Pressable>
          <Pressable onPress={()=>void share(selectedPost)}><Text style={styles.actionText}>↗ Share</Text></Pressable>
        </View>
        {selectedPost.allow_comments ? <View style={{marginTop:16}}>
          <Text style={styles.detailTitle}>Comments</Text>
          {comments.map(comment=><Text key={comment.id} style={styles.detailCopy}>{comment.body}</Text>)}
          <TextInput value={commentDraft} onChangeText={setCommentDraft} placeholder="Write a comment…" placeholderTextColor={B.muted} style={styles.contributeInput}/>
          <Pressable onPress={()=>void addComment()} style={styles.chooseButton}><Text style={styles.chooseButtonText}>SUBMIT COMMENT FOR REVIEW</Text></Pressable>
        </View> : null}
        <Pressable onPress={()=>{setSelectedPost(null);onBook();}} style={styles.heroButton}><Text style={styles.heroButtonText}>BOOK A SIMILAR SESSION</Text></Pressable>
      </View>
    </View> : null}
</ScrollView></View>;
}

const styles = StyleSheet.create({
 page:{flex:1,backgroundColor:"#FFFFFF"},content:{paddingHorizontal:18,paddingTop:12,paddingBottom:120},
 searchInput:{backgroundColor:"#F7F7F5",borderWidth:1,borderColor:B.line,borderRadius:11,paddingHorizontal:13,paddingVertical:11,fontSize:12,color:B.ink,marginBottom:14},updates:{backgroundColor:"#F7F7F5",borderRadius:15,padding:18,marginTop:14},
 header:{flexDirection:"row",alignItems:"center",gap:10,marginBottom:28},brand:{fontSize:13,fontWeight:"900",letterSpacing:2.1,color:B.navy},tagline:{fontSize:8,letterSpacing:2,color:B.gold,marginTop:3},headerIcon:{width:34,height:34,alignItems:"center",justifyContent:"center"},headerGlyph:{fontSize:25,color:B.navy},
 welcome:{fontSize:10,fontWeight:"900",letterSpacing:2,color:B.gold},heading:{fontSize:31,lineHeight:38,fontWeight:"700",color:B.navy,marginTop:9},intro:{fontSize:13,lineHeight:20,color:B.muted,marginTop:8},
 hero:{height:230,borderRadius:20,overflow:"hidden",marginTop:23,justifyContent:"flex-end"},heroImage:{borderRadius:20},heroShade:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(9,20,39,0.42)"},heroCopy:{padding:20},heroEyebrow:{fontSize:9,letterSpacing:2,fontWeight:"900",color:B.gold},heroTitle:{fontSize:25,lineHeight:30,fontWeight:"700",color:B.white,marginTop:8,maxWidth:280},heroButton:{alignSelf:"flex-start",backgroundColor:B.gold,borderRadius:9,paddingHorizontal:15,paddingVertical:11,marginTop:14},heroButtonText:{fontSize:10,fontWeight:"900",letterSpacing:1,color:B.navy},
 sectionHeader:{flexDirection:"row",alignItems:"baseline",justifyContent:"space-between",marginTop:29,marginBottom:13},sectionTitle:{fontSize:18,fontWeight:"800",color:B.navy},sectionHint:{fontSize:8,fontWeight:"800",letterSpacing:1.2,color:B.gold},services:{gap:13,paddingBottom:2},service:{width:116},serviceImage:{width:116,height:112,borderRadius:13,backgroundColor:B.ash},serviceName:{fontSize:12,fontWeight:"700",color:B.navy,marginTop:8},
 featured:{borderRadius:17,overflow:"hidden",backgroundColor:B.ash},postImage:{width:"100%",height:176,backgroundColor:B.ash},tallImage:{height:205},featuredCaption:{padding:14,backgroundColor:"#F7F7F5"},featuredTitle:{fontSize:16,fontWeight:"800",color:B.navy},featuredText:{fontSize:12,lineHeight:18,color:B.muted,marginTop:5},editorialPlaceholder:{backgroundColor:B.navy,borderRadius:16,padding:20},editorialKicker:{fontSize:9,letterSpacing:2,color:B.gold,fontWeight:"900"},editorialTitle:{fontSize:22,lineHeight:28,color:B.white,fontWeight:"700",marginTop:9},editorialText:{fontSize:12,color:"#D9DFE8",marginTop:7},
 filters:{gap:8,paddingBottom:13},filter:{paddingHorizontal:13,paddingVertical:8,borderRadius:20,backgroundColor:B.ash},filterActive:{backgroundColor:B.navy},filterText:{fontSize:11,color:B.muted,fontWeight:"700"},filterTextActive:{color:B.white},
 notice:{padding:14,borderRadius:12,backgroundColor:"#FFF8E9",marginBottom:12},noticeText:{fontSize:11,color:"#765E2E"},retry:{fontSize:10,color:B.navy,fontWeight:"900",marginTop:8},empty:{padding:20,backgroundColor:"#F7F7F5",borderRadius:14,marginBottom:14},emptyTitle:{fontSize:16,fontWeight:"800",color:B.navy},emptyText:{fontSize:12,lineHeight:18,color:B.muted,marginTop:6},
 grid:{flexDirection:"row",flexWrap:"wrap",justifyContent:"space-between",gap:12},postCard:{width:"48%",backgroundColor:"#FFFFFF",borderWidth:1,borderColor:B.line,borderRadius:14,padding:7,marginBottom:4},imageFallback:{alignItems:"center",justifyContent:"center"},fallbackText:{fontSize:10,letterSpacing:2,color:B.gold,fontWeight:"900"},postTitle:{fontSize:12,fontWeight:"800",color:B.navy,marginTop:8},postCaption:{fontSize:10,lineHeight:15,color:B.muted,marginTop:4},actions:{flexDirection:"row",alignItems:"center",justifyContent:"space-between",marginTop:9},action:{paddingVertical:5},actionText:{fontSize:9,color:B.muted,fontWeight:"700"},actionSelected:{color:"#A47A2D"},
 contributeCard:{backgroundColor:"#F7F7F5",borderRadius:16,padding:17,marginTop:28},contributeEyebrow:{fontSize:9,letterSpacing:1.7,fontWeight:"900",color:"#A47A2D"},contributeTitle:{fontSize:18,lineHeight:23,fontWeight:"800",color:B.navy,marginTop:8},contributeCopy:{fontSize:11,lineHeight:17,color:B.muted,marginTop:5},contributeInput:{backgroundColor:B.white,borderWidth:1,borderColor:B.line,borderRadius:9,padding:11,fontSize:12,color:B.ink,marginTop:10},selectedPreview:{width:110,height:110,borderRadius:10,marginTop:10},chooseButton:{backgroundColor:B.navy,paddingHorizontal:12,paddingVertical:11,borderRadius:9,marginTop:12},chooseButtonText:{fontSize:9,fontWeight:"900",letterSpacing:.5,color:B.white},submitButton:{backgroundColor:B.gold,paddingHorizontal:12,paddingVertical:11,borderRadius:9,marginTop:12},submitButtonText:{fontSize:9,fontWeight:"900",letterSpacing:.5,color:B.navy},review:{backgroundColor:"#F7F7F5",padding:19,borderRadius:15,marginTop:28},reviewTitle:{fontSize:17,fontWeight:"800",color:B.navy,marginTop:8},reviewText:{fontSize:12,lineHeight:18,color:B.muted,marginTop:5},
 detailOverlay:{...StyleSheet.absoluteFillObject,backgroundColor:"rgba(10,18,32,0.72)",justifyContent:"center",padding:18},detailCard:{backgroundColor:B.white,borderRadius:18,padding:14,maxHeight:"85%"},detailClose:{fontSize:10,fontWeight:"900",color:B.navy,letterSpacing:1},detailTitle:{fontSize:20,fontWeight:"800",color:B.navy,marginTop:12},detailCopy:{fontSize:13,lineHeight:19,color:B.muted,marginTop:7},
 mySubmissions:{marginTop:20,padding:16,borderWidth:1,borderColor:B.line,borderRadius:14},submissionRow:{flexDirection:"row",alignItems:"center",paddingVertical:10,borderTopWidth:1,borderTopColor:B.line},withdrawText:{fontSize:9,fontWeight:"900",color:"#A33B32"},changeNote:{fontSize:10,lineHeight:15,color:"#8A672A",marginTop:4},

  closing:{backgroundColor:B.navy,borderRadius:17,padding:20,marginTop:14},closingTitle:{fontSize:22,lineHeight:27,color:B.white,fontWeight:"800"},closingText:{fontSize:12,color:"#D9DFE8",marginTop:7},closingButton:{alignSelf:"flex-start",backgroundColor:B.gold,paddingHorizontal:14,paddingVertical:11,borderRadius:9,marginTop:15},closingButtonText:{fontSize:10,color:B.navy,fontWeight:"900",letterSpacing:1}
});
