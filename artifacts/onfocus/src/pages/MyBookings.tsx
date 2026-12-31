import { useState, useEffect, useCallback, useMemo } from "react";
import { Link } from "wouter";
import {
  Ticket,
  Calendar,
  Clock,
  MapPin,
  Search,
  RefreshCw,
  Download,
  QrCode,
  CheckCircle2,
  Mic,
  User,
  Phone,
  Mail,
  X,
  ArrowRight,
  Lock,
  Sparkles,
  Check,
  AlertCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuth } from "@/context/AuthContext";
import { TicketQrSvg } from "@/components/TicketQrSvg";

const API_BASE = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

type EnrichedEventInfo = {
  id: number;
  slug: string;
  title: string;
  category: string;
  date: string;
  time: string;
  displayDate?: string | null;
  venue: string;
  address?: string | null;
  city: string;
  image?: string | null;
  bannerImage?: string | null;
  performerPrice?: number;
  audiencePrice?: number;
} | null;

export type UserBooking = {
  id: number;
  idempotencyKey: string;
  eventId: string;
  eventTitle: string;
  ticketType: string;
  customerName: string;
  customerEmail?: string | null;
  customerPhone: string;
  city?: string | null;
  performanceType?: string | null;
  companionOption?: string | null;
  performerCount: number;
  audienceCount: number;
  attendedBefore?: string | null;
  amount: number;
  currency: string;
  discountAmount: number;
  couponCode?: string | null;
  paymentGateway?: string | null;
  payuTxnid?: string | null;
  payuMihpayid?: string | null;
  razorpayOrderId?: string | null;
  razorpayPaymentId?: string | null;
  razorpaySignature?: string | null;
  status: string;
  ticketCode: string;
  checkedIn: boolean;
  checkedInAt?: string | null;
  checkedInBy?: string | null;
  createdAt: string;
  updatedAt: string;
  event?: EnrichedEventInfo;
};

function formatDateTime(val?: string | null) {
  if (!val) return "—";
  try {
    return new Date(val).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(val);
  }
}

function StatusBadge({ status }: { status: string }) {
  const s = (status || "created").toLowerCase();
  if (s === "paid") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
        Confirmed & Paid
      </span>
    );
  }
  if (s === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-red-50 text-red-700 border border-red-200">
        <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
        Payment Failed
      </span>
    );
  }
  if (s === "submitted") {
    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
        <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
        Form Submitted
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
      <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
      Payment Pending
    </span>
  );
}

