import { useState, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { TicketQrSvg } from "@/components/TicketQrSvg";
import { useParams, Link, useLocation } from "wouter";
import { motion, AnimatePresence } from "framer-motion";
import {
  Calendar,
  Clock,
  MapPin,
  ArrowLeft,
  Users,
  CheckCircle2,
  Ticket,
  Share2,
  ShieldCheck,
  Tag,
  Sparkles,
  Download,
  Check,
  QrCode,
  AlertCircle,
  Copy,
  Lock,
  Mic,
  ChevronRight,
  Hourglass,
  Languages,
  Theater,
  X,
} from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { getEventById, CURATED_EVENTS, type EventItem, type ArtistLineupDetail } from "@/lib/eventsData";
import { getApiBase, parseSafeJson } from "@/lib/api";

type Step = "details" | "form" | "confirm" | "ticket";
type CategoryType = "Performer" | "Audience";
type TermItem = {
  id: number | string;
  audienceType: "performer" | "audience";
  title?: string;
  content: string;
};

function submitPayuPostForm(actionUrl: string, params: Record<string, string | number | undefined>) {
  if (typeof document === "undefined") return;
  const form = document.createElement("form");
  form.method = "POST";
  form.action = actionUrl;
  form.style.display = "none";

  for (const [key, val] of Object.entries(params)) {
    if (val === undefined || val === null) continue;
    const input = document.createElement("input");
    input.type = "hidden";
    input.name = key;
    input.value = String(val);
    form.appendChild(input);
  }

  document.body.appendChild(form);
  form.submit();
}

export function normalizeEventPayload(data: any): EventItem {
  return {
    ...data,
    performerPrice: data.performerPrice ?? data.performer_price ?? 0,
    audiencePrice: data.audiencePrice ?? data.audience_price ?? 0,
    bannerImage: data.bannerImage ?? data.banner_image ?? data.image,
    artistLineup: data.artistLineup ?? data.artist_lineup ?? [],
    artistIds: data.artistIds ?? data.artist_ids ?? [],
    artistLineupDetails: data.artistLineupDetails ?? data.artist_lineup_details ?? [],
    displayDate: data.displayDate ?? data.display_date ?? data.date,
    performerTerms: data.performerTerms ?? data.performer_terms ?? [],
    audienceTerms: data.audienceTerms ?? data.audience_terms ?? [],
    galleryImages: data.galleryImages ?? data.gallery_images ?? [],
  };
}

export async function fetchEventByIdForQuery(eventId: string): Promise<EventItem | null> {
  const API_BASE = getApiBase();
  const r = await fetch(`${API_BASE}/api/events/${encodeURIComponent(eventId)}`);
  const data = await parseSafeJson(r, "Failed to load event details");
  if (!r.ok) {
    if (r.status === 404) return null;
    throw new Error(data?.error || "Failed to load event details");
  }
  if (data && (data.id || data.slug)) {
    return normalizeEventPayload(data);
  }
  return null;
}

export async function fetchEventTermsForQuery(
  eventId: string
): Promise<{ performer: TermItem[]; audience: TermItem[] }> {
  try {
    const API_BASE = getApiBase();
    const r = await fetch(`${API_BASE}/api/terms?eventId=${encodeURIComponent(eventId)}`);
    const data = await parseSafeJson(r, "Failed to load terms");
    if (!r.ok) return { performer: [], audience: [] };
    const list: TermItem[] = Array.isArray(data?.terms) ? data.terms : [];
    return {
      performer: list.filter((t) => String(t.audienceType).toLowerCase() === "performer"),
      audience: list.filter((t) => String(t.audienceType).toLowerCase() === "audience"),
    };
  } catch {
    return { performer: [], audience: [] };
  }
}

export function EventDetails() {
  const params = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { user, isLoading: isAuthLoading, openModal } = useAuth();
  const eventIdParam = params?.id || "";

  const staticFallback = getEventById(eventIdParam) || null;
  const eventQuery = useQuery<EventItem | null>({
    queryKey: ["event", eventIdParam],
    enabled: Boolean(eventIdParam),
    queryFn: () => fetchEventByIdForQuery(eventIdParam),
    staleTime: 30_000,
    retry: false,
  });

  const termsQuery = useQuery<{ performer: TermItem[]; audience: TermItem[] }>({
    queryKey: ["event-terms", eventIdParam],
    enabled: Boolean(eventIdParam),
    queryFn: () => fetchEventTermsForQuery(eventIdParam),
    staleTime: 60_000,
    retry: false,
  });

  const liveEvent: EventItem | null = eventQuery.data ?? staticFallback;
  const isLoadingEvent =
    !liveEvent &&
    Boolean(eventIdParam) &&
    eventQuery.isPending &&
    !eventQuery.error;
  const eventLoadError =
    !liveEvent && eventQuery.error
      ? (eventQuery.error as any)?.message || "Unable to connect to event server."
      : "";
  const roleTerms = termsQuery.data ?? { performer: [], audience: [] };
  const [fallbackArtistsMap, setFallbackArtistsMap] = useState<Record<string, ArtistLineupDetail>>({});

  const event = liveEvent;

  const [step, setStep] = useState<Step>("details");
  const [chosenCategory, setChosenCategory] = useState<CategoryType>("Performer");

  // Form State (Matching Performert.jpg.jpeg Form fields 1 to 8)
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [city, setCity] = useState(event?.city || "");
  const [performanceType, setPerformanceType] = useState("POETRY / SHAYARI");
  const [companionOption, setCompanionOption] = useState("No, I'm coming alone.");
  const [audienceCount, setAudienceCount] = useState(0);
  const [attendedBefore, setAttendedBefore] = useState("No");
  const [agreedTerms, setAgreedTerms] = useState(true);

  useEffect(() => {
    if (event?.city && !city) {
      setCity(event.city);
    }
  }, [event]);

  // Fallback artist lookup if event API returned names without artistLineupDetails (e.g. un-restarted server)
  useEffect(() => {
    if (!liveEvent) return;
    const names = liveEvent.artistLineup || [];
    const details = liveEvent.artistLineupDetails || [];
    const needsFallback =
      names.length > 0 &&
      (details.length === 0 || details.some((d) => !d.profileImage && !d.coverImage));

    if (!needsFallback) return;

    let cancelled = false;
    const API_BASE = getApiBase();
    fetch(`${API_BASE}/api/listings?type=artist&limit=50`)
      .then((r) => parseSafeJson(r, "Failed to load artists"))
      .then((data) => {
        if (cancelled) return;
        const rows = Array.isArray(data?.listings) ? data.listings : [];
        const map: Record<string, ArtistLineupDetail> = {};
        for (const a of rows) {
          if (a?.name) {
            map[String(a.name).trim().toLowerCase()] = {
              id: a.id,
              name: a.name,
              category: a.category,
              city: a.city,
              profileImage: a.profileImage || a.profile_image || a.coverImage || a.cover_image || "",
              coverImage: a.coverImage || a.cover_image || "",
              verified: Boolean(a.verified),
            };
          }
        }
        setFallbackArtistsMap(map);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [liveEvent]);

  useEffect(() => {
    if (step === "form" && !isAuthLoading && !user) {
      openModal();
    }
  }, [step, isAuthLoading, user, openModal]);

  useEffect(() => {
    if (user) {
      if (!fullName && user.name) setFullName(user.name);
      if (!email && user.email) setEmail(user.email);
    }
  }, [user]);

  // Discount Offer Code
  const [couponCode, setCouponCode] = useState("");
  const [couponApplied, setCouponApplied] = useState(false);
  const [appliedCouponDetails, setAppliedCouponDetails] = useState<{
    code: string;
    discountType: string;
    discountValue: number;
    maxDiscountAmount?: number | null;
    minOrderAmount?: number;
  } | null>(null);
  const [isApplyingCoupon, setIsApplyingCoupon] = useState(false);
  const [couponError, setCouponError] = useState("");

  // Ticket Pass details
  const [ticketId, setTicketId] = useState("");
  const [copiedLink, setCopiedLink] = useState(false);

  // Scanner preview modal toggle (screens 5, 6, 7 from Performert.jpg.jpeg)
  const [showScannerPreview, setShowScannerPreview] = useState(false);

  // Event Page UI sheets & toggles (matching UI On Focus Club mockups)
  const [showCategorySheet, setShowCategorySheet] = useState(false);
  const [showTermsSheet, setShowTermsSheet] = useState(false);
  const [aboutExpanded, setAboutExpanded] = useState(false);
  const [showAllGallery, setShowAllGallery] = useState(false);

  // Payment Gateway & Idempotency Key state
  const [isSavingRegistration, setIsSavingRegistration] = useState(false);
  const [formSaveError, setFormSaveError] = useState("");
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");

  const goToStep = useCallback((nextStep: Step, mode: "push" | "replace" = "push") => {
    setStep(nextStep);
    if (typeof window !== "undefined") {
      const url = new URL(window.location.href);
      if (nextStep === "details") {
        url.searchParams.delete("step");
      } else {
        url.searchParams.set("step", nextStep);
      }
      const nextUrl = `${url.pathname}${url.search}${url.hash}`;
      const stateObj = { ...(window.history.state || {}), eventStep: nextStep };
      if (mode === "replace") {
        window.history.replaceState(stateObj, "", nextUrl);
      } else {
        window.history.pushState(stateObj, "", nextUrl);
      }
    }
  }, []);

  const handleBackStep = useCallback(
    (fallbackStep: Step) => {
      if (typeof window !== "undefined" && window.history.state?.eventStep === step) {
        window.history.back();
        return;
      }
      goToStep(fallbackStep, "replace");
    },
    [step, goToStep]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const paymentStatus = url.searchParams.get("payment");
    const returnTicketCode = url.searchParams.get("ticketCode");
    const returnTxnid = url.searchParams.get("txnid");
    const returnReason = url.searchParams.get("reason");

    if (paymentStatus === "success" && returnTicketCode) {
      const API_BASE = getApiBase();
      setTicketId(returnTicketCode);
      setStep("ticket");
      setIsProcessingPayment(false);

      fetch(`${API_BASE}/api/payments/booking/${encodeURIComponent(returnTicketCode)}`)
        .then((r) => parseSafeJson(r, "Failed to load ticket booking"))
        .then((data) => {
          const b = data?.booking;
          if (!b) return;
          if (b.customerName) setFullName(b.customerName);
          if (b.customerPhone) setPhone(b.customerPhone);
          if (b.customerEmail) setEmail(b.customerEmail);
          if (b.city) setCity(b.city);
          if (b.ticketType === "Audience" || b.ticketType === "Performer") {
            setChosenCategory(b.ticketType);
          }
          if (b.performanceType) setPerformanceType(b.performanceType);
          if (b.companionOption) setCompanionOption(b.companionOption);
          if (typeof b.audienceCount === "number") setAudienceCount(b.audienceCount);
          if (b.attendedBefore) setAttendedBefore(b.attendedBefore);
          if (b.idempotencyKey) setIdempotencyKey(b.idempotencyKey);
          if (b.couponCode && b.discountAmount > 0) {
            setCouponCode(b.couponCode);
            setCouponApplied(true);
          }
        })
        .catch(() => {});

      url.searchParams.delete("payment");
      url.searchParams.delete("ticketCode");
      url.searchParams.delete("txnid");
      url.searchParams.delete("reason");
      url.searchParams.set("step", "ticket");
      window.history.replaceState(
        { ...(window.history.state || {}), eventStep: "ticket" },
        "",
        `${url.pathname}${url.search}${url.hash}`
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    if (paymentStatus === "failed") {
      setStep("confirm");
      setIsProcessingPayment(false);
      setPaymentError(returnReason || "Payment could not be completed. Please try again.");

      if (returnTxnid) {
        const API_BASE = getApiBase();
        fetch(`${API_BASE}/api/payments/booking-by-txnid/${encodeURIComponent(returnTxnid)}`)
          .then((r) => parseSafeJson(r, "Failed to restore booking"))
          .then((data) => {
            const b = data?.booking;
            if (!b) return;
            if (b.ticketCode) setTicketId(b.ticketCode);
            if (b.customerName) setFullName(b.customerName);
            if (b.customerPhone) setPhone(b.customerPhone);
            if (b.customerEmail) setEmail(b.customerEmail);
            if (b.city) setCity(b.city);
            if (b.ticketType === "Audience" || b.ticketType === "Performer") {
              setChosenCategory(b.ticketType);
            }
            if (b.performanceType) setPerformanceType(b.performanceType);
            if (b.companionOption) setCompanionOption(b.companionOption);
            if (typeof b.audienceCount === "number") setAudienceCount(b.audienceCount);
            if (b.attendedBefore) setAttendedBefore(b.attendedBefore);
            if (b.idempotencyKey) setIdempotencyKey(b.idempotencyKey);
          })
          .catch(() => {});
      }

      url.searchParams.delete("payment");
      url.searchParams.delete("ticketCode");
      url.searchParams.delete("txnid");
      url.searchParams.delete("reason");
      url.searchParams.set("step", "confirm");
      window.history.replaceState(
        { ...(window.history.state || {}), eventStep: "confirm" },
        "",
        `${url.pathname}${url.search}${url.hash}`
      );
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
    setStep("details");
    setTicketId(`OF-${Math.floor(100000 + Math.random() * 900000)}`);
    url.searchParams.delete("step");
    window.history.replaceState(
      { ...(window.history.state || {}), eventStep: "details" },
      "",
      `${url.pathname}${url.search}${url.hash}`
    );
  }, [params?.id]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onPopState = (eventPop: PopStateEvent) => {
      const stateStep = eventPop.state?.eventStep as Step | undefined;
      const paramStep = new URLSearchParams(window.location.search).get("step") as Step | null;
      const targetStep: Step =
        stateStep && ["details", "form", "confirm", "ticket"].includes(stateStep)
          ? stateStep
          : paramStep && ["details", "form", "confirm", "ticket"].includes(paramStep)
            ? paramStep
            : "details";

      setStep(targetStep);
      window.scrollTo({ top: targetStep === "form" ? 400 : 0, behavior: "smooth" });
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  if (!event) {
    if (isLoadingEvent) {
      return (
        <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 py-20 text-center">
          <div className="w-8 h-8 border-2 border-foreground border-t-transparent rounded-full animate-spin mb-4" />
          <p className="text-sm text-muted-foreground">Loading event details...</p>
        </div>
      );
    }
    return (
      <div className="min-h-[70vh] flex flex-col items-center justify-center px-4 py-20 text-center">
        <div className="w-16 h-16 rounded-full bg-muted flex items-center justify-center mb-4 text-muted-foreground">
          <Calendar className="w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold tracking-tight mb-2 text-foreground">
          {eventLoadError ? "Unable to Load Event" : "Event Not Found"}
        </h2>
        <p className="text-muted-foreground max-w-md mb-6 text-sm">
          {eventLoadError || "The event you are looking for does not exist or may have been removed."}
        </p>
        <Button asChild className="rounded-full px-6">
          <Link href="/">Back to Home</Link>
        </Button>
      </div>
    );
  }

  // Price calculations
  const performerRate = event.performerPrice ?? 0;
  const audienceRate = event.audiencePrice ?? 0;

  // Base tickets calculation
  const primaryTicketCount = chosenCategory === "Performer" ? 1 : 1;
  const primaryTicketPrice =
    chosenCategory === "Performer" ? performerRate : audienceRate;

  const totalAudienceCount =
    chosenCategory === "Performer" ? audienceCount : Math.max(1, audienceCount);

  const subtotal =
    chosenCategory === "Performer"
      ? performerRate + audienceCount * audienceRate
      : audienceCount * audienceRate;

  const discountAmount = (() => {
    if (!couponApplied || !appliedCouponDetails) return 0;
    const minOrder = appliedCouponDetails.minOrderAmount || 0;
    if (subtotal < minOrder) return 0;
    let d = 0;
    if (appliedCouponDetails.discountType === "percentage") {
      d = Math.round((subtotal * appliedCouponDetails.discountValue) / 100);
      if (appliedCouponDetails.maxDiscountAmount && appliedCouponDetails.maxDiscountAmount > 0) {
        d = Math.min(d, appliedCouponDetails.maxDiscountAmount);
      }
    } else {
      d = appliedCouponDetails.discountValue;
    }
    return Math.min(subtotal, Math.max(0, d));
  })();
  const convenienceFee = 0; // Free on OnFocus
  const grandTotal = Math.max(0, subtotal - discountAmount + convenienceFee);

  const handleApplyCoupon = async () => {
    const clean = couponCode.trim().toUpperCase();
    if (!clean) return;
    setIsApplyingCoupon(true);
    setCouponError("");

    try {
      const API_BASE = getApiBase();
      const res = await fetch(`${API_BASE}/api/coupons/validate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: clean,
          ticketType: chosenCategory,
          eventId: event.id || event.slug,
          subtotal,
        }),
      });
      const data = await parseSafeJson(res, "Failed to validate coupon code");
      if (!res.ok || !data.valid) {
        setCouponApplied(false);
        setAppliedCouponDetails(null);
        setCouponError(data.error || "Invalid or inapplicable coupon code.");
        return;
      }

      setCouponCode(data.coupon.code);
      setAppliedCouponDetails(data.coupon);
      setCouponApplied(true);
      setCouponError("");
    } catch {
      setCouponError("Unable to verify coupon right now. Please try again.");
    } finally {
      setIsApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setCouponCode("");
    setCouponApplied(false);
    setAppliedCouponDetails(null);
    setCouponError("");
  };

  const handleSelectCategory = (category: CategoryType) => {
    setShowCategorySheet(false);
    setChosenCategory(category);
    setIdempotencyKey("");
    setFormSaveError("");
    setCouponCode("");
    setCouponApplied(false);
    setAppliedCouponDetails(null);
    setCouponError("");
    if (category === "Audience" && audienceCount === 0) {
      setAudienceCount(1);
    }
    goToStep("form", "push");
    window.scrollTo({ top: 400, behavior: "smooth" });
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormSaveError("");
    if (!user) {
      openModal();
      return;
    }
    if (!fullName.trim() || !phone.trim()) {
      setFormSaveError("Please provide your full name and mobile number.");
      return;
    }
    if (!agreedTerms) {
      setFormSaveError("Please agree with the event Terms & Conditions to proceed.");
      return;
    }

    // Reuse session idempotency key if user edited the form, or create a new one
    const activeKey =
      idempotencyKey || `OF-IDEMP-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
    setIdempotencyKey(activeKey);
    setIsSavingRegistration(true);

    try {
      const API_BASE = getApiBase();
      const res = await fetch(`${API_BASE}/api/payments/save-registration`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Idempotency-Key": activeKey,
        },
        body: JSON.stringify({
          idempotencyKey: activeKey,
          eventId: event.id || event.slug,
          eventTitle: event.title,
          ticketType: chosenCategory,
          customerName: fullName,
          customerEmail: email,
          customerPhone: phone,
          city,
          performanceType: chosenCategory === "Performer" ? performanceType : "",
          companionOption,
          performerCount: chosenCategory === "Performer" ? 1 : 0,
          audienceCount,
          attendedBefore,
          amount: grandTotal,
        }),
      });

      const data = await parseSafeJson(res, "Failed to save registration details");
      if (!res.ok || !data.success) {
        throw new Error(data.error || "Failed to save your registration details. Please try again.");
      }

      if (data.ticketCode) {
        setTicketId(data.ticketCode);
      }
      setPaymentError("");
      goToStep("confirm", "push");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      setFormSaveError(err?.message || "Unable to save registration details. Please try again.");
    } finally {
      setIsSavingRegistration(false);
    }
  };

  const handleConfirmOrder = async () => {
    setIsProcessingPayment(true);
    setPaymentError("");

    try {
      const API_BASE = getApiBase();

      // 1. Create signed PayU order with Idempotency Key
      const key = idempotencyKey || `OF-IDEMP-${Date.now()}-${Math.random().toString(36).substring(2, 9)}`;
      if (!idempotencyKey) setIdempotencyKey(key);

      const orderRes = await fetch(`${API_BASE}/api/payments/create-order`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Idempotency-Key": key,
        },
        body: JSON.stringify({
          idempotencyKey: key,
          eventId: event.id || event.slug,
          eventTitle: event.title,
          ticketType: chosenCategory,
          customerName: fullName,
          customerEmail: email,
          customerPhone: phone,
          city,
          performanceType: chosenCategory === "Performer" ? performanceType : "",
          companionOption,
          performerCount: chosenCategory === "Performer" ? 1 : 0,
          audienceCount,
          attendedBefore,
          subtotal,
          amount: grandTotal,
          discountAmount,
          couponCode: couponApplied && appliedCouponDetails ? appliedCouponDetails.code : undefined,
          returnOrigin: typeof window !== "undefined" ? window.location.origin : "",
        }),
      });

      const orderData = await parseSafeJson(orderRes, "Failed to create payment order");

      if (!orderRes.ok || !orderData.success) {
        throw new Error(orderData.error || "Failed to create payment order. Please try again.");
      }

      // Free tickets / RSVP (amount === 0) or idempotent alreadyPaid replay
      if (orderData.isFree || orderData.alreadyPaid) {
        setTicketId(orderData.ticketCode);
        setIsProcessingPayment(false);
        goToStep("ticket", "replace");
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }

      // Paid ticket: redirect to PayU Hosted Checkout via signed POST form
      if (!orderData.actionUrl || !orderData.params) {
        throw new Error("Invalid PayU checkout payload received from server.");
      }

      submitPayuPostForm(orderData.actionUrl, orderData.params);
    } catch (err: any) {
      console.error("PayU initiation error:", err);
      setPaymentError(err?.message || "Payment initiation failed. Please try again.");
      setIsProcessingPayment(false);
    }
  };

  const handleDownloadTicketPdf = () => {
    const prevTitle = document.title;
    document.title = `OnFocus-Ticket-${ticketId || "Pass"}`;
    window.print();
    setTimeout(() => {
      document.title = prevTitle;
    }, 500);
  };

  const handleBookAnother = () => {
    setIdempotencyKey("");
    setCouponCode("");
    setCouponApplied(false);
    setAppliedCouponDetails(null);
    setCouponError("");
    setPaymentError("");
    setFormSaveError("");
    setTicketId(`OF-${Math.floor(100000 + Math.random() * 900000)}`);
    goToStep("details", "replace");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleShare = () => {
    if (navigator.share) {
      navigator.share({
        title: event.title,
        text: `Join me for ${event.title} on ${event.displayDate} in ${event.city}!`,
        url: window.location.href,
      }).catch(() => { });
    } else {
      navigator.clipboard.writeText(window.location.href);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  return (
    <div className="min-h-screen bg-background pt-24 pb-28 print:pt-0 print:pb-0 print:bg-white text-foreground selection:bg-foreground selection:text-background">
      {/* Top Breadcrumb & Back bar */}
      {/* <div className="container mx-auto px-4 sm:px-6 md:px-8 max-w-5xl mb-4">
        <div className="flex items-center justify-between py-2">
          <Link
            href="/#events"
            className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Live Events</span>
          </Link>

          <div className="flex items-center gap-2">
            <button
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-full border border-border/70 hover:bg-muted transition-colors cursor-pointer"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Share2 className="w-3.5 h-3.5 text-muted-foreground" />}
              <span>{copiedLink ? "Link Copied!" : "Share Event"}</span>
            </button>
          </div>
        </div>
      </div> */}

      <div className={`container mx-auto px-4 sm:px-6 md:px-8 ${step === "details" ? "max-w-3xl" : "max-w-5xl"}`}>
        {/* =========================================================================
            STEP 1: EVENT PAGE (Matching UI On Focus Club / Event Page.png)
           ========================================================================= */}
        {step === "details" && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35 }}
            className="space-y-6 pb-8"
          >
            {/* 1. HERO EVENT BANNER */}
            <div className="relative aspect-[16/9] w-full rounded-2xl overflow-hidden bg-muted shadow-sm border border-border/50">
              <img
                src={event.bannerImage || event.image}
                alt={event.title}
                className="w-full h-full object-cover"
              />
            </div>

            {/* 2. EVENT TITLE & DARK TAG PILLS */}
            <div className="space-y-2.5">
              <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-foreground">
                {event.title}
              </h1>
              {(() => {
                const rawTags = [
                  event.category,
                  ...(event.genre ? String(event.genre).split(/[,/|&]+/) : []),
                  event.tag && event.tag.toLowerCase() !== "filling fast" ? event.tag : "",
                  "Live Event",
                ]
                  .map((t) => String(t || "").trim())
                  .filter(Boolean);
                const uniqueTags = Array.from(new Set(rawTags));
                return (
                  <div className="flex flex-wrap items-center gap-1.5">
                    {uniqueTags.map((tagItem) => (
                      <span
                        key={tagItem}
                        className="inline-flex items-center px-2.5 py-0.5 rounded-md bg-zinc-950 text-white text-[11px] font-medium"
                      >
                        {tagItem}
                      </span>
                    ))}
                  </div>
                );
              })()}
            </div>

            {/* 3. UNIFIED INFO SUMMARY CARD (DATE, TIME, AGE LIMIT, LANGUAGE, CATEGORY, DURATION, VENUE & CITY) */}
            <div className="bg-white border border-border/80 rounded-2xl p-4 sm:p-5 shadow-2xs">
              <div className="grid grid-cols-2 gap-x-4 gap-y-4">
                {/* DATE */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-zinc-200 bg-white flex items-center justify-center shrink-0 text-zinc-800">
                    <Calendar className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      Date
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-foreground block truncate">
                      {event.displayDate || event.date || "To Be Announced"}
                    </span>
                  </div>
                </div>

                {/* TIME */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-zinc-200 bg-white flex items-center justify-center shrink-0 text-zinc-800">
                    <Clock className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      Time
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-foreground block truncate">
                      {event.time && event.time.trim() ? event.time : "To Be Announced"}
                    </span>
                  </div>
                </div>

                {/* AGE LIMIT */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-zinc-200 bg-white flex items-center justify-center shrink-0 text-zinc-800">
                    <Users className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      Age Limit
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-foreground block truncate">
                      16+
                    </span>
                  </div>
                </div>

                {/* LANGUAGE */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-zinc-200 bg-white flex items-center justify-center shrink-0 text-zinc-800">
                    <Languages className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      Language
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-foreground block truncate">
                      {event.language || "Hindi, English"}
                    </span>
                  </div>
                </div>

                {/* EVENT CATEGORY */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-zinc-200 bg-white flex items-center justify-center shrink-0 text-zinc-800">
                    <Theater className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      Event Category
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-foreground block truncate">
                      {event.category}
                    </span>
                  </div>
                </div>

                {/* DURATION */}
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl border border-zinc-200 bg-white flex items-center justify-center shrink-0 text-zinc-800">
                    <Hourglass className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      Duration
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-foreground block truncate">
                      {event.duration || "3 Hours"}
                    </span>
                  </div>
                </div>

                {/* VENUE & CITY */}
                <div className="col-span-2 flex items-center gap-3 min-w-0 pt-1">
                  <div className="w-9 h-9 rounded-xl border border-zinc-200 bg-white flex items-center justify-center shrink-0 text-zinc-800">
                    <MapPin className="w-4 h-4" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground block">
                      Venue & City
                    </span>
                    <span className="text-xs sm:text-sm font-bold text-foreground block">
                      {[event.venue, event.city].filter(Boolean).join(", ") || "To Be Announced"}
                    </span>
                    {event.address && (
                      <span className="text-[11px] text-muted-foreground block truncate">
                        {event.address}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* 4. ABOUT THE EVENT (with Read More / Read Less toggle) */}
            <div className="space-y-2.5 pt-2 border-t border-border/50">
              <h2 className="text-xl font-bold tracking-tight text-foreground">
                About the Event
              </h2>
              <p
                className={`text-xs sm:text-sm text-foreground/85 leading-relaxed whitespace-pre-line ${
                  !aboutExpanded && event.about && event.about.length > 260 ? "line-clamp-5" : ""
                }`}
              >
                {event.about}
              </p>
              {event.about && event.about.length > 260 && (
                <button
                  type="button"
                  onClick={() => setAboutExpanded((prev) => !prev)}
                  className="text-xs font-medium text-muted-foreground hover:text-foreground underline underline-offset-4 cursor-pointer"
                >
                  {aboutExpanded ? "Read Less" : "Read More"}
                </button>
              )}
            </div>

            {/* 5. FEATURED ARTIST & LINEUP (Circular Portraits matching Event Page.png) */}
            {(() => {
              const baseItems =
                event.artistLineupDetails && event.artistLineupDetails.length > 0
                  ? event.artistLineupDetails
                  : (event.artistLineup || []).map((name) => ({
                      id: null,
                      name,
                      profileImage: "",
                      coverImage: "",
                      category: null,
                      city: null,
                      verified: false,
                    }));

              const lineupItems = baseItems.map((item) => {
                if (item.profileImage || item.coverImage) return item;
                const fb = fallbackArtistsMap[String(item.name || "").trim().toLowerCase()];
                return fb ? { ...item, ...fb } : item;
              });

              if (lineupItems.length === 0) return null;

              return (
                <div className="space-y-3 pt-2 border-t border-border/50">
                  <h2 className="text-xl font-bold tracking-tight text-foreground">
                    Featured Artist & Lineup
                  </h2>
                  <div className="flex items-start gap-5 overflow-x-auto pb-2 scrollbar-none">
                    {lineupItems.map((artist, idx) => {
                      const avatarUrl = artist.profileImage || artist.coverImage || "";
                      const initials = String(artist.name || "A")
                        .split(" ")
                        .map((n) => n[0])
                        .slice(0, 2)
                        .join("")
                        .toUpperCase();

                      const portraitCard = (
                        <div className="w-20 sm:w-24 flex flex-col items-center text-center gap-2 shrink-0 group">
                          {avatarUrl ? (
                            <img
                              src={avatarUrl}
                              alt={artist.name}
                              onError={(e) => {
                                (e.currentTarget as HTMLImageElement).style.display = "none";
                              }}
                              className="w-20 h-20 sm:w-24 sm:h-24 rounded-full object-cover border-2 border-zinc-200 bg-zinc-900 shadow-xs transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-zinc-900 text-white border-2 border-zinc-200 flex items-center justify-center text-lg font-bold shadow-xs">
                              {initials}
                            </div>
                          )}
                          <div className="w-full min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-foreground truncate leading-tight">
                              {artist.name}
                            </p>
                            {artist.category && (
                              <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                                {artist.category}
                              </p>
                            )}
                          </div>
                        </div>
                      );

                      return artist.id ? (
                        <Link key={`${artist.id}-${idx}`} href={`/listing/${artist.id}`}>
                          {portraitCard}
                        </Link>
                      ) : (
                        <div key={`${artist.name}-${idx}`}>{portraitCard}</div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}

            {/* 6. GALLERY SECTION (Matching Event Page.png) */}
            {(() => {
              const adminGallery = Array.isArray(event.galleryImages)
                ? event.galleryImages.filter((u): u is string => Boolean(u && String(u).trim()))
                : [];
              const artistCovers = (event.artistLineupDetails || [])
                .map((a) => a.coverImage)
                .filter((u): u is string => Boolean(u));
              const galleryPool = Array.from(
                new Set(
                  adminGallery.length > 0
                    ? adminGallery
                    : [event.bannerImage, event.image, ...artistCovers].filter((u): u is string => Boolean(u))
                )
              );

              if (galleryPool.length === 0) return null;

              return (
                <div className="space-y-3 pt-2 border-t border-border/50">
                  <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold tracking-tight text-foreground">
                      Gallery
                    </h2>
                    {galleryPool.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setShowAllGallery((prev) => !prev)}
                        className="text-xs font-medium text-foreground underline underline-offset-4 cursor-pointer"
                      >
                        {showAllGallery ? "Show less" : "View all>>"}
                      </button>
                    )}
                  </div>

                  {showAllGallery ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {galleryPool.map((imgUrl, i) => (
                        <div
                          key={`${imgUrl}-${i}`}
                          className="aspect-[16/10] rounded-2xl overflow-hidden bg-muted border border-border/60"
                        >
                          <img
                            src={imgUrl}
                            alt={`${event.title} gallery ${i + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="flex gap-3 overflow-x-auto pb-2 scrollbar-none">
                      {galleryPool.map((imgUrl, i) => (
                        <div
                          key={`${imgUrl}-${i}`}
                          className="w-64 sm:w-72 aspect-[16/10] rounded-2xl overflow-hidden bg-muted border border-border/60 shrink-0"
                        >
                          <img
                            src={imgUrl}
                            alt={`${event.title} gallery ${i + 1}`}
                            className="w-full h-full object-cover"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* 7. TERMS & CONDITIONS BUTTON ROW (Opens T&C Bottom Sheet matching T&C.png) */}
            <div className="pt-2 border-t border-border/50">
              <button
                type="button"
                onClick={() => setShowTermsSheet(true)}
                className="w-full bg-white border border-border/80 rounded-xl px-4 py-3.5 flex items-center justify-between text-left hover:bg-muted/30 transition-colors shadow-2xs cursor-pointer"
              >
                <span className="text-sm font-medium text-foreground">
                  Terms & Conditions
                </span>
                <ChevronRight className="w-4 h-4 text-muted-foreground shrink-0" />
              </button>
            </div>
          </motion.div>
        )}

        {/* =========================================================================
            STEP 2: FORM SCREEN (Screen 2 from Performert.jpg.jpeg)
           ========================================================================= */}
        {step === "form" && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="max-w-xl mx-auto bg-white border border-border shadow-md rounded-2xl overflow-hidden"
          >
            {/* Top Navigation */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-border/60 bg-muted/20">
              <button
                type="button"
                onClick={() => handleBackStep("details")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Categories</span>
              </button>
              <span className="text-xs font-bold uppercase tracking-widest text-foreground">
                Registration Form
              </span>
            </div>

            {/* Event Mini Banner */}
            <div className="relative aspect-[21/9] w-full overflow-hidden bg-muted">
              <img src={event.bannerImage || event.image} alt={event.title} className="w-full h-full object-cover" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />
              <div className="absolute bottom-3 left-4 right-4 text-white">
                <h3 className="text-lg font-bold truncate">{event.title}</h3>
                <p className="text-xs text-white/80">
                  {[event.displayDate || event.date || "To be announced", event.time].filter(Boolean).join(" | ")}
                </p>
              </div>
            </div>

            {/* Category Indicator */}
            <div className="text-center py-4 border-b border-border/50 bg-muted/10">
              <span className="text-xs uppercase font-bold tracking-widest text-muted-foreground block mb-1">
                Registering As
              </span>
              <span className="text-base font-extrabold px-4 py-1 rounded-full bg-foreground text-background inline-block">
                {chosenCategory}
              </span>
            </div>

            {/* Detailed Form (Fields 1 to 8 as per Performert.jpg.jpeg) */}
            <form onSubmit={handleFormSubmit} className="p-6 sm:p-8 space-y-6">
              {/* 1. YOUR FULL NAME */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-foreground block mb-1.5">
                  1. YOUR FULL NAME *
                </label>
                <Input
                  type="text"
                  placeholder="Enter your name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  className="rounded-xl h-11 text-sm bg-muted/20"
                />
              </div>

              {/* 2. MOBILE / WHATSAPP NUMBER */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-foreground block mb-1.5">
                  2. MOBILE / WHATSAPP NUMBER *
                </label>
                <Input
                  type="tel"
                  placeholder="e.g. 9876543210"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  className="rounded-xl h-11 text-sm bg-muted/20"
                />
              </div>

              {/* 3. EMAIL */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-foreground block mb-1.5">
                  3. EMAIL
                </label>
                <Input
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="rounded-xl h-11 text-sm bg-muted/20"
                />
              </div>

              {/* 4. YOUR CITY */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-foreground block mb-1.5">
                  4. YOUR CITY
                </label>
                <Input
                  type="text"
                  placeholder="Your City"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="rounded-xl h-11 text-sm bg-muted/20"
                />
              </div>

              {/* 5. (If Performer) CHOOSE WHAT WILL YOU BE PERFORMING? */}
              {chosenCategory === "Performer" && (
                <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-foreground block mb-2">
                    5. Choose what will you be performing?
                  </label>
                  <div className="space-y-2">
                    {[
                      "POETRY / SHAYARI",
                      "STORY TELLING",
                      "SINGING",
                      "STAND-UP",
                      "Group Performance",
                    ].map((opt) => (
                      <label
                        key={opt}
                        className={`flex items-center gap-3 p-3 rounded-xl border text-xs sm:text-sm font-medium cursor-pointer transition-colors ${performanceType === opt
                          ? "border-foreground bg-muted/50 font-bold"
                          : "border-border/60 hover:bg-muted/30"
                          }`}
                      >
                        <input
                          type="radio"
                          name="performanceType"
                          checked={performanceType === opt}
                          onChange={() => setPerformanceType(opt)}
                          className="accent-foreground"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              {/* 6. ARE YOU BRINGING FAMILY OR FRIENDS WITH YOU? */}
              <div>
                <label className="text-xs font-bold uppercase tracking-wider text-foreground block mb-2">
                  {chosenCategory === "Performer" ? "6" : "5"}. Are you bringing FAMILY or FRIENDS with you?
                </label>

                <div className="bg-muted/30 p-4 rounded-xl border border-border/60 flex items-center justify-between gap-4">
                  <div>
                    <span className="text-xs sm:text-sm font-semibold text-foreground block">
                      {chosenCategory === "Performer" ? "Add Audience Members" : "Audience Passes"}
                    </span>
                    <p className="text-[11px] text-muted-foreground mt-0.5">
                      {audienceRate === 0 ? "Free entry per guest" : `₹${audienceRate} per audience pass`}
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-2.5 bg-white rounded-full p-1 border border-border shadow-xs shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.max(chosenCategory === "Audience" ? 1 : 0, audienceCount - 1);
                        setAudienceCount(next);
                        setCompanionOption(
                          next === 0 ? "No, I'm coming alone." : next === 1 ? "Yes, +1" : next === 2 ? "Yes, +2" : "More than +2"
                        );
                      }}
                      className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-sm font-bold text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                      aria-label="Decrease audience count"
                    >
                      -
                    </button>
                    <span className="text-sm font-bold text-foreground w-6 text-center tabular-nums">
                      {audienceCount}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const next = Math.min(10, audienceCount + 1);
                        setAudienceCount(next);
                        setCompanionOption(
                          next === 0 ? "No, I'm coming alone." : next === 1 ? "Yes, +1" : next === 2 ? "Yes, +2" : "More than +2"
                        );
                      }}
                      className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-sm font-bold text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                      aria-label="Increase audience count"
                    >
                      +
                    </button>
                  </div>
                </div>
                {/* <div className="grid grid-cols-2 gap-2">
                  {["No, I'm coming alone.", "Yes, +1", "Yes, +2", "More than +2"].map((opt) => (
                    <label
                      key={opt}
                      className={`flex items-center gap-1.5 pl-2 pr-2 py-2.5 sm:gap-2 sm:pl-2.5 sm:pr-3 sm:py-3 rounded-xl border text-[11px] sm:text-xs font-medium cursor-pointer transition-colors ${companionOption === opt
                        ? "border-foreground bg-muted/50 font-bold"
                        : "border-border/60 hover:bg-muted/30"
                        }`}
                    >
                      <input
                        type="radio"
                        name="companionOption"
                        checked={companionOption === opt}
                        onChange={() => {
                          setCompanionOption(opt);
                          if (opt === "Yes, +1") setAudienceCount(1);
                          if (opt === "Yes, +2") setAudienceCount(2);
                          if (opt === "More than +2") setAudienceCount(3);
                          if (opt === "No, I'm coming alone.") {
                            if (chosenCategory === "Performer") setAudienceCount(0);
                            else setAudienceCount(1);
                          }
                        }}
                        className="accent-foreground shrink-0"
                      />
                      <span className="leading-tight">{opt}</span>
                    </label>
                  ))}
                </div> */}
              </div>

              {/* 7. ADD AUDIENCE MEMBER COUNTER */}
              {/* <div className="bg-muted/30 p-4 rounded-xl border border-border/60 flex items-center justify-between"> */}
              {/* <div>
                  <label className="text-xs font-bold uppercase tracking-wider text-foreground block">
                    {chosenCategory === "Performer" ? "7" : "6"}. Add Audience Member:
                  </label>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    ₹{audienceRate} per audience pass
                  </p>
                </div> */}

              {/* <div className="flex items-center gap-3 bg-white rounded-full p-1 border border-border shadow-xs">
                  <button
                    type="button"
                    onClick={() =>
                      setAudienceCount(
                        Math.max(chosenCategory === "Audience" ? 1 : 0, audienceCount - 1)
                      )
                    }
                    className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-sm font-bold text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                  >
                    -
                  </button>
                  <span className="text-sm font-bold text-foreground w-6 text-center">
                    {audienceCount}
                  </span>
                  <button
                    type="button"
                    onClick={() => setAudienceCount(Math.min(10, audienceCount + 1))}
                    className="w-8 h-8 rounded-full bg-muted flex items-center justify-center text-sm font-bold text-foreground hover:bg-muted/80 transition-colors cursor-pointer"
                  >
                    +
                  </button>
                </div> */}
              {/* </div> */}

              {/* 8. HAVE YOU ATTENDED ANY ON FOCUS EVENT BEFORE? */}
              {/* <div>
                <label className="text-xs font-bold uppercase tracking-wider text-foreground block mb-2">
                  {chosenCategory === "Performer" ? "8" : "7"}. Have you attended any On Focus event before?
                </label>
                <div className="flex gap-4">
                  {["Yes", "No"].map((opt) => (
                    <label
                      key={opt}
                      className={`flex-1 flex items-center justify-center gap-2 p-3 rounded-xl border text-xs font-medium cursor-pointer transition-colors ${attendedBefore === opt
                        ? "border-foreground bg-muted/50 font-bold"
                        : "border-border/60 hover:bg-muted/30"
                        }`}
                    >
                      <input
                        type="radio"
                        name="attendedBefore"
                        checked={attendedBefore === opt}
                        onChange={() => setAttendedBefore(opt)}
                        className="accent-foreground"
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              </div> */}

              {/* ROLE-SPECIFIC TERMS & CONDITIONS */}
              {(() => {
                const roleEventLines: TermItem[] = (
                  chosenCategory === "Performer" ? event.performerTerms || [] : event.audienceTerms || []
                ).map((line, idx) => ({
                  id: `form-ev-${idx}`,
                  audienceType: chosenCategory === "Performer" ? "performer" : "audience",
                  content: line,
                }));
                const roleGlobalList =
                  chosenCategory === "Performer" ? roleTerms.performer : roleTerms.audience;
                const activeTerms = [...roleEventLines, ...roleGlobalList];

                if (activeTerms.length === 0) return null;

                return (
                  <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                        {chosenCategory} Terms & Conditions
                      </span>
                      <span className="text-[11px] font-medium text-muted-foreground">
                        Please read before continuing
                      </span>
                    </div>
                    <div className="max-h-44 overflow-y-auto space-y-2 pr-1 text-xs text-muted-foreground">
                      {activeTerms.map((term) => (
                        <div key={term.id} className="bg-white rounded-lg border border-border/60 p-3">
                          {term.title && (
                            <p className="font-semibold text-foreground mb-0.5">{term.title}</p>
                          )}
                          <p className="leading-relaxed whitespace-pre-line">{term.content}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}

              {/* TERMS AGREEMENT */}
              <div className="pt-2">
                <label className="flex items-center gap-2.5 text-xs text-foreground cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="w-4 h-4 accent-foreground rounded"
                  />
                  <span>
                    I agree with the{" "}
                    <strong>{chosenCategory} Terms & Conditions</strong> and venue rules.
                  </span>
                </label>
              </div>

              {formSaveError && (
                <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-snug">{formSaveError}</span>
                </div>
              )}

              {/* CONTINUE BUTTON */}
              <Button
                type="submit"
                disabled={isSavingRegistration}
                size="lg"
                className="w-full rounded-full font-bold h-12 text-sm bg-foreground text-background hover:bg-foreground/90 transition-all shadow-md cursor-pointer disabled:opacity-60"
              >
                {isSavingRegistration ? (
                  <span className="inline-flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-background border-t-transparent rounded-full animate-spin" />
                    Saving Registration...
                  </span>
                ) : (
                  "Continue"
                )}
              </Button>
            </form>
          </motion.div>
        )}

        {/* =========================================================================
            STEP 3: CONFIRM PAYMENT SCREEN (Screen 3 from Performert.jpg.jpeg)
           ========================================================================= */}
        {step === "confirm" && (
          <motion.div
            initial={{ opacity: 0, y: 15 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
            className="max-w-xl mx-auto bg-white border border-border shadow-md rounded-2xl overflow-hidden space-y-6 p-6 sm:p-8"
          >
            {/* Top Back Nav */}
            <div className="flex items-center justify-between pb-3 border-b border-border/50">
              <button
                type="button"
                onClick={() => handleBackStep("form")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Edit Form</span>
              </button>
              <span className="text-xs font-bold uppercase tracking-widest text-foreground">
                Confirm Payment
              </span>
            </div>

            {/* Event Summary Card */}
            <div className="bg-muted/30 p-4 rounded-xl border border-border/60">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="font-bold text-base text-foreground">{event.title}</h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {[event.displayDate || event.date || "To be announced", event.time].filter(Boolean).join(" | ")}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">{event.venue}, {event.city}</p>
                </div>
                <Badge className="bg-foreground text-background border-0 text-xs font-semibold px-2.5 py-0.5 rounded-full shrink-0">
                  {chosenCategory}
                </Badge>
              </div>
            </div>

            {/* Ticket Breakdown Card */}
            <div className="space-y-4 pt-2">
              <h4 className="text-xs font-bold tracking-wider uppercase text-muted-foreground">
                Ticket Summary
              </h4>

              <div className="space-y-3 divide-y divide-border/40">
                {/* Performer Pass (if Performer) */}
                {chosenCategory === "Performer" && (
                  <div className="flex items-center justify-between pt-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">Performer Ticket</p>
                      <p className="text-[11px] text-muted-foreground">Qty: 1 Slot ({performanceType})</p>
                    </div>
                    <span className="text-sm font-bold text-foreground">
                      ₹{performerRate}
                    </span>
                  </div>
                )}

                {/* Audience Pass(es) — Always visible so Performer bookings can add/remove audience tickets even at 0 */}
                <div className="flex items-center justify-between pt-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">
                      Audience Ticket
                      {chosenCategory === "Performer" && (
                        <span className="text-[11px] font-normal text-muted-foreground ml-1.5">
                          (Add family / friends · ₹{audienceRate}/pass)
                        </span>
                      )}
                    </p>
                    <div className="flex items-center gap-2 mt-1">
                      <button
                        type="button"
                        onClick={() => {
                          const next = Math.max(chosenCategory === "Audience" ? 1 : 0, audienceCount - 1);
                          setAudienceCount(next);
                          setCompanionOption(
                            next === 0 ? "No, I'm coming alone." : next === 1 ? "Yes, +1" : next === 2 ? "Yes, +2" : "More than +2"
                          );
                        }}
                        disabled={audienceCount <= (chosenCategory === "Audience" ? 1 : 0)}
                        className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-bold hover:bg-muted/80 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        aria-label="Decrease audience tickets"
                      >
                        -
                      </button>
                      <span className="text-xs font-semibold text-foreground w-4 text-center tabular-nums">
                        {audienceCount}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = Math.min(10, audienceCount + 1);
                          setAudienceCount(next);
                          setCompanionOption(
                            next === 0 ? "No, I'm coming alone." : next === 1 ? "Yes, +1" : next === 2 ? "Yes, +2" : "More than +2"
                          );
                        }}
                        className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-bold hover:bg-muted/80 cursor-pointer"
                        aria-label="Increase audience tickets"
                      >
                        +
                      </button>
                    </div>
                  </div>
                  <span className="text-sm font-bold text-foreground">
                    ₹{audienceCount * audienceRate}
                  </span>
                </div>

                {/* Subtotals & Fees */}
                <div className="flex items-center justify-between pt-3 text-xs text-muted-foreground">
                  <span>Ticket(s) price</span>
                  <span className="font-semibold text-foreground">₹{subtotal}</span>
                </div>

                <div className="flex items-center justify-between pt-3 text-xs text-muted-foreground">
                  <span>Convenience fee</span>
                  <span className="font-semibold text-emerald-600">₹0 (Free)</span>
                </div>

                {couponApplied && discountAmount > 0 && (
                  <div className="flex items-center justify-between pt-3 text-xs text-emerald-600">
                    <span>
                      Discount ({appliedCouponDetails?.code}
                      {appliedCouponDetails?.discountType === "percentage"
                        ? ` · ${appliedCouponDetails.discountValue}% OFF`
                        : ""}
                      )
                    </span>
                    <span className="font-semibold">-₹{discountAmount}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 text-base font-bold text-foreground">
                  <span>Order Total:</span>
                  <span className="text-lg">₹{grandTotal}</span>
                </div>
              </div>
            </div>

            {/* Offer Coupon Card (Performert.jpg.jpeg style) */}
            <div className="p-3.5 rounded-xl border border-dashed border-border bg-muted/20">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                  <Sparkles className="w-4 h-4 text-amber-500 shrink-0" />
                  <span>Apply Offer / Promo Code</span>
                </div>

                <div className="flex items-center gap-2">
                  <Input
                    placeholder="PROMO CODE"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    disabled={couponApplied || isApplyingCoupon}
                    className="h-8 text-xs w-28 uppercase rounded-lg"
                  />
                  {couponApplied ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={handleRemoveCoupon}
                      className="h-8 text-xs rounded-lg px-3"
                    >
                      Remove
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      onClick={handleApplyCoupon}
                      disabled={isApplyingCoupon || !couponCode.trim()}
                      className="h-8 text-xs rounded-lg px-3"
                    >
                      {isApplyingCoupon ? "..." : "Apply"}
                    </Button>
                  )}
                </div>
              </div>
              {couponError && <p className="text-[11px] text-destructive mt-1.5">{couponError}</p>}
              {couponApplied && appliedCouponDetails && (
                <p className="text-[11px] text-emerald-600 mt-1.5 font-medium">
                  {discountAmount > 0
                    ? `Coupon ${appliedCouponDetails.code} applied (-₹${discountAmount})!`
                    : `Coupon ${appliedCouponDetails.code} attached (requires minimum ₹${appliedCouponDetails.minOrderAmount || 0}).`}
                </p>
              )}
            </div>

            {/* Payment Error Banner */}
            {paymentError && (
              <div className="p-3.5 rounded-xl bg-destructive/10 border border-destructive/20 text-xs text-destructive flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">{paymentError}</span>
              </div>
            )}

            {/* Bottom Total & Continue Bar */}
            <div className="pt-4 border-t border-border/60 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
              <div>
                <p className="text-xs text-muted-foreground">Total Payable</p>
                <p className="text-2xl font-black text-foreground">₹{grandTotal}</p>
                <p className="text-[10px] text-muted-foreground flex items-center gap-1 mt-0.5">
                  <Lock className="w-3 h-3 text-emerald-600" />
                  <span>Idempotent 256-bit Encrypted Checkout</span>
                </p>
              </div>

              <Button
                onClick={handleConfirmOrder}
                disabled={isProcessingPayment}
                size="lg"
                className="rounded-full font-bold px-8 h-12 text-sm bg-foreground text-background hover:bg-foreground/90 transition-all shadow-md cursor-pointer disabled:opacity-60"
              >
                {isProcessingPayment ? (
                  <div className="flex items-center gap-2">
                    <div className="w-4 h-4 border-2 border-background border-t-transparent rounded-full animate-spin" />
                    <span>Processing Payment...</span>
                  </div>
                ) : grandTotal === 0 ? (
                  <span>Confirm Free RSVP</span>
                ) : (
                  <span>Pay ₹{grandTotal} with PayU</span>
                )}
              </Button>
            </div>
          </motion.div>
        )}

        {/* =========================================================================
            STEP 4: YOUR TICKET SCREEN (Performer & Audience Designs from /tiket/)
           ========================================================================= */}
        {step === "ticket" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.4 }}
            className="max-w-md mx-auto space-y-5"
          >
            {/* Top Header */}
            <div className="flex items-center justify-between no-print">
              <button
                type="button"
                onClick={() => goToStep("details", "replace")}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Event Page</span>
              </button>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full border border-emerald-200">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                <span>Booking Confirmed · Verified Pass</span>
              </span>
            </div>

            {/* TICKET PASS CARD */}
            <div
              id="onfocus-ticket-card"
              className="bg-white border border-border/80 shadow-xl rounded-2xl overflow-hidden relative"
            >
              {/* PERFORMER HEADER BANNER */}
              {chosenCategory === "Performer" ? (
                <>
                  <div className="relative overflow-hidden p-5 sm:p-6 text-white">
                    <img
                      src="/tiket/performer Banner.jpg"
                      alt=""
                      className="absolute inset-0 w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-r from-[#090612]/90 via-[#120b24]/75 to-[#1b1136]/60" />

                    <div className="relative z-10 space-y-4">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#7C3AED] to-[#6D28D9] text-white text-[11px] font-bold tracking-wider uppercase shadow-sm">
                          <Mic className="w-3 h-3" />
                          <span>PERFORMER PASS</span>
                        </span>
                        <span className="px-3 py-1 rounded-full bg-[#D97706] text-white text-[11px] font-bold tracking-wider uppercase shadow-sm">
                          TOTAL ENTRY: {1 + audienceCount}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                          {event.title}
                        </h3>
                        <p className="text-xs text-white/85 mt-1">
                          {[event.displayDate || event.date || "To be announced", event.time, event.city]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Performer Summary Pill Strip */}
                  <div className="mx-4 sm:mx-5 mt-4 rounded-xl border border-amber-200/90 overflow-hidden grid grid-cols-2 text-[11px] sm:text-xs font-semibold">
                    <div className="bg-[#FEF7DC] text-zinc-900 px-3 py-2 flex items-center justify-center gap-1.5 truncate">
                      <Mic className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span className="truncate">
                        1 Performer Pass ({performanceType.split("/")[0].trim()})
                      </span>
                    </div>
                    <div className="bg-[#FDECB2] text-zinc-900 px-3 py-2 flex items-center justify-center gap-1.5 border-l border-amber-200/90 truncate">
                      <Ticket className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                      <span className="truncate">
                        + {audienceCount} Audience Pass{audienceCount === 1 ? "" : "es"}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                /* AUDIENCE HEADER BANNER */
                <>
                  <div className="bg-gradient-to-r from-[#1D5AE5] to-[#1748C4] p-5 text-white">
                    <div className="flex items-center gap-4">
                      <div className="w-20 h-24 rounded-xl overflow-hidden border border-white/25 shrink-0 shadow-md bg-black/20">
                        <img
                          src={event.image || "/tiket/audience logo.jpg"}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src = "/tiket/audience logo.jpg";
                          }}
                          alt={event.title}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white leading-snug line-clamp-2">
                          {event.title}
                        </h3>
                        <p className="text-xs text-white/85 truncate">
                          {[event.displayDate || event.date || "To be announced", event.time, event.city]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>

                        <div className="flex items-center justify-between gap-2 pt-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                            <Ticket className="w-3.5 h-3.5" />
                            <span>AUDIENCE PASS</span>
                          </span>
                          <span className="bg-white text-[#1748C4] px-3 py-0.5 rounded-full text-[11px] font-bold uppercase shrink-0 shadow-xs">
                            TOTAL ENTRY: {audienceCount}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Audience Summary Pill Strip */}
                  <div className="mx-4 sm:mx-5 mt-4 rounded-xl bg-[#EFF4FF] border border-blue-200/80 text-[#1D5AE5] px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2">
                    <Ticket className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {audienceCount} × General Audience Pass · Open Seating
                    </span>
                  </div>
                </>
              )}

              {/* Scannable QR Code Container */}
              <div className="px-6 pt-5 pb-6 flex flex-col items-center justify-center bg-white">
                <div className="bg-white border border-zinc-200/90 rounded-2xl px-6 py-5 flex flex-col items-center justify-center shadow-sm">
                  <TicketQrSvg value={ticketId} />
                  <span className="text-[11px] font-mono tracking-wider text-zinc-900 mt-3 uppercase font-bold">
                    SCAN AT ENTRY DESK · ID: {ticketId}
                  </span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-3 text-center">
                  Present the digital QR pass at the entry desk for instant check-in.
                </p>
              </div>

              {/* Ticket Perforation Divider with Side Notches */}
              <div className="relative flex items-center">
                <div className="w-4 h-7 rounded-r-full bg-background border-y border-r border-border/80 -ml-px shrink-0 print:bg-white" />
                <div className="flex-1 border-t-2 border-dashed border-zinc-200 mx-1" />
                <div className="w-4 h-7 rounded-l-full bg-background border-y border-l border-border/80 -mr-px shrink-0 print:bg-white" />
              </div>

              {/* Attendee Info & Payment Summary */}
              <div className="p-5 sm:p-6 space-y-4">
                {chosenCategory === "Performer" ? (
                  <div className="bg-[#F1F5FD] border border-blue-100 rounded-xl p-3.5 grid grid-cols-3 gap-2 text-left">
                    <div className="min-w-0">
                      <span className="text-[11px] text-zinc-500 block">Performer:</span>
                      <span className="text-xs font-bold text-zinc-950 truncate block mt-0.5">
                        {fullName || "Attendee"}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] text-zinc-500 block">Category:</span>
                      <span className="text-xs font-bold text-zinc-950 uppercase truncate block mt-0.5">
                        {performanceType}
                      </span>
                    </div>
                    <div className="min-w-0 text-right sm:text-left">
                      <span className="text-[11px] text-zinc-500 block">Mobile:</span>
                      <span className="text-xs font-bold text-zinc-950 truncate block mt-0.5">
                        {phone || "Not provided"}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 text-xs pb-3 border-b border-zinc-200/80">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Booked By:</span>
                      <span className="font-bold text-zinc-950">{fullName || "Attendee"}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Mobile:</span>
                      <span className="font-bold text-zinc-950">{phone || "Not provided"}</span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Entry Type:</span>
                      <span className="font-bold text-zinc-950">
                        Audience ({audienceCount} Pass{audienceCount === 1 ? "" : "es"})
                      </span>
                    </div>
                  </div>
                )}

                {/* PAYMENT SUMMARY */}
                <div className="space-y-2 text-xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2">
                    PAYMENT SUMMARY
                  </div>

                  {chosenCategory === "Performer" && (
                    <div className="flex items-center justify-between text-zinc-600">
                      <span>Performer Pass (₹{performerRate} × 1 unit)</span>
                      <span className="font-semibold text-zinc-900">₹{performerRate}</span>
                    </div>
                  )}

                  {(chosenCategory === "Audience" || audienceCount > 0) && (
                    <div className="flex items-center justify-between text-zinc-600">
                      <span>
                        Audience Pass (₹{audienceRate} × {audienceCount} unit{audienceCount === 1 ? "" : "s"})
                      </span>
                      <span className="font-semibold text-zinc-900">
                        ₹{audienceCount * audienceRate}
                      </span>
                    </div>
                  )}

                  {discountAmount > 0 && (
                    <div className="flex items-center justify-between text-emerald-600">
                      <span>Discount ({appliedCouponDetails?.code || "Promo"})</span>
                      <span className="font-semibold">-₹{discountAmount}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-between text-zinc-600">
                    <span>Platform Fee</span>
                    <span className="font-semibold text-zinc-900">₹0</span>
                  </div>

                  <div className="pt-3 mt-2 border-t border-zinc-200 flex items-center justify-between">
                    <span className="text-sm font-semibold text-zinc-800">Total Paid</span>
                    <div className="inline-flex items-center gap-2">
                      <span className="text-xl font-extrabold text-zinc-950">
                        ₹{grandTotal.toFixed(2)}
                      </span>
                      <img
                        src="/tiket/Tick verified icon.jpg"
                        alt="Verified"
                        className="w-5 h-5 object-contain"
                      />
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Action Buttons */}
            <div className="space-y-3 no-print">
              <Button
                type="button"
                onClick={handleDownloadTicketPdf}
                className="w-full rounded-xl font-bold h-12 text-sm bg-[#0B0F17] text-white hover:bg-[#161D2B] transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Ticket (PDF)</span>
              </Button>

              <div className="grid grid-cols-2 gap-3">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `I just booked my ${chosenCategory} Pass for ${event.title} on OnFocus! Ticket ID: ${ticketId}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-11 px-4 rounded-xl bg-white border border-border/80 hover:bg-muted/40 transition-colors text-xs font-semibold text-foreground flex items-center justify-center gap-2 shadow-2xs"
                >
                  <img
                    src="/tiket/whatsapp (1) 1.png"
                    alt="WhatsApp"
                    className="w-4 h-4 object-contain"
                  />
                  <span>Share on WhatsApp</span>
                </a>

                <button
                  type="button"
                  onClick={handleShare}
                  className="h-11 px-4 rounded-xl bg-white border border-border/80 hover:bg-muted/40 transition-colors text-xs font-semibold text-foreground flex items-center justify-center gap-2 shadow-2xs cursor-pointer"
                >
                  <img
                    src="/tiket/Vector.png"
                    alt="Share"
                    className="w-3.5 h-3.5 object-contain"
                  />
                  <span>{copiedLink ? "Pass Copied!" : "Share Pass"}</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={handleBookAnother}
                  className="h-11 px-4 rounded-xl bg-white border border-border/80 hover:bg-muted/40 transition-colors text-xs font-semibold text-foreground flex items-center justify-center gap-1.5 shadow-2xs cursor-pointer"
                >
                  <span>+ Book Another Ticket</span>
                </button>

                <Link
                  href="/bookings"
                  className="h-11 px-4 rounded-xl bg-white border border-border/80 hover:bg-muted/40 transition-colors text-xs font-semibold text-foreground flex items-center justify-center gap-1.5 shadow-2xs"
                >
                  <Ticket className="w-3.5 h-3.5" />
                  <span>My Bookings</span>
                </Link>
              </div>
            </div>
          </motion.div>
        )}

        {/* =========================================================================
            QR SCANNER PREVIEW MODAL (Screens 5, 6, 7 from Performert.jpg.jpeg)
           ========================================================================= */}
        {showScannerPreview && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="bg-white rounded-3xl max-w-sm w-full p-6 text-center space-y-6 shadow-2xl border border-border"
            >
              <div className="flex items-center justify-between pb-2 border-b border-border/50">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                  Ticket Check Simulator
                </span>
                <button
                  onClick={() => setShowScannerPreview(false)}
                  className="text-xs font-semibold px-2 py-1 text-muted-foreground hover:text-foreground cursor-pointer"
                >
                  Close
                </button>
              </div>

              {/* Big Green Verification Checkmark (Matching Screen 6 from Performert.jpg.jpeg) */}
              <div className="w-24 h-24 mx-auto rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center border-4 border-emerald-200">
                <Check className="w-14 h-14" strokeWidth={3} />
              </div>

              <div>
                <h4 className="text-xl font-bold text-foreground">Valid Ticket</h4>
                <p className="text-xs text-muted-foreground mt-1 font-mono">{ticketId}</p>
              </div>

              <div className="bg-muted/30 rounded-2xl p-4 text-xs space-y-2 text-left border border-border/50">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Performer Ticket:</span>
                  <span className="font-bold text-foreground">{chosenCategory === "Performer" ? "1" : "0"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Audience Ticket:</span>
                  <span className="font-bold text-foreground">{audienceCount}</span>
                </div>
                <div className="flex justify-between pt-2 border-t border-border/40">
                  <span className="text-muted-foreground">Name:</span>
                  <span className="font-semibold text-foreground">{fullName || "Attendee"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Mobile:</span>
                  <span className="font-semibold text-foreground">{phone || "Not provided"}</span>
                </div>
              </div>

              <Button
                onClick={() => setShowScannerPreview(false)}
                className="w-full rounded-full font-bold h-12 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                Proceed
              </Button>
            </motion.div>
          </div>
        )}

        {/* =========================================================================
            STICKY BOTTOM BOOKING BAR (Matching Event Page.png)
           ========================================================================= */}
        {step === "details" && (
          <div className="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-zinc-200 shadow-[0_-4px_20px_rgba(0,0,0,0.06)] no-print">
            <div className="max-w-3xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
              <div>
                <p className="text-base sm:text-lg font-extrabold text-zinc-950 leading-tight">
                  {event.price ||
                    (event.audiencePrice === 0 && event.performerPrice === 0
                      ? "Free Entry"
                      : `₹${Math.min(
                          event.audiencePrice ?? 0,
                          event.performerPrice ?? 0
                        )} onwards`)}
                </p>
                <p className="text-xs font-semibold text-amber-600 mt-0.5">
                  {event.tag || "Filling Fast"}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowCategorySheet(true)}
                className="px-7 sm:px-9 h-11 rounded-xl bg-[#3B0764] hover:bg-[#2E054E] text-white text-sm font-semibold shadow-sm transition-colors cursor-pointer"
              >
                Book Now
              </button>
            </div>
          </div>
        )}

        {/* =========================================================================
            CHOOSE CATEGORY BOTTOM SHEET (Matching Bottom Sheet when click on Book now.png)
           ========================================================================= */}
        {showCategorySheet && (
          <div
            className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
            onClick={() => setShowCategorySheet(false)}
          >
            <div
              className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl px-6 pt-3 pb-7 space-y-5 shadow-2xl animate-in slide-in-from-bottom-4 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1 rounded-full bg-zinc-300 mx-auto" />

              <h3 className="text-2xl font-extrabold text-zinc-950 text-center tracking-tight">
                Choose Category
              </h3>

              <div className="space-y-4">
                <button
                  type="button"
                  onClick={() => handleSelectCategory("Performer")}
                  className="w-full h-14 rounded-2xl bg-[#3B0764] hover:bg-[#2E054E] text-white font-bold text-base flex items-center justify-center relative px-5 shadow-sm transition-colors cursor-pointer"
                >
                  <span>Performer</span>
                  <span className="absolute right-5 text-xs font-semibold text-white/85">
                    {event.performerPrice === 0 ? "Free" : `₹${event.performerPrice}`}
                  </span>
                </button>

                <div className="relative flex items-center justify-center">
                  <div className="absolute inset-x-0 border-t border-zinc-200" />
                  <span className="relative px-3 bg-white text-xs font-medium text-zinc-500">
                    Or
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => handleSelectCategory("Audience")}
                  className="w-full h-14 rounded-2xl bg-[#0B0B0C] hover:bg-zinc-900 text-white font-bold text-base flex items-center justify-center relative px-5 shadow-sm transition-colors cursor-pointer"
                >
                  <span>Audience</span>
                  <span className="absolute right-5 text-xs font-semibold text-white/80">
                    {event.audiencePrice === 0 ? "Free" : `₹${event.audiencePrice}`}
                  </span>
                </button>
              </div>

              <div className="pt-1 flex items-center justify-center gap-2 text-xs text-zinc-600">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  Instant Digital Pass · <strong className="text-zinc-950">OnFocus Verified</strong>
                </span>
              </div>
            </div>
          </div>
        )}

        {/* =========================================================================
            TERMS & CONDITIONS SHEET (Matching T&C.png)
           ========================================================================= */}
        {showTermsSheet && (
          <div
            className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 no-print"
            onClick={() => setShowTermsSheet(false)}
          >
            <div
              className="bg-white w-full max-w-md rounded-t-3xl sm:rounded-3xl px-6 pt-3 pb-6 flex flex-col max-h-[85vh] shadow-2xl animate-in slide-in-from-bottom-4 duration-200"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="w-12 h-1 rounded-full bg-zinc-300 mx-auto shrink-0" />

              <h3 className="text-xl font-extrabold text-zinc-950 text-center tracking-tight mt-3 mb-4 shrink-0">
                Term & Conditions
              </h3>

              <div className="flex-1 overflow-y-auto space-y-5 pr-1 text-xs sm:text-sm text-zinc-700 leading-relaxed">
                {(() => {
                  const eventPerf: TermItem[] = (event.performerTerms || []).map((line, i) => ({
                    id: `sheet-perf-${i}`,
                    audienceType: "performer",
                    content: line,
                  }));
                  const eventAud: TermItem[] = (event.audienceTerms || []).map((line, i) => ({
                    id: `sheet-aud-${i}`,
                    audienceType: "audience",
                    content: line,
                  }));
                  const perfList = [...eventPerf, ...roleTerms.performer];
                  const audList = [...eventAud, ...roleTerms.audience];

                  const legacyGuidelines: TermItem[] =
                    perfList.length === 0 && audList.length === 0 && event.guidelines?.length
                      ? event.guidelines.map((line, i) => ({
                          id: `sheet-legacy-${i}`,
                          audienceType: "performer",
                          content: line,
                        }))
                      : [];

                  return (
                    <>
                      {(perfList.length > 0 || legacyGuidelines.length > 0) && (
                        <div className="space-y-2">
                          <h4 className="font-bold italic text-zinc-950 text-sm">
                            For Performers:
                          </h4>
                          <ul className="space-y-2 pl-4 list-disc">
                            {[...perfList, ...legacyGuidelines].map((term) => (
                              <li key={term.id}>
                                {term.title ? (
                                  <>
                                    <strong className="text-zinc-900">{term.title}: </strong>
                                    {term.content}
                                  </>
                                ) : (
                                  term.content
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {audList.length > 0 && (
                        <div className="space-y-2">
                          <h4 className="font-bold italic text-zinc-950 text-sm">
                            For Audience:
                          </h4>
                          <ul className="space-y-2 pl-4 list-disc">
                            {audList.map((term) => (
                              <li key={term.id}>
                                {term.title ? (
                                  <>
                                    <strong className="text-zinc-900">{term.title}: </strong>
                                    {term.content}
                                  </>
                                ) : (
                                  term.content
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {perfList.length === 0 && audList.length === 0 && legacyGuidelines.length === 0 && (
                        <p className="text-xs text-zinc-500 text-center py-4">
                          Standard OnFocus event entry rules and venue guidelines apply.
                        </p>
                      )}
                    </>
                  );
                })()}
              </div>

              <button
                type="button"
                onClick={() => setShowTermsSheet(false)}
                className="mt-5 w-full h-12 rounded-xl bg-zinc-950 hover:bg-zinc-900 text-white text-sm font-semibold transition-colors shrink-0 cursor-pointer"
              >
                Okay, Got it
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
