"use client";

import { useState } from "react";
import {
  PencilIcon,
  TrashIcon,
  SearchIcon,
  RefreshIcon,
  PlusIcon,
  TicketIcon,
} from "./Icons";

export default function CouponsTable({
  coupons = [],
  isLoading = false,
  onRefresh,
  onAddNew,
  onEdit,
  onDelete,
  onToggleActive,
}) {
  const [search, setSearch] = useState("");
  const [applicableFilter, setApplicableFilter] = useState("all");

  const filtered = coupons.filter((c) => {
    const target = (c.applicableTo || c.applicable_to || "both").toLowerCase();
    if (applicableFilter !== "all" && target !== applicableFilter) {
      return false;
    }
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      (c.code || "").toLowerCase().includes(q) ||
      (c.description && c.description.toLowerCase().includes(q)) ||
      (c.eventTitle && c.eventTitle.toLowerCase().includes(q))
    );
  });

  const formatTargetBadge = (target) => {
    switch ((target || "both").toLowerCase()) {
      case "performer":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-900 text-white">
            Performers Only
          </span>
        );
      case "audience":
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-100 text-zinc-800 border border-zinc-200">
            Audience / Participants
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-zinc-100 text-zinc-700 border border-zinc-200">
            Performers & Audience
          </span>
        );
    }
  };

  const formatDate = (val) => {
    if (!val) return null;
    try {
      return new Date(val).toLocaleDateString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
      });
    } catch {
      return null;
    }
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-zinc-200/80 shadow-xs flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        {/* Search */}
        <div className="relative flex-1 max-w-md">
          <SearchIcon className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search coupons by code, description, event..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none placeholder:text-zinc-400"
          />
        </div>

        {/* Actions & Filter */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <select
            value={applicableFilter}
            onChange={(e) => setApplicableFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-zinc-200 text-xs font-medium text-zinc-700 bg-white focus:outline-none focus:border-zinc-900"
          >
            <option value="all">All Ticket Categories</option>
            <option value="both">Performers & Audience</option>
            <option value="performer">Performers Only</option>
            <option value="audience">Audience / Participants</option>
          </select>

          <button
            type="button"
            onClick={onRefresh}
            title="Refresh coupons"
            disabled={isLoading}
            className="p-2 rounded-xl border border-zinc-200 text-zinc-600 hover:text-zinc-950 hover:bg-zinc-50 transition-colors disabled:opacity-50"
          >
            <RefreshIcon className={`w-4 h-4 ${isLoading ? "animate-spin" : ""}`} />
          </button>

          <button
            type="button"
            onClick={onAddNew}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors shadow-sm"
          >
            <PlusIcon className="w-3.5 h-3.5" />
            <span>Add Coupon</span>
          </button>
        </div>
      </div>

      {/* Coupons Table */}
      <div className="bg-white rounded-2xl border border-zinc-200/80 shadow-xs overflow-hidden">
        {isLoading && coupons.length === 0 ? (
          <div className="p-12 text-center text-sm text-zinc-500">
            <div className="w-6 h-6 border-2 border-zinc-300 border-t-zinc-900 rounded-full animate-spin mx-auto mb-3" />
            Loading coupons & discounts...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-12 h-12 rounded-2xl bg-zinc-100 text-zinc-400 flex items-center justify-center mx-auto mb-3">
              <TicketIcon className="w-6 h-6" />
            </div>
            <h4 className="text-sm font-semibold text-zinc-900">No coupons found</h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-sm mx-auto">
              {search || applicableFilter !== "all"
                ? "No coupons match your search or category filter."
                : "No coupons or discounts configured yet. Click 'Add Coupon' to create promo codes for performers or participants."}
            </p>
            <div className="mt-4">
              <button
                onClick={onAddNew}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors"
              >
                <PlusIcon className="w-3.5 h-3.5" />
                <span>Create First Coupon</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-zinc-200/80 bg-zinc-50/70 text-[11px] font-semibold text-zinc-500 uppercase tracking-wider">
                  <th className="py-3 px-4">Coupon Code & Scope</th>
                  <th className="py-3 px-4">Discount</th>
                  <th className="py-3 px-4">Applicable To</th>
                  <th className="py-3 px-4">Usage & Validity</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100 text-xs text-zinc-700">
                {filtered.map((coupon) => {
                  const isActive = coupon.isActive !== false && coupon.is_active !== false;
                  const discountType = coupon.discountType || coupon.discount_type || "percentage";
                  const discountValue = coupon.discountValue ?? coupon.discount_value ?? 0;
                  const maxDiscount = coupon.maxDiscountAmount ?? coupon.max_discount_amount;
                  const minOrder = coupon.minOrderAmount ?? coupon.min_order_amount ?? 0;
                  const applicableTo = coupon.applicableTo || coupon.applicable_to || "both";
                  const usageLimit = coupon.usageLimit ?? coupon.usage_limit;
                  const usedCount = coupon.usedCount ?? coupon.used_count ?? 0;
                  const validUntil = coupon.validUntil || coupon.valid_until;
                  const isExpired = validUntil && new Date() > new Date(validUntil);
                  const isExhausted =
                    usageLimit !== null && usageLimit !== undefined && usedCount >= usageLimit;

                  return (
                    <tr
                      key={coupon.id}
                      className="hover:bg-zinc-50/60 transition-colors group"
                    >
                      {/* Code & Description */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-xs tracking-wider px-2.5 py-1 rounded-lg bg-zinc-100 text-zinc-950 border border-zinc-200">
                            {coupon.code}
                          </span>
                          <span className="text-[11px] text-zinc-400">
                            {coupon.eventTitle ? `Only: ${coupon.eventTitle}` : "All Events"}
                          </span>
                        </div>
                        {coupon.description && (
                          <p className="text-[11px] text-zinc-500 mt-1 line-clamp-1 max-w-xs">
                            {coupon.description}
                          </p>
                        )}
                      </td>

                      {/* Discount */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-bold text-zinc-950 text-sm">
                          {discountType === "percentage"
                            ? `${discountValue}% OFF`
                            : `₹${discountValue} OFF`}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {maxDiscount ? `Up to ₹${maxDiscount} • ` : ""}
                          {minOrder > 0 ? `Min order ₹${minOrder}` : "No min order"}
                        </div>
                      </td>

                      {/* Applicable To */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {formatTargetBadge(applicableTo)}
                      </td>

                      {/* Usage & Validity */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <div className="font-medium text-zinc-800">
                          {usedCount} {usageLimit ? `/ ${usageLimit} used` : "used (Unlimited)"}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {validUntil ? `Expires ${formatDate(validUntil)}` : "No expiry date"}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onToggleActive && onToggleActive(coupon)}
                          title={isActive ? "Click to deactivate" : "Click to activate"}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors ${
                            !isActive
                              ? "bg-zinc-100 text-zinc-500 border-zinc-200 hover:bg-zinc-200/70"
                              : isExpired || isExhausted
                              ? "bg-amber-50 text-amber-700 border-amber-200"
                              : "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100/70"
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              !isActive
                                ? "bg-zinc-400"
                                : isExpired || isExhausted
                                ? "bg-amber-500"
                                : "bg-emerald-500"
                            }`}
                          />
                          {!isActive
                            ? "Inactive"
                            : isExpired
                            ? "Expired"
                            : isExhausted
                            ? "Limit Reached"
                            : "Active"}
                        </button>
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onEdit(coupon)}
                            title="Edit Coupon"
                            className="p-1.5 rounded-lg text-zinc-600 hover:text-zinc-950 hover:bg-zinc-100 transition-colors border border-transparent hover:border-zinc-200"
                          >
                            <PencilIcon className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => onDelete(coupon)}
                            title="Delete Coupon"
                            className="p-1.5 rounded-lg text-red-500 hover:text-red-700 hover:bg-red-50 transition-colors border border-transparent hover:border-red-100"
                          >
                            <TrashIcon className="w-3.5 h-3.5" />
                          </button>
                        </div>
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
