import { Router, type Request, type Response } from "express";
import { Pool } from "pg";
import crypto from "node:crypto";
import { and, desc, eq, or, sql } from "drizzle-orm";
import { db, eventBookingsTable, eventsTable, type EventBooking } from "@workspace/db";
import { validateAndComputeCouponDiscount, incrementCouponUsage } from "./coupons";
import { extractAdminFromRequest } from "./admin";

const router = Router();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

let isTableInitialized = false;
async function ensureEventBookingsTable(): Promise<void> {
  if (isTableInitialized) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS event_bookings (
        id SERIAL PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        event_id TEXT NOT NULL,
        event_title TEXT NOT NULL,
        ticket_type TEXT NOT NULL,
        customer_name TEXT NOT NULL,
        customer_email TEXT,
        customer_phone TEXT NOT NULL,
        city TEXT,
        performance_type TEXT,
        companion_option TEXT,
        performer_count INT NOT NULL DEFAULT 0,
        audience_count INT NOT NULL DEFAULT 0,
        attended_before TEXT,
        amount INT NOT NULL,
        currency TEXT NOT NULL DEFAULT 'INR',
        discount_amount INT NOT NULL DEFAULT 0,
        coupon_code TEXT,
        payment_gateway TEXT DEFAULT 'payu',
        payu_txnid TEXT,
        payu_mihpayid TEXT,
        payu_hash TEXT,
        razorpay_order_id TEXT,
        razorpay_payment_id TEXT,
        razorpay_signature TEXT,
        status TEXT NOT NULL DEFAULT 'created',
        ticket_code TEXT NOT NULL,
        checked_in BOOLEAN NOT NULL DEFAULT false,
        checked_in_at TIMESTAMPTZ,
        checked_in_by TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      ALTER TABLE event_bookings ADD COLUMN IF NOT EXISTS attended_before TEXT;
      ALTER TABLE event_bookings ADD COLUMN IF NOT EXISTS checked_in BOOLEAN NOT NULL DEFAULT false;
      ALTER TABLE event_bookings ADD COLUMN IF NOT EXISTS checked_in_at TIMESTAMPTZ;
      ALTER TABLE event_bookings ADD COLUMN IF NOT EXISTS checked_in_by TEXT;
      ALTER TABLE event_bookings ADD COLUMN IF NOT EXISTS payment_gateway TEXT DEFAULT 'payu';
      ALTER TABLE event_bookings ADD COLUMN IF NOT EXISTS payu_txnid TEXT;
      ALTER TABLE event_bookings ADD COLUMN IF NOT EXISTS payu_mihpayid TEXT;
      ALTER TABLE event_bookings ADD COLUMN IF NOT EXISTS payu_hash TEXT;
      CREATE INDEX IF NOT EXISTS idx_event_bookings_idempotency ON event_bookings(idempotency_key);
      CREATE INDEX IF NOT EXISTS idx_event_bookings_rzp_order ON event_bookings(razorpay_order_id);
      CREATE INDEX IF NOT EXISTS idx_event_bookings_payu_txnid ON event_bookings(payu_txnid);
    `);
    isTableInitialized = true;
  } catch (err) {
    console.warn("Could not ensure event_bookings table:", err);
  }
}

export function getPayuCredentials() {
  const key = (process.env.PAYU_KEY || process.env.PAYU_MERCHANT_KEY || "").trim();
  const salt = (process.env.PAYU_SALT || process.env.PAYU_MERCHANT_SALT || "").trim();
  const envMode = (
    process.env.PAYU_ENV ||
    (process.env.PAYU_TEST_MODE === "true" ? "test" : "live")
  )
    .trim()
    .toLowerCase();
  const isTest = envMode === "test" || envMode === "sandbox";
  const actionUrl =
    (process.env.PAYU_BASE_URL || "").trim() ||
    (isTest ? "https://test.payu.in/_payment" : "https://secure.payu.in/_payment");

  if (!key || !salt) {
    throw new Error(
      "PayU credentials (PAYU_KEY, PAYU_SALT) are not configured on the server."
    );
  }

  return {
    key,
    salt,
    isTest,
    actionUrl,
  };
}

function sanitizePayuField(val: unknown, fallback = "", maxLen = 100): string {
  const clean = String(val || fallback)
    .replace(/[|\r\n<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return clean.slice(0, maxLen) || fallback;
}

export function computePayuRequestHash({
  key,
  txnid,
  amount,
  productinfo,
  firstname,
  email,
  udf1 = "",
  udf2 = "",
  udf3 = "",
  udf4 = "",
  udf5 = "",
  salt,
}: {
  key: string;
  txnid: string;
  amount: string;
  productinfo: string;
  firstname: string;
  email: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
  salt: string;
}): string {
  // sha512(key|txnid|amount|productinfo|firstname|email|udf1|udf2|udf3|udf4|udf5||||||SALT)
  const hashString = [
    key,
    txnid,
    amount,
    productinfo,
    firstname,
    email,
    udf1,
    udf2,
    udf3,
    udf4,
    udf5,
    "",
    "",
    "",
    "",
    "",
    salt,
  ].join("|");
  return crypto.createHash("sha512").update(hashString).digest("hex");
}

export function verifyPayuResponseHash({
  key,
  txnid,
  amount,
  productinfo,
  firstname,
  email,
  status,
  udf1 = "",
  udf2 = "",
  udf3 = "",
  udf4 = "",
  udf5 = "",
  additionalCharges = "",
  salt,
  receivedHash,
}: {
  key: string;
  txnid: string;
  amount: string;
  productinfo: string;
  firstname: string;
  email: string;
  status: string;
  udf1?: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
  additionalCharges?: string;
  salt: string;
  receivedHash: string;
}): boolean {
  try {
    if (!receivedHash || typeof receivedHash !== "string") return false;
    const baseParts = [
      salt,
      status,
      "",
      "",
      "",
      "",
      "",
      udf5,
      udf4,
      udf3,
      udf2,
      udf1,
      email,
      firstname,
      productinfo,
      amount,
      txnid,
      key,
    ];
    const hashString = additionalCharges
      ? [additionalCharges, ...baseParts].join("|")
      : baseParts.join("|");

    const expected = crypto.createHash("sha512").update(hashString).digest("hex").toLowerCase();
    const actual = receivedHash.trim().toLowerCase();

    if (expected.length !== actual.length) return false;
    return crypto.timingSafeEqual(Buffer.from(expected, "utf-8"), Buffer.from(actual, "utf-8"));
  } catch (err) {
    console.error("PayU hash verification error:", err);
    return false;
  }
}

function resolveSafeOrigin(rawOrigin: unknown, fallback = "http://localhost:5173"): string {
  const s = String(rawOrigin || "").trim();
  if (/^https?:\/\/[^/\s]+$/i.test(s)) {
    return s.replace(/\/+$/, "");
  }
  try {
    const u = new URL(s);
    if (u.protocol === "http:" || u.protocol === "https:") {
      return `${u.protocol}//${u.host}`;
    }
  } catch {
    // fallback below
  }
  return fallback.replace(/\/+$/, "");
}

