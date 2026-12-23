import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Pressable, ScrollView, Share, StyleSheet, Text, TextInput, View } from "react-native";
import { getSupabaseClient } from "@dignified/shared/supabase";
import { theme } from "@dignified/shared/theme";
import { useAuth } from "../auth/AuthProvider";
import { BrandLogo } from "../components/BrandLogo";

type Mode = "booking" | "gallery" | "chat" | "profile";
type Category = { id: string; name: string; description: string | null; price_kobo: number; deposit_kobo: number; duration_minutes: number };
type StudioAddOn = { id: string; name: string; description: string | null; price_kobo: number; deposit_kobo: number; extra_duration_minutes: number };
type Booking = { id: string; starts_at: string; ends_at: string; status: string; total_kobo: number; deposit_due_kobo: number; discount_kobo: number; add_on_total_kobo: number; add_on_duration_minutes: number; notes: string | null; category?: { name: string } | null; add_ons?: { add_on_name: string; price_kobo: number; extra_duration_minutes: number }[] };
type MembershipTier = { id: string; code: string; name: string; min_completed_sessions: number; coin_bonus_percent: number; benefits: string[] };
type ReferralRow = { id: string; status: string; referrer_user_id: string; referred_user_id: string; referrer_reward_coins: number; referred_reward_coins: number; created_at: string };
type VoucherReservation = { id: string; voucher_code: string; discount_type: string; discount_value: number; discount_kobo: number; reserved_until: string };
type BookingChange = { id: string; booking_id: string; request_type: "cancellation" | "reschedule"; proposed_starts_at: string | null; status: string; staff_note: string | null };
type BookingReceipt = { id: string; booking_id: string; amount_kobo: number; provider_reference: string | null; verified_at: string | null };
type AvailableSlot = { starts_at: string; ends_at: string; remaining_capacity: number };
type Gallery = { id: string; title: string; delivered_at: string | null };
type Photo = { id: string; preview_url?: string | null; created_at: string };
type Correction = { id: string; photo_id: string; request_type: string; instructions: string; status: string; created_at: string };
type PrintOrder = { id: string; status: string; total_kobo: number; payment_status: string; delivery_method?: string; delivery_address?: string | null; delivery_fee_kobo?: number; tracking_reference: string | null; fulfillment_note: string | null; fulfilled_at: string | null; shipping_carrier?: string | null; tracking_url?: string | null; estimated_delivery_at?: string | null; dispatched_at?: string | null; created_at: string };
type Checklist = { outfits: boolean; inspiration: boolean; shotList: boolean; location: boolean; timing: boolean };
type Message = { id: string; sender_id: string | null; sender_kind: "customer" | "staff" | "assistant" | "system"; body: string | null; created_at: string };
const C = { ...theme.colors, navy: "#22283E", gold: "#F5C65C" };
const money = (kobo: number) => "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 });
const dateLabel = (value: string) => new Date(value).toLocaleString("en-NG", { dateStyle: "medium", timeStyle: "short" });
const emptyChecklist: Checklist = { outfits: false, inspiration: false, shotList: false, location: false, timing: false };
const journey = ["requested", "confirmed", "shot", "editing", "ready"];
const statusText: Record<string, string> = { requested: "Request received", confirmed: "Booking confirmed", shot: "Shoot completed", editing: "Editing your photos", ready: "Gallery delivered", cancelled: "Cancelled" };

