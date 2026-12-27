// API client for Onfocus Admin Panel

const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:3000";

function getAuthHeaders(token) {
  const headers = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }
  return headers;
}

async function safeJson(res, defaultErrorMsg = "Request failed") {
  const contentType = res.headers.get("content-type") || "";
  let data = null;

  if (contentType.includes("application/json")) {
    try {
      data = await res.json();
    } catch {
      data = null;
    }
  } else {
    const text = await res.text();
    if (!res.ok) {
      if (text.includes("Cannot POST") || text.includes("Cannot GET") || text.includes("<!DOCTYPE")) {
        throw new Error(
          `API endpoint not found (${res.status}). Please ensure the api-server is running on port 3000 and restarted.`
        );
      }
      throw new Error(text || `${defaultErrorMsg} (${res.status})`);
    }
    return { success: true, text };
  }

  if (!res.ok) {
    throw new Error(data?.error || data?.message || `${defaultErrorMsg} (${res.status})`);
  }
  return data;
}

// -----------------------------------------------------------------------------
// Admin Authentication
// -----------------------------------------------------------------------------
export async function adminLogin(identifier, password) {
  const res = await fetch(`${API_BASE}/api/admin/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }),
  });
  return await safeJson(res, "Failed to log in as admin");
}

export async function adminVerify(token) {
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE}/api/admin/me`, {
      method: "GET",
      headers: getAuthHeaders(token),
    });
    if (!res.ok) return null;
    return await safeJson(res, "Auth verification failed");
  } catch (err) {
    console.warn("Auth verification failed:", err);
    return null;
  }
}

// -----------------------------------------------------------------------------
// Events CRUD
// -----------------------------------------------------------------------------
export async function fetchEvents(params = {}) {
  const query = new URLSearchParams();
  if (params.category && params.category !== "all") query.set("category", params.category);
  if (params.city && params.city !== "all") query.set("city", params.city);
  if (params.search) query.set("search", params.search);
  if (params.limit) query.set("limit", String(params.limit));

  const url = `${API_BASE}/api/events${query.toString() ? `?${query.toString()}` : ""}`;
  const res = await fetch(url);
  return await safeJson(res, "Failed to fetch events");
}

export async function fetchEventById(id) {
  const res = await fetch(`${API_BASE}/api/events/${id}`);
  return await safeJson(res, `Failed to fetch event #${id}`);
}

export async function createEvent(eventData, token) {
  const res = await fetch(`${API_BASE}/api/events`, {
    method: "POST",
    headers: getAuthHeaders(token),
    body: JSON.stringify(eventData),
  });
  return await safeJson(res, "Failed to create event");
}

export async function updateEvent(id, eventData, token) {
  const res = await fetch(`${API_BASE}/api/events/${id}`, {
    method: "PATCH",
    headers: getAuthHeaders(token),
    body: JSON.stringify(eventData),
  });
  return await safeJson(res, "Failed to update event");
}

export async function deleteEvent(id, token) {
  const res = await fetch(`${API_BASE}/api/events/${id}`, {
    method: "DELETE",
    headers: getAuthHeaders(token),
  });
  return await safeJson(res, "Failed to delete event");
}

// -----------------------------------------------------------------------------
// Event Categories CRUD
// -----------------------------------------------------------------------------
export async function fetchEventCategories(params = {}) {
  const query = new URLSearchParams();
  if (params.all || params.includeInactive) query.set("all", "true");

  const url = `${API_BASE}/api/event-categories${query.toString() ? `?${query.toString()}` : ""}`;
  const res = await fetch(url);
  return await safeJson(res, "Failed to fetch event categories");
}

export async function createEventCategory(categoryData, token) {
  const res = await fetch(`${API_BASE}/api/event-categories`, {
    method: "POST",
    headers: getAuthHeaders(token),
    body: JSON.stringify(categoryData),
  });
  return await safeJson(res, "Failed to create category");
}

export async function updateEventCategory(id, categoryData, token) {
  const res = await fetch(`${API_BASE}/api/event-categories/${id}`, {
    method: "PATCH",
    headers: getAuthHeaders(token),
    body: JSON.stringify(categoryData),
  });
  return await safeJson(res, "Failed to update category");
}

export async function deleteEventCategory(id, token) {
  const res = await fetch(`${API_BASE}/api/event-categories/${id}`, {
    method: "DELETE",
    headers: getAuthHeaders(token),
  });
  return await safeJson(res, "Failed to delete category");
}

// -----------------------------------------------------------------------------
// Coupons & Discounts CRUD
// -----------------------------------------------------------------------------
export async function fetchCoupons(params = {}) {
  const query = new URLSearchParams();
  if (params.search) query.set("search", params.search);
  if (params.applicableTo && params.applicableTo !== "all") query.set("applicableTo", params.applicableTo);
  if (params.active !== undefined) query.set("active", String(params.active));

  const url = `${API_BASE}/api/coupons${query.toString() ? `?${query.toString()}` : ""}`;
  const res = await fetch(url);
  return await safeJson(res, "Failed to fetch coupons");
}

export async function createCoupon(couponData, token) {
  const res = await fetch(`${API_BASE}/api/coupons`, {
    method: "POST",
    headers: getAuthHeaders(token),
    body: JSON.stringify(couponData),
  });
  return await safeJson(res, "Failed to create coupon");
}

