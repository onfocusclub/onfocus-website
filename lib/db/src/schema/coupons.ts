import { pgTable, text, serial, integer, boolean, timestamp } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod/v4";

export const couponsTable = pgTable("coupons", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  description: text("description"),
  discountType: text("discount_type").notNull().default("percentage"), // "percentage" | "fixed"
  discountValue: integer("discount_value").notNull(), // % (1-100) or INR amount
  maxDiscountAmount: integer("max_discount_amount"), // Optional cap in INR for percentage coupons
  minOrderAmount: integer("min_order_amount").notNull().default(0), // Minimum subtotal in INR
  applicableTo: text("applicable_to").notNull().default("both"), // "both" | "performer" | "audience"
  eventId: integer("event_id"), // Optional specific event ID; null = all events
  usageLimit: integer("usage_limit"), // Optional max redemptions; null = unlimited
  usedCount: integer("used_count").notNull().default(0),
  validFrom: timestamp("valid_from", { withTimezone: true }),
  validUntil: timestamp("valid_until", { withTimezone: true }),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertCouponSchema = createInsertSchema(couponsTable).omit({
  id: true,
  usedCount: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertCoupon = z.infer<typeof insertCouponSchema>;
export type Coupon = typeof couponsTable.$inferSelect;
