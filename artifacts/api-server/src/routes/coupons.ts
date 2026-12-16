import { Router, type Request, type Response } from "express";
import { Pool } from "pg";
import { desc, eq, or, sql } from "drizzle-orm";
import { db, couponsTable, eventsTable, type Coupon } from "@workspace/db";

const router = Router();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

let isTableInitialized = false;
export async function ensureCouponsTable(): Promise<void> {
  if (isTableInitialized) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS coupons (
        id SERIAL PRIMARY KEY,
        code TEXT NOT NULL UNIQUE,
        description TEXT,
        discount_type TEXT NOT NULL DEFAULT 'percentage',
        discount_value INT NOT NULL,
        max_discount_amount INT,
        min_order_amount INT NOT NULL DEFAULT 0,
        applicable_to TEXT NOT NULL DEFAULT 'both',
        event_id INT,
        usage_limit INT,
        used_count INT NOT NULL DEFAULT 0,
        valid_from TIMESTAMPTZ,
        valid_until TIMESTAMPTZ,
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons(code);
    `);
    isTableInitialized = true;
  } catch (err) {
    console.warn("Could not auto-initialize coupons table via pool:", err);
    isTableInitialized = true;
  }
}

function normalizeCode(raw: unknown): string {
  return String(raw || "")
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function toOptionalPositiveInt(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return null;
  return Math.floor(num);
}

function toOptionalDate(val: unknown, endOfDay = false): Date | null {
  if (val === null || val === undefined || val === "") return null;
  const str = String(val).trim();
  if (!str) return null;
  // If date-only string YYYY-MM-DD and endOfDay requested, set to 23:59:59.999 local/UTC
  if (endOfDay && /^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const dt = new Date(`${str}T23:59:59.999Z`);
    return Number.isNaN(dt.getTime()) ? null : dt;
  }
  const dt = new Date(str);
  return Number.isNaN(dt.getTime()) ? null : dt;
}

export interface CouponValidationResult {
  valid: boolean;
  error?: string;
  coupon?: Coupon;
  discountAmount: number;
  finalTotal: number;
}

export async function validateAndComputeCouponDiscount(params: {
  code: string;
  ticketType: string;
  eventId?: string | number | null;
  subtotal: number;
}): Promise<CouponValidationResult> {
  await ensureCouponsTable();

  const subtotal = Math.max(0, Math.round(Number(params.subtotal) || 0));
  const cleanCode = normalizeCode(params.code);

  if (!cleanCode) {
    return { valid: false, error: "Please enter a coupon code.", discountAmount: 0, finalTotal: subtotal };
  }

  const [coupon] = await db
    .select()
    .from(couponsTable)
    .where(eq(couponsTable.code, cleanCode))
    .limit(1);

  if (!coupon) {
    return { valid: false, error: "Invalid coupon code. Please check and try again.", discountAmount: 0, finalTotal: subtotal };
  }

  if (!coupon.isActive) {
    return { valid: false, error: "This coupon is currently inactive.", discountAmount: 0, finalTotal: subtotal };
  }

  const now = new Date();
  if (coupon.validFrom && now < new Date(coupon.validFrom)) {
    return { valid: false, error: "This coupon is not active yet.", discountAmount: 0, finalTotal: subtotal };
  }
  if (coupon.validUntil && now > new Date(coupon.validUntil)) {
    return { valid: false, error: "This coupon has expired.", discountAmount: 0, finalTotal: subtotal };
  }

  if (coupon.usageLimit !== null && coupon.usageLimit > 0 && coupon.usedCount >= coupon.usageLimit) {
    return { valid: false, error: "This coupon has reached its maximum usage limit.", discountAmount: 0, finalTotal: subtotal };
  }

  const normalizedTicketType = String(params.ticketType || "").trim().toLowerCase();
  if (coupon.applicableTo === "performer" && normalizedTicketType !== "performer") {
    return {
      valid: false,
      error: "This coupon is only valid for Performer tickets.",
      discountAmount: 0,
      finalTotal: subtotal,
    };
  }
  if (coupon.applicableTo === "audience" && normalizedTicketType !== "audience") {
    return {
      valid: false,
      error: "This coupon is only valid for Audience / Participant tickets.",
      discountAmount: 0,
      finalTotal: subtotal,
    };
  }

  if (coupon.eventId !== null) {
    const incomingEvent = params.eventId ? String(params.eventId).trim() : "";
    let matchesEvent = incomingEvent === String(coupon.eventId);

    if (!matchesEvent && incomingEvent) {
      // Event URL / params may pass slug instead of numeric ID
      const [ev] = await db
        .select({ id: eventsTable.id })
        .from(eventsTable)
        .where(eq(eventsTable.slug, incomingEvent))
        .limit(1);
      if (ev && ev.id === coupon.eventId) {
        matchesEvent = true;
      }
    }

    if (!matchesEvent) {
      return {
        valid: false,
        error: "This coupon is not applicable to the selected event.",
        discountAmount: 0,
        finalTotal: subtotal,
      };
    }
  }

  if (subtotal < (coupon.minOrderAmount || 0)) {
    return {
      valid: false,
      error: `Minimum order total of ₹${coupon.minOrderAmount} is required to use this coupon.`,
      discountAmount: 0,
      finalTotal: subtotal,
    };
  }

  let discountAmount = 0;
  if (coupon.discountType === "percentage") {
    discountAmount = Math.round((subtotal * coupon.discountValue) / 100);
    if (coupon.maxDiscountAmount !== null && coupon.maxDiscountAmount > 0) {
      discountAmount = Math.min(discountAmount, coupon.maxDiscountAmount);
    }
  } else {
    discountAmount = coupon.discountValue;
  }

  discountAmount = Math.min(subtotal, Math.max(0, discountAmount));
  const finalTotal = Math.max(0, subtotal - discountAmount);

  return {
    valid: true,
    coupon,
    discountAmount,
    finalTotal,
  };
}

export async function incrementCouponUsage(code: string | null | undefined): Promise<void> {
  if (!code) return;
  const cleanCode = normalizeCode(code);
  if (!cleanCode) return;
  try {
    await ensureCouponsTable();
    await db
      .update(couponsTable)
      .set({
        usedCount: sql`${couponsTable.usedCount} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(couponsTable.code, cleanCode));
  } catch (err) {
    console.warn("Could not increment coupon usage:", err);
  }
}

