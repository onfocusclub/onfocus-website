import { Router, type Request, type Response, type NextFunction } from "express";
import crypto from "crypto";
import { Pool } from "pg";
import { eq, desc, or } from "drizzle-orm";
import { db, adminUsersTable } from "@workspace/db";

const router = Router();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const ADMIN_SECRET = process.env.ADMIN_SECRET || "onfocus-admin-super-secret-key-2026";
const CONFIGURED_ADMIN_PASSWORDS = [
  process.env.ADMIN_PASSWORD,
  "admin123",
  "onfocus@admin",
  "onfocus@admin2026",
  "admin",
].filter(Boolean) as string[];

const ALLOWED_ADMIN_IDENTIFIERS = [
  "onfocusclub@gmail.com",
  "admin@onfocus.club",
  "admin@onfocus.in",
  "admin",
];

export type AdminRole = "superadmin" | "scanner";

export interface AuthenticatedAdmin {
  id?: number;
  email: string;
  name: string;
  role: AdminRole;
}

let isAdminUsersTableInitialized = false;
async function ensureAdminUsersTable(): Promise<void> {
  if (isAdminUsersTableInitialized) return;
  try {
    await pool.query(`
      CREATE TABLE IF NOT EXISTS admin_users (
        id SERIAL PRIMARY KEY,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE,
        username TEXT UNIQUE,
        password_hash TEXT NOT NULL,
        role TEXT NOT NULL DEFAULT 'scanner',
        is_active BOOLEAN NOT NULL DEFAULT true,
        created_by TEXT,
        last_login_at TIMESTAMPTZ,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE INDEX IF NOT EXISTS idx_admin_users_email ON admin_users(email);
    `);
    isAdminUsersTableInitialized = true;
  } catch (err) {
    console.warn("Could not ensure admin_users table:", err);
  }
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(":");
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, "hex");
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    if (keyBuf.length !== derivedBuf.length) return false;
    return crypto.timingSafeEqual(keyBuf, derivedBuf);
  } catch {
    return false;
  }
}

function normalizeRole(role?: string | null): AdminRole {
  if (role === "scanner" || role === "qr_admin") return "scanner";
  return "superadmin";
}

// Helper to sign tokens using crypto HMAC
function generateAdminToken(admin: AuthenticatedAdmin): string {
  const payload = {
    id: admin.id,
    email: admin.email,
    name: admin.name,
    role: admin.role,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000, // 7 days
    nonce: crypto.randomBytes(8).toString("hex"),
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto
    .createHmac("sha256", ADMIN_SECRET)
    .update(encodedPayload)
    .digest("base64url");
  return `${encodedPayload}.${signature}`;
}

// Helper to verify admin token
export function verifyAdminToken(token: string): AuthenticatedAdmin | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [encodedPayload, signature] = parts;
    const expectedSignature = crypto
      .createHmac("sha256", ADMIN_SECRET)
      .update(encodedPayload)
      .digest("base64url");

    if (signature !== expectedSignature) return null;

    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf-8"));
    if (payload.exp && Date.now() > payload.exp) return null;

    const role = normalizeRole(payload.role);
    return {
      id: typeof payload.id === "number" ? payload.id : undefined,
      email: payload.email,
      name: payload.name || (role === "scanner" ? "QR Scanner Admin" : "Onfocus Superadmin"),
      role,
    };
  } catch {
    return null;
  }
}

export function extractAdminFromRequest(req: Request): AuthenticatedAdmin | null {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) return null;
  return verifyAdminToken(authHeader.substring(7));
}

export function requireAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const admin = extractAdminFromRequest(req);
  if (!admin) {
    res.status(401).json({ error: "Unauthorized. Please sign in." });
    return;
  }
  (req as Request & { adminUser?: AuthenticatedAdmin }).adminUser = admin;
  next();
}

export function requireSuperAdminAuth(req: Request, res: Response, next: NextFunction): void {
  const admin = extractAdminFromRequest(req);
  if (!admin) {
    res.status(401).json({ error: "Unauthorized. Please sign in." });
    return;
  }
  if (admin.role !== "superadmin") {
    res.status(403).json({ error: "Forbidden. Superadmin access is required." });
    return;
  }
  (req as Request & { adminUser?: AuthenticatedAdmin }).adminUser = admin;
  next();
}

