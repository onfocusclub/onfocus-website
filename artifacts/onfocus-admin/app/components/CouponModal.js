"use client";

import { useState, useEffect } from "react";
import { XIcon } from "./Icons";

export default function CouponModal({
  isOpen,
  mode = "add", // "add" | "edit"
  couponData = null,
  events = [],
  isSubmitting = false,
  onClose,
  onSubmit,
}) {
  const [formData, setFormData] = useState({
    code: "",
    description: "",
    discountType: "percentage",
    discountValue: 10,
    maxDiscountAmount: "",
    minOrderAmount: 0,
    applicableTo: "both",
    eventId: "",
    usageLimit: "",
    validFrom: "",
    validUntil: "",
    isActive: true,
  });

  const [formError, setFormError] = useState("");

  const formatDateForInput = (val) => {
    if (!val) return "";
    try {
      const d = new Date(val);
      if (Number.isNaN(d.getTime())) return "";
      return d.toISOString().split("T")[0];
    } catch {
      return "";
    }
  };

  useEffect(() => {
    if (mode === "edit" && couponData) {
      setFormData({
        code: couponData.code || "",
        description: couponData.description || "",
        discountType: couponData.discountType || couponData.discount_type || "percentage",
        discountValue: couponData.discountValue ?? couponData.discount_value ?? 10,
        maxDiscountAmount:
          couponData.maxDiscountAmount ?? couponData.max_discount_amount ?? "",
        minOrderAmount: couponData.minOrderAmount ?? couponData.min_order_amount ?? 0,
        applicableTo: couponData.applicableTo || couponData.applicable_to || "both",
        eventId:
          couponData.eventId !== null && couponData.eventId !== undefined
            ? String(couponData.eventId)
            : couponData.event_id !== null && couponData.event_id !== undefined
            ? String(couponData.event_id)
            : "",
        usageLimit: couponData.usageLimit ?? couponData.usage_limit ?? "",
        validFrom: formatDateForInput(couponData.validFrom || couponData.valid_from),
        validUntil: formatDateForInput(couponData.validUntil || couponData.valid_until),
        isActive:
          couponData.isActive !== undefined
            ? Boolean(couponData.isActive)
            : couponData.is_active !== undefined
            ? Boolean(couponData.is_active)
            : true,
      });
    } else if (mode === "add") {
      setFormData({
        code: "",
        description: "",
        discountType: "percentage",
        discountValue: 10,
        maxDiscountAmount: "",
        minOrderAmount: 0,
        applicableTo: "both",
        eventId: "",
        usageLimit: "",
        validFrom: "",
        validUntil: "",
        isActive: true,
      });
    }
    setFormError("");
  }, [mode, couponData, isOpen]);

  if (!isOpen) return null;

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]:
        type === "checkbox"
          ? checked
          : name === "code"
          ? value.toUpperCase().replace(/\s+/g, "")
          : value,
    }));
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    setFormError("");

    const cleanCode = formData.code.trim().toUpperCase();
    if (!cleanCode) {
      setFormError("Coupon Code is required.");
      return;
    }

    const val = Number(formData.discountValue);
    if (!Number.isFinite(val) || val <= 0) {
      setFormError("Discount Value must be greater than 0.");
      return;
    }
    if (formData.discountType === "percentage" && val > 100) {
      setFormError("Percentage discount cannot exceed 100%.");
      return;
    }

    if (formData.validFrom && formData.validUntil && formData.validFrom > formData.validUntil) {
      setFormError("Valid Until date must be on or after Valid From date.");
      return;
    }

    const payload = {
      code: cleanCode,
      description: formData.description.trim() || null,
      discountType: formData.discountType,
      discountValue: Math.round(val),
      maxDiscountAmount:
        formData.discountType === "percentage" && formData.maxDiscountAmount !== ""
          ? Number(formData.maxDiscountAmount)
          : null,
      minOrderAmount: formData.minOrderAmount !== "" ? Number(formData.minOrderAmount) : 0,
      applicableTo: formData.applicableTo,
      eventId: formData.eventId !== "" ? Number(formData.eventId) : null,
      usageLimit: formData.usageLimit !== "" ? Number(formData.usageLimit) : null,
      validFrom: formData.validFrom || null,
      validUntil: formData.validUntil || null,
      isActive: Boolean(formData.isActive),
    };

    onSubmit(payload);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-2xl my-8 overflow-hidden shadow-2xl border border-zinc-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50/50">
          <div>
            <h2 className="text-lg font-bold text-zinc-950 font-sans">
              {mode === "edit" ? "Edit Discount Coupon" : "Create Discount Coupon"}
            </h2>
            <p className="text-xs text-zinc-500">
              {mode === "edit"
                ? `Updating coupon code "${couponData?.code}" (#${couponData?.id})`
                : "Configure promo codes and discounts for participants and performers"}
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        {formError && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl font-medium">
            {formError}
          </div>
        )}

        {/* Form Body */}
        <form onSubmit={handleFormSubmit} className="p-6 space-y-5 max-h-[80vh] overflow-y-auto">
          {/* Code & Description */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Coupon Code *
              </label>
              <input
                type="text"
                name="code"
                required
                value={formData.code}
                onChange={handleChange}
                placeholder="e.g. ONFOCUS10, PERFORMER25"
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm font-mono uppercase tracking-wider focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Event Scope
              </label>
              <select
                name="eventId"
                value={formData.eventId}
                onChange={handleChange}
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm bg-white focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
              >
                <option value="">All Events (Global Coupon)</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.id}>
                    {ev.title} ({ev.city})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Applicable To: Performer vs Audience vs Both */}
          <div>
            <label className="block text-xs font-semibold text-zinc-700 mb-2">
              Applicable Ticket Category *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {[
                {
                  value: "both",
                  title: "Both Categories",
                  desc: "Performers & Audience",
                },
                {
                  value: "performer",
                  title: "Performers Only",
                  desc: "On-stage performer slots",
                },
                {
                  value: "audience",
                  title: "Audience / Participants",
                  desc: "Guest & participant tickets",
                },
              ].map((opt) => {
                const selected = formData.applicableTo === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({ ...prev, applicableTo: opt.value }))
                    }
                    className={`p-3 rounded-xl border text-left transition-all ${
                      selected
                        ? "border-zinc-900 bg-zinc-900 text-white shadow-xs"
                        : "border-zinc-200 bg-white text-zinc-800 hover:bg-zinc-50"
                    }`}
                  >
                    <div className="text-xs font-bold">{opt.title}</div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        selected ? "text-zinc-300" : "text-zinc-500"
                      }`}
                    >
                      {opt.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Discount Configuration */}
          <div className="pt-4 border-t border-zinc-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 mb-3">
              Discount Value & Rules
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Discount Type *
                </label>
                <select
                  name="discountType"
                  value={formData.discountType}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm bg-white focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                >
                  <option value="percentage">Percentage (%)</option>
                  <option value="fixed">Flat Amount (₹)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  {formData.discountType === "percentage" ? "Discount (%) *" : "Flat Off (₹) *"}
                </label>
                <input
                  type="number"
                  name="discountValue"
                  required
                  min={1}
                  max={formData.discountType === "percentage" ? 100 : undefined}
                  value={formData.discountValue}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              {formData.discountType === "percentage" && (
                <div>
                  <label className="block text-xs font-semibold text-zinc-700 mb-1">
                    Max Cap (₹)
                  </label>
                  <input
                    type="number"
                    name="maxDiscountAmount"
                    min={0}
                    value={formData.maxDiscountAmount}
                    onChange={handleChange}
                    placeholder="Optional"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Min Order (₹)
                </label>
                <input
                  type="number"
                  name="minOrderAmount"
                  min={0}
                  value={formData.minOrderAmount}
                  onChange={handleChange}
                  placeholder="0"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Usage Limit & Validity Window */}
          <div className="pt-4 border-t border-zinc-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 mb-3">
              Usage Limits & Validity
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Max Redemptions
                </label>
                <input
                  type="number"
                  name="usageLimit"
                  min={1}
                  value={formData.usageLimit}
                  onChange={handleChange}
                  placeholder="Unlimited"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Valid From
                </label>
                <input
                  type="date"
                  name="validFrom"
                  value={formData.validFrom}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Valid Until
                </label>
                <input
                  type="date"
                  name="validUntil"
                  value={formData.validUntil}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Description & Active Toggle */}
          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                Description / Offer Note
              </label>
              <input
                type="text"
                name="description"
                value={formData.description}
                onChange={handleChange}
                placeholder="e.g. Early bird 20% discount for solo performers"
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
              />
            </div>

            <label className="flex items-center gap-2.5 cursor-pointer pt-1">
              <input
                type="checkbox"
                name="isActive"
                checked={formData.isActive}
                onChange={handleChange}
                className="w-4 h-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
              />
              <span className="text-xs font-medium text-zinc-800">
                Active (Coupon can be redeemed during ticket checkout)
              </span>
            </label>
          </div>

          {/* Footer Controls */}
          <div className="pt-4 border-t border-zinc-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 rounded-xl border border-zinc-200 text-sm font-medium text-zinc-700 hover:bg-zinc-50 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 rounded-xl bg-zinc-900 text-white text-sm font-medium hover:bg-zinc-800 transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <span className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Saving...</span>
                </>
              ) : mode === "edit" ? (
                "Update Coupon"
              ) : (
                "Create Coupon"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