function buildPayuOrderResponse({
  booking,
  txnid,
  eventId,
  idempotencyKey,
  callbackUrl,
  frontendOrigin,
}: {
  booking: EventBooking;
  txnid: string;
  eventId: string;
  idempotencyKey: string;
  callbackUrl: string;
  frontendOrigin: string;
}) {
  const { key, salt, actionUrl } = getPayuCredentials();
  const amountStr = Number(booking.amount).toFixed(2);
  const productinfo = sanitizePayuField(`${booking.eventTitle} (${booking.ticketType})`, "OnFocus Event Ticket", 100);
  const firstname = sanitizePayuField(booking.customerName, "Guest", 60);
  const email = sanitizePayuField(booking.customerEmail, "tickets@onfocus.club", 80);
  const phone = String(booking.customerPhone || "").replace(/[^\d+]/g, "").slice(0, 15);
  const udf1 = sanitizePayuField(eventId, String(booking.eventId), 80);
  const udf2 = String(booking.id);
  const udf3 = sanitizePayuField(booking.ticketCode, "", 40);
  const udf4 = sanitizePayuField(idempotencyKey, "", 80);
  const udf5 = sanitizePayuField(frontendOrigin, "http://localhost:5173", 120);

  const hash = computePayuRequestHash({
    key,
    txnid,
    amount: amountStr,
    productinfo,
    firstname,
    email,
    udf1,
    udf2,
    udf3,
    udf4,
    udf5,
    salt,
  });

  return {
    actionUrl,
    params: {
      key,
      txnid,
      amount: amountStr,
      productinfo,
      firstname,
      email,
      phone,
      surl: callbackUrl,
      furl: callbackUrl,
      udf1,
      udf2,
      udf3,
      udf4,
      udf5,
      hash,
    },
  };
}

// -----------------------------------------------------------------------------
// POST /api/payments/save-registration
// Saves registrant form data immediately to DB when clicking Continue (before payment)
// -----------------------------------------------------------------------------
router.post("/save-registration", async (req: Request, res: Response): Promise<void> => {
  await ensureEventBookingsTable();

  try {
    const idempotencyKey =
      (req.headers["x-idempotency-key"] || req.headers["idempotency-key"] || req.body.idempotencyKey) as string;

    if (!idempotencyKey || typeof idempotencyKey !== "string" || !idempotencyKey.trim()) {
      res.status(400).json({ error: "Idempotency key is required to save registration." });
      return;
    }

    const {
      eventId,
      eventTitle,
      ticketType,
      customerName,
      customerEmail,
      customerPhone,
      city,
      performanceType,
      companionOption,
      performerCount = ticketType === "Performer" ? 1 : 0,
      audienceCount = 0,
      attendedBefore,
      amount = 0,
    } = req.body;

    if (!eventId || !eventTitle || !ticketType || !customerName || !customerPhone) {
      res.status(400).json({
        error: "Missing required registration details: eventId, eventTitle, ticketType, customerName, customerPhone are required.",
      });
      return;
    }

    const cleanAmount = Math.max(0, Number(amount) || 0);
    const cleanPerformerCount = Number(performerCount) || 0;
    const cleanAudienceCount = Number(audienceCount) || 0;
    const cleanPerfType = ticketType === "Performer" ? performanceType || "" : "";

    const existingRows = await db
      .select()
      .from(eventBookingsTable)
      .where(eq(eventBookingsTable.idempotencyKey, idempotencyKey))
      .limit(1);

    if (existingRows.length > 0) {
      const existing = existingRows[0];
      if (existing.status === "paid") {
        res.status(200).json({
          success: true,
          alreadyPaid: true,
          ticketCode: existing.ticketCode,
          booking: existing,
        });
        return;
      }

      const [updated] = await db
        .update(eventBookingsTable)
        .set({
          eventId: String(eventId),
          eventTitle,
          ticketType,
          customerName: String(customerName).trim(),
          customerEmail: customerEmail ? String(customerEmail).trim() : "",
          customerPhone: String(customerPhone).trim(),
          city: city ? String(city).trim() : "",
          performanceType: cleanPerfType,
          companionOption: companionOption || "",
          performerCount: cleanPerformerCount,
          audienceCount: cleanAudienceCount,
          attendedBefore: attendedBefore ? String(attendedBefore) : null,
          amount: cleanAmount,
          status: existing.payuTxnid || existing.razorpayOrderId ? existing.status : "submitted",
          updatedAt: new Date(),
        })
        .where(eq(eventBookingsTable.id, existing.id))
        .returning();

      res.status(200).json({
        success: true,
        updated: true,
        ticketCode: updated.ticketCode,
        booking: updated,
      });
      return;
    }

    const ticketCode = `OF-${Math.floor(100000 + Math.random() * 900000)}`;
    const [created] = await db
      .insert(eventBookingsTable)
      .values({
        idempotencyKey,
        eventId: String(eventId),
        eventTitle,
        ticketType,
        customerName: String(customerName).trim(),
        customerEmail: customerEmail ? String(customerEmail).trim() : "",
        customerPhone: String(customerPhone).trim(),
        city: city ? String(city).trim() : "",
        performanceType: cleanPerfType,
        companionOption: companionOption || "",
        performerCount: cleanPerformerCount,
        audienceCount: cleanAudienceCount,
        attendedBefore: attendedBefore ? String(attendedBefore) : null,
        amount: cleanAmount,
        currency: "INR",
        discountAmount: 0,
        couponCode: null,
        status: "submitted",
        ticketCode,
      })
      .returning();

    res.status(201).json({
      success: true,
      ticketCode: created.ticketCode,
      booking: created,
    });
  } catch (err: any) {
    console.error("Save registration error:", err);
    res.status(500).json({ error: err?.message || "Failed to save registration details." });
  }
});