export async function updateCoupon(id, couponData, token) {
  const res = await fetch(`${API_BASE}/api/coupons/${id}`, {
    method: "PATCH",
    headers: getAuthHeaders(token),
    body: JSON.stringify(couponData),
  });
  return await safeJson(res, "Failed to update coupon");
}

export async function deleteCoupon(id, token) {
  const res = await fetch(`${API_BASE}/api/coupons/${id}`, {
    method: "DELETE",
    headers: getAuthHeaders(token),
  });
  return await safeJson(res, "Failed to delete coupon");
}

// -----------------------------------------------------------------------------
// Ticket Sales & Performer/Audience Bookings Data
// -----------------------------------------------------------------------------
export async function fetchBookings(params = {}, token) {
  const query = new URLSearchParams();
  if (params.eventId && params.eventId !== "all") query.set("eventId", params.eventId);
  if (params.ticketType && params.ticketType !== "all") query.set("ticketType", params.ticketType);
  if (params.status && params.status !== "all") query.set("status", params.status);
  if (params.search) query.set("search", params.search);

  const url = `${API_BASE}/api/payments/bookings${query.toString() ? `?${query.toString()}` : ""}`;
  const res = await fetch(url, {
    headers: getAuthHeaders(token),
  });
  return await safeJson(res, "Failed to fetch ticket sales & bookings");
}

// -----------------------------------------------------------------------------
// QR Scanner & Ticket Check-in APIs
// -----------------------------------------------------------------------------
function resolveAdminToken(explicitToken) {
  if (explicitToken) return explicitToken;
  if (typeof window !== "undefined") {
    return localStorage.getItem("onfocus_admin_token");
  }
  return null;
}

export async function scanTicketQr(qrData, token) {
  const authToken = resolveAdminToken(token);
  const res = await fetch(`${API_BASE}/api/payments/scan`, {
    method: "POST",
    headers: getAuthHeaders(authToken),
    body: JSON.stringify({ qrData }),
  });
  return await safeJson(res, "Failed to verify ticket QR code");
}

export async function markTicketEntered(ticketCode, token) {
  const authToken = resolveAdminToken(token);
  const res = await fetch(
    `${API_BASE}/api/payments/check-in/${encodeURIComponent(String(ticketCode || "").trim())}`,
    {
      method: "POST",
      headers: getAuthHeaders(authToken),
    }
  );
  return await safeJson(res, "Failed to mark ticket as entered");
}

// -----------------------------------------------------------------------------
// Superadmin QR Staff Management APIs
// -----------------------------------------------------------------------------
export async function fetchAdminStaff(token) {
  const authToken = resolveAdminToken(token);
  const res = await fetch(`${API_BASE}/api/admin/staff`, {
    headers: getAuthHeaders(authToken),
  });
  return await safeJson(res, "Failed to fetch QR admin accounts");
}

export async function createAdminStaff(staffData, token) {
  const authToken = resolveAdminToken(token);
  const res = await fetch(`${API_BASE}/api/admin/staff`, {
    method: "POST",
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(staffData),
  });
  return await safeJson(res, "Failed to create QR admin account");
}

export async function updateAdminStaff(id, staffData, token) {
  const authToken = resolveAdminToken(token);
  const res = await fetch(`${API_BASE}/api/admin/staff/${id}`, {
    method: "PATCH",
    headers: getAuthHeaders(authToken),
    body: JSON.stringify(staffData),
  });
  return await safeJson(res, "Failed to update QR admin account");
}

export async function deleteAdminStaff(id, token) {
  const authToken = resolveAdminToken(token);
  const res = await fetch(`${API_BASE}/api/admin/staff/${id}`, {
    method: "DELETE",
    headers: getAuthHeaders(authToken),
  });
  return await safeJson(res, "Failed to delete QR admin account");
}

// -----------------------------------------------------------------------------
// Listed Artists Lookup (for Event Artist Lineup Selector)
// -----------------------------------------------------------------------------
export async function fetchListedArtists({ search = "", limit = 500 } = {}) {
  const query = new URLSearchParams();
  query.set("type", "artist");
  query.set("limit", String(limit));
  if (search && search.trim()) {
    query.set("search", search.trim());
  }
  const res = await fetch(`${API_BASE}/api/listings?${query.toString()}`);
  const data = await safeJson(res, "Failed to load listed artists");
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.listings)) return data.listings;
  return [];
}

// -----------------------------------------------------------------------------
// Cloudinary Image Upload from Device
// -----------------------------------------------------------------------------
export async function uploadEventImage(file, token) {
  const formData = new FormData();
  formData.append("file", file);

  const headers = {};
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const res = await fetch(`${API_BASE}/api/uploads/image`, {
    method: "POST",
    headers,
    body: formData,
  });

  return await safeJson(res, "Failed to upload image to Cloudinary");
}

// -----------------------------------------------------------------------------
// Server Health
// -----------------------------------------------------------------------------
export async function checkServerStatus() {
  try {
    const res = await fetch(`${API_BASE}/api/health`, { method: "GET" });
    if (res.ok) return true;
    const res2 = await fetch(`${API_BASE}/api/healthz`, { method: "GET" });
    return res2.ok;
  } catch {
    return false;
  }
}