// -----------------------------------------------------------------------------
// POST /api/coupons/validate — Validate coupon at checkout
// -----------------------------------------------------------------------------
router.post("/validate", async (req: Request, res: Response): Promise<void> => {
  try {
    const { code, ticketType, eventId, subtotal } = req.body;
    const result = await validateAndComputeCouponDiscount({
      code: String(code || ""),
      ticketType: String(ticketType || ""),
      eventId,
      subtotal: Number(subtotal) || 0,
    });

    if (!result.valid || !result.coupon) {
      res.status(400).json({
        valid: false,
        error: result.error || "Invalid coupon code",
      });
      return;
    }

    res.json({
      valid: true,
      discountAmount: result.discountAmount,
      finalTotal: result.finalTotal,
      coupon: {
        id: result.coupon.id,
        code: result.coupon.code,
        description: result.coupon.description,
        discountType: result.coupon.discountType,
        discountValue: result.coupon.discountValue,
        maxDiscountAmount: result.coupon.maxDiscountAmount,
        minOrderAmount: result.coupon.minOrderAmount,
        applicableTo: result.coupon.applicableTo,
      },
    });
  } catch (err) {
    console.error("Error validating coupon:", err);
    res.status(500).json({ valid: false, error: "Failed to validate coupon code" });
  }
});

// -----------------------------------------------------------------------------
// GET /api/coupons — List all coupons (Admin)
// -----------------------------------------------------------------------------
router.get("/", async (req: Request, res: Response): Promise<void> => {
  await ensureCouponsTable();

  try {
    const coupons = await db
      .select()
      .from(couponsTable)
      .orderBy(desc(couponsTable.createdAt));

    let eventTitleMap: Record<number, string> = {};
    try {
      const evs = await db
        .select({ id: eventsTable.id, title: eventsTable.title })
        .from(eventsTable);
      for (const ev of evs) {
        eventTitleMap[ev.id] = ev.title;
      }
    } catch {
      // ignore if events table doesn't exist yet
    }

    const search = String(req.query.search || "").trim().toLowerCase();
    const applicableToFilter = String(req.query.applicableTo || "").trim().toLowerCase();
    const activeFilter = req.query.active;

    const enriched = coupons
      .map((c) => ({
        ...c,
        eventTitle: c.eventId ? eventTitleMap[c.eventId] || `Event #${c.eventId}` : null,
      }))
      .filter((c) => {
        if (search) {
          const matchCode = c.code.toLowerCase().includes(search);
          const matchDesc = (c.description || "").toLowerCase().includes(search);
          if (!matchCode && !matchDesc) return false;
        }
        if (applicableToFilter && applicableToFilter !== "all" && c.applicableTo !== applicableToFilter) {
          return false;
        }
        if (activeFilter === "true" && !c.isActive) return false;
        if (activeFilter === "false" && c.isActive) return false;
        return true;
      });

    res.json({ coupons: enriched });
  } catch (err) {
    console.error("Error fetching coupons:", err);
    res.status(500).json({ error: "Failed to fetch coupons" });
  }
});