// -----------------------------------------------------------------------------
// POST /api/payments/create-order
// Prepares a signed PayU Hosted Checkout Order with Idempotency Key support
// -----------------------------------------------------------------------------
router.post("/create-order", async (req: Request, res: Response): Promise<void> => {
  await ensureEventBookingsTable();

  try {
    const idempotencyKey =
      (req.headers["x-idempotency-key"] || req.headers["idempotency-key"] || req.body.idempotencyKey) as string;

    if (!idempotencyKey || typeof idempotencyKey !== "string" || !idempotencyKey.trim()) {
      res.status(400).json({ error: "Idempotency key is required to create a ticket payment order." });
      return;
    }

    const {
      eventId,
      eventTitle,
      ticketType, // "Performer" | "Audience"
      customerName,
      customerEmail,
      customerPhone,
      city,
      performanceType,
      companionOption,
      performerCount = ticketType === "Performer" ? 1 : 0,
      audienceCount = 0,
      attendedBefore,
      amount, // Total amount in INR
      discountAmount = 0,
      couponCode,
      returnOrigin,
    } = req.body;

    if (!eventId || !eventTitle || !ticketType || !customerName || !customerPhone) {
      res.status(400).json({
        error: "Missing required booking details: eventId, eventTitle, ticketType, customerName, customerPhone are required.",
      });
      return;
    }

    const reqProto = String(req.headers["x-forwarded-proto"] || req.protocol || "http").split(",")[0].trim();
    const reqHost = String(req.headers["x-forwarded-host"] || req.get("host") || "localhost:3000").split(",")[0].trim();
    const apiPublicBase = (process.env.API_PUBLIC_URL || `${reqProto}://${reqHost}`).replace(/\/+$/, "");
    const callbackUrl = `${apiPublicBase}/api/payments/payu-callback`;
    const frontendOrigin = resolveSafeOrigin(
      returnOrigin || req.headers.origin || process.env.FRONTEND_URL || "http://localhost:5173"
    );

    let totalAmount = Math.max(0, Number(amount) || 0);
    let verifiedDiscountAmount = Number(discountAmount) || 0;
    let verifiedCouponCode: string | null = couponCode ? String(couponCode).trim().toUpperCase() : null;

    // 1. Check existing booking with this Idempotency Key (IDEMPOTENCY CHECK)
    const existingBookings = await db
      .select()
      .from(eventBookingsTable)
      .where(eq(eventBookingsTable.idempotencyKey, idempotencyKey))
      .limit(1);

    let existingRecord: EventBooking | null = null;
    if (existingBookings.length > 0) {
      existingRecord = existingBookings[0];

      // If already paid, return confirmed booking without recharging
      if (existingRecord.status === "paid") {
        res.status(200).json({
          success: true,
          alreadyPaid: true,
          isFree: existingRecord.amount === 0,
          ticketCode: existingRecord.ticketCode,
          booking: existingRecord,
          message: "Ticket is already confirmed and paid for this request.",
        });
        return;
      }

      // If PayU transaction was created within the last 5 seconds (double-click guard) and pricing hasn't changed, replay signed PayU payload
      const isRecentOrder =
        existingRecord.updatedAt &&
        Date.now() - new Date(existingRecord.updatedAt).getTime() < 5000;
      if (
        isRecentOrder &&
        existingRecord.payuTxnid &&
        existingRecord.status === "created" &&
        existingRecord.amount === totalAmount &&
        (existingRecord.couponCode || null) === verifiedCouponCode &&
        existingRecord.audienceCount === Number(audienceCount)
      ) {
        const payuPayload = buildPayuOrderResponse({
          booking: existingRecord,
          txnid: existingRecord.payuTxnid,
          eventId: String(eventId),
          idempotencyKey,
          callbackUrl,
          frontendOrigin,
        });
        res.status(200).json({
          success: true,
          gateway: "payu",
          idempotentReplay: true,
          txnid: existingRecord.payuTxnid,
          actionUrl: payuPayload.actionUrl,
          params: payuPayload.params,
          ticketCode: existingRecord.ticketCode,
          bookingId: existingRecord.id,
        });
        return;
      }
    }

    // Validate coupon on server if a coupon code was supplied
    if (verifiedCouponCode) {
      const subtotalBeforeDiscount =
        req.body.subtotal !== undefined
          ? Math.max(0, Number(req.body.subtotal) || 0)
          : totalAmount + verifiedDiscountAmount;

      const couponCheck = await validateAndComputeCouponDiscount({
        code: verifiedCouponCode,
        ticketType,
        eventId,
        subtotal: subtotalBeforeDiscount,
      });

      if (!couponCheck.valid) {
        res.status(400).json({
          error: couponCheck.error || "Invalid or expired coupon code.",
        });
        return;
      }

      verifiedDiscountAmount = couponCheck.discountAmount;
      totalAmount = couponCheck.finalTotal;

      // Re-check double-click replay after coupon discount calculation in case amount matches
      const isRecentCouponOrder =
        existingRecord?.updatedAt &&
        Date.now() - new Date(existingRecord.updatedAt).getTime() < 5000;
      if (
        isRecentCouponOrder &&
        existingRecord &&
        existingRecord.payuTxnid &&
        existingRecord.status === "created" &&
        existingRecord.amount === totalAmount &&
        (existingRecord.couponCode || null) === verifiedCouponCode &&
        existingRecord.audienceCount === Number(audienceCount)
      ) {
        const payuPayload = buildPayuOrderResponse({
          booking: existingRecord,
          txnid: existingRecord.payuTxnid,
          eventId: String(eventId),
          idempotencyKey,
          callbackUrl,
          frontendOrigin,
        });
        res.status(200).json({
          success: true,
          gateway: "payu",
          idempotentReplay: true,
          txnid: existingRecord.payuTxnid,
          actionUrl: payuPayload.actionUrl,
          params: payuPayload.params,
          ticketCode: existingRecord.ticketCode,
          bookingId: existingRecord.id,
        });
        return;
      }
    }

    const ticketCode = existingRecord?.ticketCode || `OF-${Math.floor(100000 + Math.random() * 900000)}`;

    // 2. Handle Free Tickets / 0 Amount RSVP
    if (totalAmount === 0) {
      let freeBooking: EventBooking;
      if (existingRecord) {
        const [updated] = await db
          .update(eventBookingsTable)
          .set({
            eventId: String(eventId),
            eventTitle,
            ticketType,
            customerName,
            customerEmail: customerEmail || "",
            customerPhone,
            city: city || "",
            performanceType: ticketType === "Performer" ? performanceType || "" : "",
            companionOption: companionOption || "",
            performerCount: Number(performerCount) || 0,
            audienceCount: Number(audienceCount) || 0,
            attendedBefore: attendedBefore ? String(attendedBefore) : null,
            amount: 0,
            discountAmount: verifiedDiscountAmount,
            couponCode: verifiedCouponCode,
            paymentGateway: "free",
            status: "paid",
            updatedAt: new Date(),
          })
          .where(eq(eventBookingsTable.id, existingRecord.id))
          .returning();
        freeBooking = updated;
      } else {
        const [inserted] = await db
          .insert(eventBookingsTable)
          .values({
            idempotencyKey,
            eventId: String(eventId),
            eventTitle,
            ticketType,
            customerName,
            customerEmail: customerEmail || "",
            customerPhone,
            city: city || "",
            performanceType: ticketType === "Performer" ? performanceType || "" : "",
            companionOption: companionOption || "",
            performerCount: Number(performerCount) || 0,
            audienceCount: Number(audienceCount) || 0,
            attendedBefore: attendedBefore ? String(attendedBefore) : null,
            amount: 0,
            currency: "INR",
            discountAmount: verifiedDiscountAmount,
            couponCode: verifiedCouponCode,
            paymentGateway: "free",
            status: "paid", // Instantly confirmed for free entry
            ticketCode,
          })
          .returning();
        freeBooking = inserted;
      }

      if (verifiedCouponCode) {
        await incrementCouponUsage(verifiedCouponCode);
      }

      res.status(200).json({
        success: true,
        isFree: true,
        ticketCode,
        booking: freeBooking,
      });
      return;
    }

    // 3. Paid Ticket: Save/Update Booking and Sign PayU Hosted Checkout Parameters
    // Ensure PayU txnid is <= 25 chars and fresh if previous attempt failed or amount changed
    const cleanTxnid = `OFP${Date.now().toString(36).toUpperCase()}${crypto.randomBytes(3).toString("hex").toUpperCase()}`.slice(0, 24);

    let booking: EventBooking;
    if (existingRecord) {
      const [updated] = await db
        .update(eventBookingsTable)
        .set({
          eventId: String(eventId),
          eventTitle,
          ticketType,
          customerName,
          customerEmail: customerEmail || "",
          customerPhone,
          city: city || "",
          performanceType: ticketType === "Performer" ? performanceType || "" : "",
          companionOption: companionOption || "",
          performerCount: Number(performerCount) || 0,
          audienceCount: Number(audienceCount) || 0,
          attendedBefore: attendedBefore ? String(attendedBefore) : null,
          amount: totalAmount,
          discountAmount: verifiedDiscountAmount,
          couponCode: verifiedCouponCode,
          paymentGateway: "payu",
          payuTxnid: cleanTxnid,
          status: "created",
          updatedAt: new Date(),
        })
        .where(eq(eventBookingsTable.id, existingRecord.id))
        .returning();
      booking = updated;
    } else {
      const [inserted] = await db
        .insert(eventBookingsTable)
        .values({
          idempotencyKey,
          eventId: String(eventId),
          eventTitle,
          ticketType,
          customerName,
          customerEmail: customerEmail || "",
          customerPhone,
          city: city || "",
          performanceType: ticketType === "Performer" ? performanceType || "" : "",
          companionOption: companionOption || "",
          performerCount: Number(performerCount) || 0,
          audienceCount: Number(audienceCount) || 0,
          attendedBefore: attendedBefore ? String(attendedBefore) : null,
          amount: totalAmount,
          currency: "INR",
          discountAmount: verifiedDiscountAmount,
          couponCode: verifiedCouponCode,
          paymentGateway: "payu",
          payuTxnid: cleanTxnid,
          status: "created",
          ticketCode,
        })
        .returning();
      booking = inserted;
    }

    const payuPayload = buildPayuOrderResponse({
      booking,
      txnid: cleanTxnid,
      eventId: String(eventId),
      idempotencyKey,
      callbackUrl,
      frontendOrigin,
    });

    await db
      .update(eventBookingsTable)
      .set({ payuHash: payuPayload.params.hash, updatedAt: new Date() })
      .where(eq(eventBookingsTable.id, booking.id));

    res.status(200).json({
      success: true,
      gateway: "payu",
      txnid: cleanTxnid,
      actionUrl: payuPayload.actionUrl,
      params: payuPayload.params,
      ticketCode,
      bookingId: booking.id,
    });
  } catch (err: any) {
    console.error("PayU create-order error:", err);
    res.status(500).json({ error: err?.message || "Internal server error during order creation." });
  }
});