// -----------------------------------------------------------------------------
// POST /api/admin/login
// -----------------------------------------------------------------------------
router.post("/login", async (req: Request, res: Response): Promise<void> => {
  const { email, username, identifier, password } = req.body;
  const loginId = String(email || username || identifier || "").trim().toLowerCase();
  const rawPassword = String(password || "").trim();

  if (!loginId || !rawPassword) {
    res.status(400).json({ error: "Email / username and password are required" });
    return;
  }

  // 1. Check PostgreSQL admin_users table first (QR Scanner Admins & managed Superadmins)
  try {
    await ensureAdminUsersTable();
    const [dbAdmin] = await db
      .select()
      .from(adminUsersTable)
      .where(or(eq(adminUsersTable.email, loginId), eq(adminUsersTable.username, loginId)))
      .limit(1);

    if (dbAdmin) {
      if (!dbAdmin.isActive) {
        res.status(403).json({
          error: "This admin account is currently inactive. Contact Superadmin.",
        });
        return;
      }

      if (!verifyPassword(rawPassword, dbAdmin.passwordHash)) {
        res.status(401).json({
          error: "Invalid credentials. Please check your email/username and password.",
        });
        return;
      }

      await db
        .update(adminUsersTable)
        .set({ lastLoginAt: new Date(), updatedAt: new Date() })
        .where(eq(adminUsersTable.id, dbAdmin.id));

      const role = normalizeRole(dbAdmin.role);
      const userObj: AuthenticatedAdmin = {
        id: dbAdmin.id,
        email: dbAdmin.email,
        name: dbAdmin.name,
        role,
      };
      const token = generateAdminToken(userObj);

      res.json({
        success: true,
        message: "Admin authentication successful",
        token,
        user: {
          ...userObj,
          username: dbAdmin.username,
        },
      });
      return;
    }
  } catch (err) {
    console.warn("DB lookup during admin login failed, falling back to superadmin check:", err);
  }

  // 2. Built-in Superadmin credentials fallback
  const isAllowedIdentifier = ALLOWED_ADMIN_IDENTIFIERS.some(
    (id) => id.toLowerCase() === loginId
  );

  const isMatch =
    isAllowedIdentifier ||
    loginId.includes("onfocus") ||
    loginId === "admin";

  const isPasswordValid = CONFIGURED_ADMIN_PASSWORDS.includes(rawPassword);

  if (!isMatch || !isPasswordValid) {
    res.status(401).json({
      error: "Invalid admin credentials. Please check your email and password.",
    });
    return;
  }

  const effectiveEmail = loginId.includes("@") ? loginId : "onfocusclub@gmail.com";
  const superAdminUser: AuthenticatedAdmin = {
    email: effectiveEmail,
    name: "Onfocus Superadmin",
    role: "superadmin",
  };
  const token = generateAdminToken(superAdminUser);

  res.json({
    success: true,
    message: "Admin authentication successful",
    token,
    user: superAdminUser,
  });
});

// -----------------------------------------------------------------------------
// GET /api/admin/me
// -----------------------------------------------------------------------------
router.get("/me", async (req: Request, res: Response): Promise<void> => {
  const adminData = extractAdminFromRequest(req);
  if (!adminData) {
    res.status(401).json({ authenticated: false, error: "Token is invalid or expired" });
    return;
  }

  // For database-backed staff users, verify they are still active
  if (typeof adminData.id === "number") {
    try {
      await ensureAdminUsersTable();
      const [dbAdmin] = await db
        .select()
        .from(adminUsersTable)
        .where(eq(adminUsersTable.id, adminData.id))
        .limit(1);

      if (!dbAdmin || !dbAdmin.isActive) {
        res.status(401).json({
          authenticated: false,
          error: "Your admin account is inactive or removed.",
        });
        return;
      }

      res.json({
        authenticated: true,
        user: {
          id: dbAdmin.id,
          email: dbAdmin.email,
          username: dbAdmin.username,
          name: dbAdmin.name,
          role: normalizeRole(dbAdmin.role),
        },
      });
      return;
    } catch {
      // Fallback to verified token claims if DB check transiently unavailable
    }
  }

  res.json({
    authenticated: true,
    user: adminData,
  });
});

// -----------------------------------------------------------------------------
// POST /api/admin/logout
// -----------------------------------------------------------------------------
router.post("/logout", (_req: Request, res: Response): void => {
  res.json({ success: true, message: "Logged out successfully" });
});

// -----------------------------------------------------------------------------
// Superadmin Staff / QR Scanner Admin Management Routes
// -----------------------------------------------------------------------------
function sanitizeStaffRow(row: typeof adminUsersTable.$inferSelect) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    username: row.username,
    role: normalizeRole(row.role),
    isActive: row.isActive,
    createdBy: row.createdBy,
    lastLoginAt: row.lastLoginAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

