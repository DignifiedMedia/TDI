"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient, type SupabaseClient, type User } from "@supabase/supabase-js";
import { QRCodeSVG } from "qrcode.react";

type Booking = { id: string; starts_at: string; ends_at: string; status: string; total_kobo: number; deposit_due_kobo: number; discount_kobo?: number; add_on_total_kobo?: number; add_on_duration_minutes?: number; notes: string | null; client_id: string; assigned_photographer_id?: string | null; category?: { name: string } | null; add_ons?: { add_on_name: string; price_kobo: number }[] };
type StudioAddOn = { id: string; name: string; description: string | null; price_kobo: number; deposit_kobo: number; extra_duration_minutes: number; is_active: boolean };
type BookingChange = { id: string; booking_id: string; request_type: "cancellation" | "reschedule"; proposed_starts_at: string | null; customer_note: string | null; status: string; client_id: string };
type Archive = { id: string; description: string; status: string; quoted_amount_kobo: number | null; created_at: string };
type CorrectionRequest = { id: string; photo_id: string; client_id: string; request_type: string; instructions: string; status: string; created_at: string };
type PrintOrder = { id: string; status: string; total_kobo: number; payment_status: string; delivery_method: string; delivery_fee_kobo?: number; delivery_address?: string | null; created_at: string; customer_note: string | null; tracking_reference?: string | null; fulfillment_note?: string | null; fulfilled_at?: string | null; shipping_carrier?: string | null; tracking_url?: string | null; estimated_delivery_at?: string | null; dispatched_at?: string | null };
type Photographer = { user_id: string; role: string };
type Product = { id: string; name: string; price_kobo: number; is_active: boolean; max_photos: number; fulfillment_days: number };
type CoverTemplate = { id: string; template_key: string; category: string; title: string; subtitle: string; background_color: string; accent_color: string; is_active: boolean; asset_path: string | null; asset_file_name: string | null; asset_mime_type: string | null; asset_size_bytes: number | null };
type AvailabilityRule = { weekday: number; opens_at: string; closes_at: string; slot_interval_minutes: number; capacity: number; is_active: boolean };
type EventGallery = { id: string; booking_id: string; title: string; upload_closes_at: string; uploads_enabled: boolean; max_uploads: number; created_at: string };
type GuestUpload = { id: string; event_id: string; event_title: string; guest_name: string; content_type: string; file_size_bytes: number; status: string; staff_note: string | null; created_at: string; preview_url: string | null };
type Voucher = { id: string; code: string; discount_type: "fixed" | "percent"; discount_value: number; max_redemptions: number; starts_at: string; expires_at: string | null; is_active: boolean };
type MembershipTier = { id: string; code: string; name: string; min_completed_sessions: number; coin_bonus_percent: number; benefits: string[]; sort_order: number };
type ReferralAdminRow = { id: string; referrer_user_id: string; referred_user_id: string; status: string; referrer_reward_coins: number; referred_reward_coins: number; created_at: string; qualified_at: string | null };
type VoucherRedemption = { id: string; voucher_code: string; user_id: string; status: string; discount_kobo: number; created_at: string; reserved_until: string };
type SupportConversation = { id: string; client_id: string; human_handoff: boolean; created_at: string; last_message_at: string };
type SupportMessage = { id: string; sender_id: string | null; sender_kind: "customer" | "staff" | "assistant" | "system"; body: string | null; created_at: string };
const money = (kobo: number) => "₦" + (Number(kobo || 0) / 100).toLocaleString("en-NG", { maximumFractionDigits: 0 });
const bookingStatuses = ["requested", "confirmed", "shot", "editing", "ready", "cancelled"];
const printStatuses = ["submitted", "quoted", "in_production", "ready_for_collection", "dispatched", "delivered", "cancelled"];