// -----------------------------------------------------------------------------
// POST /api/payments/payu-callback (surl & furl)
// Receives PayU form POST callback, verifies SHA-512 reverse hash, and redirects to frontend
// -----------------------------------------------------------------------------
async function handlePayuCallback(req: Request, res: Response): Promise<void> {
  await ensureEventBookingsTable();

  const body = req.method === "GET" ? req.query : req.body || {};
  const status = String(body.status || "").trim();
  const txnid = String(body.txnid || "").trim();
  const mihpayid = String(body.mihpayid || "").trim();
  const receivedHash = String(body.hash || "").trim();
  const amount = String(body.amount || "").trim();
  const productinfo = String(body.productinfo || "").trim();
  const firstname = String(body.firstname || "").trim();
  const email = String(body.email || "").trim();
  const udf1 = String(body.udf1 || "").trim();
  const udf2 = String(body.udf2 || "").trim();
  const udf3 = String(body.udf3 || "").trim();
  const udf4 = String(body.udf4 || "").trim();
  const udf5 = String(body.udf5 || "").trim();
  const additionalCharges = String(body.additionalCharges || body.additional_charges || "").trim();
  const failureReason = String(
    body.error_Message || body.field9 || body.error || "Payment could not be completed."
  ).trim();

  const frontendOrigin = resolveSafeOrigin(
    udf5 || process.env.FRONTEND_URL || "http://localhost:5173"
  );

  try {
    let booking: EventBooking | undefined;
    if (txnid) {
      const rows = await db
        .select()
        .from(eventBookingsTable)
        .where(eq(eventBookingsTable.payuTxnid, txnid))
        .limit(1);
      booking = rows[0];
    }
    if (!booking && udf2 && Number.isInteger(Number(udf2))) {
      const rows = await db
        .select()
        .from(eventBookingsTable)
        .where(eq(eventBookingsTable.id, Number(udf2)))
        .limit(1);
      booking = rows[0];
    }

    const eventPathId = udf1 || booking?.eventId || "";
    const eventBaseUrl = eventPathId
      ? `${frontendOrigin}/event/${encodeURIComponent(eventPathId)}`
      : `${frontendOrigin}/bookings`;

    if (!booking) {
      res.redirect(
        302,
        `${eventBaseUrl}?payment=failed&reason=${encodeURIComponent("Booking record not found for this PayU transaction.")}`
      );
      return;
    }

    const { key, salt } = getPayuCredentials();
    const isHashValid = verifyPayuResponseHash({
      key: String(body.key || key).trim(),
      txnid,
      amount,
      productinfo,
      firstname,
      email,
      status,
      udf1,
      udf2,
      udf3,
      udf4,
      udf5,
      additionalCharges,
      salt,
      receivedHash,
    });

    const amountMatches = Math.abs(Number(amount) - Number(booking.amount)) < 0.01;
    const isSuccess = status.toLowerCase() === "success";

    if (!isHashValid || !amountMatches || !isSuccess) {
      if (booking.status !== "paid") {
        await db
          .update(eventBookingsTable)
          .set({
            status: "failed",
            payuMihpayid: mihpayid || booking.payuMihpayid || null,
            payuHash: receivedHash || booking.payuHash || null,
            updatedAt: new Date(),
          })
          .where(eq(eventBookingsTable.id, booking.id));
      }

      const reason = !isHashValid
        ? "Payment verification failed: Invalid PayU security hash."
        : !amountMatches
          ? "Payment verification failed: Amount mismatch."
          : failureReason || "Transaction was declined or cancelled.";

      res.redirect(
        302,
        `${eventBaseUrl}?payment=failed&reason=${encodeURIComponent(reason)}&txnid=${encodeURIComponent(txnid)}`
      );
      return;
    }

    // Idempotent check: if already marked paid, redirect straight to ticket
    if (booking.status === "paid") {
      res.redirect(
        302,
        `${eventBaseUrl}?payment=success&ticketCode=${encodeURIComponent(booking.ticketCode)}&txnid=${encodeURIComponent(txnid)}`
      );
      return;
    }

    const [updatedBooking] = await db
      .update(eventBookingsTable)
      .set({
        status: "paid",
        paymentGateway: "payu",
        payuTxnid: txnid || booking.payuTxnid,
        payuMihpayid: mihpayid || null,
        payuHash: receivedHash,
        updatedAt: new Date(),
      })
      .where(eq(eventBookingsTable.id, booking.id))
      .returning();

    if (updatedBooking.couponCode) {
      await incrementCouponUsage(updatedBooking.couponCode);
    }

    res.redirect(
      302,
      `${eventBaseUrl}?payment=success&ticketCode=${encodeURIComponent(updatedBooking.ticketCode)}&txnid=${encodeURIComponent(txnid)}`
    );
  } catch (err: any) {
    console.error("PayU callback error:", err);
    const fallbackUrl = udf1
      ? `${frontendOrigin}/event/${encodeURIComponent(udf1)}`
      : `${frontendOrigin}/bookings`;
    res.redirect(
      302,
      `${fallbackUrl}?payment=failed&reason=${encodeURIComponent(err?.message || "Payment callback error.")}`
    );
  }
}

