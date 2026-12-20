import { pgTable, serial, text, boolean, timestamp } from "drizzle-orm/pg-core";

export const adminUsersTable = pgTable("admin_users", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  username: text("username").unique(),
  passwordHash: text("password_hash").notNull(),
  role: text("role").notNull().default("scanner"), // "scanner" | "superadmin"
  isActive: boolean("is_active").notNull().default(true),
  createdBy: text("created_by"),
  lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type AdminUserRow = typeof adminUsersTable.$inferSelect;
export type NewAdminUserRow = typeof adminUsersTable.$inferInsert;