// -----------------------------------------------------------------------------
// GET /api/coupons/:id — Get coupon by ID or code
// -----------------------------------------------------------------------------
router.get("/:id", async (req: Request, res: Response): Promise<void> => {
  await ensureCouponsTable();
  const rawParam = req.params.id;
  const param = String(Array.isArray(rawParam) ? rawParam[0] : rawParam);
  const numericId = Number(param);
  const isNumeric = Number.isInteger(numericId) && numericId > 0;

  try {
    const condition = isNumeric
      ? or(eq(couponsTable.id, numericId), eq(couponsTable.code, normalizeCode(param)))
      : eq(couponsTable.code, normalizeCode(param));

    const [coupon] = await db.select().from(couponsTable).where(condition).limit(1);
    if (!coupon) {
      res.status(404).json({ error: "Coupon not found" });
      return;
    }
    res.json(coupon);
  } catch (err) {
    console.error("Error fetching coupon:", err);
    res.status(500).json({ error: "Failed to fetch coupon" });
  }
});

// -----------------------------------------------------------------------------
// POST /api/coupons — Create a new coupon
// -----------------------------------------------------------------------------
router.post("/", async (req: Request, res: Response): Promise<void> => {
  await ensureCouponsTable();
  const {
    code,
    description,
    discountType = "percentage",
    discountValue,
    maxDiscountAmount,
    minOrderAmount = 0,
    applicableTo = "both",
    eventId,
    usageLimit,
    validFrom,
    validUntil,
    isActive = true,
  } = req.body;

  const cleanCode = normalizeCode(code);
  if (!cleanCode) {
    res.status(400).json({ error: "Coupon code is required" });
    return;
  }

  const normalizedType = String(discountType).toLowerCase() === "fixed" ? "fixed" : "percentage";
  const numericValue = Number(discountValue);
  if (!Number.isFinite(numericValue) || numericValue <= 0) {
    res.status(400).json({ error: "Discount value must be greater than 0" });
    return;
  }
  if (normalizedType === "percentage" && numericValue > 100) {
    res.status(400).json({ error: "Percentage discount cannot exceed 100%" });
    return;
  }

  const normalizedApplicable = ["both", "performer", "audience"].includes(String(applicableTo).toLowerCase())
    ? String(applicableTo).toLowerCase()
    : "both";

  const parsedFrom = toOptionalDate(validFrom, false);
  const parsedUntil = toOptionalDate(validUntil, true);
  if (parsedFrom && parsedUntil && parsedFrom > parsedUntil) {
    res.status(400).json({ error: "Valid Until date must be after Valid From date" });
    return;
  }

  try {
    const [created] = await db
      .insert(couponsTable)
      .values({
        code: cleanCode,
        description: description ? String(description).trim() : null,
        discountType: normalizedType,
        discountValue: Math.round(numericValue),
        maxDiscountAmount: normalizedType === "percentage" ? toOptionalPositiveInt(maxDiscountAmount) : null,
        minOrderAmount: toOptionalPositiveInt(minOrderAmount) ?? 0,
        applicableTo: normalizedApplicable,
        eventId: toOptionalPositiveInt(eventId),
        usageLimit: toOptionalPositiveInt(usageLimit),
        validFrom: parsedFrom,
        validUntil: parsedUntil,
        isActive: Boolean(isActive),
      })
      .returning();

    res.status(201).json(created);
  } catch (err: any) {
    console.error("Error creating coupon:", err);
    if (err.code === "23505") {
      res.status(409).json({ error: `A coupon with code "${cleanCode}" already exists` });
      return;
    }
    res.status(500).json({ error: "Failed to create coupon" });
  }
});