router.post("/payu-callback", handlePayuCallback);
router.get("/payu-callback", handlePayuCallback);

// -----------------------------------------------------------------------------
// POST /api/payments/verify-payment
// Verifies PayU reverse SHA-512 hash and marks ticket as paid (API / programmatic support)
// -----------------------------------------------------------------------------
router.post("/verify-payment", async (req: Request, res: Response): Promise<void> => {
  await ensureEventBookingsTable();

  try {
    const {
      txnid,
      mihpayid,
      hash,
      status = "success",
      amount,
      productinfo = "",
      firstname = "",
      email = "",
      udf1 = "",
      udf2 = "",
      udf3 = "",
      udf4 = "",
      udf5 = "",
      additionalCharges = "",
      idempotencyKey,
      bookingId,
    } = req.body;

    if (!txnid || !hash) {
      res.status(400).json({
        error: "Missing PayU verification parameters: txnid and hash are required.",
      });
      return;
    }

    const bookings = await db
      .select()
      .from(eventBookingsTable)
      .where(
        bookingId
          ? eq(eventBookingsTable.id, Number(bookingId))
          : txnid
            ? eq(eventBookingsTable.payuTxnid, String(txnid))
            : eq(eventBookingsTable.idempotencyKey, String(idempotencyKey || ""))
      )
      .limit(1);

    if (bookings.length === 0) {
      res.status(404).json({ error: "Booking record not found for this transaction." });
      return;
    }

    const booking = bookings[0];

    if (booking.status === "paid" && (!mihpayid || booking.payuMihpayid === mihpayid)) {
      res.status(200).json({
        success: true,
        verified: true,
        ticketCode: booking.ticketCode,
        booking,
        message: "Payment already verified successfully.",
      });
      return;
    }

    const { key, salt } = getPayuCredentials();
    const isValid = verifyPayuResponseHash({
      key,
      txnid: String(txnid),
      amount: String(amount ?? Number(booking.amount).toFixed(2)),
      productinfo: String(productinfo),
      firstname: String(firstname),
      email: String(email),
      status: String(status),
      udf1: String(udf1),
      udf2: String(udf2),
      udf3: String(udf3),
      udf4: String(udf4),
      udf5: String(udf5),
      additionalCharges: String(additionalCharges || ""),
      salt,
      receivedHash: String(hash),
    });

    if (!isValid || String(status).toLowerCase() !== "success") {
      await db
        .update(eventBookingsTable)
        .set({ status: "failed", updatedAt: new Date() })
        .where(eq(eventBookingsTable.id, booking.id));

      res.status(400).json({
        error: "Payment verification failed: Invalid PayU security hash or non-success status.",
      });
      return;
    }

    const [updatedBooking] = await db
      .update(eventBookingsTable)
      .set({
        status: "paid",
        paymentGateway: "payu",
        payuMihpayid: mihpayid ? String(mihpayid) : null,
        payuHash: String(hash),
        updatedAt: new Date(),
      })
      .where(eq(eventBookingsTable.id, booking.id))
      .returning();

    if (booking.status !== "paid" && updatedBooking.couponCode) {
      await incrementCouponUsage(updatedBooking.couponCode);
    }

    res.status(200).json({
      success: true,
      verified: true,
      ticketCode: updatedBooking.ticketCode,
      booking: updatedBooking,
    });
  } catch (err: any) {
    console.error("PayU payment verification error:", err);
    res.status(500).json({ error: err?.message || "Internal server error during payment verification." });
  }
});