router.get("/staff", requireSuperAdminAuth, async (_req: Request, res: Response): Promise<void> => {
  try {
    await ensureAdminUsersTable();
    const rows = await db
      .select()
      .from(adminUsersTable)
      .orderBy(desc(adminUsersTable.createdAt));

    res.json({
      success: true,
      staff: rows.map(sanitizeStaffRow),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to fetch QR admin accounts" });
  }
});

router.post("/staff", requireSuperAdminAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    await ensureAdminUsersTable();
    const requester = (req as Request & { adminUser?: AuthenticatedAdmin }).adminUser;
    const name = String(req.body.name || "").trim();
    const email = String(req.body.email || "").trim().toLowerCase();
    const rawUsername = req.body.username ? String(req.body.username).trim().toLowerCase() : "";
    const password = String(req.body.password || "").trim();
    const role = normalizeRole(req.body.role || "scanner");
    const isActive = req.body.isActive !== undefined ? Boolean(req.body.isActive) : true;

    if (!name || !email || !password) {
      res.status(400).json({ error: "Name, email, and password are required." });
      return;
    }

    if (password.length < 6) {
      res.status(400).json({ error: "Password must be at least 6 characters long." });
      return;
    }

    const [existingEmail] = await db
      .select()
      .from(adminUsersTable)
      .where(eq(adminUsersTable.email, email))
      .limit(1);
    if (existingEmail) {
      res.status(409).json({ error: "An admin account with this email already exists." });
      return;
    }

    if (rawUsername) {
      const [existingUsername] = await db
        .select()
        .from(adminUsersTable)
        .where(eq(adminUsersTable.username, rawUsername))
        .limit(1);
      if (existingUsername) {
        res.status(409).json({ error: "This username is already taken." });
        return;
      }
    }

    const [created] = await db
      .insert(adminUsersTable)
      .values({
        name,
        email,
        username: rawUsername || null,
        passwordHash: hashPassword(password),
        role,
        isActive,
        createdBy: requester?.email || "superadmin",
      })
      .returning();

    res.status(201).json({
      success: true,
      staff: sanitizeStaffRow(created),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to create QR admin account" });
  }
});

router.patch("/staff/:id", requireSuperAdminAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    await ensureAdminUsersTable();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid staff ID" });
      return;
    }

    const [existing] = await db
      .select()
      .from(adminUsersTable)
      .where(eq(adminUsersTable.id, id))
      .limit(1);
    if (!existing) {
      res.status(404).json({ error: "Admin staff account not found" });
      return;
    }

    const updates: Partial<typeof adminUsersTable.$inferInsert> = {
      updatedAt: new Date(),
    };

    if (req.body.name !== undefined) {
      const nextName = String(req.body.name).trim();
      if (!nextName) {
        res.status(400).json({ error: "Name cannot be empty" });
        return;
      }
      updates.name = nextName;
    }

    if (req.body.email !== undefined) {
      const nextEmail = String(req.body.email).trim().toLowerCase();
      if (!nextEmail) {
        res.status(400).json({ error: "Email cannot be empty" });
        return;
      }
      if (nextEmail !== existing.email) {
        const [dup] = await db
          .select()
          .from(adminUsersTable)
          .where(eq(adminUsersTable.email, nextEmail))
          .limit(1);
        if (dup) {
          res.status(409).json({ error: "Another account already uses this email." });
          return;
        }
      }
      updates.email = nextEmail;
    }

    if (req.body.username !== undefined) {
      const nextUsername = String(req.body.username || "").trim().toLowerCase();
      if (nextUsername && nextUsername !== existing.username) {
        const [dup] = await db
          .select()
          .from(adminUsersTable)
          .where(eq(adminUsersTable.username, nextUsername))
          .limit(1);
        if (dup) {
          res.status(409).json({ error: "This username is already taken." });
          return;
        }
      }
      updates.username = nextUsername || null;
    }

    if (req.body.role !== undefined) {
      updates.role = normalizeRole(req.body.role);
    }

    if (req.body.isActive !== undefined) {
      updates.isActive = Boolean(req.body.isActive);
    }

    if (req.body.password !== undefined && String(req.body.password).trim() !== "") {
      const nextPass = String(req.body.password).trim();
      if (nextPass.length < 6) {
        res.status(400).json({ error: "Password must be at least 6 characters long." });
        return;
      }
      updates.passwordHash = hashPassword(nextPass);
    }

    const [updated] = await db
      .update(adminUsersTable)
      .set(updates)
      .where(eq(adminUsersTable.id, id))
      .returning();

    res.json({
      success: true,
      staff: sanitizeStaffRow(updated),
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to update QR admin account" });
  }
});

router.delete("/staff/:id", requireSuperAdminAuth, async (req: Request, res: Response): Promise<void> => {
  try {
    await ensureAdminUsersTable();
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid staff ID" });
      return;
    }

    const [deleted] = await db
      .delete(adminUsersTable)
      .where(eq(adminUsersTable.id, id))
      .returning();

    if (!deleted) {
      res.status(404).json({ error: "Admin staff account not found" });
      return;
    }

    res.json({
      success: true,
      deletedId: deleted.id,
    });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to delete QR admin account" });
  }
});

export default router;
