"use client";

import { useState } from "react";
import {
  SearchIcon,
  RefreshIcon,
  DownloadIcon,
  EyeIcon,
  UsersIcon,
} from "./Icons";

export default function TicketSalesTable({
  bookings = [],
  summary = null,
  events = [],
  isLoading = false,
  lastSyncedAt = null,
  onRefresh,
  onViewDetails,
}) {
  const [search, setSearch] = useState("");
  const [selectedEventId, setSelectedEventId] = useState("all");
  const [selectedType, setSelectedType] = useState("all");
  const [selectedStatus, setSelectedStatus] = useState("all");

  // Unique event options combining events table + any bookings
  const eventOptionsMap = new Map();
  events.forEach((ev) => {
    if (ev?.id) eventOptionsMap.set(String(ev.id), ev.title);
    if (ev?.slug && !eventOptionsMap.has(String(ev.slug))) {
      // keep numeric ID primary if available
    }
  });
  bookings.forEach((b) => {
    const eid = String(b.eventId || b.event_id || "");
    const title = b.eventTitle || b.event_title || eid;
    if (eid && !eventOptionsMap.has(eid)) {
      eventOptionsMap.set(eid, title);
    }
  });
  const eventOptions = Array.from(eventOptionsMap.entries());

  const filtered = bookings.filter((b) => {
    const bEventId = String(b.eventId || b.event_id || "");
    const bType = (b.ticketType || b.ticket_type || "").toLowerCase();
    const bStatus = (b.status || "created").toLowerCase();

    if (selectedEventId !== "all" && bEventId !== selectedEventId) {
      return false;
    }
    if (selectedType !== "all" && bType !== selectedType) {
      return false;
    }
    if (selectedStatus !== "all" && bStatus !== selectedStatus) {
      return false;
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = [
        b.ticketCode || b.ticket_code,
        b.customerName || b.customer_name,
        b.customerPhone || b.customer_phone,
        b.customerEmail || b.customer_email,
        b.city,
        b.eventTitle || b.event_title,
        b.performanceType || b.performance_type,
        b.couponCode || b.coupon_code,
        b.payuMihpayid || b.payu_mihpayid,
        b.payuTxnid || b.payu_txnid,
        b.razorpayPaymentId || b.razorpay_payment_id,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const eventBreakdown = summary?.eventBreakdown || [];

  const formatDate = (val) => {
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

  const handleExportCsv = () => {
    if (filtered.length === 0) return;

    const escapeCsv = (val) => {
      const str = val === null || val === undefined ? "" : String(val);
      if (str.includes(",") || str.includes('"') || str.includes("\n")) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      "Ticket Code",
      "Event",
      "Category",
      "Full Name",
      "Mobile / WhatsApp",
      "Email",
      "City",
      "Performance Type",
      "Companion Option",
      "Performer Qty",
      "Audience Qty",
      "Attended Before",
      "Coupon Code",
      "Discount (INR)",
      "Amount Paid (INR)",
      "Payment Status",
      "PayU Txn / Order ID",
      "PayU Mihpayid / Payment ID",
      "Booked At",
    ];

    const rows = filtered.map((b) => [
      b.ticketCode || b.ticket_code || "",
      b.eventTitle || b.event_title || "",
      b.ticketType || b.ticket_type || "",
      b.customerName || b.customer_name || "",
      b.customerPhone || b.customer_phone || "",
      b.customerEmail || b.customer_email || "",
      b.city || "",
      b.performanceType || b.performance_type || "",
      b.companionOption || b.companion_option || "",
      b.performerCount ?? b.performer_count ?? 0,
      b.audienceCount ?? b.audience_count ?? 0,
      b.attendedBefore || b.attended_before || "",
      b.couponCode || b.coupon_code || "",
      b.discountAmount ?? b.discount_amount ?? 0,
      b.amount ?? 0,
      b.status || "",
      b.payuTxnid || b.payu_txnid || b.razorpayOrderId || b.razorpay_order_id || "",
      b.payuMihpayid || b.payu_mihpayid || b.razorpayPaymentId || b.razorpay_payment_id || "",
      formatDate(b.createdAt || b.created_at),
    ]);

    const csvContent = [
      headers.map(escapeCsv).join(","),
      ...rows.map((r) => r.map(escapeCsv).join(",")),
    ].join("\n");

    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `onfocus-ticket-sales-${new Date().toISOString().split("T")[0]}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Per-Event Ticket Sales Breakdown */}
      {eventBreakdown.length > 0 && (
        <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-xs overflow-hidden">
          <div className="px-5 py-3.5 border-b border-zinc-200/80 bg-zinc-50/70 flex items-center justify-between">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-700">
                Ticket Sales by Event
              </h3>
              <p className="text-[11px] text-zinc-400">
                Confirmed paid ticket counts and revenue per event
              </p>
            </div>
            <span className="text-[11px] font-semibold text-zinc-500">
              {eventBreakdown.length} event{eventBreakdown.length === 1 ? "" : "s"} with sales
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-100 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                  <th className="py-2.5 px-5">Event Name</th>
                  <th className="py-2.5 px-4">Paid Orders</th>
                  <th className="py-2.5 px-4">Performer Tickets</th>
                  <th className="py-2.5 px-4">Audience Tickets</th>
                  <th className="py-2.5 px-4">Total Tickets</th>
                  <th className="py-2.5 px-4">Discounts</th>
                  <th className="py-2.5 px-5 text-right">Net Revenue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs text-zinc-700">
                {eventBreakdown.map((ev) => (
                  <tr key={ev.eventId} className="hover:bg-zinc-50/60 transition-colors">
                    <td className="py-3 px-5 font-semibold text-zinc-950">{ev.eventTitle}</td>
                    <td className="py-3 px-4">{ev.paidBookings}</td>
                    <td className="py-3 px-4 font-medium">{ev.performerTickets}</td>
                    <td className="py-3 px-4 font-medium">{ev.audienceTickets}</td>
                    <td className="py-3 px-4 font-bold text-zinc-900">{ev.totalTickets}</td>
                    <td className="py-3 px-4 text-zinc-500">
                      {ev.discounts > 0 ? `-₹${ev.discounts}` : "—"}
                    </td>
                    <td className="py-3 px-5 text-right font-bold text-emerald-700">
                      ₹{ev.revenue.toLocaleString("en-IN")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-zinc-200/80 shadow-xs flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div className="relative flex-1 max-w-md">
          <SearchIcon className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, email, ticket ID, act..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none placeholder:text-zinc-400"
          />
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={selectedEventId}
            onChange={(e) => setSelectedEventId(e.target.value)}
            className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700 bg-white focus:outline-none focus:border-zinc-900 max-w-[200px]"
          >
            <option value="all">All Events</option>
            {eventOptions.map(([id, title]) => (
              <option key={id} value={id}>
                {title}
              </option>
            ))}
          </select>

          <select
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
            className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700 bg-white focus:outline-none focus:border-zinc-900"
          >
            <option value="all">All Status</option>
            <option value="paid">Paid / Confirmed</option>
            <option value="submitted">Form Submitted</option>
            <option value="created">Payment Initiated</option>
            <option value="failed">Failed</option>
          </select>

          <div
            title="Auto-syncing live registrations every 5 seconds"
            className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-emerald-50/80 border border-emerald-200/80 text-[11px] font-semibold text-emerald-700"
          >
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>Live</span>
            {lastSyncedAt && (
              <span className="text-emerald-600/80 font-normal hidden sm:inline">
                • {new Date(lastSyncedAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            title="Refresh ticket sales & data"
            disabled={isLoading}
            className="p-2 rounded-xl border border-zinc-200 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 transition-colors disabled:opacity-50"
          >
            <RefreshIcon className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors shadow-sm disabled:opacity-40"
          >
            <DownloadIcon className="w-3.5 h-3.5" />
            <span>Export CSV ({filtered.length})</span>
          </button>
        </div>
      </div>

      {/* Category Filter Pills (All / Performer / Audience) */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 scrollbar-none">
        {[
          { value: "all", label: "All Registrations" },
          { value: "performer", label: "Performers" },
          { value: "audience", label: "Audience / Participants" },
        ].map((tab) => (
          <button
            key={tab.value}
            type="button"
            onClick={() => setSelectedType(tab.value)}
            className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
              selectedType === tab.value
                ? "bg-zinc-900 text-white"
                : "bg-white text-zinc-600 hover:bg-zinc-100 border border-zinc-200/80"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Collected Performer & Audience Data Table */}
      <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-xs overflow-hidden">
        {isLoading && bookings.length === 0 ? (
          <div className="p-12 text-center text-sm text-zinc-500">
            <div className="w-6 h-6 border-2 border-zinc-300 border-t-zinc-900 rounded-full animate-spin mx-auto mb-3" />
            Loading ticket sales and collected registration data...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-zinc-100 text-zinc-400 flex items-center justify-center mx-auto mb-3">
              <UsersIcon className="w-6 h-6" />
            </div>
            <h4 className="text-sm font-semibold text-zinc-900">No ticket registrations found</h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
              {search || selectedEventId !== "all" || selectedType !== "all" || selectedStatus !== "all"
                ? "No performer or audience records match your active filters."
                : "Ticket sales and participant/performer registration details will appear here once attendees book passes."}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200/80 bg-zinc-50/70 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Ticket & Event</th>
                  <th className="py-3 px-4">Registrant Contact</th>
                  <th className="py-3 px-4">Role & Collected Form Data</th>
                  <th className="py-3 px-4">Passes & Amount</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs text-zinc-700">
                {filtered.map((b) => {
                  const ticketCode = b.ticketCode || b.ticket_code || "—";
                  const eventTitle = b.eventTitle || b.event_title || "—";
                  const ticketType = b.ticketType || b.ticket_type || "Audience";
                  const isPerformer = ticketType.toLowerCase() === "performer";
                  const customerName = b.customerName || b.customer_name || "—";
                  const customerPhone = b.customerPhone || b.customer_phone || "—";
                  const customerEmail = b.customerEmail || b.customer_email || "";
                  const city = b.city || "";
                  const performanceType = b.performanceType || b.performance_type || "";
                  const companionOption = b.companionOption || b.companion_option || "";
                  const attendedBefore = b.attendedBefore || b.attended_before || "";
                  const performerCount = b.performerCount ?? b.performer_count ?? 0;
                  const audienceCount = b.audienceCount ?? b.audience_count ?? 0;
                  const amount = b.amount ?? 0;
                  const discountAmount = b.discountAmount ?? b.discount_amount ?? 0;
                  const couponCode = b.couponCode || b.coupon_code;
                  const status = (b.status || "created").toLowerCase();
                  const checkedIn = Boolean(b.checkedIn ?? b.checked_in);
                  const checkedInAt = b.checkedInAt || b.checked_in_at;
                  const createdAt = b.createdAt || b.created_at;

                  return (
                    <tr
                      key={b.id}
                      className="hover:bg-zinc-50/60 transition-colors group"
                    >
                      {/* Ticket & Event */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[11px] px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-900 border border-zinc-200">
                            {ticketCode}
                          </span>
                        </div>
                        <div className="font-semibold text-zinc-950 mt-1 line-clamp-1 max-w-[200px]">
                          {eventTitle}
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">
                          {formatDate(createdAt)}
                        </div>
                      </td>

                      {/* Registrant Contact */}
                      <td className="py-3.5 px-4">
                        <div className="font-semibold text-zinc-950 text-sm">
                          {customerName}
                        </div>
                        <div className="text-[11px] text-zinc-600 mt-0.5">
                          {customerPhone}
                        </div>
                        <div className="text-[11px] text-zinc-400 mt-0.5">
                          {[customerEmail, city].filter(Boolean).join(" • ") || "—"}
                        </div>
                      </td>

                      {/* Role & Collected Form Data */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span
                            className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                              isPerformer
                                ? "bg-zinc-900 text-white"
                                : "bg-zinc-100 text-zinc-800 border border-zinc-200"
                            }`}
                          >
                            {ticketType}
                          </span>
                          {isPerformer && performanceType && (
                            <span className="text-[11px] font-medium text-zinc-700 bg-zinc-100 px-2 py-0.5 rounded-md">
                              {performanceType}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-1 space-y-0.5">
                          {companionOption && (
                            <div>Companions: {companionOption}</div>
                          )}
                          {attendedBefore && (
                            <div>Past Attendee: {attendedBefore}</div>
                          )}
                        </div>
                      </td>

                      {/* Passes & Amount */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-zinc-950 text-sm">
                          {amount === 0 ? "Free" : `₹${amount.toLocaleString("en-IN")}`}
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-0.5">
                          {performerCount > 0 ? `${performerCount} Performer` : ""}
                          {performerCount > 0 && audienceCount > 0 ? " + " : ""}
                          {audienceCount > 0 ? `${audienceCount} Audience` : ""}
                          {performerCount === 0 && audienceCount === 0 ? "0 passes" : ""}
                        </div>
                        {discountAmount > 0 && (
                          <div className="text-[11px] text-emerald-600 font-medium">
                            -₹{discountAmount} ({couponCode || "Promo"})
                          </div>
                        )}
                      </td>

                      {/* Live Status */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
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
                            ? "Paid"
                            : status === "failed"
                            ? "Failed"
                            : status === "submitted"
                            ? "Form Submitted"
                            : "Payment Initiated"}
                        </span>
                        {checkedIn && (
                          <div className="mt-1">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                              Entered · {formatDate(checkedInAt)}
                            </span>
                          </div>
                        )}
                      </td>

                      {/* View Details */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <button
                          type="button"
                          onClick={() => onViewDetails(b)}
                          title="View full registration details"
                          className="p-1.5 rounded-lg text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 transition-colors border border-transparent hover:border-zinc-200"
                        >
                          <EyeIcon className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