export function MyBookings() {
  const { user, isLoading: isAuthLoading, openModal } = useAuth();

  const [bookings, setBookings] = useState<UserBooking[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [fetchError, setFetchError] = useState("");

  // Filters & search
  const [statusFilter, setStatusFilter] = useState<"all" | "paid" | "pending" | "checked_in">("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Optional Ticket ID / Phone lookup so user can also find bookings made under a phone or different email
  const [showFindForm, setShowFindForm] = useState(false);
  const [lookupInput, setLookupInput] = useState("");
  const [activeLookupParam, setActiveLookupParam] = useState<{ phone?: string; ticketCode?: string }>({});

  // Modals
  const [selectedDetailsBooking, setSelectedDetailsBooking] = useState<UserBooking | null>(null);
  const [selectedPassBooking, setSelectedPassBooking] = useState<UserBooking | null>(null);
  const [copiedPassCode, setCopiedPassCode] = useState(false);

  const loadBookings = useCallback(async () => {
    const email = user?.email?.trim() || "";
    const phone = activeLookupParam.phone || "";
    const ticketCode = activeLookupParam.ticketCode || "";

    if (!email && !phone && !ticketCode) {
      setBookings([]);
      return;
    }

    setIsLoading(true);
    setFetchError("");

    try {
      const params = new URLSearchParams();
      if (email) params.set("email", email);
      if (phone) params.set("phone", phone);
      if (ticketCode) params.set("ticketCode", ticketCode);

      const res = await fetch(`${API_BASE}/api/payments/my-bookings?${params.toString()}`);
      const data = await res.json();

      if (!res.ok) {
        throw new Error(data?.error || "Failed to load your bookings.");
      }

      setBookings(Array.isArray(data?.bookings) ? data.bookings : []);
    } catch (err: any) {
      setFetchError(err?.message || "Unable to fetch your bookings right now.");
    } finally {
      setIsLoading(false);
    }
  }, [user?.email, activeLookupParam]);

  useEffect(() => {
    if (!isAuthLoading && (user?.email || activeLookupParam.phone || activeLookupParam.ticketCode)) {
      loadBookings();
    }
  }, [isAuthLoading, user?.email, activeLookupParam, loadBookings]);

  const handleFindByCodeOrPhone = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = lookupInput.trim();
    if (!raw) {
      setActiveLookupParam({});
      return;
    }
    if (/^OF-/i.test(raw)) {
      setActiveLookupParam({ ticketCode: raw.toUpperCase() });
    } else {
      setActiveLookupParam({ phone: raw });
    }
  };

  const filteredBookings = useMemo(() => {
    return bookings.filter((b) => {
      const statusLower = (b.status || "created").toLowerCase();
      if (statusFilter === "paid" && statusLower !== "paid") return false;
      if (statusFilter === "pending" && statusLower === "paid") return false;
      if (statusFilter === "checked_in" && !b.checkedIn) return false;

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = [
          b.ticketCode,
          b.eventTitle,
          b.ticketType,
          b.customerName,
          b.customerPhone,
          b.customerEmail,
          b.city,
          b.performanceType,
          b.event?.venue,
          b.event?.city,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });
  }, [bookings, statusFilter, searchQuery]);

  // Stats
  const stats = useMemo(() => {
    const paidList = bookings.filter((b) => (b.status || "").toLowerCase() === "paid");
    const checkedInList = paidList.filter((b) => Boolean(b.checkedIn));
    const totalSpent = paidList.reduce((acc, b) => acc + (Number(b.amount) || 0), 0);
    return {
      total: bookings.length,
      confirmed: paidList.length,
      checkedIn: checkedInList.length,
      totalSpent,
    };
  }, [bookings]);

  const handleSharePass = async (booking: UserBooking) => {
    const text = `My ${booking.ticketType} Pass for ${booking.eventTitle} on OnFocus! Ticket ID: ${booking.ticketCode}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: `${booking.eventTitle} Pass`, text });
      } else {
        await navigator.clipboard.writeText(text);
        setCopiedPassCode(true);
        setTimeout(() => setCopiedPassCode(false), 2500);
      }
    } catch {
      // ignore cancelled share
    }
  };

  if (isAuthLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background pt-24">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-foreground border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-muted-foreground font-medium">Loading your bookings...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background pt-28 pb-24">
      {/* Main Page Content (hidden when printing a QR ticket pass modal) */}
      <div
        className={`container mx-auto px-6 md:px-8 max-w-5xl space-y-8 ${selectedPassBooking ? "no-print" : ""
          }`}
      >
        {/* Header Section (matching Dashboard.tsx typography & spacing) */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-2">
              My Bookings
            </p>
            <h1 className="text-3xl md:text-4xl font-bold text-foreground tracking-tight">
              Your Event Passes & Bookings
            </h1>
            <p className="mt-2 text-muted-foreground text-sm">
              {user
                ? `Showing event registrations, payment status, and QR passes for ${user.email}.`
                : "Sign in to view all bookings from your account, or look up a pass by Ticket ID or mobile number."}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0 flex-wrap">
            {user && (
              <Button
                type="button"
                variant="outline"
                onClick={loadBookings}
                disabled={isLoading}
                className="rounded-full h-10 px-4 text-xs font-semibold gap-2 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
                <span>Refresh</span>
              </Button>
            )}
            <Button asChild className="rounded-full h-10 px-5 text-xs font-semibold shadow-none">
              <Link href="/#events">Browse Events</Link>
            </Button>
          </div>
        </div>

        {/* Unauthenticated Sign-in Prompt Card */}
        {!user && (
          <div className="bg-white rounded-2xl border border-border shadow-sm p-8 sm:p-10 text-center space-y-5">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto">
              <Ticket className="w-5 h-5 text-foreground" />
            </div>
            <div className="max-w-md mx-auto space-y-1.5">
              <h2 className="text-lg font-bold text-foreground">
                Sign in to access your bookings
              </h2>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Log in with the account you used during registration to automatically view your Performer & Audience passes, QR tickets, and check-in history.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
              <Button
                type="button"
                onClick={openModal}
                className="rounded-full px-8 h-11 text-sm font-semibold shadow-none cursor-pointer"
              >
                Login / Sign Up
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => setShowFindForm((v) => !v)}
                className="rounded-full px-6 h-11 text-sm font-semibold cursor-pointer"
              >
                Find by Ticket ID or Mobile
              </Button>
            </div>
          </div>
        )}

        {/* Find Booking Helper (available both logged-in if booked with another email/phone & logged-out) */}
        {(user || showFindForm) && (
          <div className="bg-white rounded-2xl border border-border shadow-sm p-4 sm:p-5 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs text-muted-foreground">
                {user ? (
                  <>
                    Missing a pass booked under another email? Search by{" "}
                    <span className="font-semibold text-foreground">Ticket ID</span> (e.g.{" "}
                    <span className="font-mono">OF-123456</span>) or{" "}
                    <span className="font-semibold text-foreground">10-digit Mobile Number</span>.
                  </>
                ) : (
                  <span>Enter your Ticket ID (OF-XXXXXX) or registered 10-digit mobile number:</span>
                )}
              </div>
              {activeLookupParam.phone || activeLookupParam.ticketCode ? (
                <button
                  type="button"
                  onClick={() => {
                    setLookupInput("");
                    setActiveLookupParam({});
                  }}
                  className="text-xs font-semibold text-foreground underline underline-offset-4 self-start sm:self-auto cursor-pointer"
                >
                  Reset extra lookup
                </button>
              ) : null}
            </div>

            <form onSubmit={handleFindByCodeOrPhone} className="flex gap-2.5">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  type="text"
                  value={lookupInput}
                  onChange={(e) => setLookupInput(e.target.value)}
                  placeholder="Enter Ticket ID (OF-771047) or Mobile Number..."
                  className="pl-10 rounded-xl h-10 text-xs sm:text-sm"
                />
              </div>
              <Button
                type="submit"
                variant="secondary"
                className="rounded-xl h-10 px-5 text-xs font-semibold cursor-pointer shrink-0"
              >
                Find Booking
              </Button>
            </form>
          </div>
        )}

        {/* Summary Cards + Search/Filter Bar (when user has bookings or is logged in) */}
        {(user || bookings.length > 0) && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white rounded-2xl border border-border shadow-sm p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Total Bookings
                </p>
                <p className="text-3xl font-bold text-foreground mt-1.5">{stats.total}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  All registrations & passes
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-border shadow-sm p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Confirmed Passes
                </p>
                <p className="text-3xl font-bold text-emerald-600 mt-1.5">{stats.confirmed}</p>
                <p className="text-xs text-muted-foreground mt-1">
                  {stats.checkedIn} already checked in at venue
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-border shadow-sm p-6">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Total Amount Paid
                </p>
                <p className="text-3xl font-bold text-foreground mt-1.5">
                  ₹{stats.totalSpent.toLocaleString("en-IN")}
                </p>
                <p className="text-xs text-muted-foreground mt-1">
                  Verified transactions
                </p>
              </div>
            </div>

            {/* Filter Pills & Local Search */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                {[
                  { id: "all", label: `All (${bookings.length})` },
                  { id: "paid", label: `Confirmed (${stats.confirmed})` },
                  {
                    id: "pending",
                    label: `Pending (${bookings.length - stats.confirmed})`,
                  },
                  { id: "checked_in", label: `Checked In (${stats.checkedIn})` },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setStatusFilter(tab.id as any)}
                    className={`px-4 py-2 rounded-full text-xs font-semibold transition-all cursor-pointer ${statusFilter === tab.id
                      ? "bg-foreground text-background shadow-xs"
                      : "bg-white text-muted-foreground hover:text-foreground border border-border"
                      }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search className="w-4 h-4 text-muted-foreground absolute left-3.5 top-1/2 -translate-y-1/2" />
                <Input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter by event, ticket ID, city..."
                  className="pl-10 rounded-full h-10 text-xs bg-white"
                />
              </div>
            </div>
          </>
        )}

        {/* Error Alert */}
        {fetchError && (
          <div className="bg-red-50 border border-red-200 rounded-2xl p-4 flex items-center gap-3 text-xs text-red-700 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{fetchError}</span>
          </div>
        )}

        {/* Bookings List */}
        {isLoading ? (
          <div className="bg-white rounded-2xl border border-border shadow-sm p-14 text-center space-y-3">
            <div className="w-7 h-7 border-2 border-foreground border-t-transparent rounded-full animate-spin mx-auto" />
            <p className="text-sm text-muted-foreground">Fetching your bookings...</p>
          </div>
        ) : (user || activeLookupParam.phone || activeLookupParam.ticketCode) &&
          filteredBookings.length === 0 ? (
          <div className="bg-white rounded-2xl border border-border shadow-sm p-12 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mx-auto">
              <Ticket className="w-5 h-5 text-muted-foreground" />
            </div>
            <div className="space-y-1 max-w-sm mx-auto">
              <h3 className="text-base font-bold text-foreground">
                {bookings.length === 0 ? "No bookings found yet" : "No matching bookings"}
              </h3>
              <p className="text-xs text-muted-foreground leading-relaxed">
                {bookings.length === 0
                  ? "Once you register for an OnFocus event as a Performer or Audience member, your pass and full booking details will show up right here."
                  : "Try clearing your search or switching the status filter above."}
              </p>
            </div>
            <Button asChild className="rounded-full px-7 h-10 text-xs font-semibold shadow-none">
              <Link href="/#events">Explore Live Events</Link>
            </Button>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredBookings.map((b) => {
              const isPaid = (b.status || "").toLowerCase() === "paid";
              const isPerformer = (b.ticketType || "").toLowerCase() === "performer";
              const totalPasses = (b.performerCount || 0) + (b.audienceCount || 0);
              const eventSlugOrId = b.event?.slug || b.eventId;
              const eventThumb = b.event?.image || "/tiket/audience logo.jpg";
              const eventDate = b.event?.displayDate || b.event?.date;
              const eventTime = b.event?.time;
              const eventVenue = [b.event?.venue, b.event?.city || b.city]
                .filter(Boolean)
                .join(", ");

              return (
                <div
                  key={b.id}
                  className="bg-white rounded-2xl border border-border shadow-sm overflow-hidden transition-all hover:shadow-md"
                >
                  <div className="p-5 sm:p-6 space-y-5">
                    {/* Top Row: Event Poster + Event Info + Status Badges + Amount */}
                    <div className="flex flex-col sm:flex-row gap-4 sm:items-start justify-between">
                      <div className="flex gap-4 min-w-0">
                        <div className="w-20 h-24 sm:w-24 sm:h-28 rounded-xl overflow-hidden border border-border/80 bg-muted shrink-0">
                          <img
                            src={eventThumb}
                            onError={(e) => {
                              (e.currentTarget as HTMLImageElement).src = "/tiket/audience logo.jpg";
                            }}
                            alt={b.eventTitle}
                            className="w-full h-full object-cover"
                          />
                        </div>

                        <div className="min-w-0 space-y-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-muted text-foreground border border-border">
                              {b.ticketCode}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${isPerformer
                                ? "bg-foreground text-background"
                                : "bg-muted text-foreground border border-border"
                                }`}
                            >
                              {isPerformer ? (
                                <Mic className="w-3 h-3" />
                              ) : (
                                <Ticket className="w-3 h-3" />
                              )}
                              <span>{b.ticketType} Pass</span>
                            </span>
                            <StatusBadge status={b.status} />
                            {b.checkedIn && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-600 text-white">
                                <CheckCircle2 className="w-3 h-3" />
                                <span>Entered · {formatDateTime(b.checkedInAt)}</span>
                              </span>
                            )}
                          </div>

                          <h3 className="text-lg sm:text-xl font-bold text-foreground tracking-tight leading-snug">
                            {b.eventTitle}
                          </h3>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                            {eventDate && (
                              <span className="inline-flex items-center gap-1.5">
                                <Calendar className="w-3.5 h-3.5" />
                                <span>{eventDate}</span>
                              </span>
                            )}
                            {eventTime && (
                              <span className="inline-flex items-center gap-1.5">
                                <Clock className="w-3.5 h-3.5" />
                                <span>{eventTime}</span>
                              </span>
                            )}
                            {eventVenue && (
                              <span className="inline-flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5" />
                                <span>{eventVenue}</span>
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="sm:text-right shrink-0 flex sm:flex-col items-center sm:items-end justify-between border-t sm:border-t-0 pt-3 sm:pt-0 border-border/50">
                        <div>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground block">
                            Total Paid
                          </span>
                          <span className="text-2xl font-bold text-foreground">
                            {b.amount === 0 ? "Free" : `₹${b.amount.toLocaleString("en-IN")}`}
                          </span>
                        </div>
                        {b.discountAmount > 0 && (
                          <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full mt-1">
                            Saved ₹{b.discountAmount} ({b.couponCode || "Promo"})
                          </span>
                        )}
                      </div>
                    </div>

                    {/* All Booking Details Grid */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-muted/30 border border-border/60 rounded-xl p-4 text-xs">
                      <div>
                        <span className="text-[11px] text-muted-foreground block">Booked By</span>
                        <span className="font-semibold text-foreground mt-0.5 block truncate">
                          {b.customerName}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-muted-foreground block">Mobile / WhatsApp</span>
                        <span className="font-semibold text-foreground mt-0.5 block">
                          {b.customerPhone}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-muted-foreground block">Entry Passes</span>
                        <span className="font-semibold text-foreground mt-0.5 block">
                          {b.performerCount > 0 ? `${b.performerCount} Performer` : ""}
                          {b.performerCount > 0 && b.audienceCount > 0 ? " + " : ""}
                          {b.audienceCount > 0 ? `${b.audienceCount} Audience` : ""}
                          {totalPasses === 0 ? "0 passes" : ""}
                        </span>
                      </div>
                      <div>
                        <span className="text-[11px] text-muted-foreground block">Booked On</span>
                        <span className="font-medium text-foreground mt-0.5 block">
                          {formatDateTime(b.createdAt)}
                        </span>
                      </div>

                      {isPerformer && b.performanceType && (
                        <div>
                          <span className="text-[11px] text-muted-foreground block">Performance Category</span>
                          <span className="font-semibold text-foreground mt-0.5 block truncate">
                            {b.performanceType}
                          </span>
                        </div>
                      )}
                      {b.companionOption && (
                        <div>
                          <span className="text-[11px] text-muted-foreground block">Companions</span>
                          <span className="font-medium text-foreground mt-0.5 block truncate">
                            {b.companionOption}
                          </span>
                        </div>
                      )}
                      {b.attendedBefore && (
                        <div>
                          <span className="text-[11px] text-muted-foreground block">Past Attendee</span>
                          <span className="font-medium text-foreground mt-0.5 block">
                            {b.attendedBefore}
                          </span>
                        </div>
                      )}
                      <div>
                        <span className="text-[11px] text-muted-foreground block">Payment Ref</span>
                        <span className="font-mono text-[11px] font-medium text-foreground mt-0.5 block truncate">
                          {b.payuMihpayid ||
                            b.razorpayPaymentId ||
                            (isPaid && b.amount === 0 ? "FREE-RSVP" : "—")}
                        </span>
                      </div>
                    </div>

                    {/* Card Footer Actions */}
                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        {isPaid ? (
                          <Button
                            type="button"
                            onClick={() => setSelectedPassBooking(b)}
                            className="rounded-full h-10 px-5 text-xs font-semibold bg-foreground text-background hover:bg-foreground/90 gap-2 cursor-pointer shadow-none"
                          >
                            <QrCode className="w-3.5 h-3.5" />
                            <span>View QR Pass & Download</span>
                          </Button>
                        ) : (
                          <Button
                            asChild
                            className="rounded-full h-10 px-5 text-xs font-semibold bg-foreground text-background hover:bg-foreground/90 gap-2 shadow-none"
                          >
                            <Link href={`/event/${eventSlugOrId}`}>
                              <span>Complete Booking</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </Link>
                          </Button>
                        )}

                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setSelectedDetailsBooking(b)}
                          className="rounded-full h-10 px-5 text-xs font-semibold cursor-pointer"
                        >
                          View Full Details
                        </Button>
                      </div>

                      <Link
                        href={`/event/${eventSlugOrId}`}
                        className="text-xs font-semibold text-muted-foreground hover:text-foreground inline-flex items-center gap-1 transition-colors"
                      >
                        <span>Event Page</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </Link>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* MODAL 1: FULL BOOKING DETAILS MODAL                                   */}
      {/* ===================================================================== */}
      {selectedDetailsBooking && (
        <div
          className="fixed inset-0 z-[100] overflow-y-auto bg-black/50 backdrop-blur-xs flex items-start justify-center p-4 sm:p-6 no-print"
          onClick={() => setSelectedDetailsBooking(null)}
        >
          <div
            className="bg-white rounded-2xl w-full max-w-xl my-auto overflow-hidden shadow-2xl border border-border animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-border flex items-center justify-between bg-muted/30">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-foreground text-background flex items-center justify-center shrink-0">
                  <Ticket className="w-4 h-4" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-foreground">
                      Booking Details
                    </h2>
                    <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-white border border-border text-foreground">
                      {selectedDetailsBooking.ticketCode}
                    </span>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Booked on {formatDateTime(selectedDetailsBooking.createdAt)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedDetailsBooking(null)}
                className="p-1.5 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5 max-h-[78vh] overflow-y-auto text-xs">
              {/* Event & Status Summary */}
              <div className="p-4 rounded-xl bg-muted/30 border border-border/80 flex items-start justify-between gap-4">
                <div className="space-y-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                    Event
                  </span>
                  <h3 className="text-sm font-bold text-foreground">
                    {selectedDetailsBooking.eventTitle}
                  </h3>
                  <div className="flex items-center gap-2 flex-wrap pt-1">
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-foreground text-background">
                      {selectedDetailsBooking.ticketType}
                    </span>
                    <StatusBadge status={selectedDetailsBooking.status} />
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                    Amount Paid
                  </span>
                  <span className="text-xl font-bold text-foreground">
                    {selectedDetailsBooking.amount === 0
                      ? "Free"
                      : `₹${selectedDetailsBooking.amount}`}
                  </span>
                  {selectedDetailsBooking.discountAmount > 0 && (
                    <span className="block text-[11px] text-emerald-700 font-medium mt-0.5">
                      -₹{selectedDetailsBooking.discountAmount} (
                      {selectedDetailsBooking.couponCode || "Coupon"})
                    </span>
                  )}
                </div>
              </div>

              {/* Gate Entry Banner */}
              <div
                className={`p-4 rounded-xl border flex items-center justify-between gap-3 ${selectedDetailsBooking.checkedIn
                  ? "bg-emerald-50 border-emerald-200"
                  : "bg-muted/20 border-border/80"
                  }`}
              >
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground block">
                    Venue Entry Check-In
                  </span>
                  {selectedDetailsBooking.checkedIn ? (
                    <p className="font-semibold text-emerald-800 mt-0.5">
                      Marked Entered on {formatDateTime(selectedDetailsBooking.checkedInAt)}
                      {selectedDetailsBooking.checkedInBy
                        ? ` (${selectedDetailsBooking.checkedInBy})`
                        : ""}
                    </p>
                  ) : (
                    <p className="text-muted-foreground mt-0.5">
                      Present your QR code at the venue desk when you arrive.
                    </p>
                  )}
                </div>
                {selectedDetailsBooking.checkedIn ? (
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                ) : (
                  <QrCode className="w-5 h-5 text-muted-foreground shrink-0" />
                )}
              </div>

              {/* Contact Info */}
              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Attendee Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl border border-border/80">
                  <div className="flex items-start gap-2">
                    <User className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[11px] text-muted-foreground block">Full Name</span>
                      <span className="font-semibold text-foreground">
                        {selectedDetailsBooking.customerName}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Phone className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[11px] text-muted-foreground block">Mobile / WhatsApp</span>
                      <span className="font-semibold text-foreground">
                        {selectedDetailsBooking.customerPhone}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <Mail className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <span className="text-[11px] text-muted-foreground block">Email</span>
                      <span className="font-medium text-foreground break-all">
                        {selectedDetailsBooking.customerEmail || "—"}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-start gap-2">
                    <MapPin className="w-3.5 h-3.5 text-muted-foreground mt-0.5 shrink-0" />
                    <div>
                      <span className="text-[11px] text-muted-foreground block">City</span>
                      <span className="font-medium text-foreground">
                        {selectedDetailsBooking.city || "—"}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Registration Form Responses */}
              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Pass & Registration Breakdown
                </h4>
                <div className="grid grid-cols-2 gap-3 p-4 rounded-xl border border-border/80">
                  <div>
                    <span className="text-[11px] text-muted-foreground block">Performer Slots</span>
                    <span className="font-bold text-foreground">
                      {selectedDetailsBooking.performerCount}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block">Audience Passes</span>
                    <span className="font-bold text-foreground">
                      {selectedDetailsBooking.audienceCount}
                    </span>
                  </div>
                  {selectedDetailsBooking.ticketType.toLowerCase() === "performer" && (
                    <div className="col-span-2">
                      <span className="text-[11px] text-muted-foreground block">
                        Performance Category / Act
                      </span>
                      <span className="font-semibold text-foreground">
                        {selectedDetailsBooking.performanceType || "—"}
                      </span>
                    </div>
                  )}
                  <div>
                    <span className="text-[11px] text-muted-foreground block">Companions</span>
                    <span className="font-medium text-foreground">
                      {selectedDetailsBooking.companionOption || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-[11px] text-muted-foreground block">
                      Attended OnFocus Before
                    </span>
                    <span className="font-medium text-foreground">
                      {selectedDetailsBooking.attendedBefore || "—"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Payment Gateway Metadata */}
              <div>
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground mb-2">
                  Payment & Transaction References
                </h4>
                <div className="p-4 rounded-xl border border-border/80 bg-muted/20 space-y-2 font-mono text-[11px]">
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Transaction / Order ID:</span>
                    <span className="text-foreground font-semibold">
                      {selectedDetailsBooking.payuTxnid ||
                        selectedDetailsBooking.razorpayOrderId ||
                        "—"}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-muted-foreground">Payment ID:</span>
                    <span className="text-foreground font-semibold">
                      {selectedDetailsBooking.payuMihpayid ||
                        selectedDetailsBooking.razorpayPaymentId ||
                        "—"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-border bg-muted/20 flex items-center justify-end gap-2">
              {(selectedDetailsBooking.status || "").toLowerCase() === "paid" && (
                <Button
                  type="button"
                  onClick={() => {
                    const b = selectedDetailsBooking;
                    setSelectedDetailsBooking(null);
                    setSelectedPassBooking(b);
                  }}
                  className="rounded-full px-5 h-9 text-xs font-semibold cursor-pointer shadow-none gap-1.5"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>Open QR Pass</span>
                </Button>
              )}
              <Button
                type="button"
                variant="outline"
                onClick={() => setSelectedDetailsBooking(null)}
                className="rounded-full px-5 h-9 text-xs font-semibold cursor-pointer"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: DIGITAL QR TICKET PASS (Matches EventDetails /tiket/ UI)    */}
      {/* ===================================================================== */}
      {selectedPassBooking && (
        <div
          className="fixed inset-0 z-[100] overflow-y-auto bg-black/65 backdrop-blur-xs flex items-start justify-center p-4 sm:p-6 print:static print:block print:overflow-visible print:bg-white print:p-0"
          onClick={() => setSelectedPassBooking(null)}
        >
          <div
            className="max-w-md w-full mx-auto my-auto py-2 space-y-4 print:my-0 print:py-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-white no-print">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/15 backdrop-blur-xs px-3 py-1 rounded-full">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Verified Event Pass</span>
              </span>
              <button
                type="button"
                onClick={() => setSelectedPassBooking(null)}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
                aria-label="Close ticket pass"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Ticket Card */}
            <div
              id="onfocus-ticket-card"
              className="bg-white border border-border/80 shadow-xl rounded-2xl overflow-hidden relative"
            >
              {(selectedPassBooking.ticketType || "").toLowerCase() === "performer" ? (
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
                          TOTAL ENTRY:{" "}
                          {(selectedPassBooking.performerCount || 1) +
                            (selectedPassBooking.audienceCount || 0)}
                        </span>
                      </div>

                      <div>
                        <h3 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                          {selectedPassBooking.eventTitle}
                        </h3>
                        <p className="text-xs text-white/85 mt-1">
                          {[
                            selectedPassBooking.event?.displayDate ||
                            selectedPassBooking.event?.date,
                            selectedPassBooking.event?.time,
                            selectedPassBooking.event?.city || selectedPassBooking.city,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="mx-4 sm:mx-5 mt-4 rounded-xl border border-amber-200/90 overflow-hidden grid grid-cols-2 text-[11px] sm:text-xs font-semibold">
                    <div className="bg-[#FEF7DC] text-zinc-900 px-3 py-2 flex items-center justify-center gap-1.5 truncate">
                      <Mic className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                      <span className="truncate">
                        1 Performer Pass (
                        {(selectedPassBooking.performanceType || "Performer")
                          .split("/")[0]
                          .trim()}
                        )
                      </span>
                    </div>
                    <div className="bg-[#FDECB2] text-zinc-900 px-3 py-2 flex items-center justify-center gap-1.5 border-l border-amber-200/90 truncate">
                      <Ticket className="w-3.5 h-3.5 text-amber-800 shrink-0" />
                      <span className="truncate">
                        + {selectedPassBooking.audienceCount} Audience Pass
                        {selectedPassBooking.audienceCount === 1 ? "" : "es"}
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div className="bg-gradient-to-r from-[#1D5AE5] to-[#1748C4] p-5 text-white">
                    <div className="flex items-center gap-4">
                      <div className="w-20 h-24 rounded-xl overflow-hidden border border-white/25 shrink-0 shadow-md bg-black/20">
                        <img
                          src={selectedPassBooking.event?.image || "/tiket/audience logo.jpg"}
                          onError={(e) => {
                            (e.currentTarget as HTMLImageElement).src =
                              "/tiket/audience logo.jpg";
                          }}
                          alt={selectedPassBooking.eventTitle}
                          className="w-full h-full object-cover"
                        />
                      </div>

                      <div className="min-w-0 flex-1 space-y-1.5">
                        <h3 className="text-lg sm:text-xl font-bold tracking-tight text-white leading-snug line-clamp-2">
                          {selectedPassBooking.eventTitle}
                        </h3>
                        <p className="text-xs text-white/85 truncate">
                          {[
                            selectedPassBooking.event?.displayDate ||
                            selectedPassBooking.event?.date,
                            selectedPassBooking.event?.time,
                            selectedPassBooking.event?.city || selectedPassBooking.city,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>

                        <div className="flex items-center justify-between gap-2 pt-1.5 flex-wrap">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-white">
                            <Ticket className="w-3.5 h-3.5" />
                            <span>AUDIENCE PASS</span>
                          </span>
                          <span className="bg-white text-[#1748C4] px-3 py-0.5 rounded-full text-[11px] font-bold uppercase shrink-0 shadow-xs">
                            TOTAL ENTRY: {selectedPassBooking.audienceCount}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="mx-4 sm:mx-5 mt-4 rounded-xl bg-[#EFF4FF] border border-blue-200/80 text-[#1D5AE5] px-4 py-2 text-xs font-semibold flex items-center justify-center gap-2">
                    <Ticket className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {selectedPassBooking.audienceCount} × General Audience Pass · Open Seating
                    </span>
                  </div>
                </>
              )}

              {/* Scannable QR Code */}
              <div className="px-6 pt-5 pb-6 flex flex-col items-center justify-center bg-white">
                <div className="bg-white border border-zinc-200/90 rounded-2xl px-6 py-5 flex flex-col items-center justify-center shadow-sm">
                  <TicketQrSvg value={selectedPassBooking.ticketCode} />
                  <span className="text-[11px] font-mono tracking-wider text-zinc-900 mt-3 uppercase font-bold">
                    SCAN AT ENTRY DESK · ID: {selectedPassBooking.ticketCode}
                  </span>
                </div>
                {selectedPassBooking.checkedIn ? (
                  <p className="text-[11px] font-semibold text-emerald-700 mt-3 text-center">
                    Checked in at {formatDateTime(selectedPassBooking.checkedInAt)}
                  </p>
                ) : (
                  <p className="text-[11px] text-muted-foreground mt-3 text-center">
                    Present this digital QR pass at the entry desk for instant check-in.
                  </p>
                )}
              </div>

              {/* Perforation Divider */}
              <div className="relative flex items-center">
                <div className="w-4 h-7 rounded-r-full bg-zinc-950/60 border-y border-r border-border/80 -ml-px shrink-0 print:bg-white" />
                <div className="flex-1 border-t-2 border-dashed border-zinc-200 mx-1" />
                <div className="w-4 h-7 rounded-l-full bg-zinc-950/60 border-y border-l border-border/80 -mr-px shrink-0 print:bg-white" />
              </div>

              {/* Attendee & Payment Summary */}
              <div className="p-5 sm:p-6 space-y-4">
                {(selectedPassBooking.ticketType || "").toLowerCase() === "performer" ? (
                  <div className="bg-[#F1F5FD] border border-blue-100 rounded-xl p-3.5 grid grid-cols-3 gap-2 text-left">
                    <div className="min-w-0">
                      <span className="text-[11px] text-zinc-500 block">Performer:</span>
                      <span className="text-xs font-bold text-zinc-950 truncate block mt-0.5">
                        {selectedPassBooking.customerName}
                      </span>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[11px] text-zinc-500 block">Category:</span>
                      <span className="text-xs font-bold text-zinc-950 uppercase truncate block mt-0.5">
                        {selectedPassBooking.performanceType || "Performer"}
                      </span>
                    </div>
                    <div className="min-w-0 text-right sm:text-left">
                      <span className="text-[11px] text-zinc-500 block">Mobile:</span>
                      <span className="text-xs font-bold text-zinc-950 truncate block mt-0.5">
                        {selectedPassBooking.customerPhone}
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2 text-xs pb-3 border-b border-zinc-200/80">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Booked By:</span>
                      <span className="font-bold text-zinc-950">
                        {selectedPassBooking.customerName}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Mobile:</span>
                      <span className="font-bold text-zinc-950">
                        {selectedPassBooking.customerPhone}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-zinc-500">Entry Type:</span>
                      <span className="font-bold text-zinc-950">
                        Audience ({selectedPassBooking.audienceCount} Pass
                        {selectedPassBooking.audienceCount === 1 ? "" : "es"})
                      </span>
                    </div>
                  </div>
                )}

                <div className="space-y-2 text-xs">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2">
                    PAYMENT SUMMARY
                  </div>

                  {(selectedPassBooking.ticketType || "").toLowerCase() === "performer" &&
                    selectedPassBooking.event?.performerPrice !== undefined && (
                      <div className="flex items-center justify-between text-zinc-600">
                        <span>
                          Performer Pass (₹{selectedPassBooking.event.performerPrice} ×{" "}
                          {selectedPassBooking.performerCount || 1} unit)
                        </span>
                        <span className="font-semibold text-zinc-900">
                          ₹
                          {(selectedPassBooking.event.performerPrice || 0) *
                            (selectedPassBooking.performerCount || 1)}
                        </span>
                      </div>
                    )}

                  {selectedPassBooking.audienceCount > 0 &&
                    selectedPassBooking.event?.audiencePrice !== undefined && (
                      <div className="flex items-center justify-between text-zinc-600">
                        <span>
                          Audience Pass (₹{selectedPassBooking.event.audiencePrice} ×{" "}
                          {selectedPassBooking.audienceCount} unit
                          {selectedPassBooking.audienceCount === 1 ? "" : "s"})
                        </span>
                        <span className="font-semibold text-zinc-900">
                          ₹
                          {(selectedPassBooking.event.audiencePrice || 0) *
                            selectedPassBooking.audienceCount}
                        </span>
                      </div>
                    )}

                  {selectedPassBooking.discountAmount > 0 && (
                    <div className="flex items-center justify-between text-emerald-600">
                      <span>Discount ({selectedPassBooking.couponCode || "Promo"})</span>
                      <span className="font-semibold">
                        -₹{selectedPassBooking.discountAmount}
                      </span>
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
                        ₹{Number(selectedPassBooking.amount || 0).toFixed(2)}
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

            {/* Pass Modal Actions */}
            <div className="space-y-2.5 no-print">
              <Button
                type="button"
                onClick={() => window.print()}
                className="w-full rounded-xl font-bold h-12 text-sm bg-[#0B0F17] text-white hover:bg-[#161D2B] transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>Download Ticket (PDF)</span>
              </Button>

              <div className="grid grid-cols-2 gap-3">
                <a
                  href={`https://wa.me/?text=${encodeURIComponent(
                    `I booked my ${selectedPassBooking.ticketType} Pass for ${selectedPassBooking.eventTitle} on OnFocus! Ticket ID: ${selectedPassBooking.ticketCode}`
                  )}`}
                  target="_blank"
                  rel="noreferrer"
                  className="h-11 px-4 rounded-xl bg-white border border-border/80 hover:bg-zinc-50 transition-colors text-xs font-semibold text-foreground flex items-center justify-center gap-2 shadow-2xs"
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
                  onClick={() => handleSharePass(selectedPassBooking)}
                  className="h-11 px-4 rounded-xl bg-white border border-border/80 hover:bg-zinc-50 transition-colors text-xs font-semibold text-foreground flex items-center justify-center gap-2 shadow-2xs cursor-pointer"
                >
                  <img
                    src="/tiket/Vector.png"
                    alt="Share"
                    className="w-3.5 h-3.5 object-contain"
                  />
                  <span>{copiedPassCode ? "Pass Copied!" : "Share Pass"}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