// -----------------------------------------------------------------------------
// PATCH /api/coupons/:id or PUT — Update coupon
// -----------------------------------------------------------------------------
async function updateCouponHandler(req: Request, res: Response): Promise<void> {
  await ensureCouponsTable();
  const rawParam = req.params.id;
  const param = String(Array.isArray(rawParam) ? rawParam[0] : rawParam);
  const numericId = Number(param);
  const isNumeric = Number.isInteger(numericId) && numericId > 0;

  try {
    const condition = isNumeric
      ? eq(couponsTable.id, numericId)
      : eq(couponsTable.code, normalizeCode(param));

    const [existing] = await db.select().from(couponsTable).where(condition).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Coupon not found" });
      return;
    }

    const {
      code,
      description,
      discountType,
      discountValue,
      maxDiscountAmount,
      minOrderAmount,
      applicableTo,
      eventId,
      usageLimit,
      validFrom,
      validUntil,
      isActive,
    } = req.body;

    const updateData: Partial<Record<string, unknown>> = {
      updatedAt: new Date(),
    };

    if (code !== undefined) {
      const cleanCode = normalizeCode(code);
      if (!cleanCode) {
        res.status(400).json({ error: "Coupon code cannot be empty" });
        return;
      }
      updateData.code = cleanCode;
    }

    if (description !== undefined) {
      updateData.description = description ? String(description).trim() : null;
    }

    const effectiveType =
      discountType !== undefined
        ? String(discountType).toLowerCase() === "fixed"
          ? "fixed"
          : "percentage"
        : existing.discountType;

    if (discountType !== undefined) {
      updateData.discountType = effectiveType;
    }

    if (discountValue !== undefined) {
      const val = Number(discountValue);
      if (!Number.isFinite(val) || val <= 0) {
        res.status(400).json({ error: "Discount value must be greater than 0" });
        return;
      }
      if (effectiveType === "percentage" && val > 100) {
        res.status(400).json({ error: "Percentage discount cannot exceed 100%" });
        return;
      }
      updateData.discountValue = Math.round(val);
    }

    if (maxDiscountAmount !== undefined || discountType !== undefined) {
      updateData.maxDiscountAmount =
        effectiveType === "percentage" ? toOptionalPositiveInt(maxDiscountAmount) : null;
    }

    if (minOrderAmount !== undefined) {
      updateData.minOrderAmount = toOptionalPositiveInt(minOrderAmount) ?? 0;
    }

    if (applicableTo !== undefined) {
      const norm = String(applicableTo).toLowerCase();
      if (!["both", "performer", "audience"].includes(norm)) {
        res.status(400).json({ error: "applicableTo must be both, performer, or audience" });
        return;
      }
      updateData.applicableTo = norm;
    }

    if (eventId !== undefined) {
      updateData.eventId = toOptionalPositiveInt(eventId);
    }

    if (usageLimit !== undefined) {
      updateData.usageLimit = toOptionalPositiveInt(usageLimit);
    }

    const nextFrom = validFrom !== undefined ? toOptionalDate(validFrom, false) : existing.validFrom;
    const nextUntil = validUntil !== undefined ? toOptionalDate(validUntil, true) : existing.validUntil;
    if (nextFrom && nextUntil && nextFrom > nextUntil) {
      res.status(400).json({ error: "Valid Until date must be after Valid From date" });
      return;
    }

    if (validFrom !== undefined) updateData.validFrom = nextFrom;
    if (validUntil !== undefined) updateData.validUntil = nextUntil;
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);

    const [updated] = await db
      .update(couponsTable)
      .set(updateData)
      .where(eq(couponsTable.id, existing.id))
      .returning();

    res.json(updated);
  } catch (err: any) {
    console.error("Error updating coupon:", err);
    if (err.code === "23505") {
      res.status(409).json({ error: "Coupon code is already in use" });
      return;
    }
    res.status(500).json({ error: "Failed to update coupon" });
  }
}

router.patch("/:id", updateCouponHandler);
router.put("/:id", updateCouponHandler);

// -----------------------------------------------------------------------------
// DELETE /api/coupons/:id — Delete a coupon
// -----------------------------------------------------------------------------
router.delete("/:id", async (req: Request, res: Response): Promise<void> => {
  await ensureCouponsTable();
  const rawParam = req.params.id;
  const param = String(Array.isArray(rawParam) ? rawParam[0] : rawParam);
  const numericId = Number(param);
  const isNumeric = Number.isInteger(numericId) && numericId > 0;

  try {
    const condition = isNumeric
      ? eq(couponsTable.id, numericId)
      : eq(couponsTable.code, normalizeCode(param));

    const [existing] = await db.select().from(couponsTable).where(condition).limit(1);
    if (!existing) {
      res.status(404).json({ error: "Coupon not found" });
      return;
    }

    await db.delete(couponsTable).where(eq(couponsTable.id, existing.id));

    res.json({
      success: true,
      deleted: true,
      id: existing.id,
      code: existing.code,
      message: `Coupon "${existing.code}" deleted successfully`,
    });
  } catch (err) {
    console.error("Error deleting coupon:", err);
    res.status(500).json({ error: "Failed to delete coupon" });
  }
});

export default router;