// -----------------------------------------------------------------------------
// GET /api/payments/booking-by-txnid/:txnid
// Fetch ticket booking details by PayU transaction ID (used when returning from PayU)
// -----------------------------------------------------------------------------
router.get("/booking-by-txnid/:txnid", async (req: Request, res: Response): Promise<void> => {
  await ensureEventBookingsTable();

  try {
    const txnid = String(req.params.txnid || "").trim();
    if (!txnid) {
      res.status(400).json({ error: "Transaction ID is required." });
      return;
    }
    const bookings = await db
      .select()
      .from(eventBookingsTable)
      .where(eq(eventBookingsTable.payuTxnid, txnid))
      .limit(1);

    if (bookings.length === 0) {
      res.status(404).json({ error: "Booking not found for this transaction ID." });
      return;
    }

    res.status(200).json({ success: true, booking: bookings[0] });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to fetch booking by transaction ID." });
  }
});

// -----------------------------------------------------------------------------
// GET /api/payments/booking/:ticketCode
// Fetch ticket booking details
// -----------------------------------------------------------------------------
router.get("/booking/:ticketCode", async (req: Request, res: Response): Promise<void> => {
  await ensureEventBookingsTable();

  try {
    const ticketCode = String(req.params.ticketCode || "");
    const bookings = await db
      .select()
      .from(eventBookingsTable)
      .where(eq(eventBookingsTable.ticketCode, ticketCode))
      .limit(1);

    if (bookings.length === 0) {
      res.status(404).json({ error: "Ticket booking not found." });
      return;
    }

    res.status(200).json({ success: true, booking: bookings[0] });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to fetch booking details." });
  }
});