export function StudioExperienceScreen(props: { mode: Mode; onBack?: () => void; onSettings?: () => void }) {
  const { user } = useAuth();
  const supabase = useMemo(() => { try { return getSupabaseClient(); } catch { return null; } }, []);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [bookingRequestSent, setBookingRequestSent] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [addOns, setAddOns] = useState<StudioAddOn[]>([]);
  const [selectedAddOnIds, setSelectedAddOnIds] = useState<string[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [bookingChanges, setBookingChanges] = useState<BookingChange[]>([]);
  const [rescheduleBookingId, setRescheduleBookingId] = useState("");
  const [changeDate, setChangeDate] = useState("");
  const [changeTime, setChangeTime] = useState("10:00");
  const [changeNote, setChangeNote] = useState("");
  const [availableSlots, setAvailableSlots] = useState<AvailableSlot[]>([]);
  const [selectedSlotStart, setSelectedSlotStart] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [shootDate, setShootDate] = useState("");
  const [shootTime, setShootTime] = useState("10:00");
  const [bookingNotes, setBookingNotes] = useState("");
  const [prepBookingId, setPrepBookingId] = useState("");
  const [checklist, setChecklist] = useState<Checklist>(emptyChecklist);
  const [styleNotes, setStyleNotes] = useState("");
  const [galleries, setGalleries] = useState<Gallery[]>([]);
  const [activeGallery, setActiveGallery] = useState<Gallery | null>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [printSelection, setPrintSelection] = useState<string[]>([]);
  const [printDeliveryMethod, setPrintDeliveryMethod] = useState<"collection" | "delivery">("collection");
  const [printDeliveryAddress, setPrintDeliveryAddress] = useState("");
  const [printDeliveryEnabled, setPrintDeliveryEnabled] = useState(false);
  const [printDeliveryFeeKobo, setPrintDeliveryFeeKobo] = useState(0);
  const [corrections, setCorrections] = useState<Correction[]>([]);
  const [correctionPhotoId, setCorrectionPhotoId] = useState("");
  const [correctionType, setCorrectionType] = useState<"retouch" | "crop" | "colour" | "remove_object" | "other">("retouch");
  const [correctionInstructions, setCorrectionInstructions] = useState("");
  const [printProducts, setPrintProducts] = useState<any[]>([]);
  const [printOrders, setPrintOrders] = useState<PrintOrder[]>([]);
  const [coinBalance, setCoinBalance] = useState(0);
  const [coinHistory, setCoinHistory] = useState<any[]>([]);
  const [archiveRequests, setArchiveRequests] = useState<any[]>([]);
  const [archiveDescription, setArchiveDescription] = useState("");
  const [plans, setPlans] = useState<any[]>([]);
  const [subscriptions, setSubscriptions] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [conversationId, setConversationId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [handoff, setHandoff] = useState(false);
  const [purchase, setPurchase] = useState<{ order_id: string; reference: string; authorization_url?: string } | null>(null);
  const [bookingPayment, setBookingPayment] = useState<{ booking_id: string; payment_id: string; reference: string } | null>(null);
  const [paidBookingIds, setPaidBookingIds] = useState<string[]>([]);
  const [bookingReceipts, setBookingReceipts] = useState<BookingReceipt[]>([]);
  const [membershipTiers, setMembershipTiers] = useState<MembershipTier[]>([]);
  const [completedSessionCount, setCompletedSessionCount] = useState(0);
  const [referralRows, setReferralRows] = useState<ReferralRow[]>([]);
  const [referralCode, setReferralCode] = useState("");
  const [referralClaimInput, setReferralClaimInput] = useState("");
  const [voucherInput, setVoucherInput] = useState("");
  const [pendingVoucher, setPendingVoucher] = useState<VoucherReservation | null>(null);

  const loadBookings = useCallback(async () => {
    if (!supabase || !user) return;
    const [cats, extras, rows, payments, changes] = await Promise.all([
      supabase.from("session_categories").select("id,name,description,price_kobo,deposit_kobo,duration_minutes").eq("brand", "studio").eq("is_active", true).order("name"),
      supabase.from("studio_add_ons").select("id,name,description,price_kobo,deposit_kobo,extra_duration_minutes").eq("is_active", true).order("name"),
      supabase.from("bookings").select("id,starts_at,ends_at,status,total_kobo,deposit_due_kobo,discount_kobo,add_on_total_kobo,add_on_duration_minutes,notes,category:session_categories(name),add_ons:studio_booking_add_ons(add_on_name,price_kobo,extra_duration_minutes)").eq("client_id", user.id).eq("brand", "studio").order("starts_at", { ascending: false }).limit(30),
      supabase.from("payments").select("id,booking_id,amount_kobo,provider_reference,verified_at,status").eq("payer_id", user.id).eq("brand", "studio").eq("status", "success"),
      supabase.from("booking_change_requests").select("id,booking_id,request_type,proposed_starts_at,status,staff_note").eq("client_id", user.id).order("created_at", { ascending: false }).limit(50)
    ]);
    if (cats.error) setNotice(cats.error.message); else setCategories((cats.data || []) as Category[]);
    if (extras.error) setNotice(extras.error.message); else setAddOns((extras.data || []) as StudioAddOn[]);
    if (!payments.error) {
      setPaidBookingIds((payments.data || []).map((row: any) => row.booking_id).filter(Boolean));
      setBookingReceipts((payments.data || []).filter((row: any) => row.booking_id).map((row: any) => ({ id: row.id, booking_id: row.booking_id, amount_kobo: Number(row.amount_kobo), provider_reference: row.provider_reference, verified_at: row.verified_at })));
    }
    if (!changes.error) setBookingChanges((changes.data || []) as BookingChange[]);
    if (rows.error) setNotice(rows.error.message);
    else {
      setBookings((rows.data || []) as unknown as Booking[]);
      const upcoming = (rows.data || []).find((row: any) => ["requested", "confirmed"].includes(row.status));
      if (upcoming) setPrepBookingId(current => current || upcoming.id);
    }
  }, [supabase, user]);

  const loadGalleries = useCallback(async () => {
    if (!supabase || !user) return;
    const [rows, products, shipping] = await Promise.all([
      supabase.from("galleries").select("id,title,delivered_at").eq("client_id", user.id).not("delivered_at", "is", null).order("delivered_at", { ascending: false }),
      supabase.from("studio_print_products").select("id,name,description,price_kobo,max_photos,fulfillment_days").eq("is_active", true).order("name"),
      supabase.from("studio_print_shipping_settings").select("delivery_enabled,delivery_fee_kobo").eq("id",true).maybeSingle()
    ]);
    if (rows.error) setNotice(rows.error.message); else setGalleries((rows.data || []) as Gallery[]);
    if (!products.error) setPrintProducts(products.data || []);
    if (!shipping.error) {
      setPrintDeliveryEnabled(Boolean(shipping.data?.delivery_enabled));
      setPrintDeliveryFeeKobo(Number(shipping.data?.delivery_fee_kobo || 0));
    }
  }, [supabase, user]);

  useEffect(() => {
    if (!printDeliveryEnabled) setPrintDeliveryMethod("collection");
  }, [printDeliveryEnabled]);

  const loadProfile = useCallback(async () => {
    if (!supabase || !user) return;
    const [wallet, ledger, archives, storage, subs, covers, tiers, completed, referrals, reservedVoucher] = await Promise.all([
      supabase.from("coin_wallets").select("balance").eq("user_id", user.id).maybeSingle(),
      supabase.from("coin_ledger").select("id,entry_type,amount,balance_after,note,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(8),
      supabase.from("archive_retrieval_requests").select("id,description,status,quoted_amount_kobo,created_at").eq("user_id", user.id).order("created_at", { ascending: false }).limit(10),
      supabase.from("storage_plans").select("id,name,description,price_kobo,billing_interval_days,storage_limit_bytes,retention_days").eq("is_active", true).order("price_kobo"),
      supabase.from("storage_subscriptions").select("id,status,ends_at,plan:storage_plans(name,storage_limit_bytes,retention_days)").eq("user_id", user.id).order("ends_at", { ascending: false }).limit(5),
      supabase.from("cover_templates").select("id,title,subtitle,category,background_color,accent_color,asset_path,asset_file_name").eq("is_active", true).order("category"),
      supabase.from("studio_membership_tiers").select("id,code,name,min_completed_sessions,coin_bonus_percent,benefits").eq("is_active", true).order("min_completed_sessions"),
      supabase.from("bookings").select("id", { count: "exact", head: true }).eq("client_id", user.id).eq("brand", "studio").eq("status", "ready"),
      supabase.from("studio_referrals").select("id,status,referrer_user_id,referred_user_id,referrer_reward_coins,referred_reward_coins,created_at").or("referrer_user_id.eq." + user.id + ",referred_user_id.eq." + user.id).order("created_at", { ascending: false }).limit(30),
      supabase.from("studio_voucher_redemptions").select("id,voucher_code,discount_type,discount_value,discount_kobo,reserved_until").eq("user_id", user.id).eq("status", "reserved").order("created_at", { ascending: false }).limit(1).maybeSingle(),
    ]);
    if (!wallet.error) setCoinBalance(wallet.data?.balance || 0);
    if (!ledger.error) setCoinHistory(ledger.data || []);
    if (!archives.error) setArchiveRequests(archives.data || []);
    if (!storage.error) setPlans(storage.data || []);
    if (!subs.error) setSubscriptions(subs.data || []);
    if (!covers.error) setTemplates(covers.data || []);
    if (!tiers.error) setMembershipTiers((tiers.data || []) as MembershipTier[]);
    setCompletedSessionCount(completed.count || 0);
    if (!referrals.error) setReferralRows((referrals.data || []) as ReferralRow[]);
    if (!reservedVoucher.error) setPendingVoucher((reservedVoucher.data || null) as VoucherReservation | null);
    const printResult = await supabase.from("studio_print_orders").select("id,status,total_kobo,payment_status,delivery_method,delivery_address,delivery_fee_kobo,tracking_reference,fulfillment_note,fulfilled_at,shipping_carrier,tracking_url,estimated_delivery_at,dispatched_at,created_at").eq("user_id",user.id).order("created_at",{ascending:false}).limit(20);
    if (!printResult.error) setPrintOrders((printResult.data || []) as PrintOrder[]);
  }, [supabase, user]);

  const loadChat = useCallback(async () => {
    if (!supabase || !user) return;
    const { data: existing, error } = await supabase.from("conversations").select("id,human_handoff,last_message_at")
      .eq("client_id", user.id).eq("brand", "studio").order("last_message_at", { ascending: false }).limit(1).maybeSingle();
    let id = existing?.id || "";
    if (!id && !error) {
      const created = await supabase.from("conversations").insert({ client_id: user.id, brand: "studio" }).select("id").single();
      if (!created.error) id = created.data.id;
      else setNotice(created.error.message);
    }
    if (!id) { if (error) setNotice(error.message); return; }
    setConversationId(id);
    setHandoff(Boolean(existing?.human_handoff));
    const result = await supabase.from("messages").select("id,sender_id,sender_kind,body,created_at")
      .eq("conversation_id", id).order("created_at", { ascending: true }).limit(100);
    if (result.error) setNotice(result.error.message); else setMessages((result.data || []) as Message[]);
  }, [supabase, user]);

  useEffect(() => {
    setNotice("");
    if (props.mode === "booking") void loadBookings();
    if (props.mode === "gallery") void loadGalleries();
    if (props.mode === "profile") void loadProfile();
    if (props.mode === "chat") void loadChat();
  }, [props.mode, loadBookings, loadGalleries, loadProfile, loadChat]);

  const loadPreparation = useCallback(async (id: string) => {
    if (!supabase || !user || !id) return;
    const result = await supabase.from("studio_preparations").select("checklist,style_notes").eq("booking_id", id).eq("user_id", user.id).maybeSingle();
    if (result.error) { setNotice(result.error.message); return; }
    setChecklist({ ...emptyChecklist, ...(result.data?.checklist || {}) });
    setStyleNotes(result.data?.style_notes || "");
  }, [supabase, user]);
  useEffect(() => { if (prepBookingId) void loadPreparation(prepBookingId); }, [prepBookingId, loadPreparation]);

  const payBookingDeposit = async (booking: Booking) => {
    if (!supabase) return;
    setBusy(true); setNotice("");
    const result = await supabase.functions.invoke("customer-purchases", { body: { action: "initialize_booking_deposit", booking_id: booking.id } });
    setBusy(false);
    if (result.error || result.data?.error) { setNotice(result.data?.error || result.error?.message || "Deposit payment could not be started."); return; }
    setBookingPayment({ booking_id: booking.id, payment_id: result.data.payment_id, reference: result.data.reference });
    await Linking.openURL(result.data.authorization_url);
  };
  const verifyBookingDeposit = async () => {
    if (!supabase || !bookingPayment) return;
    setBusy(true);
    const result = await supabase.functions.invoke("customer-purchases", {
      body: { action: "verify_booking_deposit", payment_id: bookingPayment.payment_id, reference: bookingPayment.reference }
    });
    setBusy(false);
    if (result.error || result.data?.error) { setNotice(result.data?.error || result.error?.message || "Deposit verification is not complete."); return; }
    setPaidBookingIds(current => current.includes(bookingPayment.booking_id) ? current : [...current, bookingPayment.booking_id]);
    setBookingPayment(null); setNotice("Your booking deposit has been verified by Paystack."); await loadBookings();
  };

  const checkAvailability = async () => {
    if (!supabase || !categoryId) { setNotice("Choose a studio package first."); return; }
    if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(shootDate)) { setNotice("Enter a date as YYYY-MM-DD first."); return; }
    setBusy(true); setNotice(""); setAvailableSlots([]); setSelectedSlotStart("");
    const result = await supabase.rpc("get_studio_available_slots", { p_category_id: categoryId, p_date: shootDate, p_add_on_ids: selectedAddOnIds });
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else {
      setAvailableSlots((result.data || []) as AvailableSlot[]);
      setNotice(result.data?.length ? "Choose one of the available studio times below." : "No appointment times are available on this date. Try another date.");
    }
  };

  const requestBookingChange = async (bookingId: string, kind: "cancellation" | "reschedule") => {
    if (!supabase) return;
    let proposed: string | null = null;
    if (kind === "reschedule") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(changeDate) || !/^\d{2}:\d{2}$/.test(changeTime)) {
        setNotice("Enter the requested date as YYYY-MM-DD and time as HH:MM.");
        return;
      }
      const date = new Date(changeDate + "T" + changeTime + ":00+01:00");
      if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
        setNotice("Choose a future date and time.");
        return;
      }
      proposed = date.toISOString();
    }
    setBusy(true); setNotice("");
    const result = await supabase.rpc("request_studio_booking_change", {
      p_booking_id: bookingId, p_request_type: kind,
      p_proposed_starts_at: proposed, p_customer_note: changeNote.trim() || null
    });
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else {
      setRescheduleBookingId(""); setChangeDate(""); setChangeNote("");
      setNotice(kind === "cancellation"
        ? "Cancellation request sent. Your booking remains active until the studio reviews it."
        : "Reschedule request sent. Your current booking remains unchanged until the studio approves the new time.");
      await loadBookings();
    }
  };

  const toggleBookingAddOn = (id: string) => {
    if (selectedAddOnIds.includes(id)) {
      setSelectedAddOnIds(current => current.filter(item => item !== id));
    } else if (selectedAddOnIds.length >= 10) {
      setNotice("Choose no more than 10 booking extras.");
      return;
    } else {
      setSelectedAddOnIds(current => [...current, id]);
      setNotice("");
    }
    setAvailableSlots([]);
    setSelectedSlotStart("");
  };

  const requestBooking = async () => {
    if (!supabase || !categoryId) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(shootDate) || !selectedSlotStart) { setNotice("Check availability and select an available studio time first."); return; }
    const startsAt = new Date(selectedSlotStart);
    if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now()) { setNotice("That studio slot has expired. Check availability again."); return; }
    setBusy(true); setNotice(""); setBookingRequestSent(false);
    const result = await supabase.rpc("request_studio_booking", { p_category_id: categoryId, p_starts_at: startsAt.toISOString(), p_notes: bookingNotes.trim() || null, p_add_on_ids: selectedAddOnIds });
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else { setBookingNotes(""); setSelectedAddOnIds([]); setAvailableSlots([]); setSelectedSlotStart(""); setBookingRequestSent(true); setNotice("Booking request sent. Your date is not confirmed until the studio accepts it."); await loadBookings(); }
  };

  const savePreparation = async (next: Checklist, notes = styleNotes) => {
    setChecklist(next);
    if (!supabase || !user || !prepBookingId) return;
    const result = await supabase.from("studio_preparations").upsert({
      booking_id: prepBookingId, user_id: user.id, checklist: next, style_notes: notes, updated_at: new Date().toISOString()
    }, { onConflict: "booking_id,user_id" });
    if (result.error) setNotice("Preparation notes could not be saved: " + result.error.message);
    else setNotice("Shoot preparation saved.");
  };

  const openGallery = async (gallery: Gallery) => {
    if (!supabase) return;
    setBusy(true); setNotice(""); setActiveGallery(gallery); setPhotos([]); setFavorites([]); setPrintSelection([]);
    const [access, selections] = await Promise.all([
      supabase.functions.invoke("gallery-access", { body: { gallery_id: gallery.id } }),
      supabase.from("gallery_photo_selections").select("photo_id,selection_type").eq("gallery_id", gallery.id).eq("user_id", user?.id || "")
    ]);
    setBusy(false);
    if (access.error || access.data?.error) { setNotice(access.data?.error || access.error?.message || "Gallery could not be opened."); setActiveGallery(null); return; }
    setPhotos((access.data?.photos || []) as Photo[]);
    if (!selections.error) {
      setFavorites((selections.data || []).filter((row: any) => row.selection_type === "favorite").map((row: any) => row.photo_id));
      setPrintSelection((selections.data || []).filter((row: any) => row.selection_type === "print").map((row: any) => row.photo_id));
    }
  };

  const submitCorrection = async () => {
    if (!supabase || !activeGallery || !correctionPhotoId) return;
    if (correctionInstructions.trim().length < 10) { setNotice("Describe the requested correction in at least 10 characters."); return; }
    setBusy(true); setNotice("");
    const result = await supabase.rpc("request_gallery_correction", { p_gallery_id: activeGallery.id, p_photo_id: correctionPhotoId, p_request_type: correctionType, p_instructions: correctionInstructions.trim() });
    setBusy(false);
    if (result.error) { setNotice(result.error.message); return; }
    setCorrectionPhotoId(""); setCorrectionInstructions("");
    setNotice("Your correction request has been sent to the studio.");
    const refreshed = await supabase.from("gallery_correction_requests").select("id,photo_id,request_type,instructions,status,created_at").eq("gallery_id", activeGallery.id).order("created_at", { ascending: false }).limit(30);
    if (!refreshed.error) setCorrections((refreshed.data || []) as Correction[]);
  };

  const unlockOriginal = async (photoId: string) => {
    if (!supabase) return;
    setBusy(true); setNotice("");
    const result = await supabase.functions.invoke("coin-redownload", { body: { photo_id: photoId } });
    setBusy(false);
    if (result.error || result.data?.error) { setNotice(result.data?.error || result.error?.message || "The original could not be unlocked."); return; }
    Alert.alert("Original photograph ready", "Coins charged: " + result.data.coins_charged, [
      { text: "Download original", onPress: () => { void Linking.openURL(result.data.url); } },
      { text: "Close", style: "cancel" }
    ]);
  };

  const toggleSelection = async (photoId: string, kind: "favorite" | "print") => {
    if (!supabase || !user || !activeGallery) return;
    const current = kind === "favorite" ? favorites : printSelection;
    const exists = current.includes(photoId);
    const setter = kind === "favorite" ? setFavorites : setPrintSelection;
    setter(exists ? current.filter(id => id !== photoId) : [...current, photoId]);
    const result = exists
      ? await supabase.from("gallery_photo_selections").delete().eq("gallery_id", activeGallery.id).eq("photo_id", photoId).eq("user_id", user.id).eq("selection_type", kind)
      : await supabase.from("gallery_photo_selections").upsert({ gallery_id: activeGallery.id, photo_id: photoId, user_id: user.id, selection_type: kind }, { onConflict: "user_id,photo_id,selection_type" });
    if (result.error) { setter(current); setNotice(result.error.message); }
  };

  const shareGallery = async () => {
    if (!supabase || !activeGallery) return;
    setBusy(true);
    const result = await supabase.functions.invoke("gallery-sharing", { body: { action: "create", gallery_id: activeGallery.id, expires_in_hours: 72 } });
    setBusy(false);
    if (result.error || result.data?.error) { setNotice(result.data?.error || result.error?.message || "Could not create a gallery link."); return; }
    await Share.share({ message: "Private Dignified Media gallery: " + result.data.deep_link + "\nLink expires " + dateLabel(result.data.expires_at) + "." });
  };

  const startPrintCheckout = async (printOrderId: string) => {
    if (!supabase) return;
    setBusy(true); setNotice("");
    const result = await supabase.functions.invoke("customer-purchases", {
      body: { action: "initialize_print_order", print_order_id: printOrderId }
    });
    setBusy(false);
    if (result.error || result.data?.error) {
      setNotice(result.data?.error || result.error?.message || "Secure print checkout could not be started. Your unpaid order is saved.");
      await loadProfile();
      return;
    }
    setPurchase({
      order_id: result.data.order_id,
      reference: result.data.reference,
      authorization_url: result.data.authorization_url
    });
    await loadProfile();
    try { await Linking.openURL(result.data.authorization_url); }
    catch { setNotice("Your print checkout is ready. Use Open Paystack checkout below to continue."); }
  };

  const downloadCoverTemplate = async (template: any) => {
    if (!supabase || !template?.asset_path) return;
    setBusy(true); setNotice("");
    const { data, error } = await supabase.storage.from("studio-cover-assets")
      .createSignedUrl(template.asset_path, 300, { download: template.asset_file_name || true });
    setBusy(false);
    if (error || !data?.signedUrl) { setNotice(error?.message || "The cover file is not available for download."); return; }
    try { await Linking.openURL(data.signedUrl); }
    catch { setNotice("The secure cover link was created but could not be opened on this device."); }
  };

  const orderPrints = async (product: any) => {
    if (!supabase || !activeGallery || !printSelection.length) return;
    if (printDeliveryMethod === "delivery" && !printDeliveryEnabled) { setNotice("Home delivery is not currently available. Choose studio collection."); setPrintDeliveryMethod("collection"); return; }
    if (printDeliveryMethod === "delivery" && printDeliveryAddress.trim().length < 8) {
      setNotice("Enter a complete delivery address (at least 8 characters) or choose studio collection.");
      return;
    }
    setBusy(true); setNotice("");
    const result = await supabase.rpc("create_studio_print_order", {
      p_gallery_id: activeGallery.id,
      p_items: [{ product_id: product.id, photo_ids: printSelection, quantity: 1 }],
      p_delivery_method: printDeliveryMethod,
      p_delivery_address: printDeliveryMethod === "delivery" ? printDeliveryAddress.trim() : null,
      p_customer_note: "Created from the Dignified Media client app"
    });
    setBusy(false);
    if (result.error) { setNotice(result.error.message); return; }
    const printOrderId = String(result.data || "");
    setPrintSelection([]);
    setPrintDeliveryAddress("");
    setNotice("Your print order has been saved. Opening secure payment checkout…");
    await loadProfile();
    await startPrintCheckout(printOrderId);
  };
  const requestPrint = () => {
    if (!printSelection.length) { setNotice("Select at least one photograph for printing."); return; }
    if (!printProducts.length) { setNotice("The studio has not published print products and prices yet."); return; }
    Alert.alert("Choose a print product", "Review the product price, then continue to secure Paystack checkout.", [
      { text: "Cancel", style: "cancel" },
      ...printProducts.map(product => ({ text: product.name + " · " + money(Number(product.price_kobo)), onPress: () => { void orderPrints(product); } }))
    ]);
  };

  const requestArchive = async () => {
    if (!supabase || !user || archiveDescription.trim().length < 10) { setNotice("Describe the missing photographs in at least 10 characters."); return; }
    setBusy(true);
    const result = await supabase.from("archive_retrieval_requests").insert({ user_id: user.id, description: archiveDescription.trim(), status: "pending_review" });
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else { setArchiveDescription(""); setNotice("Archive search request received. The studio will check availability and provide a quote."); await loadProfile(); }
  };

  const purchaseService = async (type: "archive_retrieval" | "storage_subscription", id: string) => {
    if (!supabase) return;
    setBusy(true);
    const body = type === "archive_retrieval"
      ? { action: "initialize", order_type: type, archive_request_id: id }
      : { action: "initialize", order_type: type, storage_plan_id: id };
    const result = await supabase.functions.invoke("customer-purchases", { body });
    setBusy(false);
    if (result.error || result.data?.error) { setNotice(result.data?.error || result.error?.message || "Payment could not be started."); return; }
    setPurchase({ order_id: result.data.order_id, reference: result.data.reference, authorization_url: result.data.authorization_url });
    try { await Linking.openURL(result.data.authorization_url); }
    catch { setNotice("Checkout is ready. Use Open Paystack checkout below to continue."); }
  };
  const verifyPurchase = async () => {
    if (!supabase || !purchase) return;
    setBusy(true);
    const result = await supabase.functions.invoke("customer-purchases", { body: { action: "verify", order_id: purchase.order_id, reference: purchase.reference } });
    setBusy(false);
    if (result.error || result.data?.error) setNotice(result.data?.error || result.error?.message || "Payment verification is not complete.");
    else { setPurchase(null); setNotice("Payment verified successfully by the server."); await loadProfile(); }
  };

  const sendMessage = async () => {
    if (!supabase || !user || !conversationId || !draft.trim()) return;
    const messageBody = draft.trim();
    setBusy(true);
    const result = await supabase.from("messages").insert({
      conversation_id: conversationId, sender_id: user.id, sender_kind: "customer", body: messageBody
    }).select("id").single();
    if (result.error) {
      setBusy(false);
      setNotice(result.error.message);
      return;
    }
    setDraft("");
    if (!handoff) {
      const assistant = await supabase.functions.invoke("studio-support-assistant", {
        body: { conversation_id: conversationId, message_id: result.data.id }
      });
      if (assistant.error || assistant.data?.status === "unavailable" || assistant.data?.error) {
        const handoffResult = await supabase.rpc("request_studio_human_handoff", { p_conversation_id: conversationId });
        if (handoffResult.error) {
          setNotice("Your message was sent, but automated support is unavailable and the human handoff could not be confirmed. Please retry the handoff.");
        } else {
          setHandoff(true);
          setNotice("Your message was sent to the studio. Automated replies are unavailable, so the conversation has been passed to the team.");
        }
      } else if (assistant.data?.status === "rate_limited") {
        const handoffResult = await supabase.rpc("request_studio_human_handoff", { p_conversation_id: conversationId });
        if (handoffResult.error) {
          setNotice("Your message was sent, but today's automated reply limit was reached and the human handoff could not be confirmed. Please retry the handoff.");
        } else {
          setHandoff(true);
          setNotice("Your message was sent. Today's automated reply limit has been reached, so the conversation has been passed to the team.");
        }
      } else if (assistant.data?.status === "human_handoff") {
        setHandoff(true);
        setNotice("Your message was sent to the studio team for a personal reply.");
      }
    }
    setBusy(false);
    await loadChat();
  };
  const createReferralCode = async () => {
    if (!supabase) return;
    setBusy(true); setNotice("");
    const result = await supabase.rpc("ensure_studio_referral_code");
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else {
      const code = String(result.data || "");
      setReferralCode(code);
      setNotice(code ? "Your referral code is ready to share." : "A referral code could not be created.");
    }
  };

  const claimReferral = async () => {
    if (!supabase || !referralClaimInput.trim()) return;
    setBusy(true); setNotice("");
    const result = await supabase.rpc("claim_studio_referral", { p_code: referralClaimInput.trim() });
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else {
      setReferralClaimInput("");
      setNotice("Referral code applied. Both accounts earn Dignified Coins after your first studio session is completed.");
      await loadProfile();
    }
  };

  const reserveVoucher = async () => {
    if (!supabase || !voucherInput.trim()) return;
    setBusy(true); setNotice("");
    const result = await supabase.rpc("reserve_studio_voucher", { p_code: voucherInput.trim() });
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else {
      const row = Array.isArray(result.data) ? result.data[0] : result.data;
      if (!row) { setNotice("Voucher could not be reserved."); return; }
      setVoucherInput("");
      setPendingVoucher({
        id: "",
        voucher_code: row.code,
        discount_type: row.discount_type,
        discount_value: Number(row.discount_value),
        discount_kobo: 0,
        reserved_until: row.reserved_until
      });
      setNotice("Voucher reserved for your next booking. It will be applied automatically when you send the booking request.");
    }
  };

  const releaseVoucher = async () => {
    if (!supabase) return;
    setBusy(true);
    const result = await supabase.rpc("release_studio_voucher");
    setBusy(false);
    if (result.error) setNotice(result.error.message);
    else { setPendingVoucher(null); setNotice("Your reserved voucher has been removed."); }
  };

  const requestHuman = async () => {
    if (!supabase || !conversationId) return;
    setBusy(true);
    const result = await supabase.rpc("request_studio_human_handoff", { p_conversation_id: conversationId });
    setBusy(false);
    if (result.error) setNotice(result.error.message); else { setHandoff(true); setNotice("A request for a studio representative was recorded."); }
  };

  const Header = ({ title, subtitle }: { title: string; subtitle: string }) => <View style={s.header}>
    {!!props.onBack && <Pressable onPress={props.onBack}><Text style={s.back}>← BACK</Text></Pressable>}
    <View style={s.headerIdentity}>
      <BrandLogo size={46} accessibilityLabel="Dignified Media logo" />
      <View style={{ flex: 1 }}>
        <Text style={s.eyebrow}>DIGNIFIED MEDIA · CLIENT STUDIO</Text>
        <Text style={s.heading}>{title}</Text>
      </View>
    </View>
    <Text style={s.sub}>{subtitle}</Text>
  </View>;
  const Notice = () => notice ? <Text style={s.notice}>{notice}</Text> : null;
  const Button = ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) =>
    <Pressable disabled={disabled || busy} onPress={onPress} style={[s.button, (disabled || busy) && s.disabled]}><Text style={s.buttonText}>{busy ? "Please wait…" : label}</Text></Pressable>;

  if (!supabase || !user) return <View style={s.center}><Text style={s.heading}>Sign in to continue</Text><Text style={s.sub}>Your studio services are private to your Dignified Media account.</Text></View>;

  return <ScrollView style={s.page} contentContainerStyle={s.body}>
    {props.mode === "booking" && <>
      <Header title="Book your session" subtitle="Choose a studio package and request a date. Staff confirm the booking after checking availability." /><Notice />
      {bookingRequestSent && <View style={s.bookingConfirmation}>
        <BrandLogo size={58} accessibilityLabel="Dignified Media booking confirmation" />
        <View style={{ flex: 1 }}>
          <Text style={s.bookingConfirmationTitle}>BOOKING REQUEST RECEIVED</Text>
          <Text style={s.bookingConfirmationCopy}>Your request is with the studio. Your date is not confirmed until the team accepts it.</Text>
        </View>
      </View>}
      <Text style={s.section}>STUDIO PACKAGES</Text>
      {categories.length ? categories.map(item => <Pressable key={item.id} onPress={() => { setCategoryId(item.id); setAvailableSlots([]); setSelectedSlotStart(""); }} style={[s.card, categoryId === item.id && s.selected]}>
        <View style={s.row}><Text style={s.cardTitle}>{item.name}</Text><Text style={s.price}>{money(Number(item.price_kobo))}</Text></View>
        {!!item.description && <Text style={s.copy}>{item.description}</Text>}
        <Text style={s.small}>Deposit {money(Number(item.deposit_kobo))} · {item.duration_minutes} minutes</Text>
      </Pressable>) : <View style={s.card}><Text style={s.cardTitle}>Packages not published yet</Text><Text style={s.copy}>The studio team will publish categories and prices here.</Text></View>}
      <Text style={s.section}>OPTIONAL EXTRAS</Text>
      {addOns.length ? addOns.map(extra => {
        const selected = selectedAddOnIds.includes(extra.id);
        return <Pressable key={extra.id} onPress={() => toggleBookingAddOn(extra.id)} style={[s.card, selected && s.selected]}>
          <View style={s.row}><Text style={s.cardTitle}>{selected ? "✓ " : "＋ "}{extra.name}</Text><Text style={s.price}>{money(Number(extra.price_kobo))}</Text></View>
          {!!extra.description && <Text style={s.copy}>{extra.description}</Text>}
          <Text style={s.small}>Additional deposit {money(Number(extra.deposit_kobo))}{extra.extra_duration_minutes ? " · +" + extra.extra_duration_minutes + " minutes" : ""}</Text>
        </Pressable>;
      }) : <Text style={s.copy}>No optional extras are available at the moment.</Text>}
      {!!selectedAddOnIds.length && <Text style={s.small}>Selected extras: {money(addOns.filter(item => selectedAddOnIds.includes(item.id)).reduce((sum,item)=>sum+Number(item.price_kobo),0))} · {addOns.filter(item => selectedAddOnIds.includes(item.id)).reduce((sum,item)=>sum+Number(item.extra_duration_minutes),0)} additional minutes</Text>}
      <Text style={s.section}>REQUEST A DATE</Text>
      <TextInput value={shootDate} onChangeText={value => { setShootDate(value); setAvailableSlots([]); setSelectedSlotStart(""); }} placeholder="Date · YYYY-MM-DD" style={s.input} />
      <Button label="Check available times" onPress={() => void checkAvailability()} disabled={!categoryId || !shootDate} />
      {availableSlots.length > 0 && <View style={s.slotGrid}>
        {availableSlots.map(slot => {
          const time = new Date(slot.starts_at).toLocaleTimeString("en-GB", { timeZone: "Africa/Lagos", hour: "2-digit", minute: "2-digit", hour12: false });
          return <Pressable key={slot.starts_at} onPress={() => { setShootTime(time); setSelectedSlotStart(slot.starts_at); }} style={[s.slot, selectedSlotStart === slot.starts_at && s.slotSelected]}>
            <Text style={s.slotText}>{time}</Text><Text style={s.slotCapacity}>{slot.remaining_capacity} left</Text>
          </Pressable>;
        })}
      </View>}
      <Text style={s.small}>Selected time: {shootTime} · West Africa Time</Text>
      <TextInput value={bookingNotes} onChangeText={setBookingNotes} placeholder="Tell us about your shoot (optional)" multiline style={[s.input, s.multiline]} />
      <Button label="Send booking request" onPress={() => void requestBooking()} disabled={!categoryId || !shootDate || !selectedSlotStart} />
      <Text style={s.section}>MY SHOOT JOURNEY</Text>
      {bookings.length ? bookings.map(booking => <View key={booking.id} style={s.card}>
        <Text style={s.cardTitle}>{booking.category?.name || "Studio session"}</Text><Text style={s.copy}>{dateLabel(booking.starts_at)} · {statusText[booking.status] || booking.status}</Text>
        <View style={s.timeline}>{journey.map((step,index) => <View key={step} style={s.timelineRow}><View style={[s.dot, journey.indexOf(booking.status) >= index && s.dotActive]} /><Text style={s.small}>{statusText[step]}</Text></View>)}</View>
        <Text style={s.small}>Booking total {money(Number(booking.total_kobo))} · Deposit {money(Number(booking.deposit_due_kobo))}</Text>
        {!!booking.add_ons?.length && <View style={s.addOnSummary}><Text style={s.small}>Selected extras</Text>{booking.add_ons.map(extra => <Text key={extra.add_on_name} style={s.small}>• {extra.add_on_name} · {money(Number(extra.price_kobo))}</Text>)}</View>}
        {Number(booking.discount_kobo || 0) > 0 && <Text style={s.small}>Voucher saving: {money(Number(booking.discount_kobo))} · applied to this booking</Text>}
        {booking.status === "confirmed" && Number(booking.deposit_due_kobo) > 0 && !paidBookingIds.includes(booking.id)
          ? <Button label={bookingPayment?.booking_id === booking.id ? "Verify deposit payment" : "Pay deposit " + money(Number(booking.deposit_due_kobo))}
              onPress={() => bookingPayment?.booking_id === booking.id ? void verifyBookingDeposit() : void payBookingDeposit(booking)} />
          : paidBookingIds.includes(booking.id) ? <View style={s.receipt}><Text style={s.receiptTitle}>✓ DEPOSIT RECEIPT</Text>{bookingReceipts.filter(receipt => receipt.booking_id === booking.id).map(receipt => <View key={receipt.id}><Text style={s.small}>Amount received: {money(receipt.amount_kobo)}</Text><Text style={s.small}>Reference: {receipt.provider_reference || receipt.id}</Text><Text style={s.small}>Verified: {receipt.verified_at ? dateLabel(receipt.verified_at) : "Payment verified"}</Text></View>)}</View> : null}
        {["requested","confirmed"].includes(booking.status) && <Pressable onPress={() => { setPrepBookingId(booking.id); void loadPreparation(booking.id); }}><Text style={s.link}>Prepare for this shoot →</Text></Pressable>}
        {(() => {
          const pending = bookingChanges.find(change => change.booking_id === booking.id && change.status === "pending");
          if (pending) return <View style={s.changeNotice}><Text style={s.small}>Pending {pending.request_type} request · awaiting studio review</Text></View>;
          if (!["requested","confirmed"].includes(booking.status) || new Date(booking.starts_at).getTime() <= Date.now()) return null;
          return <View style={s.changeActions}>
            <Pressable onPress={() => void requestBookingChange(booking.id,"cancellation")}><Text style={s.link}>Request cancellation</Text></Pressable>
            <Pressable onPress={() => { setRescheduleBookingId(rescheduleBookingId === booking.id ? "" : booking.id); setChangeNote(""); }}><Text style={s.link}>{rescheduleBookingId === booking.id ? "Close reschedule" : "Request reschedule"}</Text></Pressable>
            {rescheduleBookingId === booking.id && <>
              <TextInput value={changeDate} onChangeText={setChangeDate} placeholder="New date · YYYY-MM-DD" style={s.input} />
              <TextInput value={changeTime} onChangeText={setChangeTime} placeholder="New time · HH:MM WAT" style={s.input} />
              <TextInput value={changeNote} onChangeText={setChangeNote} placeholder="Reason or preferred details (optional)" style={s.input} />
              <Button label="Send reschedule request" onPress={() => void requestBookingChange(booking.id,"reschedule")} disabled={!changeDate || !changeTime} />
            </>}
          </View>;
        })()}
      </View>) : <Text style={s.copy}>Your booking requests and progress updates will appear here.</Text>}
      {!!prepBookingId && <View style={s.card}><Text style={s.cardTitle}>Pre-shoot preparation</Text><Text style={s.copy}>Keep your ideas and shoot-day checklist together.</Text>
        {([{key:"outfits",label:"Choose outfits and wardrobe"},{key:"inspiration",label:"Save pose and style inspiration"},{key:"shotList",label:"Prepare a shot list"},{key:"location",label:"Confirm the location"},{key:"timing",label:"Review shoot-day timing"}] as const).map(item =>
          <Pressable key={item.key} style={s.checkRow} onPress={() => void savePreparation({ ...checklist, [item.key]: !checklist[item.key] })}><Text style={s.check}>{checklist[item.key] ? "✓" : "○"}</Text><Text style={s.copy}>{item.label}</Text></Pressable>)}
        <TextInput value={styleNotes} onChangeText={setStyleNotes} placeholder="Moodboard, makeup, wardrobe or photographer notes" multiline style={[s.input,s.multiline]} />
        <Button label="Save preparation notes" onPress={() => void savePreparation(checklist)} />
      </View>}
    </>}

    {props.mode === "gallery" && <>
      <Header title="Your private gallery" subtitle="View delivered photographs, save favourites, share a guest preview and request prints." /><Notice />
      {!activeGallery ? (galleries.length ? galleries.map(gallery => <Pressable key={gallery.id} style={s.card} onPress={() => void openGallery(gallery)}>
        <Text style={s.cardTitle}>{gallery.title}</Text><Text style={s.copy}>{gallery.delivered_at ? "Delivered " + dateLabel(gallery.delivered_at) : "In preparation"}</Text><Text style={s.link}>Open secure gallery →</Text>
      </Pressable>) : <View style={s.card}><Text style={s.cardTitle}>No galleries yet</Text><Text style={s.copy}>Your private photographs will appear here after the studio delivers them.</Text></View>) : <>
        <Pressable onPress={() => setActiveGallery(null)}><Text style={s.link}>← All galleries</Text></Pressable>
        <Text style={s.cardTitle}>{activeGallery.title}</Text><Text style={s.copy}>Previews use short-lived secure links. Original downloads remain protected by studio policy.</Text>
        <View style={s.row}><Text style={s.small}>{favorites.length} favourites · {printSelection.length} print selections</Text><Pressable onPress={() => void shareGallery()}><Text style={s.link}>Share guest preview</Text></Pressable></View>
        <View style={s.grid}>{photos.map(photo => <View key={photo.id} style={s.photoCard}>
          {photo.preview_url ? <Image source={{ uri: photo.preview_url }} style={s.photo} resizeMode="cover" /> : <View style={[s.photo,s.photoBlank]}><Text style={s.small}>Preview unavailable</Text></View>}
          <View style={s.row}><Pressable onPress={() => void toggleSelection(photo.id,"favorite")}><Text style={s.photoAction}>{favorites.includes(photo.id) ? "♥ Saved" : "♡ Save"}</Text></Pressable><Pressable onPress={() => void toggleSelection(photo.id,"print")}><Text style={s.photoAction}>{printSelection.includes(photo.id) ? "✓ Print" : "＋ Print"}</Text></Pressable></View>
          <Pressable onPress={() => void unlockOriginal(photo.id)}><Text style={s.link}>Unlock original with coins</Text></Pressable>
          <Pressable onPress={() => { setCorrectionPhotoId(photo.id); setCorrectionInstructions(""); }}><Text style={s.link}>Request a correction</Text></Pressable>
        </View>)}</View>
        {!!correctionPhotoId && <View style={s.card}>
          <Text style={s.cardTitle}>Request a photo correction</Text>
          <Text style={s.copy}>Selected photo: {correctionPhotoId.slice(0, 8)}…</Text>
          <View style={s.row}>{([{value:"retouch",label:"Retouch"},{value:"crop",label:"Crop"},{value:"colour",label:"Colour"},{value:"remove_object",label:"Remove object"},{value:"other",label:"Other"}] as const).map(option => <Pressable key={option.value} onPress={() => setCorrectionType(option.value)} style={[s.slot, correctionType === option.value && s.slotSelected]}><Text style={s.slotText}>{option.label}</Text></Pressable>)}</View>
          <TextInput value={correctionInstructions} onChangeText={setCorrectionInstructions} placeholder="Describe the exact changes you would like (10–1200 characters)" multiline style={[s.input,s.multiline]} />
          <Button label="Submit correction request" onPress={() => void submitCorrection()} disabled={correctionInstructions.trim().length < 10} />
          <Pressable onPress={() => setCorrectionPhotoId("")}><Text style={s.link}>Cancel</Text></Pressable>
        </View>}
        <Text style={s.section}>CORRECTION REQUESTS</Text>
        {corrections.length ? corrections.map(item => <View key={item.id} style={s.rowCard}><View style={s.grow}><Text style={s.cardTitle}>{item.request_type.replace(/_/g," ")} · {item.status.replace(/_/g," ")}</Text><Text style={s.small}>{item.instructions}</Text><Text style={s.small}>{dateLabel(item.created_at)}</Text></View></View>) : <Text style={s.copy}>Requests you send for this gallery will appear here.</Text>}
        <View style={s.card}>
          <Text style={s.cardTitle}>Print delivery</Text>
          <View style={s.row}>
            <Pressable onPress={() => setPrintDeliveryMethod("collection")} style={[s.slot, printDeliveryMethod === "collection" && s.slotSelected]}><Text style={s.slotText}>Studio collection</Text></Pressable>
            {printDeliveryEnabled ? <Pressable onPress={() => setPrintDeliveryMethod("delivery")} style={[s.slot, printDeliveryMethod === "delivery" && s.slotSelected]}><Text style={s.slotText}>Home delivery</Text></Pressable> : null}
          </View>
          {printDeliveryEnabled ? <Text style={s.small}>Home delivery fee: {printDeliveryFeeKobo > 0 ? money(printDeliveryFeeKobo) : "Free"}</Text> : <Text style={s.small}>Home delivery is currently unavailable. Collect your finished prints from the studio.</Text>}
          {printDeliveryMethod === "delivery" ? <TextInput value={printDeliveryAddress} onChangeText={setPrintDeliveryAddress} placeholder="Full delivery address, including city and area" multiline style={[s.input,s.multiline]} /> : <Text style={s.small}>Collect your finished prints from the studio.</Text>}
        </View>
        <Button label="Continue to secure print checkout" onPress={requestPrint} disabled={!printSelection.length} />
      </>}
    </>}

    {props.mode === "chat" && <>
      <Header title="Studio support" subtitle="Ask about packages, bookings, corrections, galleries and archive retrieval." /><Notice />
      <View style={s.card}><Text style={s.cardTitle}>Guided help</Text><Text style={s.copy}>An automated assistant may process your message to draft a general reply. It cannot view your private booking or payment records. Do not send passwords, verification codes or card details. A staff member can take over at any time.</Text>
        {["What is included in my package?","How do I request a correction?","When will my gallery be ready?","Can you retrieve older photographs?"].map(question => <Pressable key={question} style={s.quick} onPress={() => setDraft(question)}><Text style={s.link}>{question}  ›</Text></Pressable>)}
        <Pressable onPress={() => void requestHuman()}><Text style={s.link}>Request a human representative →</Text></Pressable>
        {handoff && <Text style={s.small}>A human handoff has been requested.</Text>}
      </View>
      <View style={s.messages}>{messages.map(item => {
        const ownMessage = item.sender_kind === "customer" || item.sender_id === user.id;
        const assistantMessage = item.sender_kind === "assistant";
        return <View key={item.id} style={[s.bubble,ownMessage ? s.own : assistantMessage ? s.assistantBubble : s.staff]}>
          {!ownMessage && <Text style={s.messageRole}>{assistantMessage ? "DIGNIFIED SUPPORT ASSISTANT" : "STUDIO TEAM"}</Text>}
          <Text style={ownMessage ? s.ownText : s.messageText}>{item.body}</Text>
          <Text style={s.messageTime}>{dateLabel(item.created_at)}</Text>
        </View>;
      })}</View>
      <TextInput value={draft} onChangeText={setDraft} placeholder="Write a message to the studio…" multiline style={[s.input,s.multiline]} />
      <Button label="Send message" onPress={() => void sendMessage()} disabled={!draft.trim()} />
    </>}

    {props.mode === "profile" && <>
      <Header title="Your Dignified account" subtitle="Rewards, archive retrieval, storage and keepsakes in one place." /><Notice />
      <View style={s.hero}><Text style={s.heroLabel}>DIGNIFIED COINS</Text><Text style={s.coins}>{coinBalance.toLocaleString("en-NG")}</Text><Text style={s.heroCopy}>Earned from eligible completed sessions. Coins have no cash value and cannot be withdrawn or transferred.</Text></View>
      <Text style={s.section}>RECENT COIN ACTIVITY</Text>
      {coinHistory.length ? coinHistory.map(row => <View key={row.id} style={s.rowCard}><View><Text style={s.cardTitle}>{row.note || row.entry_type}</Text><Text style={s.small}>{dateLabel(row.created_at)}</Text></View><Text style={s.price}>{row.amount > 0 ? "+" : ""}{row.amount}</Text></View>) : <Text style={s.copy}>Your coin activity appears after an eligible session.</Text>}
      <Text style={s.section}>MEMBERSHIP TIER</Text>
      {(() => {
        const currentTier = membershipTiers.filter(tier => completedSessionCount >= tier.min_completed_sessions).slice(-1)[0];
        const nextTier = membershipTiers.find(tier => tier.min_completed_sessions > completedSessionCount);
        const progress = nextTier && currentTier
          ? Math.max(0, Math.min(100, ((completedSessionCount - currentTier.min_completed_sessions) /
            Math.max(1, nextTier.min_completed_sessions - currentTier.min_completed_sessions)) * 100))
          : nextTier ? Math.max(0, Math.min(100, completedSessionCount / Math.max(1, nextTier.min_completed_sessions) * 100)) : 100;
        return <View style={s.card}>
          <View style={s.row}><Text style={s.cardTitle}>{currentTier?.name || "Studio member"}</Text><Text style={s.price}>{currentTier?.coin_bonus_percent || 0}% coin bonus</Text></View>
          <Text style={s.copy}>{completedSessionCount} completed studio {completedSessionCount === 1 ? "session" : "sessions"}</Text>
          {(currentTier?.benefits || []).map((benefit, index) => <Text key={index} style={s.small}>• {benefit}</Text>)}
          {nextTier ? <>
            <Text style={s.small}>{nextTier.min_completed_sessions - completedSessionCount} more completed {nextTier.min_completed_sessions - completedSessionCount === 1 ? "session" : "sessions"} to reach {nextTier.name}</Text>
            <View style={s.tierTrack}><View style={[s.tierProgress,{width: `${progress}%` as `${number}%`}]} /></View>
          </> : <Text style={s.small}>You have reached the highest active studio membership tier.</Text>}
        </View>;
      })()}

      <Text style={s.section}>REFER A FRIEND</Text>
      <View style={s.card}>
        <Text style={s.cardTitle}>Share the studio experience</Text>
        <Text style={s.copy}>Create a personal code and invite a friend who has not booked with the studio before. Referral Coins are credited to both accounts after your friend completes their first studio session.</Text>
        {referralCode
          ? <View style={s.referralCode}><Text style={s.referralCodeLabel}>YOUR REFERRAL CODE</Text><Text style={s.referralCodeValue}>{referralCode}</Text><Button label="Share referral code" onPress={() => void Share.share({ message: "Book your photography session with Dignified Media. Use my referral code: " + referralCode })} />
          </View>
          : <Button label="Create my referral code" onPress={() => void createReferralCode()} />}
        <Text style={s.cardTitle}>Have a referral code?</Text>
        <TextInput value={referralClaimInput} onChangeText={setReferralClaimInput} autoCapitalize="characters" placeholder="Enter a friend's referral code" style={s.input} maxLength={24} />
        <Button label="Apply referral code" onPress={() => void claimReferral()} disabled={referralClaimInput.trim().length < 4} />
        {referralRows.length ? referralRows.map(item => <View key={item.id} style={s.rowCard}>
          <View style={s.grow}>
            <Text style={s.cardTitle}>{item.referrer_user_id === user.id ? "Friend invited" : "Referred by a friend"} · {item.status}</Text>
            <Text style={s.small}>{item.status === "rewarded" ? "Referral rewards have been credited." : item.status === "pending" ? "Waiting for the first completed studio session." : "Referral not eligible."}</Text>
          </View>
        </View>) : <Text style={s.small}>Your referral activity will appear here.</Text>}
      </View>

      <Text style={s.section}>STUDIO VOUCHERS</Text>
      <View style={s.card}>
        <Text style={s.cardTitle}>Redeem a booking voucher</Text>
        <Text style={s.copy}>Reserve one voucher for your next booking. Eligible discounts are calculated by the studio system and applied automatically to the booking total and deposit.</Text>
        {pendingVoucher ? <>
          <View style={s.row}><Text style={s.cardTitle}>{pendingVoucher.voucher_code}</Text><Text style={s.price}>{pendingVoucher.discount_type === "percent" ? pendingVoucher.discount_value + "% off" : money(pendingVoucher.discount_value) + " off"}</Text></View>
          <Text style={s.small}>Reserved until {dateLabel(pendingVoucher.reserved_until)} · applied when your next booking request is submitted.</Text>
          <Button label="Remove reserved voucher" onPress={() => void releaseVoucher()} />
        </> : <>
          <TextInput value={voucherInput} onChangeText={setVoucherInput} autoCapitalize="characters" placeholder="Enter voucher code" style={s.input} maxLength={24} />
          <Button label="Reserve voucher for my next booking" onPress={() => void reserveVoucher()} disabled={voucherInput.trim().length < 4} />
        </>}
      </View>

      <Text style={s.section}>ARCHIVE RETRIEVAL</Text><Text style={s.copy}>Request a search for older photographs. The team checks availability and quotes a price before payment.</Text>
      <TextInput value={archiveDescription} onChangeText={setArchiveDescription} placeholder="Describe the event, approximate date and photos" multiline style={[s.input,s.multiline]} />
      <Button label="Request archive search" onPress={() => void requestArchive()} disabled={archiveDescription.trim().length < 10} />
      {archiveRequests.map(row => <View key={row.id} style={s.rowCard}><View style={s.grow}><Text style={s.cardTitle}>{row.status.replace(/_/g," ")}</Text><Text style={s.small}>{row.description}</Text></View>{row.status === "quoted" && row.quoted_amount_kobo ? <Pressable onPress={() => void purchaseService("archive_retrieval",row.id)}><Text style={s.link}>Pay {money(Number(row.quoted_amount_kobo))}</Text></Pressable> : null}</View>)}
      <Text style={s.section}>STORAGE PLANS</Text>
      {plans.length ? plans.map(plan => <View key={plan.id} style={s.card}><Text style={s.cardTitle}>{plan.name}</Text><Text style={s.copy}>{plan.description || "Secure storage for eligible studio photographs."}</Text><Text style={s.price}>{money(Number(plan.price_kobo))} / {plan.billing_interval_days} days</Text><Text style={s.small}>{(Number(plan.storage_limit_bytes)/(1024**3)).toFixed(1)} GB · {plan.retention_days} days retention</Text><Button label="Subscribe securely" onPress={() => void purchaseService("storage_subscription",plan.id)} /></View>) : <Text style={s.copy}>Storage plans appear here when the studio publishes approved prices and terms.</Text>}
      {subscriptions.map(row => <View key={row.id} style={s.rowCard}><Text style={s.cardTitle}>{row.plan?.name || "Storage plan"} · {row.status}</Text><Text style={s.small}>Until {dateLabel(row.ends_at)}</Text></View>)}
      <Text style={s.section}>PRINT ORDER TRACKING</Text>
      {printOrders.length ? printOrders.map(order => <View key={order.id} style={s.rowCard}>
        <View style={s.grow}><Text style={s.cardTitle}>{money(order.total_kobo)} · {order.status.replace(/_/g," ")}</Text>
          <Text style={s.small}>Payment: {order.payment_status.replace(/_/g," ")} · Placed {dateLabel(order.created_at)}</Text>
          {order.delivery_method ? <Text style={s.small}>{order.delivery_method === "delivery" ? "Home delivery" : "Studio collection"}{order.delivery_method === "delivery" ? " · " + money(Number(order.delivery_fee_kobo || 0)) : ""}</Text> : null}
          {order.delivery_address ? <Text style={s.small}>Delivery address: {order.delivery_address}</Text> : null}
          {order.payment_status !== "paid" && order.status !== "cancelled" ? <Pressable onPress={() => void startPrintCheckout(order.id)}><Text style={s.link}>Pay securely with Paystack →</Text></Pressable> : null}
          {order.shipping_carrier ? <Text style={s.small}>Courier: {order.shipping_carrier}</Text> : null}
          {order.tracking_reference ? <Text style={s.small}>Tracking reference: {order.tracking_reference}</Text> : null}
          {order.tracking_url ? <Pressable onPress={() => void Linking.openURL(order.tracking_url as string)}><Text style={s.link}>Open courier tracking →</Text></Pressable> : null}
          {order.estimated_delivery_at ? <Text style={s.small}>Estimated delivery: {dateLabel(order.estimated_delivery_at)}</Text> : null}
          {order.fulfillment_note ? <Text style={s.small}>{order.fulfillment_note}</Text> : null}
          {order.fulfilled_at ? <Text style={s.small}>Delivered {dateLabel(order.fulfilled_at)}</Text> : null}
        </View>
      </View>) : <Text style={s.copy}>Your print orders and delivery updates will appear here.</Text>}
      <Text style={s.section}>COVER TEMPLATES</Text><Text style={s.copy}>Studio-designed layouts for wedding, birthday and newborn announcements.</Text>
      <View style={s.grid}>{templates.map(template => <View key={template.id} style={[s.template,{backgroundColor:template.background_color}]}>
        <Text style={{color:template.accent_color,fontSize:9,letterSpacing:1}}>DIGNIFIED MEDIA</Text>
        <Text style={{color:template.accent_color,fontSize:17,fontWeight:"700",marginTop:22}}>{template.title}</Text>
        <Text style={{color:template.accent_color,fontSize:10,marginTop:6}}>{template.subtitle}</Text>
        <Text style={{color:template.accent_color,fontSize:9,marginTop:18}}>{String(template.category).toUpperCase()}</Text>
        {template.asset_path ? <Pressable onPress={() => void downloadCoverTemplate(template)}><Text style={s.photoAction}>↓ Download artwork</Text></Pressable> : <Text style={{color:template.accent_color,fontSize:9,marginTop:10}}>Artwork file coming soon</Text>}
      </View>)}</View>
      {!!props.onSettings && <Button label="Account settings & privacy" onPress={props.onSettings} />}
      {purchase && <View style={s.card}><Text style={s.cardTitle}>Payment verification</Text><Text style={s.copy}>After completing Paystack checkout, return here to verify the transaction.</Text><>{purchase.authorization_url ? <Button label="Open Paystack checkout" onPress={() => void Linking.openURL(purchase.authorization_url as string)} /> : null}<Button label="Verify payment" onPress={() => void verifyPurchase()} /></></View>}
    </>}
    {busy && <View style={s.loading}><ActivityIndicator color={C.gold} /></View>}
    <View style={s.footer}><Text style={s.small}>DIGNIFIED MEDIA · PRIVATE CLIENT EXPERIENCE</Text></View>
  </ScrollView>;
}

