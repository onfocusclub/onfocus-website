"use client";

import { XIcon, TicketIcon } from "./Icons";

export default function BookingDetailsModal({ isOpen, booking, onClose }) {
  if (!isOpen || !booking) return null;

  const ticketCode = booking.ticketCode || booking.ticket_code || "—";
  const eventTitle = booking.eventTitle || booking.event_title || "—";
  const ticketType = booking.ticketType || booking.ticket_type || "Audience";
  const customerName = booking.customerName || booking.customer_name || "—";
  const customerPhone = booking.customerPhone || booking.customer_phone || "—";
  const customerEmail = booking.customerEmail || booking.customer_email || "—";
  const city = booking.city || "—";
  const performanceType = booking.performanceType || booking.performance_type;
  const companionOption = booking.companionOption || booking.companion_option;
  const performerCount = booking.performerCount ?? booking.performer_count ?? 0;
  const audienceCount = booking.audienceCount ?? booking.audience_count ?? 0;
  const attendedBefore = booking.attendedBefore || booking.attended_before || "—";
  const amount = booking.amount ?? 0;
  const discountAmount = booking.discountAmount ?? booking.discount_amount ?? 0;
  const couponCode = booking.couponCode || booking.coupon_code;
  const gatewayOrderOrTxnId =
    booking.payuTxnid ||
    booking.payu_txnid ||
    booking.razorpayOrderId ||
    booking.razorpay_order_id;
  const gatewayPaymentId =
    booking.payuMihpayid ||
    booking.payu_mihpayid ||
    booking.razorpayPaymentId ||
    booking.razorpay_payment_id;
  const paymentGatewayName =
    booking.paymentGateway ||
    booking.payment_gateway ||
    (booking.razorpayPaymentId || booking.razorpay_payment_id ? "razorpay" : "payu");
  const idempotencyKey = booking.idempotencyKey || booking.idempotency_key;
  const status = booking.status || "created";
  const checkedIn = Boolean(booking.checkedIn ?? booking.checked_in);
  const checkedInAt = booking.checkedInAt || booking.checked_in_at;
  const checkedInBy = booking.checkedInBy || booking.checked_in_by;
  const createdAt = booking.createdAt || booking.created_at;

  const formatDateTime = (val) => {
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
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-xl my-8 overflow-hidden shadow-2xl border border-zinc-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50/50">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-zinc-900 text-white flex items-center justify-center shrink-0">
              <TicketIcon className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base font-bold text-zinc-950 font-sans">
                  Registration & Ticket Details
                </h2>
                <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-zinc-100 border border-zinc-200 text-zinc-900">
                  {ticketCode}
                </span>
              </div>
              <p className="text-xs text-zinc-500 mt-0.5">
                Booked on {formatDateTime(createdAt)}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 space-y-5 max-h-[80vh] overflow-y-auto text-xs">
          {/* Event & Status Banner */}
          <div className="p-4 rounded-xl bg-zinc-50 border border-zinc-200/80 flex items-start justify-between gap-4">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Event
              </div>
              <div className="text-sm font-bold text-zinc-950 mt-0.5">{eventTitle}</div>
              <div className="mt-2 flex items-center gap-2">
                <span
                  className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                    ticketType.toLowerCase() === "performer"
                      ? "bg-zinc-900 text-white"
                      : "bg-zinc-200/80 text-zinc-800"
                  }`}
                >
                  {ticketType}
                </span>
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                    status === "paid"
                      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                      : status === "failed"
                      ? "bg-red-50 text-red-700 border-red-200"
                      : status === "submitted"
                      ? "bg-sky-50 text-sky-700 border-sky-200"
                      : "bg-amber-50 text-amber-700 border-amber-200"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      status === "paid"
                        ? "bg-emerald-500"
                        : status === "failed"
                        ? "bg-red-500"
                        : status === "submitted"
                        ? "bg-sky-500"
                        : "bg-amber-500"
                    }`}
                  />
                  {status === "paid"
                    ? "Paid & Confirmed"
                    : status === "failed"
                    ? "Failed"
                    : status === "submitted"
                    ? "Form Submitted (Awaiting Payment)"
                    : "Payment Initiated"}
                </span>
                {checkedIn && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-600 text-white">
                    Entered · {formatDateTime(checkedInAt)}
                  </span>
                )}
              </div>
            </div>

            <div className="text-right shrink-0">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Amount Paid
              </div>
              <div className="text-xl font-extrabold text-zinc-950 mt-0.5">
                {amount === 0 ? "Free" : `₹${amount}`}
              </div>
              {discountAmount > 0 && (
                <div className="text-[11px] text-emerald-600 font-medium mt-0.5">
                  -₹{discountAmount} ({couponCode || "Coupon"})
                </div>
              )}
            </div>
          </div>

          {/* Registrant Contact Details */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2.5">
              1. Registrant Contact Information
            </h3>
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl border border-zinc-200/80 bg-white">
              <div>
                <span className="text-zinc-400 block text-[11px]">Full Name</span>
                <span className="font-semibold text-zinc-900">{customerName}</span>
              </div>
              <div>
                <span className="text-zinc-400 block text-[11px]">Mobile / WhatsApp</span>
                <span className="font-semibold text-zinc-900">{customerPhone}</span>
              </div>
              <div>
                <span className="text-zinc-400 block text-[11px]">Email Address</span>
                <span className="font-medium text-zinc-800 break-all">{customerEmail || "—"}</span>
              </div>
              <div>
                <span className="text-zinc-400 block text-[11px]">City</span>
                <span className="font-medium text-zinc-800">{city || "—"}</span>
              </div>
            </div>
          </div>

          {/* Collected Form Questionnaire Data */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2.5">
              2. Collected Registration Data
            </h3>
            <div className="grid grid-cols-2 gap-3 p-4 rounded-xl border border-zinc-200/80 bg-white">
              <div>
                <span className="text-zinc-400 block text-[11px]">Performer Slots</span>
                <span className="font-bold text-zinc-900">{performerCount}</span>
              </div>
              <div>
                <span className="text-zinc-400 block text-[11px]">Audience Passes</span>
                <span className="font-bold text-zinc-900">{audienceCount}</span>
              </div>
              {ticketType.toLowerCase() === "performer" && (
                <div className="col-span-2">
                  <span className="text-zinc-400 block text-[11px]">Performance Category / Act</span>
                  <span className="font-semibold text-zinc-900">{performanceType || "—"}</span>
                </div>
              )}
              <div>
                <span className="text-zinc-400 block text-[11px]">Bringing Family / Friends</span>
                <span className="font-medium text-zinc-800">{companionOption || "—"}</span>
              </div>
              <div>
                <span className="text-zinc-400 block text-[11px]">Attended OnFocus Before?</span>
                <span className="font-medium text-zinc-800">{attendedBefore}</span>
              </div>
            </div>
          </div>

          {/* PayU & Transaction Metadata */}
          <div>
            <h3 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2.5">
              3. Payment & Gateway References
            </h3>
            <div className="p-4 rounded-xl border border-zinc-200/80 bg-zinc-50/70 space-y-2 font-mono text-[11px]">
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">Gateway:</span>
                <span className="text-zinc-900 font-semibold uppercase">{paymentGatewayName}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">PayU Txn / Order ID:</span>
                <span className="text-zinc-900 font-semibold">{gatewayOrderOrTxnId || "—"}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">PayU Mihpayid / Payment ID:</span>
                <span className="text-zinc-900 font-semibold">{gatewayPaymentId || "—"}</span>
              </div>
              <div className="flex justify-between gap-2">
                <span className="text-zinc-500">Idempotency Key:</span>
                <span className="text-zinc-700 truncate max-w-[260px]">{idempotencyKey || "—"}</span>
              </div>
              {checkedIn && (
                <div className="flex justify-between gap-2 pt-2 border-t border-zinc-200/80 text-emerald-700 font-sans">
                  <span>Gate Check-In:</span>
                  <span className="font-semibold">
                    Entered at {formatDateTime(checkedInAt)}
                    {checkedInBy ? ` by ${checkedInBy}` : ""}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-200 bg-zinc-50/50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