// -----------------------------------------------------------------------------
// GET /api/payments/my-bookings
// Fetch all bookings belonging to a user (by email, phone, or ticketCode)
// Enriched with event metadata (date, time, venue, city, image, rates)
// -----------------------------------------------------------------------------
router.get("/my-bookings", async (req: Request, res: Response): Promise<void> => {
  await ensureEventBookingsTable();

  try {
    const rawEmail = String(req.query.email || "").trim().toLowerCase();
    const rawPhone = String(req.query.phone || "").trim();
    const rawTicketCode = String(req.query.ticketCode || "").trim().toUpperCase();

    const phoneDigits = rawPhone.replace(/\D/g, "");
    const cleanPhoneSuffix = phoneDigits.length >= 10 ? phoneDigits.slice(-10) : "";

    const conditions = [];
    if (rawEmail) {
      conditions.push(sql`LOWER(TRIM(${eventBookingsTable.customerEmail})) = ${rawEmail}`);
    }
    if (cleanPhoneSuffix) {
      conditions.push(
        sql`RIGHT(REGEXP_REPLACE(COALESCE(${eventBookingsTable.customerPhone}, ''), '\\D', '', 'g'), 10) = ${cleanPhoneSuffix}`
      );
    } else if (rawPhone) {
      conditions.push(sql`TRIM(${eventBookingsTable.customerPhone}) = ${rawPhone}`);
    }
    if (rawTicketCode) {
      conditions.push(sql`UPPER(TRIM(${eventBookingsTable.ticketCode})) = ${rawTicketCode}`);
    }

    if (conditions.length === 0) {
      res.status(400).json({ error: "Provide email, phone, or ticketCode to load bookings." });
      return;
    }

    const bookings = await db
      .select()
      .from(eventBookingsTable)
      .where(conditions.length === 1 ? conditions[0] : or(...conditions))
      .orderBy(desc(eventBookingsTable.createdAt));

    let eventsMap = new Map<string, typeof eventsTable.$inferSelect>();
    try {
      const allEvents = await db.select().from(eventsTable);
      for (const ev of allEvents) {
        eventsMap.set(String(ev.id), ev);
        if (ev.slug) eventsMap.set(ev.slug, ev);
      }
    } catch {
      // Ignore if events table has not been initialized yet
    }

    const enrichedBookings = bookings.map((b) => {
      const ev = eventsMap.get(String(b.eventId));
      return {
        ...b,
        event: ev
          ? {
            id: ev.id,
            slug: ev.slug,
            title: ev.title,
            category: ev.category,
            date: ev.date,
            time: ev.time,
            displayDate: ev.displayDate,
            venue: ev.venue,
            address: ev.address,
            city: ev.city,
            image: ev.image,
            bannerImage: ev.bannerImage,
            performerPrice: ev.performerPrice,
            audiencePrice: ev.audiencePrice,
          }
          : null,
      };
    });

    res.status(200).json({
      success: true,
      bookings: enrichedBookings,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to fetch user bookings." });
  }
});

// -----------------------------------------------------------------------------
// GET /api/payments/bookings (Admin list of all bookings & ticket sales summary)
// -----------------------------------------------------------------------------
router.get("/bookings", async (req: Request, res: Response): Promise<void> => {
  await ensureEventBookingsTable();

  try {
    const allBookings = await db
      .select()
      .from(eventBookingsTable)
      .orderBy(desc(eventBookingsTable.createdAt));

    const eventIdFilter = String(req.query.eventId || "").trim();
    const ticketTypeFilter = String(req.query.ticketType || "").trim().toLowerCase();
    const statusFilter = String(req.query.status || "").trim().toLowerCase();
    const searchFilter = String(req.query.search || "").trim().toLowerCase();

    // Summary metrics are computed across all bookings (or event-filtered if eventId is provided)
    const baseForSummary = eventIdFilter && eventIdFilter !== "all"
      ? allBookings.filter((b) => String(b.eventId) === eventIdFilter)
      : allBookings;

    let totalRevenue = 0;
    let totalDiscountGiven = 0;
    let paidBookingsCount = 0;
    let checkedInCount = 0;
    let pendingBookingsCount = 0;
    let failedBookingsCount = 0;
    let totalPerformers = 0;
    let totalAudience = 0;
    let performerBookingsCount = 0;
    let audienceBookingsCount = 0;
    let performerRevenue = 0;
    let audienceRevenue = 0;

    const eventMap: Record<
      string,
      {
        eventId: string;
        eventTitle: string;
        paidBookings: number;
        performerTickets: number;
        audienceTickets: number;
        totalTickets: number;
        revenue: number;
        discounts: number;
      }
    > = {};

    for (const b of baseForSummary) {
      if (b.status === "paid") {
        paidBookingsCount += 1;
        if (b.checkedIn) checkedInCount += 1;
        totalRevenue += b.amount || 0;
        totalDiscountGiven += b.discountAmount || 0;
        totalPerformers += b.performerCount || 0;
        totalAudience += b.audienceCount || 0;

        if ((b.ticketType || "").toLowerCase() === "performer") {
          performerBookingsCount += 1;
          performerRevenue += b.amount || 0;
        } else {
          audienceBookingsCount += 1;
          audienceRevenue += b.amount || 0;
        }

        const key = String(b.eventId);
        if (!eventMap[key]) {
          eventMap[key] = {
            eventId: key,
            eventTitle: b.eventTitle,
            paidBookings: 0,
            performerTickets: 0,
            audienceTickets: 0,
            totalTickets: 0,
            revenue: 0,
            discounts: 0,
          };
        }
        eventMap[key].paidBookings += 1;
        eventMap[key].performerTickets += b.performerCount || 0;
        eventMap[key].audienceTickets += b.audienceCount || 0;
        eventMap[key].totalTickets += (b.performerCount || 0) + (b.audienceCount || 0);
        eventMap[key].revenue += b.amount || 0;
        eventMap[key].discounts += b.discountAmount || 0;
      } else if (b.status === "failed") {
        failedBookingsCount += 1;
      } else {
        pendingBookingsCount += 1;
      }
    }

    const filteredBookings = allBookings.filter((b) => {
      if (eventIdFilter && eventIdFilter !== "all" && String(b.eventId) !== eventIdFilter) {
        return false;
      }
      if (
        ticketTypeFilter &&
        ticketTypeFilter !== "all" &&
        (b.ticketType || "").toLowerCase() !== ticketTypeFilter
      ) {
        return false;
      }
      if (statusFilter && statusFilter !== "all" && (b.status || "").toLowerCase() !== statusFilter) {
        return false;
      }
      if (searchFilter) {
        const hay = [
          b.ticketCode,
          b.customerName,
          b.customerPhone,
          b.customerEmail,
          b.city,
          b.eventTitle,
          b.performanceType,
          b.couponCode,
          b.payuMihpayid,
          b.payuTxnid,
          b.razorpayPaymentId,
          b.razorpayOrderId,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(searchFilter)) return false;
      }
      return true;
    });

    res.status(200).json({
      success: true,
      bookings: filteredBookings,
      summary: {
        totalBookings: baseForSummary.length,
        paidBookingsCount,
        checkedInCount,
        pendingBookingsCount,
        failedBookingsCount,
        totalRevenue,
        totalDiscountGiven,
        totalPerformers,
        totalAudience,
        totalTicketsSold: totalPerformers + totalAudience,
        performerBookingsCount,
        audienceBookingsCount,
        performerRevenue,
        audienceRevenue,
        eventBreakdown: Object.values(eventMap).sort((a, b) => b.revenue - a.revenue),
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to fetch bookings list." });
  }
});

// -----------------------------------------------------------------------------
// QR Scan Lookup & Entry Check-in Endpoints (Superadmin & QR Scanner Admins)
// -----------------------------------------------------------------------------
function extractTicketCodeFromQr(raw: string): string {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("{")) {
    try {
      const parsed = JSON.parse(trimmed);
      const fromJson = parsed?.ticketCode || parsed?.ticketId || parsed?.code;
      if (fromJson) {
        return String(fromJson).trim().toUpperCase();
      }
    } catch {
      // Ignore malformed JSON and fall back to pattern matching
    }
  }

  const ofMatch = trimmed.match(/\b(OF-[A-Z0-9]{4,16})\b/i);
  if (ofMatch && ofMatch[1]) {
    return ofMatch[1].toUpperCase();
  }

  return trimmed.toUpperCase();
}

async function buildScanEnrichment(booking: EventBooking) {
  let eventDetails: {
    id: number;
    slug: string;
    title: string;
    date: string;
    time: string;
    displayDate: string | null;
    venue: string;
    city: string;
  } | null = null;

  try {
    const numericId = Number(booking.eventId);
    const isNumeric = Number.isInteger(numericId) && numericId > 0;
    const [ev] = await db
      .select()
      .from(eventsTable)
      .where(
        isNumeric
          ? or(eq(eventsTable.id, numericId), eq(eventsTable.slug, String(booking.eventId)))
          : eq(eventsTable.slug, String(booking.eventId))
      )
      .limit(1);

    if (ev) {
      eventDetails = {
        id: ev.id,
        slug: ev.slug,
        title: ev.title,
        date: ev.date,
        time: ev.time,
        displayDate: ev.displayDate,
        venue: ev.venue,
        city: ev.city,
      };
    }
  } catch {
    // Ignore if events table lookup unavailable
  }

  let totalPersons = 0;
  let checkedInPersons = 0;
  let checkedInPerformers = 0;
  let checkedInAudience = 0;
  let totalBookings = 0;
  let checkedInBookings = 0;

  try {
    const siblingBookings = await db
      .select()
      .from(eventBookingsTable)
      .where(
        and(
          eq(eventBookingsTable.eventId, String(booking.eventId)),
          eq(eventBookingsTable.status, "paid")
        )
      );

    for (const row of siblingBookings) {
      const perf = row.performerCount || 0;
      const aud = row.audienceCount || 0;
      totalBookings += 1;
      totalPersons += perf + aud;
      if (row.checkedIn) {
        checkedInBookings += 1;
        checkedInPersons += perf + aud;
        checkedInPerformers += perf;
        checkedInAudience += aud;
      }
    }
  } catch {
    const perf = booking.performerCount || 0;
    const aud = booking.audienceCount || 0;
    totalPersons = perf + aud;
    if (booking.checkedIn) {
      checkedInPersons = perf + aud;
      checkedInPerformers = perf;
      checkedInAudience = aud;
    }
  }

  return {
    event: eventDetails,
    eventStats: {
      totalPersons,
      checkedInPersons,
      checkedInPerformers,
      checkedInAudience,
      totalBookings,
      checkedInBookings,
    },
  };
}

async function handleScanLookup(req: Request, res: Response, rawCode: string): Promise<void> {
  const admin = extractAdminFromRequest(req);
  if (!admin) {
    res.status(401).json({ error: "Unauthorized. Please sign in to scan tickets." });
    return;
  }

  await ensureEventBookingsTable();
  const ticketCode = extractTicketCodeFromQr(rawCode);
  if (!ticketCode) {
    res.status(400).json({ error: "Ticket QR code is required." });
    return;
  }

  const [booking] = await db
    .select()
    .from(eventBookingsTable)
    .where(eq(eventBookingsTable.ticketCode, ticketCode))
    .limit(1);

  if (!booking) {
    res.status(404).json({
      success: false,
      valid: false,
      ticketCode,
      error: `No ticket found matching code "${ticketCode}".`,
    });
    return;
  }

  const enrichment = await buildScanEnrichment(booking);

  res.status(200).json({
    success: true,
    valid: booking.status === "paid",
    ticketCode: booking.ticketCode,
    alreadyEntered: Boolean(booking.checkedIn),
    checkedIn: Boolean(booking.checkedIn),
    checkedInAt: booking.checkedInAt,
    checkedInBy: booking.checkedInBy,
    booking,
    ...enrichment,
  });
}

router.get("/scan/:code", async (req: Request, res: Response): Promise<void> => {
  try {
    await handleScanLookup(req, res, String(req.params.code || ""));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to look up scanned QR ticket." });
  }
});

router.post("/scan", async (req: Request, res: Response): Promise<void> => {
  try {
    const raw = req.body?.qrData || req.body?.ticketCode || req.body?.code || "";
    await handleScanLookup(req, res, String(raw));
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to look up scanned QR ticket." });
  }
});

router.post("/check-in/:ticketCode", async (req: Request, res: Response): Promise<void> => {
  try {
    const admin = extractAdminFromRequest(req);
    if (!admin) {
      res.status(401).json({ error: "Unauthorized. Please sign in to mark ticket entry." });
      return;
    }

    await ensureEventBookingsTable();
    const ticketCode = extractTicketCodeFromQr(String(req.params.ticketCode || ""));
    if (!ticketCode) {
      res.status(400).json({ error: "Valid ticket code is required." });
      return;
    }

    const [booking] = await db
      .select()
      .from(eventBookingsTable)
      .where(eq(eventBookingsTable.ticketCode, ticketCode))
      .limit(1);

    if (!booking) {
      res.status(404).json({ error: `No ticket found matching code "${ticketCode}".` });
      return;
    }

    if (booking.status !== "paid") {
      res.status(400).json({
        error: `Ticket payment status is "${booking.status}". Only paid tickets can be marked entered.`,
        booking,
      });
      return;
    }

    // Already marked entered -> preserve original entry timestamp & staff identity
    if (booking.checkedIn) {
      const enrichment = await buildScanEnrichment(booking);
      res.status(200).json({
        success: true,
        alreadyEntered: true,
        markedEntered: false,
        message: "Ticket has already been marked entered.",
        checkedIn: true,
        checkedInAt: booking.checkedInAt,
        checkedInBy: booking.checkedInBy,
        booking,
        ...enrichment,
      });
      return;
    }

    const checkedInLabel = admin.name ? `${admin.name} (${admin.email})` : admin.email;
    const entryTimestamp = new Date();

    const [updated] = await db
      .update(eventBookingsTable)
      .set({
        checkedIn: true,
        checkedInAt: entryTimestamp,
        checkedInBy: checkedInLabel,
        updatedAt: entryTimestamp,
      })
      .where(and(eq(eventBookingsTable.id, booking.id), eq(eventBookingsTable.checkedIn, false)))
      .returning();

    if (!updated) {
      // Handle rare concurrent check-in race: return already-recorded entry details
      const [latest] = await db
        .select()
        .from(eventBookingsTable)
        .where(eq(eventBookingsTable.id, booking.id))
        .limit(1);

      const finalRow = latest || booking;
      const enrichment = await buildScanEnrichment(finalRow);

      res.status(200).json({
        success: true,
        alreadyEntered: true,
        markedEntered: false,
        message: "Ticket has already been marked entered.",
        checkedIn: Boolean(latest?.checkedIn),
        checkedInAt: latest?.checkedInAt || entryTimestamp,
        checkedInBy: latest?.checkedInBy || checkedInLabel,
        booking: finalRow,
        ...enrichment,
      });
      return;
    }

    const enrichment = await buildScanEnrichment(updated);
    res.status(200).json({
      success: true,
      alreadyEntered: false,
      markedEntered: true,
      message: "Entry marked successfully.",
      checkedIn: true,
      checkedInAt: updated.checkedInAt,
      checkedInBy: updated.checkedInBy,
      booking: updated,
      ...enrichment,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to mark ticket entry." });
  }
});

export default router;