const s = StyleSheet.create({
 page:{flex:1,backgroundColor:C.canvas},body:{padding:20,paddingBottom:48},header:{marginBottom:18},headerIdentity:{flexDirection:"row",alignItems:"center",gap:12},bookingConfirmation:{flexDirection:"row",alignItems:"center",gap:12,backgroundColor:C.navy,padding:14,borderRadius:14,marginBottom:14},bookingConfirmationTitle:{color:C.gold,fontSize:10,fontWeight:"900",letterSpacing:1},bookingConfirmationCopy:{color:C.white,fontSize:11,lineHeight:17,marginTop:5},back:{color:C.gold,fontSize:11,fontWeight:"900",letterSpacing:1.5,marginBottom:14},
 eyebrow:{color:C.gold,fontSize:10,fontWeight:"900",letterSpacing:1.8},heading:{color:C.navy,fontSize:30,lineHeight:36,fontWeight:"700",marginTop:8},
 sub:{color:C.muted,fontSize:13,lineHeight:20,marginTop:7},section:{color:C.gold,fontSize:10,fontWeight:"900",letterSpacing:1.5,marginTop:23,marginBottom:10},
 card:{backgroundColor:C.white,borderRadius:15,borderWidth:1,borderColor:C.border,padding:16,marginBottom:11},addOnSummary:{marginTop:8,padding:10,backgroundColor:C.ash,borderRadius:9},selected:{borderColor:C.gold,borderWidth:2},
 cardTitle:{color:C.navy,fontSize:14,fontWeight:"800"},copy:{color:C.muted,fontSize:12,lineHeight:18,marginTop:7},small:{color:C.muted,fontSize:10,lineHeight:15,marginTop:7},
 price:{color:C.navy,fontSize:13,fontWeight:"900"},row:{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:10},
 input:{borderWidth:1,borderColor:C.border,backgroundColor:C.white,borderRadius:10,color:C.navy,paddingHorizontal:13,paddingVertical:12,marginTop:9,fontSize:13},
 multiline:{minHeight:84,textAlignVertical:"top"},button:{backgroundColor:C.gold,borderRadius:10,padding:14,alignItems:"center",marginTop:13},buttonText:{color:C.navy,fontWeight:"900",fontSize:12},
 disabled:{opacity:0.5},notice:{color:C.navy,backgroundColor:"#F1EADB",padding:12,borderRadius:10,fontSize:12,lineHeight:18,marginVertical:8},
 timeline:{borderLeftWidth:1,borderLeftColor:C.border,marginLeft:5,marginTop:13,paddingLeft:14},timelineRow:{flexDirection:"row",alignItems:"center",minHeight:24},
 dot:{width:8,height:8,borderRadius:4,backgroundColor:C.border,marginLeft:-19,marginRight:10},dotActive:{backgroundColor:C.gold},
 link:{color:C.navy,fontSize:11,fontWeight:"900",marginTop:10},checkRow:{flexDirection:"row",alignItems:"center",gap:10,paddingVertical:5},check:{color:C.gold,fontSize:17,fontWeight:"900"},
 grid:{flexDirection:"row",flexWrap:"wrap",gap:10,marginTop:12},photoCard:{width:"47%",backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:11,padding:7},
 photo:{width:"100%",height:150,borderRadius:7,backgroundColor:C.ash},photoBlank:{alignItems:"center",justifyContent:"center"},
 photoAction:{color:C.navy,fontSize:10,fontWeight:"800",paddingTop:8},quick:{borderTopWidth:1,borderTopColor:C.border,paddingVertical:7},
 messages:{gap:8,marginVertical:16},bubble:{padding:12,maxWidth:"85%",borderRadius:13},assistantBubble:{alignSelf:"flex-start",backgroundColor:"#F1EADB",borderWidth:1,borderColor:"#E7D5AD"},messageRole:{color:C.gold,fontSize:8,fontWeight:"900",letterSpacing:1,marginBottom:5},own:{alignSelf:"flex-end",backgroundColor:C.navy},staff:{alignSelf:"flex-start",backgroundColor:C.white,borderWidth:1,borderColor:C.border},
 messageText:{color:C.navy,fontSize:12,lineHeight:18},ownText:{color:C.white,fontSize:12,lineHeight:18},messageTime:{color:C.muted,fontSize:9,marginTop:5},
 hero:{backgroundColor:C.navy,padding:22,borderRadius:17,marginTop:5},heroLabel:{color:C.gold,fontSize:10,fontWeight:"900",letterSpacing:1.5},coins:{color:C.white,fontSize:39,fontWeight:"800",marginTop:7},
 heroCopy:{color:"#D9DFE8",fontSize:11,lineHeight:17,marginTop:5},rowCard:{backgroundColor:C.white,borderWidth:1,borderColor:C.border,borderRadius:12,padding:13,marginBottom:8,flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:10},
 grow:{flex:1},slotGrid:{flexDirection:"row",flexWrap:"wrap",gap:8,marginTop:10},slot:{backgroundColor:C.white,borderColor:C.border,borderWidth:1,borderRadius:9,padding:10,minWidth:82,alignItems:"center"},slotSelected:{borderColor:C.gold,borderWidth:2},slotText:{color:C.navy,fontSize:12,fontWeight:"900"},slotCapacity:{color:C.muted,fontSize:9,marginTop:3},receipt:{backgroundColor:"#EEF4EF",padding:11,borderRadius:9,marginTop:10},receiptTitle:{color:"#245B38",fontSize:10,fontWeight:"900",letterSpacing:1},changeNotice:{backgroundColor:"#F1EADB",padding:9,borderRadius:8,marginTop:9},changeActions:{marginTop:8,gap:5},template:{width:"47%",minHeight:155,padding:13,borderRadius:13,justifyContent:"center"},footer:{alignItems:"center",marginTop:26},
 tierTrack:{height:7,borderRadius:4,backgroundColor:C.ash,overflow:"hidden",marginTop:9},tierProgress:{height:7,borderRadius:4,backgroundColor:C.gold},
 referralCode:{backgroundColor:C.navy,borderRadius:11,padding:13,marginVertical:10},referralCodeLabel:{color:C.gold,fontSize:9,fontWeight:"900",letterSpacing:1.4},referralCodeValue:{color:C.white,fontSize:25,fontWeight:"900",letterSpacing:3,marginTop:6},
 center:{flex:1,alignItems:"center",justifyContent:"center",backgroundColor:C.canvas,padding:24},loading:{paddingVertical:14,alignItems:"center"}
});