export function OperationsWorkspace({ view = "all" }: { view?: "all" | "chats" | "orders" }) {
  const supabase = useMemo<SupabaseClient | null>(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    return url && key ? createClient(url, key) : null;
  }, []);
  const [user, setUser] = useState<User | null>(null);
  const [authorised, setAuthorised] = useState(false);
  const [staffRole, setStaffRole] = useState("");
  const [checked, setChecked] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [photographers, setPhotographers] = useState<Photographer[]>([]);
  const [supportConversations, setSupportConversations] = useState<SupportConversation[]>([]);
  const [activeSupportConversationId, setActiveSupportConversationId] = useState("");
  const [supportMessages, setSupportMessages] = useState<SupportMessage[]>([]);
  const [supportReplyDraft, setSupportReplyDraft] = useState("");
  const [studioAddOns, setStudioAddOns] = useState<StudioAddOn[]>([]);
  const [addOnName, setAddOnName] = useState("");
  const [addOnDescription, setAddOnDescription] = useState("");
  const [addOnPrice, setAddOnPrice] = useState("");
  const [addOnDeposit, setAddOnDeposit] = useState("0");
  const [addOnDuration, setAddOnDuration] = useState("0");
  const [calendarStart, setCalendarStart] = useState(() => { const d = new Date(); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10); });
  const [calendarEnd, setCalendarEnd] = useState(() => { const d = new Date(); d.setDate(d.getDate()+6); return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10); });
  const [calendarPhotographer, setCalendarPhotographer] = useState("all");
  const [bookingChanges, setBookingChanges] = useState<BookingChange[]>([]);
  const [correctionRequests, setCorrectionRequests] = useState<CorrectionRequest[]>([]);
  const [availabilityRules, setAvailabilityRules] = useState<AvailabilityRule[]>([]);
  const [weekday, setWeekday] = useState("1");
  const [opensAt, setOpensAt] = useState("");
  const [closesAt, setClosesAt] = useState("");
  const [slotInterval, setSlotInterval] = useState("30");
  const [capacity, setCapacity] = useState("1");
  const [archives, setArchives] = useState<Archive[]>([]);
  const [orders, setOrders] = useState<PrintOrder[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [coverTemplates, setCoverTemplates] = useState<CoverTemplate[]>([]);
  const [shippingEnabled, setShippingEnabled] = useState(false);
  const [shippingFee, setShippingFee] = useState("0");
  const [productName, setProductName] = useState("");
  const [productPrice, setProductPrice] = useState("");
  const [productMax, setProductMax] = useState("10");
  const [productDays, setProductDays] = useState("14");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [eventGalleries, setEventGalleries] = useState<EventGallery[]>([]);
  const [guestUploads, setGuestUploads] = useState<GuestUpload[]>([]);
  const [eventBookingId, setEventBookingId] = useState("");
  const [eventTitle, setEventTitle] = useState("");
  const [eventCloseAt, setEventCloseAt] = useState("");
  const [eventMaxUploads, setEventMaxUploads] = useState("200");
  const [eventShareUrl, setEventShareUrl] = useState("");
  const [vouchers, setVouchers] = useState<Voucher[]>([]);
  const [membershipTiers, setMembershipTiers] = useState<MembershipTier[]>([]);
  const [referralRows, setReferralRows] = useState<ReferralAdminRow[]>([]);
  const [voucherRedemptions, setVoucherRedemptions] = useState<VoucherRedemption[]>([]);
  const [voucherCode, setVoucherCode] = useState("");
  const [voucherType, setVoucherType] = useState<"fixed" | "percent">("fixed");
  const [voucherValue, setVoucherValue] = useState("");
  const [voucherLimit, setVoucherLimit] = useState("100");
  const [voucherExpiry, setVoucherExpiry] = useState("");
  const [referrerRewardCoins, setReferrerRewardCoins] = useState("150");
  const [referredRewardCoins, setReferredRewardCoins] = useState("150");

  const load = useCallback(async () => {
    if (!supabase || !user) return;
    setChecked(false);
    const { data: memberships, error: membershipError } = await supabase.from("staff_memberships")
      .select("id,role").eq("user_id", user.id).eq("brand", "studio")
      .in("role", view === "chats" ? ["owner", "manager", "support_agent"] : ["owner", "manager", "photographer", "editor", "support_agent"]).limit(10);
    const membership = (memberships || []).find(item => item.role === "owner")
      || (memberships || []).find(item => item.role === "manager")
      || (memberships || [])[0];
    if (membershipError || !membership) {
      setAuthorised(false); setChecked(true);
      setNotice("This account is not authorised for Dignified Media operations.");
      return;
    }
    setAuthorised(true);
    setStaffRole(membership.role);
    if (view === "chats") {
      const supportResult = await supabase.from("conversations")
        .select("id,client_id,human_handoff,created_at,last_message_at").eq("brand","studio")
        .order("human_handoff",{ascending:false}).order("last_message_at",{ascending:false}).limit(100);
      if (supportResult.error) setNotice(supportResult.error.message);
      else {
        const rows = (supportResult.data || []) as SupportConversation[];
        setSupportConversations(rows);
        setActiveSupportConversationId(current => rows.some(item=>item.id===current)
          ? current : (rows.find(item=>item.human_handoff)?.id || rows[0]?.id || ""));
      }
      setChecked(true);
      return;
    }
    const nowIso = new Date().toISOString();
    const [bUpcoming, bRecent, a, o, p, changes, hours, extras] = await Promise.all([
      supabase.from("bookings").select("id,starts_at,ends_at,status,total_kobo,deposit_due_kobo,discount_kobo,add_on_total_kobo,add_on_duration_minutes,notes,client_id,assigned_photographer_id,category:session_categories(name),add_ons:studio_booking_add_ons(add_on_name,price_kobo)").eq("brand", "studio").gte("starts_at", nowIso).order("starts_at", { ascending: true }).limit(300),
      supabase.from("bookings").select("id,starts_at,ends_at,status,total_kobo,deposit_due_kobo,discount_kobo,add_on_total_kobo,add_on_duration_minutes,notes,client_id,assigned_photographer_id,category:session_categories(name),add_ons:studio_booking_add_ons(add_on_name,price_kobo)").eq("brand", "studio").lt("starts_at", nowIso).order("starts_at", { ascending: false }).limit(50),
      supabase.from("archive_retrieval_requests").select("id,description,status,quoted_amount_kobo,created_at").order("created_at", { ascending: false }).limit(100),
      supabase.from("studio_print_orders").select("id,status,total_kobo,payment_status,delivery_method,delivery_fee_kobo,delivery_address,created_at,customer_note,tracking_reference,fulfillment_note,fulfilled_at,shipping_carrier,tracking_url,estimated_delivery_at,dispatched_at").order("created_at", { ascending: false }).limit(100),
      supabase.from("studio_print_products").select("id,name,price_kobo,is_active,max_photos,fulfillment_days").order("name"),
      supabase.from("booking_change_requests").select("id,booking_id,request_type,proposed_starts_at,customer_note,status,client_id").eq("status","pending").order("created_at",{ascending:true}).limit(100),
      supabase.from("studio_availability_rules").select("weekday,opens_at,closes_at,slot_interval_minutes,capacity,is_active").order("weekday"),
      supabase.from("studio_add_ons").select("id,name,description,price_kobo,deposit_kobo,extra_duration_minutes,is_active").order("name")
    ]);
    if (bUpcoming.error || bRecent.error) setNotice(bUpcoming.error?.message || bRecent.error?.message || "Bookings could not be loaded.");
    else setBookings([...((bRecent.data || []) as unknown as Booking[]), ...((bUpcoming.data || []) as unknown as Booking[])].sort((left,right)=>new Date(left.starts_at).getTime()-new Date(right.starts_at).getTime()));
    if (a.error) setNotice(a.error.message); else setArchives((a.data || []) as Archive[]);
    if (o.error) setNotice(o.error.message); else setOrders((o.data || []) as PrintOrder[]);
    if (p.error) setNotice(p.error.message); else setProducts((p.data || []) as Product[]);
    const coverResult = await supabase.from("cover_templates")
      .select("id,template_key,category,title,subtitle,background_color,accent_color,is_active,asset_path,asset_file_name,asset_mime_type,asset_size_bytes")
      .order("category");
    if (coverResult.error) setNotice(coverResult.error.message);
    else setCoverTemplates((coverResult.data || []) as CoverTemplate[]);
    const shippingResult = await supabase.from("studio_print_shipping_settings")
      .select("delivery_enabled,delivery_fee_kobo").eq("id",true).maybeSingle();
    if (shippingResult.error) setNotice(shippingResult.error.message);
    else if (shippingResult.data) {
      setShippingEnabled(Boolean(shippingResult.data.delivery_enabled));
      setShippingFee((Number(shippingResult.data.delivery_fee_kobo || 0) / 100).toString());
    }
    const photographerResult = await supabase.from("staff_memberships").select("user_id,role").eq("brand","studio").in("role",["photographer","owner","manager"]).order("role");
    if (photographerResult.error) setNotice(photographerResult.error.message); else setPhotographers(Array.from(new Map(((photographerResult.data || []) as Photographer[]).map(person=>[person.user_id,person])).values()));
    if (changes.error) setNotice(changes.error.message); else setBookingChanges((changes.data || []) as BookingChange[]);
    if (hours.error) setNotice(hours.error.message); else setAvailabilityRules((hours.data || []) as AvailabilityRule[]);
    if (extras.error) setNotice(extras.error.message); else setStudioAddOns((extras.data || []) as StudioAddOn[]);
    if (view !== "orders") {
      const supportResult = await supabase.from("conversations")
        .select("id,client_id,human_handoff,created_at,last_message_at").eq("brand","studio")
        .order("human_handoff",{ascending:false}).order("last_message_at",{ascending:false}).limit(100);
      if (supportResult.error) setNotice(supportResult.error.message);
      else {
        const rows = (supportResult.data || []) as SupportConversation[];
        setSupportConversations(rows);
        setActiveSupportConversationId(current => rows.some(item=>item.id===current)
          ? current : (rows.find(item=>item.human_handoff)?.id || rows[0]?.id || ""));
      }
    }
    const correctionResult = await supabase.from("gallery_correction_requests").select("id,photo_id,client_id,request_type,instructions,status,created_at").in("status",["submitted","in_review","needs_clarification"]).order("created_at",{ascending:true}).limit(100);
    if (correctionResult.error) setNotice(correctionResult.error.message); else setCorrectionRequests((correctionResult.data || []) as CorrectionRequest[]);
    const eventResult = await supabase.from("studio_event_galleries")
      .select("id,booking_id,title,upload_closes_at,uploads_enabled,max_uploads,created_at")
      .order("created_at", { ascending: false }).limit(50);
    if (eventResult.error) setNotice(eventResult.error.message);
    else setEventGalleries((eventResult.data || []) as EventGallery[]);
    const uploadResult = await supabase.functions.invoke("event-gallery", { body: { action: "staff_list" } });
    if (uploadResult.error || uploadResult.data?.error) setNotice(uploadResult.data?.error || uploadResult.error?.message || "Guest upload queue could not be loaded.");
    else setGuestUploads((uploadResult.data?.uploads || []) as GuestUpload[]);
    if (["owner","manager"].includes(membership.role)) {
      const [voucherResult, tierResult, referralResult, redemptionResult, settingsResult] = await Promise.all([
        supabase.from("studio_vouchers").select("id,code,discount_type,discount_value,max_redemptions,starts_at,expires_at,is_active").order("created_at", { ascending: false }).limit(100),
        supabase.from("studio_membership_tiers").select("id,code,name,min_completed_sessions,coin_bonus_percent,benefits,sort_order").order("sort_order"),
        supabase.from("studio_referrals").select("id,referrer_user_id,referred_user_id,status,referrer_reward_coins,referred_reward_coins,created_at,qualified_at").order("created_at", { ascending: false }).limit(100),
        supabase.from("studio_voucher_redemptions").select("id,voucher_code,user_id,status,discount_kobo,created_at,reserved_until").order("created_at", { ascending: false }).limit(100),
        supabase.from("studio_loyalty_settings").select("referral_referrer_coins,referral_referred_coins").eq("id", true).maybeSingle()
      ]);
      if (voucherResult.error) setNotice(voucherResult.error.message); else setVouchers((voucherResult.data || []) as Voucher[]);
      if (tierResult.error) setNotice(tierResult.error.message); else setMembershipTiers((tierResult.data || []) as MembershipTier[]);
      if (referralResult.error) setNotice(referralResult.error.message); else setReferralRows((referralResult.data || []) as ReferralAdminRow[]);
      if (redemptionResult.error) setNotice(redemptionResult.error.message); else setVoucherRedemptions((redemptionResult.data || []) as VoucherRedemption[]);
      if (!settingsResult.error && settingsResult.data) {
        setReferrerRewardCoins(String(settingsResult.data.referral_referrer_coins));
        setReferredRewardCoins(String(settingsResult.data.referral_referred_coins));
      }
    }
    setChecked(true);
  }, [supabase, user, view]);

  useEffect(() => {
    if (!supabase) { setChecked(true); return; }
    void supabase.auth.getSession().then(({ data }) => setUser(data.session?.user || null));
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user || null));
    return () => data.subscription.unsubscribe();
  }, [supabase]);
  useEffect(() => { if (user) void load(); else setChecked(true); }, [user, load]);

  useEffect(() => {
    if (!supabase || !user || !activeSupportConversationId) {
      setSupportMessages([]);
      return;
    }
    let active = true;
    void supabase.from("messages")
      .select("id,sender_id,sender_kind,body,created_at")
      .eq("conversation_id",activeSupportConversationId)
      .order("created_at",{ascending:true}).limit(100)
      .then(({data,error}) => {
        if (!active) return;
        if (error) setNotice(error.message);
        else setSupportMessages((data || []) as SupportMessage[]);
      });
    return () => { active = false; };
  }, [supabase,user?.id,activeSupportConversationId]);

  const signIn = async () => {
    if (!supabase) return;
    setBusy(true);
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    setBusy(false);
    if (error) setNotice(error.message); else setUser(data.user);
  };
  const assignPhotographer = async (bookingId: string, photographerId: string) => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    setBusy(true);
    const { error } = await supabase.rpc("assign_studio_photographer", { p_booking_id: bookingId, p_photographer_id: photographerId || null });
    setBusy(false);
    if (error) setNotice(error.message); else { setNotice("Photographer assignment updated."); await load(); }
  };

  const updateBooking = async (id: string, status: string) => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    setBusy(true);
    const { error } = await supabase.from("bookings").update({ status }).eq("id", id).eq("brand", "studio");
    setBusy(false);
    if (error) setNotice(error.message); else { setNotice("Booking status updated."); await load(); }
  };
  const saveAvailabilityRule = async () => {
    if (!supabase || !user) return;
    const day = Number(weekday), interval = Number(slotInterval), seats = Number(capacity);
    if (!Number.isInteger(day) || day < 0 || day > 6 || !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(opensAt) ||
      !/^([01]\\d|2[0-3]):[0-5]\\d$/.test(closesAt) || closesAt <= opensAt ||
      !Number.isInteger(interval) || interval < 15 || interval > 240 ||
      !Number.isInteger(seats) || seats < 1 || seats > 10) {
      setNotice("Check the day, opening/closing times, slot interval and capacity.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("studio_availability_rules").upsert({
      weekday: day, opens_at: opensAt, closes_at: closesAt,
      slot_interval_minutes: interval, capacity: seats, is_active: true,
      updated_by: user.id, updated_at: new Date().toISOString()
    }, { onConflict: "weekday" });
    setBusy(false);
    if (error) setNotice(error.message);
    else { setNotice("Studio opening hours saved."); await load(); }
  };

  const createStudioAddOn = async () => {
    if (!supabase || !user || !["owner","manager"].includes(staffRole)) return;
    const price = Math.round(Number(addOnPrice) * 100);
    const deposit = Math.round(Number(addOnDeposit) * 100);
    const duration = Number(addOnDuration);
    if (addOnName.trim().length < 2 || !Number.isSafeInteger(price) || price < 0 ||
      !Number.isSafeInteger(deposit) || deposit < 0 || deposit > price ||
      !Number.isInteger(duration) || duration < 0 || duration > 240) {
      setNotice("Check the add-on name, price, deposit and additional time. Deposit cannot exceed the add-on price.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("studio_add_ons").insert({
      name: addOnName.trim(), description: addOnDescription.trim() || null,
      price_kobo: price, deposit_kobo: deposit, extra_duration_minutes: duration,
      is_active: false, created_by: user.id
    });
    setBusy(false);
    if (error) setNotice(error.message);
    else {
      setAddOnName(""); setAddOnDescription(""); setAddOnPrice(""); setAddOnDeposit("0"); setAddOnDuration("0");
      setNotice("Booking extra saved as inactive. Review the price and terms before activating it.");
      await load();
    }
  };

  const toggleStudioAddOn = async (item: StudioAddOn) => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    setBusy(true);
    const { error } = await supabase.from("studio_add_ons").update({
      is_active: !item.is_active, updated_at: new Date().toISOString()
    }).eq("id", item.id);
    setBusy(false);
    if (error) setNotice(error.message); else { setNotice("Booking extra status updated."); await load(); }
  };

  const editStudioAddOn = async (item: StudioAddOn) => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    const priceText = window.prompt("New price in NGN", String(item.price_kobo / 100));
    if (priceText === null) return;
    const depositText = window.prompt("Deposit contribution in NGN", String(item.deposit_kobo / 100));
    if (depositText === null) return;
    const durationText = window.prompt("Additional appointment minutes (0–240)", String(item.extra_duration_minutes));
    if (durationText === null) return;
    const price = Math.round(Number(priceText) * 100), deposit = Math.round(Number(depositText) * 100), duration = Number(durationText);
    if (!Number.isSafeInteger(price) || price < 0 || !Number.isSafeInteger(deposit) || deposit < 0 || deposit > price ||
      !Number.isInteger(duration) || duration < 0 || duration > 240) {
      setNotice("The add-on price, deposit or duration is invalid.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("studio_add_ons").update({
      price_kobo: price, deposit_kobo: deposit, extra_duration_minutes: duration, updated_at: new Date().toISOString()
    }).eq("id", item.id);
    setBusy(false);
    if (error) setNotice(error.message); else { setNotice("Booking extra pricing updated. Existing bookings keep their original price snapshot."); await load(); }
  };

  const sendSupportReply = async () => {
    if (!supabase || !user || !activeSupportConversationId || !supportReplyDraft.trim()) return;
    const body = supportReplyDraft.trim();
    if (body.length > 1800) { setNotice("Keep support replies under 1,800 characters."); return; }
    setBusy(true);
    const { error } = await supabase.from("messages").insert({
      conversation_id: activeSupportConversationId,
      sender_id: user.id,
      sender_kind: "staff",
      body
    });
    setBusy(false);
    if (error) setNotice(error.message);
    else {
      setSupportReplyDraft("");
      const { data, error: refreshError } = await supabase.from("messages")
        .select("id,sender_id,sender_kind,body,created_at")
        .eq("conversation_id",activeSupportConversationId)
        .order("created_at",{ascending:true}).limit(100);
      if (refreshError) setNotice(refreshError.message);
      else setSupportMessages((data || []) as SupportMessage[]);
      setNotice("Your reply was sent to the customer.");
      await load();
    }
  };

  const resolveSupportHandoff = async (conversationId: string) => {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("conversations").update({ human_handoff: false })
      .eq("id",conversationId).eq("brand","studio");
    setBusy(false);
    if (error) setNotice(error.message);
    else { setNotice("Customer support handoff marked as resolved."); await load(); }
  };

  const reviewBookingChange = async (id: string, decision: "approved" | "rejected") => {
    if (!supabase) return;
    const note = window.prompt(decision === "approved" ? "Optional note for the client" : "Reason for declining this request");
    if (decision === "rejected" && note === null) return;
    setBusy(true);
    const { error } = await supabase.rpc("review_studio_booking_change", {
      p_request_id: id, p_decision: decision, p_staff_note: note?.trim() || null
    });
    setBusy(false);
    if (error) setNotice(error.message);
    else { setNotice("Booking change request " + decision + "."); await load(); }
  };

  const updateCorrectionStatus = async (id: string, status: string) => {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("gallery_correction_requests").update({ status, updated_at: new Date().toISOString() }).eq("id", id);
    setBusy(false);
    if (error) setNotice(error.message); else { setNotice("Correction request updated."); await load(); }
  };

  const quoteArchive = async (id: string) => {
    if (!supabase) return;
    const answer = window.prompt("Quote amount in NGN");
    if (!answer) return;
    const amount = Math.round(Number(answer) * 100);
    if (!Number.isSafeInteger(amount) || amount <= 0) { setNotice("Enter a valid positive NGN amount."); return; }
    setBusy(true);
    const { error } = await supabase.from("archive_retrieval_requests").update({ status: "quoted", quoted_amount_kobo: amount }).eq("id", id).eq("status", "pending_review");
    setBusy(false);
    if (error) setNotice(error.message); else { setNotice("Archive quote saved."); await load(); }
  };
  const savePrintShippingSettings = async () => {
    if (!supabase || !user || !["owner","manager"].includes(staffRole)) return;
    const fee = Math.round(Number(shippingFee) * 100);
    if (!Number.isSafeInteger(fee) || fee < 0 || fee > 100000000) {
      setNotice("Enter a valid delivery charge in NGN (zero is allowed).");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("studio_print_shipping_settings").update({
      delivery_enabled:shippingEnabled,
      delivery_fee_kobo:fee,
      updated_by:user.id,
      updated_at:new Date().toISOString()
    }).eq("id",true);
    setBusy(false);
    if (error) setNotice(error.message);
    else { setNotice(shippingEnabled ? "Home delivery is enabled with the saved flat delivery fee." : "Home delivery is disabled. Customers can select studio collection."); await load(); }
  };

  const createProduct = async () => {
    if (!supabase || !productName.trim()) return;
    const price = Math.round(Number(productPrice) * 100);
    const max = Number(productMax);
    const days = Number(productDays);
    if (!Number.isSafeInteger(price) || price <= 0 || !Number.isInteger(max) || max < 1 || max > 100 || !Number.isInteger(days) || days < 1 || days > 180) {
      setNotice("Check the product price, photo limit and fulfilment days."); return;
    }
    setBusy(true);
    const { error } = await supabase.from("studio_print_products").insert({
      name: productName.trim(), price_kobo: price, max_photos: max, fulfillment_days: days, is_active: false
    });
    setBusy(false);
    if (error) setNotice(error.message);
    else { setProductName(""); setProductPrice(""); setNotice("Product saved as inactive. Review its price and terms before activating."); await load(); }
  };
  const toggleProduct = async (product: Product) => {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.from("studio_print_products").update({ is_active: !product.is_active, updated_at: new Date().toISOString() }).eq("id", product.id);
    setBusy(false);
    if (error) setNotice(error.message); else await load();
  };
  const updatePrintFulfilment = async (order: PrintOrder) => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    const carrier = window.prompt("Courier or collection provider", order.shipping_carrier || "");
    if (carrier === null) return;
    const tracking = window.prompt("Tracking reference", order.tracking_reference || "");
    if (tracking === null) return;
    const trackingUrlInput = window.prompt("Courier tracking URL (https://…)", order.tracking_url || "");
    if (trackingUrlInput === null) return;
    const trackingUrl = trackingUrlInput.trim();
    if (trackingUrl) {
      try {
        const parsed = new URL(trackingUrl);
        if (!["http:","https:"].includes(parsed.protocol)) throw new Error("invalid protocol");
      } catch {
        setNotice("Enter a valid HTTP or HTTPS courier tracking URL.");
        return;
      }
    }
    const etaInput = window.prompt("Estimated delivery date (YYYY-MM-DD, optional)", order.estimated_delivery_at?.slice(0,10) || "");
    if (etaInput === null) return;
    const eta = etaInput.trim();
    if (eta && (!/^\d{4}-\d{2}-\d{2}$/.test(eta) || Number.isNaN(new Date(eta + "T12:00:00").getTime()))) {
      setNotice("Enter the estimated delivery date in YYYY-MM-DD format.");
      return;
    }
    const note = window.prompt("Fulfilment note for the customer", order.fulfillment_note || "");
    if (note === null) return;
    setBusy(true);
    const { error } = await supabase.from("studio_print_orders").update({
      shipping_carrier: carrier.trim() || null,
      tracking_reference: tracking.trim() || null,
      tracking_url: trackingUrl || null,
      estimated_delivery_at: eta ? new Date(eta + "T12:00:00").toISOString() : null,
      fulfillment_note: note.trim() || null,
      updated_by: user?.id,
      updated_at: new Date().toISOString()
    }).eq("id", order.id);
    setBusy(false);
    if (error) setNotice(error.message); else { setNotice("Courier and fulfilment details saved."); await load(); }
  };

  const uploadCoverAsset = async (template: CoverTemplate, file?: File) => {
    if (!supabase || !file || !["owner","manager","editor"].includes(staffRole)) return;
    const allowedTypes = ["image/jpeg","image/png","image/webp","application/pdf"];
    if (!allowedTypes.includes(file.type) || file.size < 1 || file.size > 25 * 1024 * 1024) {
      setNotice("Choose a JPG, PNG, WebP or PDF cover file no larger than 25 MB.");
      return;
    }
    const extension = (file.name.split(".").pop() || "").toLowerCase().replace(/[^a-z0-9]/g,"");
    if (!extension || !["jpg","jpeg","png","webp","pdf"].includes(extension)) {
      setNotice("The cover file name must use a supported extension.");
      return;
    }
    const assetPath = template.id + "/" + window.crypto.randomUUID() + "." + extension;
    const safeName = file.name.replace(/[^a-zA-Z0-9._ -]/g,"").slice(0,120) || ("cover." + extension);
    setBusy(true); setNotice("");
    const upload = await supabase.storage.from("studio-cover-assets").upload(assetPath,file,{
      cacheControl:"3600",contentType:file.type,upsert:false
    });
    if (upload.error) {
      setBusy(false);
      setNotice(upload.error.message);
      return;
    }
    const { error } = await supabase.from("cover_templates").update({
      asset_path:assetPath,asset_file_name:safeName,asset_mime_type:file.type,
      asset_size_bytes:file.size,asset_updated_at:new Date().toISOString()
    }).eq("id",template.id);
    if (error) {
      await supabase.storage.from("studio-cover-assets").remove([assetPath]);
      setBusy(false);
      setNotice(error.message);
      return;
    }
    if (template.asset_path) await supabase.storage.from("studio-cover-assets").remove([template.asset_path]);
    setBusy(false);
    setNotice("Cover artwork uploaded to private storage and linked to the template.");
    await load();
  };

  const downloadCoverAsset = async (template: CoverTemplate) => {
    if (!supabase || !template.asset_path) return;
    setBusy(true);
    const { data, error } = await supabase.storage.from("studio-cover-assets")
      .createSignedUrl(template.asset_path,300,{download:template.asset_file_name || true});
    setBusy(false);
    if (error || !data?.signedUrl) { setNotice(error?.message || "Cover artwork could not be opened."); return; }
    window.location.assign(data.signedUrl);
  };

  const toggleCoverTemplate = async (template: CoverTemplate) => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    setBusy(true);
    const { error } = await supabase.rpc("set_studio_cover_template_active", {
      p_template_id:template.id,p_is_active:!template.is_active
    });
    setBusy(false);
    if (error) setNotice(error.message); else { setNotice("Cover template visibility updated."); await load(); }
  };

  const updatePrintStatus = async (id: string, status: string) => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    setBusy(true);
    const { error } = await supabase.from("studio_print_orders").update({ status, fulfilled_at: status === "delivered" ? new Date().toISOString() : null, updated_by: user?.id, updated_at: new Date().toISOString() }).eq("id", id);
    setBusy(false);
    if (error) setNotice(error.message); else await load();
  };

  const createEventGallery = async () => {
    if (!supabase || !user || !["owner","manager"].includes(staffRole)) return;
    const title = eventTitle.trim();
    const maxUploads = Number(eventMaxUploads);
    const closesAt = new Date(eventCloseAt);
    const eligibleBooking = bookings.find(item => item.id === eventBookingId && ["confirmed","shot","editing","ready"].includes(item.status));
    if (!eligibleBooking || title.length < 2 || title.length > 120 || !Number.isFinite(closesAt.getTime()) ||
      closesAt.getTime() <= Date.now() || !Number.isInteger(maxUploads) || maxUploads < 1 || maxUploads > 1000) {
      setNotice("Choose an eligible booking, enter an event title, a future upload closing time and a limit from 1 to 1,000.");
      return;
    }
    if (eventGalleries.some(item => item.booking_id === eventBookingId)) {
      setNotice("An event upload page already exists for this booking.");
      return;
    }
    setBusy(true); setNotice("");
    try {
      const random = new Uint8Array(32);
      crypto.getRandomValues(random);
      const token = Array.from(random).map(value => value.toString(16).padStart(2,"0")).join("");
      const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
      const tokenHash = Array.from(new Uint8Array(digest)).map(value => value.toString(16).padStart(2,"0")).join("");
      const { error } = await supabase.from("studio_event_galleries").insert({
        booking_id: eventBookingId,
        title,
        token_hash: tokenHash,
        upload_closes_at: closesAt.toISOString(),
        max_uploads: maxUploads,
        uploads_enabled: true,
        created_by: user.id,
      });
      if (error) throw error;
      setEventShareUrl(window.location.origin + "/event/" + token);
      setEventTitle("");
      setEventCloseAt("");
      setNotice("Event guest-upload page created. Save or print its QR code now; the private token is not stored in readable form and cannot be recovered after this screen is closed.");
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Event page could not be created.");
    } finally {
      setBusy(false);
    }
  };

  const reviewEventUpload = async (uploadId: string, decision: "approve" | "reject") => {
    if (!supabase || !["owner","manager","editor"].includes(staffRole)) return;
    const note = window.prompt(decision === "approve" ? "Optional note for the editing team" : "Reason for rejecting this guest photo");
    if (note === null) return;
    setBusy(true);
    const { error, data } = await supabase.functions.invoke("event-gallery", {
      body: { action: "review", upload_id: uploadId, decision, staff_note: note.trim() },
    });
    setBusy(false);
    if (error || data?.error) setNotice(data?.error || error?.message || "Guest upload could not be reviewed.");
    else { setNotice(decision === "approve" ? "Guest photo approved for editing. It has not been published." : "Guest photo rejected."); await load(); }
  };

  const createVoucher = async () => {
    if (!supabase || !user || !["owner","manager"].includes(staffRole)) return;
    const code = voucherCode.trim().toUpperCase();
    const value = Number(voucherValue);
    const limit = Number(voucherLimit);
    const validValue = voucherType === "percent"
      ? Number.isInteger(value) && value >= 1 && value <= 100
      : Number.isFinite(value) && value > 0 && Number.isSafeInteger(Math.round(value * 100));
    const expires = voucherExpiry ? new Date(voucherExpiry) : null;
    if (!/^[A-Z0-9_-]{4,24}$/.test(code) || !validValue || !Number.isInteger(limit) || limit < 1 || limit > 100000 ||
      (expires && (!Number.isFinite(expires.getTime()) || expires.getTime() <= Date.now()))) {
      setNotice("Check the voucher code, discount, redemption limit and expiry.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("studio_vouchers").insert({
      code,
      discount_type: voucherType,
      discount_value: voucherType === "fixed" ? Math.round(value * 100) : value,
      max_redemptions: limit,
      expires_at: expires?.toISOString() || null,
      created_by: user.id,
      is_active: true,
    });
    setBusy(false);
    if (error) setNotice(error.message);
    else {
      setVoucherCode(""); setVoucherValue(""); setVoucherExpiry("");
      setNotice("Voucher created and activated.");
      await load();
    }
  };

  const toggleVoucher = async (voucher: Voucher) => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    setBusy(true);
    const { error } = await supabase.from("studio_vouchers")
      .update({ is_active: !voucher.is_active }).eq("id", voucher.id);
    setBusy(false);
    if (error) setNotice(error.message); else await load();
  };

  const saveMembershipTier = async (tier: MembershipTier) => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    if (!Number.isInteger(tier.min_completed_sessions) || tier.min_completed_sessions < 0 ||
      !Number.isInteger(tier.coin_bonus_percent) || tier.coin_bonus_percent < 0 || tier.coin_bonus_percent > 100) {
      setNotice("Tier thresholds must be non-negative and coin bonuses must be between 0% and 100%.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("studio_membership_tiers").update({
      min_completed_sessions: tier.min_completed_sessions,
      coin_bonus_percent: tier.coin_bonus_percent,
      updated_at: new Date().toISOString(),
    }).eq("id", tier.id);
    setBusy(false);
    if (error) setNotice(error.message); else { setNotice(tier.name + " tier saved."); await load(); }
  };

  const saveReferralRewards = async () => {
    if (!supabase || !["owner","manager"].includes(staffRole)) return;
    const referrer = Number(referrerRewardCoins), referred = Number(referredRewardCoins);
    if (!Number.isInteger(referrer) || referrer < 0 || referrer > 10000 ||
      !Number.isInteger(referred) || referred < 0 || referred > 10000) {
      setNotice("Referral rewards must be whole coin amounts from 0 to 10,000.");
      return;
    }
    setBusy(true);
    const { error } = await supabase.from("studio_loyalty_settings").update({
      referral_referrer_coins: referrer,
      referral_referred_coins: referred,
      updated_at: new Date().toISOString(),
    }).eq("id", true);
    setBusy(false);
    if (error) setNotice(error.message); else setNotice("Referral reward amounts saved. New referral claims will use these values.");
  };

  const calendarStartAt = calendarStart ? new Date(`${calendarStart}T00:00:00+01:00`).getTime() : Number.NEGATIVE_INFINITY;
  const calendarEndAt = calendarEnd ? new Date(`${calendarEnd}T23:59:59.999+01:00`).getTime() : Number.POSITIVE_INFINITY;
  const calendarBookings = bookings.filter(item => {
    const start = new Date(item.starts_at).getTime();
    const photographerMatch = calendarPhotographer === "all" ||
      (calendarPhotographer === "unassigned" ? !item.assigned_photographer_id : item.assigned_photographer_id === calendarPhotographer);
    return start >= calendarStartAt && start <= calendarEndAt && photographerMatch;
  }).sort((a,b)=>new Date(a.starts_at).getTime()-new Date(b.starts_at).getTime());

  if (!supabase) return <main style={shell}><h1>Studio operations</h1><p>Configure the admin Supabase URL and public key.</p></main>;
  if (!user) return <main style={shell}><section style={card}><h1>Studio operations</h1><p>Sign in with an authorised Dignified Media staff account.</p><input style={field} value={email} onChange={event => setEmail(event.target.value)} placeholder="Staff email" /><input style={field} value={password} onChange={event => setPassword(event.target.value)} placeholder="Password" type="password" /><button style={button} onClick={() => void signIn()} disabled={busy}>Sign in</button>{!!notice && <p>{notice}</p>}</section></main>;
  if (!checked) return <main style={shell}><section style={card}>Checking staff access and loading studio operations…</section></main>;
  if (!authorised) return <main style={shell}><section style={card}><h1>Access restricted</h1><p>{notice || "Your account does not have Dignified Media staff permissions."}</p></section></main>;

  return <main style={shell}>
    <aside style={side}>
      <a href="/" style={{ color: "#D7B66D", letterSpacing: 3, fontWeight: 900, textDecoration: "none" }}>DIGNIFIED MEDIA</a>
      <p style={{ color: "#B8C0CE", fontSize: 11, letterSpacing: 1.5 }}>STAFF WORKSPACE</p>
      <a href="/" style={view === "all" ? navActive : nav}>Owner dashboard</a>
      <a href="/notifications" style={nav}>Notifications</a>
      {["owner","manager","support_agent"].includes(staffRole) ? <a href="/chats" style={view === "chats" ? navActive : nav}>Customer chats</a> : null}
      {["owner","manager","photographer","editor","support_agent"].includes(staffRole) ? <a href="/orders" style={view === "orders" ? navActive : nav}>Orders & bookings</a> : null}
      {["owner","manager","moderator"].includes(staffRole) ? <a href="/feed" style={nav}>Feed & publishing</a> : null}
      {["owner","manager","finance"].includes(staffRole) ? <a href="/finance" style={nav}>Finance</a> : null}
      {["owner","manager"].includes(staffRole) ? <a href="/team" style={nav}>Team & access</a> : null}
      {["owner","manager"].includes(staffRole) ? <a href="/settings" style={nav}>Settings</a> : null}
    </aside>
    <section style={main}>
      <p style={{ color: "#92743C", letterSpacing: 2, fontSize: 11 }}>DIGNIFIED MEDIA · {view === "chats" ? "CUSTOMER SUPPORT" : view === "orders" ? "ORDERS & BOOKINGS" : "OPERATIONS"}</p>
      <h1 style={{ fontFamily: "Georgia,serif", fontWeight: 400, color: "#101D35" }}>{view === "chats" ? "Customer conversations" : view === "orders" ? "Studio orders & workflow" : "Client studio workflow"}</h1>
      {!!notice && <p style={noticeStyle}>{notice}</p>}
      {view !== "orders" && <section style={card} id="customer-support">
        <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",gap:12,flexWrap:"wrap"}}>
          <h2 style={{margin:0}}>Customer support inbox</h2>
          <button style={button} onClick={()=>void load()} disabled={busy}>Refresh inbox</button>
        </div>
        <p style={muted}>Reply to customer conversations, handle human handoffs and close a handoff when the issue is resolved. AI-generated messages are labelled in the conversation.</p>
        <div style={{display:"grid",gridTemplateColumns:"minmax(220px,0.8fr) minmax(300px,1.4fr)",gap:16}}>
          <div style={{maxHeight:520,overflowY:"auto"}}>
            {supportConversations.length ? supportConversations.map(item=><button key={item.id}
              onClick={()=>setActiveSupportConversationId(item.id)}
              style={{display:"block",width:"100%",textAlign:"left",padding:12,marginBottom:7,borderRadius:9,border:activeSupportConversationId===item.id?"2px solid #D7B66D":"1px solid #E2E5EA",background:activeSupportConversationId===item.id?"#FBF7EF":"#fff",color:"#101D35",cursor:"pointer"}}>
              <b>{item.human_handoff?"Needs human support":"Customer conversation"}</b>
              <p style={muted}>Customer {item.client_id.slice(0,8)} · {new Date(item.last_message_at).toLocaleString("en-NG")}</p>
              <small>{item.id.slice(0,12)}</small>
            </button>) : <p style={muted}>No customer conversations yet.</p>}
          </div>
          <div>
            {activeSupportConversationId ? <>
              <p style={muted}>Conversation {activeSupportConversationId.slice(0,12)}</p>
              {supportConversations.find(item=>item.id===activeSupportConversationId)?.human_handoff
                ? <p style={{...noticeStyle,marginTop:0}}>Human handoff requested</p>
                : null}
              <div style={{display:"flex",flexDirection:"column",gap:8,maxHeight:350,overflowY:"auto",padding:6,background:"#F5F6F8",borderRadius:10}}>
                {supportMessages.map(message=><div key={message.id} style={{alignSelf:message.sender_kind==="staff"?"flex-end":"flex-start",maxWidth:"92%",background:message.sender_kind==="assistant"?"#F1EADB":message.sender_kind==="staff"?"#101D35":"#fff",color:message.sender_kind==="staff"?"#fff":"#101D35",borderRadius:10,padding:10,border:"1px solid #E2E5EA"}}>
                  <small style={{fontWeight:800,letterSpacing:.5,color:message.sender_kind==="staff"?"#D7B66D":"#92743C"}}>{message.sender_kind==="assistant"?"AI ASSISTANT":message.sender_kind==="staff"?"STUDIO TEAM":"CUSTOMER"}</small>
                  <p style={{whiteSpace:"pre-wrap",margin:"5px 0 0",fontSize:13}}>{message.body}</p>
                  <small style={{opacity:.7}}>{new Date(message.created_at).toLocaleString("en-NG")}</small>
                </div>)}
              </div>
              <textarea style={{...field,width:"100%",minHeight:90,marginTop:10,boxSizing:"border-box"}} value={supportReplyDraft} onChange={event=>setSupportReplyDraft(event.target.value)} maxLength={1800} placeholder="Write a reply to the customer…" />
              <div style={{display:"flex",gap:8,flexWrap:"wrap",marginTop:8}}>
                <button style={button} onClick={()=>void sendSupportReply()} disabled={busy||!supportReplyDraft.trim()}>Send reply</button>
                {supportConversations.find(item=>item.id===activeSupportConversationId)?.human_handoff
                  ? <button style={{...button,background:"#E9EBEF"}} onClick={()=>void resolveSupportHandoff(activeSupportConversationId)} disabled={busy}>Mark handoff resolved</button>
                  : null}
              </div>
            </> : <p style={muted}>Select a customer conversation to read and reply.</p>}
          </div>
        </div>
      </section>}
      {view !== "chats" && <>
      <section style={card}><h2>Studio team calendar</h2>
        <p style={muted}>Agenda view for studio sessions. Filter by date range or photographer; time is shown in West Africa Time.</p>
        <div style={formRow}>
          <label style={{display:"grid",gap:5,fontSize:12}}>From<input style={field} type="date" value={calendarStart} onChange={event=>setCalendarStart(event.target.value)} /></label>
          <label style={{display:"grid",gap:5,fontSize:12}}>To<input style={field} type="date" min={calendarStart} value={calendarEnd} onChange={event=>setCalendarEnd(event.target.value)} /></label>
          <label style={{display:"grid",gap:5,fontSize:12}}>Photographer<select style={field} value={calendarPhotographer} onChange={event=>setCalendarPhotographer(event.target.value)}>
            <option value="all">All photographers</option><option value="unassigned">Unassigned</option>
            {photographers.map(person=><option key={person.user_id} value={person.user_id}>{person.user_id} · {person.role}</option>)}
          </select></label>
        </div>
        <p style={muted}>{calendarBookings.length} session(s) in this view · {bookings.filter(item=>["requested","confirmed"].includes(item.status)).length} awaiting or confirmed</p>
        {calendarBookings.length ? calendarBookings.map(item=><article key={item.id} style={row}>
          <div style={{flex:1,minWidth:0}}>
            <b>{new Date(item.starts_at).toLocaleDateString("en-NG",{timeZone:"Africa/Lagos",weekday:"short",day:"numeric",month:"short",year:"numeric"})} · {item.category?.name||"Photography session"}</b>
            <p style={muted}>{new Date(item.starts_at).toLocaleTimeString("en-GB",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit"})}–{new Date(item.ends_at).toLocaleTimeString("en-GB",{timeZone:"Africa/Lagos",hour:"2-digit",minute:"2-digit"})} WAT · {item.status.replace(/_/g," ")}</p>
            <small>Client {item.client_id} · {item.assigned_photographer_id||"Unassigned"}</small>
          </div>
          <span style={{fontWeight:800,fontSize:12}}>{money(item.total_kobo)}</span>
        </article>) : <p style={muted}>No sessions match these dates and photographer filters.</p>}
      </section>
      <section style={card}><h2>Booking requests & shoot journey</h2>{bookings.length ? bookings.map(item => <article key={item.id} style={row}>
        <div style={{ flex: 1 }}><b>{item.category?.name || "Photography session"}</b><p style={muted}>{new Date(item.starts_at).toLocaleString("en-NG")} · {item.status} · {money(item.total_kobo)}{Number(item.discount_kobo || 0) > 0 ? " · voucher saved " + money(Number(item.discount_kobo)) : ""}{Number(item.add_on_total_kobo||0)>0 ? " · extras "+money(Number(item.add_on_total_kobo)) : ""}</p><small>Client {item.client_id}</small>{item.notes ? <p style={muted}>{item.notes}</p> : null}
          {item.add_ons?.length ? <p style={muted}>Extras: {item.add_ons.map(extra=>extra.add_on_name+" ("+money(Number(extra.price_kobo))+")").join(" · ")}</p> : null}
          <p style={muted}>Photographer: {item.assigned_photographer_id || "Unassigned"}</p>
          <select style={field} value={item.assigned_photographer_id || ""} onChange={event => void assignPhotographer(item.id,event.target.value)} disabled={busy || !["owner","manager"].includes(staffRole)}>
            <option value="">Unassigned</option>{photographers.map(person => <option key={person.user_id} value={person.user_id}>{person.user_id} · {person.role}</option>)}
          </select>
        </div>
        <select style={field} value={item.status} onChange={event => void updateBooking(item.id,event.target.value)} disabled={busy || !["owner","manager"].includes(staffRole)}>{bookingStatuses.map(status => <option key={status} value={status}>{status}</option>)}</select>
      </article>) : <p>No studio booking requests found.</p>}</section>
      <section id="event-galleries" style={card}>
        <h2>QR event galleries & guest uploads</h2>
        <p style={muted}>Create a time-limited guest upload page for a confirmed shoot. The QR opens a public web page; photos are stored privately and must be reviewed before editing.</p>
        {["owner","manager"].includes(staffRole) ? <>
          <div style={formRow}>
            <select style={field} value={eventBookingId} onChange={event => setEventBookingId(event.target.value)}>
              <option value="">Choose a confirmed shoot</option>
              {bookings.filter(item => ["confirmed","shot","editing","ready"].includes(item.status) && !eventGalleries.some(eventGallery => eventGallery.booking_id === item.id))
                .map(item => <option key={item.id} value={item.id}>{new Date(item.starts_at).toLocaleDateString("en-NG")} · {item.category?.name || "Studio session"} · {item.id.slice(0,8)}</option>)}
            </select>
            <input style={field} value={eventTitle} onChange={event => setEventTitle(event.target.value)} maxLength={120} placeholder="Event title (e.g. Olowosile wedding)" />
            <input style={field} type="datetime-local" value={eventCloseAt} onChange={event => setEventCloseAt(event.target.value)} aria-label="Guest upload closing date and time" />
            <input style={field} type="number" min="1" max="1000" value={eventMaxUploads} onChange={event => setEventMaxUploads(event.target.value)} placeholder="Maximum guest images" />
          </div>
          <button style={button} onClick={() => void createEventGallery()} disabled={busy || !eventBookingId || !eventTitle.trim() || !eventCloseAt}>Create QR event page</button>
        </> : <p style={muted}>Only studio owners and managers can create event pages.</p>}
        {eventShareUrl && <div style={{ ...row, justifyContent: "flex-start", alignItems: "center", flexWrap: "wrap" }}>
          <QRCodeSVG value={eventShareUrl} size={210} level="H" includeMargin />
          <div style={{ flex: 1, minWidth: 220 }}>
            <b>New guest upload QR</b><p style={muted}>Print this code or share the secure link with event guests. Save the QR now; the raw access token cannot be retrieved later.</p>
            <button style={button} onClick={() => void navigator.clipboard.writeText(eventShareUrl)}>Copy guest link</button>
            <p style={muted}>{eventShareUrl}</p>
          </div>
        </div>}
        {eventGalleries.length ? eventGalleries.map(item => <article key={item.id} style={row}>
          <div style={{ flex: 1 }}>
            <b>{item.title}</b>
            <p style={muted}>{new Date(item.upload_closes_at).toLocaleString("en-NG")} · limit {item.max_uploads} · {item.uploads_enabled ? "Uploads enabled" : "Uploads disabled"}</p>
            <small>Booking {item.booking_id}</small>
          </div>
        </article>) : <p>No QR event pages created yet.</p>}
      </section>
      <section style={card}>
        <h2>Guest photo moderation</h2>
        <p style={muted}>Private submissions are visible only to studio staff. Approving a photo sends it to the editing workflow; it does not publish or add the image to a customer gallery automatically.</p>
        {guestUploads.length ? guestUploads.map(item => <article key={item.id} style={row}>
          {item.preview_url ? <img src={item.preview_url} alt="Private guest submission" style={{ width: 92, height: 92, objectFit: "cover", borderRadius: 10 }} /> : <div style={{ width: 92, height: 92, borderRadius: 10, background: "#E9EBEF" }} />}
          <div style={{ flex: 1 }}>
            <b>{item.guest_name} · {item.status.replace(/_/g," ")}</b>
            <p style={muted}>{item.event_title} · {(item.file_size_bytes / (1024 * 1024)).toFixed(1)} MB · {new Date(item.created_at).toLocaleString("en-NG")}</p>
            {item.staff_note ? <small>{item.staff_note}</small> : null}
          </div>
          {item.status === "pending_review" && ["owner","manager","editor"].includes(staffRole) ? <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button style={button} onClick={() => void reviewEventUpload(item.id,"approve")} disabled={busy}>Approve for editing</button>
            <button style={{ ...button, background: "#E9EBEF" }} onClick={() => void reviewEventUpload(item.id,"reject")} disabled={busy}>Reject</button>
          </div> : null}
        </article>) : <p>No guest photos are awaiting review.</p>}
      </section>
      <section style={card}>
        <h2>Referral rewards</h2>
        <p style={muted}>Rewards are issued automatically to both customers after a referred customer's first studio booking reaches Ready. Changes apply to new referral claims only.</p>
        {["owner","manager"].includes(staffRole) ? <>
          <div style={formRow}>
            <input style={field} type="number" min="0" max="10000" value={referrerRewardCoins} onChange={event => setReferrerRewardCoins(event.target.value)} placeholder="Referrer coins" />
            <input style={field} type="number" min="0" max="10000" value={referredRewardCoins} onChange={event => setReferredRewardCoins(event.target.value)} placeholder="New customer coins" />
          </div>
          <button style={button} onClick={() => void saveReferralRewards()} disabled={busy}>Save referral rewards</button>
        </> : <p style={muted}>Only studio owners and managers can change reward amounts.</p>}
        {referralRows.length ? referralRows.slice(0,10).map(item => <article key={item.id} style={row}>
          <div style={{ flex: 1 }}>
            <b>{item.status} · {item.referrer_reward_coins} / {item.referred_reward_coins} coins</b>
            <p style={muted}>Referrer {item.referrer_user_id} · Referred customer {item.referred_user_id}</p>
            <small>{item.qualified_at ? "Qualified " + new Date(item.qualified_at).toLocaleString("en-NG") : "Claimed " + new Date(item.created_at).toLocaleString("en-NG")}</small>
          </div>
        </article>) : <p>No referral claims yet.</p>}
      </section>

      <section style={card}>
        <h2>Studio vouchers</h2>
        <p style={muted}>Create limited-use fixed-amount or percentage discounts for the next studio booking. Discounts and booking deposit adjustments are calculated by the database.</p>
        {["owner","manager"].includes(staffRole) ? <>
          <div style={formRow}>
            <input style={field} value={voucherCode} onChange={event => setVoucherCode(event.target.value.toUpperCase())} maxLength={24} placeholder="Voucher code" />
            <select style={field} value={voucherType} onChange={event => setVoucherType(event.target.value as "fixed" | "percent")}>
              <option value="fixed">Fixed amount (NGN)</option><option value="percent">Percentage</option>
            </select>
            <input style={field} type="number" min="1" value={voucherValue} onChange={event => setVoucherValue(event.target.value)} placeholder={voucherType === "fixed" ? "Amount in NGN" : "Percent off (1–100)"} />
            <input style={field} type="number" min="1" max="100000" value={voucherLimit} onChange={event => setVoucherLimit(event.target.value)} placeholder="Maximum redemptions" />
            <input style={field} type="datetime-local" value={voucherExpiry} onChange={event => setVoucherExpiry(event.target.value)} aria-label="Voucher expiry (optional)" />
          </div>
          <button style={button} onClick={() => void createVoucher()} disabled={busy || !voucherCode.trim() || !voucherValue}>Create voucher</button>
        </> : <p style={muted}>Only studio owners and managers can create vouchers.</p>}
        {vouchers.length ? vouchers.map(voucher => <article key={voucher.id} style={row}>
          <div style={{ flex: 1 }}>
            <b>{voucher.code} · {voucher.discount_type === "percent" ? voucher.discount_value + "% off" : money(Number(voucher.discount_value)) + " off"}</b>
            <p style={muted}>Limit {voucher.max_redemptions} · {voucher.expires_at ? "Expires " + new Date(voucher.expires_at).toLocaleString("en-NG") : "No expiry"} · {voucher.is_active ? "Active" : "Paused"}</p>
          </div>
          {["owner","manager"].includes(staffRole) ? <button style={button} onClick={() => void toggleVoucher(voucher)} disabled={busy}>{voucher.is_active ? "Pause" : "Activate"}</button> : null}
        </article>) : <p>No vouchers created.</p>}
        {voucherRedemptions.length ? <>
          <h3>Recent redemptions</h3>
          {voucherRedemptions.slice(0,10).map(item => <article key={item.id} style={row}>
            <div><b>{item.voucher_code} · {item.status}</b><p style={muted}>Customer {item.user_id} · {item.status === "applied" ? "Saving " + money(Number(item.discount_kobo)) : "Reserved until " + new Date(item.reserved_until).toLocaleString("en-NG")}</p></div>
          </article>)}
        </> : null}
      </section>

      <section style={card}>
        <h2>Membership tiers</h2>
        <p style={muted}>Tier progression is based on completed studio sessions. Coin bonuses are applied automatically when a booking is marked Ready.</p>
        {membershipTiers.length ? membershipTiers.map(tier => <article key={tier.id} style={{ ...row, alignItems: "flex-start" }}>
          <div style={{ flex: 1 }}>
            <b>{tier.name}</b>
            <p style={muted}>{(tier.benefits || []).join(" · ")}</p>
            {["owner","manager"].includes(staffRole) ? <div style={formRow}>
              <input style={field} type="number" min="0" value={tier.min_completed_sessions} onChange={event => setMembershipTiers(items => items.map(item => item.id === tier.id ? { ...item, min_completed_sessions: Number(event.target.value) } : item))} aria-label={tier.name + " completed sessions required"} />
              <input style={field} type="number" min="0" max="100" value={tier.coin_bonus_percent} onChange={event => setMembershipTiers(items => items.map(item => item.id === tier.id ? { ...item, coin_bonus_percent: Number(event.target.value) } : item))} aria-label={tier.name + " coin bonus percentage"} />
              <button style={button} onClick={() => void saveMembershipTier(tier)} disabled={busy}>Save tier</button>
            </div> : <p style={muted}>Requires {tier.min_completed_sessions} completed sessions · {tier.coin_bonus_percent}% coin bonus</p>}
          </div>
        </article>) : <p>No membership tiers configured.</p>}
      </section>

      <section style={card}><h2>Booking add-ons catalogue</h2>
        <p style={muted}>Create optional extras for client bookings. New items are saved inactive. Each add-on has a price, its deposit contribution and any extra shoot time; existing bookings retain their original price snapshots.</p>
        {["owner","manager"].includes(staffRole) ? <>
          <div style={formRow}>
            <input style={field} value={addOnName} onChange={event=>setAddOnName(event.target.value)} maxLength={80} placeholder="Add-on name (e.g. Extra outfit)" />
            <input style={field} value={addOnDescription} onChange={event=>setAddOnDescription(event.target.value)} maxLength={500} placeholder="Short description (optional)" />
            <input style={field} type="number" min="0" step="100" value={addOnPrice} onChange={event=>setAddOnPrice(event.target.value)} placeholder="Price (NGN)" />
            <input style={field} type="number" min="0" step="100" value={addOnDeposit} onChange={event=>setAddOnDeposit(event.target.value)} placeholder="Deposit contribution (NGN)" />
            <input style={field} type="number" min="0" max="240" value={addOnDuration} onChange={event=>setAddOnDuration(event.target.value)} placeholder="Extra minutes" />
          </div>
          <button style={button} onClick={()=>void createStudioAddOn()} disabled={busy||!addOnName.trim()||!addOnPrice}>Save inactive add-on</button>
        </> : <p style={muted}>Only studio owners and managers can publish or price booking extras.</p>}
        {studioAddOns.length ? studioAddOns.map(item=><article key={item.id} style={row}>
          <div style={{flex:1}}>
            <b>{item.name} · {money(Number(item.price_kobo))}</b>
            <p style={muted}>{item.description||"No description"} · Deposit {money(Number(item.deposit_kobo))} · +{item.extra_duration_minutes} min · {item.is_active?"Active":"Inactive"}</p>
          </div>
          {["owner","manager"].includes(staffRole) ? <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
            <button style={{...button,background:"#E9EBEF"}} onClick={()=>void editStudioAddOn(item)} disabled={busy}>Edit price</button>
            <button style={button} onClick={()=>void toggleStudioAddOn(item)} disabled={busy}>{item.is_active?"Deactivate":"Activate"}</button>
          </div> : null}
        </article>) : <p style={muted}>No booking extras have been created yet.</p>}
      </section>
      <section style={card}><h2>Studio availability schedule</h2>
        <p style={muted}>Configure actual opening hours in West Africa Time. Customers can only request slots within these hours and available capacity.</p>
        {["owner","manager"].includes(staffRole) ? <>
          <div style={formRow}>
            <select style={field} value={weekday} onChange={event => setWeekday(event.target.value)}>
              {["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"].map((day,index) => <option key={day} value={index}>{day}</option>)}
            </select>
            <input style={field} type="time" value={opensAt} onChange={event => setOpensAt(event.target.value)} aria-label="Opening time" />
            <input style={field} type="time" value={closesAt} onChange={event => setClosesAt(event.target.value)} aria-label="Closing time" />
            <input style={field} type="number" min="15" max="240" value={slotInterval} onChange={event => setSlotInterval(event.target.value)} placeholder="Slot interval (minutes)" />
            <input style={field} type="number" min="1" max="10" value={capacity} onChange={event => setCapacity(event.target.value)} placeholder="Concurrent sessions" />
          </div>
          <button style={button} onClick={() => void saveAvailabilityRule()} disabled={busy}>Save weekly hours</button>
        </> : <p style={muted}>Only studio owners and managers can change opening hours.</p>}
        {availabilityRules.length ? availabilityRules.map(rule => <article key={rule.weekday} style={row}>
          <div><b>{["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][rule.weekday]}</b><p style={muted}>{rule.opens_at.slice(0,5)}–{rule.closes_at.slice(0,5)} WAT · every {rule.slot_interval_minutes} min · capacity {rule.capacity}</p></div>
          <button style={button} disabled={busy || !["owner","manager"].includes(staffRole)} onClick={() => { setWeekday(String(rule.weekday)); setOpensAt(rule.opens_at.slice(0,5)); setClosesAt(rule.closes_at.slice(0,5)); setSlotInterval(String(rule.slot_interval_minutes)); setCapacity(String(rule.capacity)); }}>Edit</button>
        </article>) : <p>No opening hours configured. Booking slots remain unavailable until a manager adds the studio schedule.</p>}
      </section>
      <section style={card}><h2>Cancellation & reschedule requests</h2>
        {bookingChanges.length ? bookingChanges.map(item => <article key={item.id} style={row}>
          <div style={{ flex: 1 }}>
            <b>{item.request_type === "cancellation" ? "Cancellation request" : "Reschedule request"}</b>
            <p style={muted}>Client {item.client_id} · {item.proposed_starts_at ? "Requested: " + new Date(item.proposed_starts_at).toLocaleString("en-NG") : "No replacement date requested"}</p>
            {item.customer_note ? <small>{item.customer_note}</small> : null}
          </div>
          {["owner","manager"].includes(staffRole)
            ? <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button style={button} onClick={() => void reviewBookingChange(item.id,"approved")} disabled={busy}>Approve</button>
                <button style={{ ...button, background: "#E9EBEF" }} onClick={() => void reviewBookingChange(item.id,"rejected")} disabled={busy}>Decline</button>
              </div>
            : <small style={muted}>Manager approval required</small>}
        </article>) : <p>No pending booking changes.</p>}
      </section>
      <section style={card}><h2>Photo correction queue</h2>
        <p style={muted}>Review client edit requests against the delivered gallery. Keep client instructions attached to the request.</p>
        {correctionRequests.length ? correctionRequests.map(item => <article key={item.id} style={row}>
          <div style={{ flex: 1 }}><b>{item.request_type.replace(/_/g," ")} · {item.status.replace(/_/g," ")}</b><p style={muted}>{item.instructions}</p><small>Client {item.client_id} · Photo {item.photo_id}</small><p style={muted}>{new Date(item.created_at).toLocaleString("en-NG")}</p></div>
          <select style={field} value={item.status} onChange={event => void updateCorrectionStatus(item.id,event.target.value)} disabled={busy}>
            {["submitted","in_review","needs_clarification","approved","in_progress","completed","declined"].map(status => <option key={status} value={status}>{status.replace(/_/g," ")}</option>)}
          </select>
        </article>) : <p>No pending photo corrections.</p>}
      </section>
      <section style={card}><h2>Archive retrieval queue</h2>{archives.length ? archives.map(item => <article key={item.id} style={row}>
        <div style={{ flex: 1 }}><b>{item.status}</b><p style={muted}>{item.description}</p>{item.quoted_amount_kobo ? <small>Quote: {money(item.quoted_amount_kobo)}</small> : null}</div>
        {item.status === "pending_review" ? <button style={button} onClick={() => void quoteArchive(item.id)} disabled={busy}>Add quote</button> : null}
      </article>) : <p>No archive requests.</p>}</section>
      <section style={card}><h2>Print orders</h2>
        <p style={muted}>Only Paystack-verified orders can be moved into production, ready for collection, dispatched or delivered. Courier details are entered by authorised staff.</p>
        {orders.length ? orders.map(item => <article key={item.id} style={{ ...row, alignItems:"flex-start" }}>
          <div style={{ flex: 1 }}>
            <b>{money(item.total_kobo)} · {item.status.replace(/_/g," ")}</b>
            <p style={muted}>Payment: {item.payment_status} · {item.delivery_method} · {item.delivery_method === "delivery" ? "Delivery " + money(Number(item.delivery_fee_kobo || 0)) + " · " : ""}{new Date(item.created_at).toLocaleDateString("en-NG")}</p>
            {item.delivery_address ? <p style={muted}>Delivery address: {item.delivery_address}</p> : null}
            <small>{item.customer_note || ""}</small>
            {item.shipping_carrier ? <p style={muted}>Courier: {item.shipping_carrier}</p> : null}
            <p style={muted}>Tracking: {item.tracking_reference || "Not supplied"} · {item.fulfilled_at ? "Delivered " + new Date(item.fulfilled_at).toLocaleDateString("en-NG") : "Not delivered"}</p>
            {item.tracking_url ? <p><a href={item.tracking_url} target="_blank" rel="noreferrer">Open courier tracking</a></p> : null}
            {item.estimated_delivery_at ? <p style={muted}>Estimated delivery: {new Date(item.estimated_delivery_at).toLocaleDateString("en-NG")}</p> : null}
            {item.fulfillment_note ? <p style={muted}>{item.fulfillment_note}</p> : null}
            <button style={button} onClick={() => void updatePrintFulfilment(item)} disabled={busy || !["owner","manager"].includes(staffRole)}>Update courier & fulfilment</button>
          </div>
          <select style={field} value={item.status} onChange={event => void updatePrintStatus(item.id,event.target.value)} disabled={busy || !["owner","manager"].includes(staffRole)}>
            {printStatuses.map(status => <option key={status} value={status} disabled={["in_production","ready_for_collection","dispatched","delivered"].includes(status) && item.payment_status !== "paid"}>{status.replace(/_/g," ")}</option>)}
          </select>
        </article>) : <p>No print orders yet.</p>}
      </section>
      <section style={card}><h2>Print product catalogue</h2><p style={muted}>New products are saved inactive. Activate only after the studio confirms the real price and fulfilment terms.</p>
        <div style={formRow}><input style={field} value={productName} onChange={event => setProductName(event.target.value)} placeholder="Product name" /><input style={field} value={productPrice} onChange={event => setProductPrice(event.target.value)} placeholder="Price (NGN)" type="number" /><input style={field} value={productMax} onChange={event => setProductMax(event.target.value)} placeholder="Max photos" type="number" /><input style={field} value={productDays} onChange={event => setProductDays(event.target.value)} placeholder="Fulfilment days" type="number" /></div>
        <button style={button} onClick={() => void createProduct()} disabled={busy}>Save inactive product</button>
        {products.map(product => <article key={product.id} style={row}><div style={{ flex: 1 }}><b>{product.name} · {money(product.price_kobo)}</b><p style={muted}>{product.max_photos} photos · {product.fulfillment_days} days · {product.is_active ? "Active" : "Inactive"}</p></div><button style={button} onClick={() => void toggleProduct(product)} disabled={busy}>{product.is_active ? "Deactivate" : "Activate"}</button></article>)}
      </section>
      <section style={card}><h2>Print home delivery</h2>
        <p style={muted}>Set one flat delivery charge for print orders. The database adds this fee to Paystack checkout; customers cannot override it. Enable delivery only when the studio can fulfil it.</p>
        {["owner","manager"].includes(staffRole) ? <>
          <div style={formRow}>
            <input style={field} type="number" min="0" step="100" value={shippingFee} onChange={event=>setShippingFee(event.target.value)} placeholder="Delivery fee (NGN)" />
            <select style={field} value={shippingEnabled ? "enabled" : "disabled"} onChange={event=>setShippingEnabled(event.target.value === "enabled")}>
              <option value="disabled">Home delivery disabled</option>
              <option value="enabled">Home delivery enabled</option>
            </select>
          </div>
          <button style={button} onClick={()=>void savePrintShippingSettings()} disabled={busy}>Save delivery settings</button>
        </> : <p style={muted}>Only studio owners and managers can enable delivery or change its fee.</p>}
        <p style={muted}>Current setting: {shippingEnabled ? "Enabled" : "Disabled"} · {money(Math.round(Number(shippingFee || 0) * 100))}</p>
      </section>
      <section style={card}><h2>Downloadable cover artwork</h2>
        <p style={muted}>Upload approved studio artwork for the existing cover previews. Files are stored in a private bucket; customers receive short-lived download links only while a template is active. JPG, PNG, WebP and PDF files up to 25 MB are accepted.</p>
        {coverTemplates.map(template => <article key={template.id} style={row}>
          <div style={{ flex:1 }}>
            <b>{template.title} · {template.category}</b>
            <p style={muted}>{template.asset_file_name ? template.asset_file_name + " · " + Math.round(Number(template.asset_size_bytes || 0) / 1024) + " KB" : "No artwork file uploaded"} · {template.is_active ? "Visible to customers" : "Hidden from customers"}</p>
            {template.asset_path ? <button style={{...button,background:"#E9EBEF",color:"#101D35"}} onClick={() => void downloadCoverAsset(template)} disabled={busy}>Download current file</button> : null}
          </div>
          {["owner","manager","editor"].includes(staffRole) ? <label style={{...button,display:"inline-flex",alignItems:"center",gap:8,cursor:"pointer"}}>
            Upload / replace<input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" style={{display:"none"}} disabled={busy} onChange={event => { const file = event.currentTarget.files?.[0]; void uploadCoverAsset(template,file); event.currentTarget.value = ""; }} />
          </label> : <small style={muted}>Editor access required</small>}
          {["owner","manager"].includes(staffRole) ? <button style={button} onClick={() => void toggleCoverTemplate(template)} disabled={busy}>{template.is_active ? "Hide template" : "Publish template"}</button> : null}
        </article>)}
      </section>
      </>}
    </section>
  </main>;
}

const shell: React.CSSProperties = { minHeight: "100vh", background: "#F5F6F8", color: "#101D35", fontFamily: "Inter,system-ui", display: "grid", gridTemplateColumns: "220px 1fr" };
const side: React.CSSProperties = { background: "#101D35", padding: 26, display: "flex", flexDirection: "column", gap: 16 };
const main: React.CSSProperties = { padding: "36px 5vw", maxWidth: 1400, width: "100%", boxSizing: "border-box" };
const card: React.CSSProperties = { background: "#fff", border: "1px solid #E2E5EA", borderRadius: 14, padding: 20, margin: "18px 0" };
const row: React.CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, borderTop: "1px solid #E2E5EA", padding: "14px 0" };
const field: React.CSSProperties = { border: "1px solid #DDE1E7", borderRadius: 8, padding: 10, minWidth: 0, font: "inherit", background: "#fff", color: "#101D35" };
const button: React.CSSProperties = { border: 0, borderRadius: 8, background: "#D7B66D", color: "#101D35", padding: "10px 14px", fontWeight: 800, cursor: "pointer" };
const nav: React.CSSProperties = { color: "#E7EAF0", textDecoration: "none", fontSize: 13 };
const navActive: React.CSSProperties = { color: "#D7B66D", textDecoration: "none", fontSize: 13, fontWeight: 800 };
const muted: React.CSSProperties = { color: "#747B89", fontSize: 12, lineHeight: 1.6 };
const noticeStyle: React.CSSProperties = { background: "#F1EADB", padding: 12, borderRadius: 8, color: "#7D632E" };
const formRow: React.CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(150px,1fr))", gap: 8 };


export default function OperationsPage() {
  return <OperationsWorkspace view="all" />;
}
