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
      CREATE INDEX IF NOT EXISTS idx_event_bookings_idempotency ON event_bookings(idempotency_key);
      CREATE INDEX IF NOT EXISTS idx_event_bookings_rzp_order ON event_bookings(razorpay_order_id);
    `);
    isTableInitialized = true;
  } catch (err) {
    console.warn("Could not ensure event_bookings table:", err);
  }
}

function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;

  if (!keyId || !keySecret) {
    throw new Error("Razorpay credentials (RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET) are not configured on the server.");
  }

  return {
    keyId,
    keySecret,
    authHeader: `Basic ${Buffer.from(`${keyId}:${keySecret}`).toString("base64")}`,
  };
}

function verifyRazorpaySignature(
  orderId: string,
  paymentId: string,
  signature: string,
  secret: string
): boolean {
  try {
    const expectedSignature = crypto
      .createHmac("sha256", secret)
      .update(`${orderId}|${paymentId}`)
      .digest("hex");

    return crypto.timingSafeEqual(
      Buffer.from(expectedSignature, "utf-8"),
      Buffer.from(signature, "utf-8")
    );
  } catch (err) {
    console.error("Signature verification error:", err);
    return false;
  }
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
          status: existing.razorpayOrderId ? existing.status : "submitted",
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
// Creates a Razorpay Order with Idempotency Key support for Performer & Audience Tickets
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
    } = req.body;

    if (!eventId || !eventTitle || !ticketType || !customerName || !customerPhone) {
      res.status(400).json({
        error: "Missing required booking details: eventId, eventTitle, ticketType, customerName, customerPhone are required.",
      });
      return;
    }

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

      // If order already created in Razorpay and pricing/quantities haven't changed, replay order
      if (
        existingRecord.razorpayOrderId &&
        existingRecord.amount === totalAmount &&
        (existingRecord.couponCode || null) === verifiedCouponCode &&
        existingRecord.audienceCount === Number(audienceCount)
      ) {
        const { keyId } = getRazorpayCredentials();
        res.status(200).json({
          success: true,
          idempotentReplay: true,
          orderId: existingRecord.razorpayOrderId,
          amount: existingRecord.amount * 100, // paise
          currency: existingRecord.currency,
          key: keyId,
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

      // Re-check replay after coupon discount calculation in case amount matches
      if (
        existingRecord &&
        existingRecord.razorpayOrderId &&
        existingRecord.amount === totalAmount &&
        (existingRecord.couponCode || null) === verifiedCouponCode &&
        existingRecord.audienceCount === Number(audienceCount)
      ) {
        const { keyId } = getRazorpayCredentials();
        res.status(200).json({
          success: true,
          idempotentReplay: true,
          orderId: existingRecord.razorpayOrderId,
          amount: existingRecord.amount * 100,
          currency: existingRecord.currency,
          key: keyId,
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

    // 3. Paid Ticket: Call Razorpay API to create Order
    const { keyId, authHeader } = getRazorpayCredentials();
    const amountInPaise = Math.round(totalAmount * 100);
    const rzpIdempotencyHeader = existingRecord?.razorpayOrderId
      ? `${idempotencyKey}-${amountInPaise}`
      : idempotencyKey;

    const rzpResponse = await fetch("https://api.razorpay.com/v1/orders", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: authHeader,
        "X-Razorpay-Idempotency-Key": rzpIdempotencyHeader,
      },
      body: JSON.stringify({
        amount: amountInPaise,
        currency: "INR",
        receipt: ticketCode,
        notes: {
          eventId: String(eventId),
          eventTitle: String(eventTitle).substring(0, 40),
          ticketType,
          customerName,
          customerPhone,
        },
      }),
    });

    if (!rzpResponse.ok) {
      const errorData = (await rzpResponse.json().catch(() => ({}))) as any;
      console.error("Razorpay order creation failed:", errorData);
      res.status(rzpResponse.status).json({
        error: errorData?.error?.description || "Failed to create Razorpay payment order. Please try again.",
      });
      return;
    }

    const rzpOrder: any = await rzpResponse.json();

    // 4. Save or Update Booking record with created Razorpay order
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
          razorpayOrderId: rzpOrder.id,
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
          razorpayOrderId: rzpOrder.id,
          status: "created",
          ticketCode,
        })
        .returning();
      booking = inserted;
    }

    res.status(200).json({
      success: true,
      orderId: rzpOrder.id,
      amount: rzpOrder.amount, // in paise
      currency: rzpOrder.currency,
      key: keyId,
      ticketCode,
      bookingId: booking.id,
    });
  } catch (err: any) {
    console.error("Payment create-order error:", err);
    res.status(500).json({ error: err?.message || "Internal server error during order creation." });
  }
});

// -----------------------------------------------------------------------------
// POST /api/payments/verify-payment
// Verifies Razorpay HMAC SHA256 Signature and marks ticket as paid
// -----------------------------------------------------------------------------
router.post("/verify-payment", async (req: Request, res: Response): Promise<void> => {
  await ensureEventBookingsTable();

  try {
    const { razorpayOrderId, razorpayPaymentId, razorpaySignature, idempotencyKey, bookingId } = req.body;

    if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      res.status(400).json({
        error: "Missing payment verification parameters: razorpayOrderId, razorpayPaymentId, and razorpaySignature are required.",
      });
      return;
    }

    // 1. Look up booking
    let bookingQuery = db.select().from(eventBookingsTable);
    if (bookingId) {
      bookingQuery.where(eq(eventBookingsTable.id, Number(bookingId)));
    } else if (razorpayOrderId) {
      bookingQuery.where(eq(eventBookingsTable.razorpayOrderId, razorpayOrderId));
    } else if (idempotencyKey) {
      bookingQuery.where(eq(eventBookingsTable.idempotencyKey, idempotencyKey));
    }

    const bookings = await bookingQuery.limit(1);
    if (bookings.length === 0) {
      res.status(404).json({ error: "Booking record not found for this order." });
      return;
    }

    const booking = bookings[0];

    // Idempotent verification check: if already marked paid, return success immediately
    if (booking.status === "paid" && booking.razorpayPaymentId === razorpayPaymentId) {
      res.status(200).json({
        success: true,
        verified: true,
        ticketCode: booking.ticketCode,
        booking,
        message: "Payment already verified successfully.",
      });
      return;
    }

    // 2. Cryptographic Signature Verification
    const { keySecret } = getRazorpayCredentials();
    const isValid = verifyRazorpaySignature(razorpayOrderId, razorpayPaymentId, razorpaySignature, keySecret);

    if (!isValid) {
      await db
        .update(eventBookingsTable)
        .set({ status: "failed", updatedAt: new Date() })
        .where(eq(eventBookingsTable.id, booking.id));

      res.status(400).json({
        error: "Payment verification failed: Invalid cryptographic signature.",
      });
      return;
    }

    // 3. Mark Booking as Paid
    const [updatedBooking] = await db
      .update(eventBookingsTable)
      .set({
        status: "paid",
        razorpayPaymentId,
        razorpaySignature,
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
    console.error("Payment verification error:", err);
    res.status(500).json({ error: err?.message || "Internal server error during payment verification." });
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
