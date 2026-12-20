"use client";

import { useState, useEffect, useCallback } from "react";
import AdminHeader from "./components/AdminHeader";
import LoginForm from "./components/LoginForm";
import EventsTable from "./components/EventsTable";
import EventModal from "./components/EventModal";
import DeleteModal from "./components/DeleteModal";
import CategoriesTable from "./components/CategoriesTable";
import CategoryModal from "./components/CategoryModal";
import DeleteCategoryModal from "./components/DeleteCategoryModal";
import CouponsTable from "./components/CouponsTable";
import CouponModal from "./components/CouponModal";
import DeleteCouponModal from "./components/DeleteCouponModal";
import TicketSalesTable from "./components/TicketSalesTable";
import BookingDetailsModal from "./components/BookingDetailsModal";
import QrScannerSection from "./components/QrScannerSection";
import StaffManagementSection from "./components/StaffManagementSection";
import {
  adminVerify,
  fetchEvents,
  createEvent,
  updateEvent,
  deleteEvent,
  fetchEventCategories,
  createEventCategory,
  updateEventCategory,
  deleteEventCategory,
  fetchCoupons,
  createCoupon,
  updateCoupon,
  deleteCoupon,
  fetchBookings,
  fetchAdminStaff,
  createAdminStaff,
  updateAdminStaff,
  deleteAdminStaff,
  checkServerStatus,
} from "./lib/api";
import {
  CalendarIcon,
  TagIcon,
  CheckIcon,
  XIcon,
} from "./components/Icons";

export default function AdminPage() {
  // Navigation tab state: "events" | "categories"
  const [activeTab, setActiveTab] = useState("events");

  // Auth state
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [adminUser, setAdminUser] = useState(null);
  const [adminToken, setAdminToken] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);

  // Server health state
  const [serverOnline, setServerOnline] = useState(true);

  // Events list state
  const [events, setEvents] = useState([]);
  const [isLoadingEvents, setIsLoadingEvents] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("all");
  const [selectedCity, setSelectedCity] = useState("all");

  // Categories list state
  const [categories, setCategories] = useState([]);
  const [isLoadingCategories, setIsLoadingCategories] = useState(false);

  // Coupons list state
  const [coupons, setCoupons] = useState([]);
  const [isLoadingCoupons, setIsLoadingCoupons] = useState(false);

  // Ticket Sales & Collected Data state
  const [bookings, setBookings] = useState([]);
  const [bookingsSummary, setBookingsSummary] = useState(null);
  const [isLoadingBookings, setIsLoadingBookings] = useState(false);
  const [lastBookingsSync, setLastBookingsSync] = useState(null);
  const [selectedBooking, setSelectedBooking] = useState(null);

  // QR Scanner Staff list state (Superadmin only)
  const [staffList, setStaffList] = useState([]);
  const [isLoadingStaff, setIsLoadingStaff] = useState(false);

  // Event Modal states
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState(null);
  const [deletingEvent, setDeletingEvent] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Category Modal states
  const [isAddCategoryOpen, setIsAddCategoryOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [deletingCategory, setDeletingCategory] = useState(null);
  const [isCategorySubmitting, setIsCategorySubmitting] = useState(false);
  const [isCategoryDeleting, setIsCategoryDeleting] = useState(false);

  // Coupon Modal states
  const [isAddCouponOpen, setIsAddCouponOpen] = useState(false);
  const [editingCoupon, setEditingCoupon] = useState(null);
  const [deletingCoupon, setDeletingCoupon] = useState(null);
  const [isCouponSubmitting, setIsCouponSubmitting] = useState(false);
  const [isCouponDeleting, setIsCouponDeleting] = useState(false);

  // Notification Toast state
  const [toast, setToast] = useState(null);

  const showToast = (message, type = "success") => {
    setToast({ message, type });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  // 1. Initial Auth Check
  useEffect(() => {
    const token = localStorage.getItem("onfocus_admin_token");
    const storedUser = localStorage.getItem("onfocus_admin_user");

    if (token) {
      setAdminToken(token);
      if (storedUser) {
        try {
          const parsedUser = JSON.parse(storedUser);
          setAdminUser(parsedUser);
          if (parsedUser?.role === "scanner") {
            setActiveTab("scanner");
          }
        } catch {
          // ignore
        }
      }
      adminVerify(token)
        .then((res) => {
          if (res?.authenticated) {
            setIsAuthenticated(true);
            if (res.user) {
              setAdminUser(res.user);
              localStorage.setItem("onfocus_admin_user", JSON.stringify(res.user));
              if (res.user.role === "scanner") {
                setActiveTab("scanner");
              }
            }
          } else {
            localStorage.removeItem("onfocus_admin_token");
            localStorage.removeItem("onfocus_admin_user");
            setIsAuthenticated(false);
          }
        })
        .catch(() => {
          setIsAuthenticated(true);
        })
        .finally(() => {
          setIsCheckingAuth(false);
        });
    } else {
      setIsCheckingAuth(false);
    }

    checkServerStatus().then((online) => setServerOnline(online));
  }, []);

  // 2. Fetch Events
  const loadEvents = useCallback(async () => {
    setIsLoadingEvents(true);
    try {
      const res = await fetchEvents({
        category: selectedCategory,
        city: selectedCity,
        search: searchTerm,
        limit: 100,
      });
      if (res && Array.isArray(res.events)) {
        setEvents(res.events);
      } else if (Array.isArray(res)) {
        setEvents(res);
      }
      setServerOnline(true);
    } catch (err) {
      console.error("Failed to load events:", err);
      showToast(err.message || "Could not load events from server.", "error");
      setServerOnline(false);
    } finally {
      setIsLoadingEvents(false);
    }
  }, [selectedCategory, selectedCity, searchTerm]);

  // 3. Fetch Categories
  const loadCategories = useCallback(async () => {
    setIsLoadingCategories(true);
    try {
      const res = await fetchEventCategories({ includeInactive: true });
      if (res && Array.isArray(res.categories)) {
        setCategories(res.categories);
      } else if (Array.isArray(res)) {
        setCategories(res);
      }
    } catch (err) {
      console.error("Failed to load categories:", err);
    } finally {
      setIsLoadingCategories(false);
    }
  }, []);

  // 4. Fetch Coupons
  const loadCoupons = useCallback(async () => {
    setIsLoadingCoupons(true);
    try {
      const res = await fetchCoupons();
      if (res && Array.isArray(res.coupons)) {
        setCoupons(res.coupons);
      } else if (Array.isArray(res)) {
        setCoupons(res);
      }
    } catch (err) {
      console.error("Failed to load coupons:", err);
    } finally {
      setIsLoadingCoupons(false);
    }
  }, []);

  // 5. Fetch Ticket Sales & Bookings
  const loadBookings = useCallback(async (silent = false) => {
    if (!silent) setIsLoadingBookings(true);
    try {
      const res = await fetchBookings({}, adminToken);
      if (res && Array.isArray(res.bookings)) {
        setBookings(res.bookings);
      }
      if (res && res.summary) {
        setBookingsSummary(res.summary);
      }
      setLastBookingsSync(Date.now());
    } catch (err) {
      if (!silent) console.error("Failed to load bookings:", err);
    } finally {
      if (!silent) setIsLoadingBookings(false);
    }
  }, [adminToken]);

  // 6. Fetch QR Staff Admins (Superadmin only)
  const loadStaff = useCallback(async () => {
    setIsLoadingStaff(true);
    try {
      const res = await fetchAdminStaff(adminToken);
      if (res && Array.isArray(res.staff)) {
        setStaffList(res.staff);
      }
    } catch (err) {
      console.error("Failed to load QR staff admins:", err);
    } finally {
      setIsLoadingStaff(false);
    }
  }, [adminToken]);

  const isScannerRole = adminUser?.role === "scanner";
  const isSuperAdmin = !isScannerRole;

  // Enforce scanner-only landing tab for QR scanner role
  useEffect(() => {
    if (isAuthenticated && isScannerRole && activeTab !== "scanner") {
      setActiveTab("scanner");
    }
  }, [isAuthenticated, isScannerRole, activeTab]);

  // Load data when authenticated
  useEffect(() => {
    if (isAuthenticated && isSuperAdmin) {
      loadEvents();
      loadCategories();
      loadCoupons();
      loadBookings(false);
      loadStaff();
    }
  }, [isAuthenticated, isSuperAdmin, loadEvents, loadCategories, loadCoupons, loadBookings, loadStaff]);

  // Live auto-refresh every 5 seconds while viewing Ticket Sales & Data
  useEffect(() => {
    if (!isAuthenticated || !isSuperAdmin || activeTab !== "sales") return;
    loadBookings(true);
    const interval = setInterval(() => {
      loadBookings(true);
    }, 5000);
    return () => clearInterval(interval);
  }, [isAuthenticated, isSuperAdmin, activeTab, loadBookings]);

  // Handle Login Success
  const handleLoginSuccess = (user, token) => {
    setAdminUser(user);
    setAdminToken(token);
    setIsAuthenticated(true);
    showToast(`Welcome back, ${user.name || "Admin"}!`);
    if (user?.role === "scanner") {
      setActiveTab("scanner");
    } else {
      setActiveTab("events");
    }
  };

  // Handle Logout
  const handleLogout = () => {
    localStorage.removeItem("onfocus_admin_token");
    localStorage.removeItem("onfocus_admin_user");
    setAdminToken(null);
    setAdminUser(null);
    setIsAuthenticated(false);
    showToast("Signed out of admin portal.");
  };

  // ---------------------------------------------------------------------------
  // Event Handlers
  // ---------------------------------------------------------------------------
  const handleCreateEvent = async (eventData) => {
    setIsSubmitting(true);
    try {
      await createEvent(eventData, adminToken);
      setIsAddModalOpen(false);
      showToast("Event created successfully!");
      await loadEvents();
      await loadCategories();
    } catch (err) {
      showToast(err.message || "Failed to create event", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUpdateEvent = async (eventData) => {
    if (!editingEvent) return;
    setIsSubmitting(true);
    try {
      await updateEvent(editingEvent.id, eventData, adminToken);
      setEditingEvent(null);
      showToast("Event updated successfully!");
      await loadEvents();
      await loadCategories();
    } catch (err) {
      showToast(err.message || "Failed to update event", "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteEvent = async () => {
    if (!deletingEvent) return;
    setIsDeleting(true);
    try {
      await deleteEvent(deletingEvent.id, adminToken);
      showToast(`Event “${deletingEvent.title}” deleted successfully.`);
      setDeletingEvent(null);
      await loadEvents();
      await loadCategories();
    } catch (err) {
      showToast(err.message || "Failed to delete event", "error");
    } finally {
      setIsDeleting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Category Handlers
  // ---------------------------------------------------------------------------
  const handleCreateCategory = async (categoryData) => {
    setIsCategorySubmitting(true);
    try {
      await createEventCategory(categoryData, adminToken);
      setIsAddCategoryOpen(false);
      showToast(`Category "${categoryData.name}" created!`);
      await loadCategories();
    } catch (err) {
      showToast(err.message || "Failed to create category", "error");
    } finally {
      setIsCategorySubmitting(false);
    }
  };

  const handleUpdateCategory = async (categoryData) => {
    if (!editingCategory) return;
    setIsCategorySubmitting(true);
    try {
      await updateEventCategory(editingCategory.id, categoryData, adminToken);
      setEditingCategory(null);
      showToast(`Category updated successfully!`);
      await loadCategories();
      await loadEvents();
    } catch (err) {
      showToast(err.message || "Failed to update category", "error");
    } finally {
      setIsCategorySubmitting(false);
    }
  };

  const handleDeleteCategory = async () => {
    if (!deletingCategory) return;
    setIsCategoryDeleting(true);
    try {
      await deleteEventCategory(deletingCategory.id, adminToken);
      showToast(`Category "${deletingCategory.name}" deleted.`);
      setDeletingCategory(null);
      await loadCategories();
      await loadEvents();
    } catch (err) {
      showToast(err.message || "Failed to delete category", "error");
    } finally {
      setIsCategoryDeleting(false);
    }
  };

  // ---------------------------------------------------------------------------
  // Coupon Handlers
  // ---------------------------------------------------------------------------
  const handleCreateCoupon = async (couponData) => {
    setIsCouponSubmitting(true);
    try {
      await createCoupon(couponData, adminToken);
      setIsAddCouponOpen(false);
      showToast(`Coupon "${couponData.code}" created!`);
      await loadCoupons();
    } catch (err) {
      showToast(err.message || "Failed to create coupon", "error");
    } finally {
      setIsCouponSubmitting(false);
    }
  };

  const handleUpdateCoupon = async (couponData) => {
    if (!editingCoupon) return;
    setIsCouponSubmitting(true);
    try {
      await updateCoupon(editingCoupon.id, couponData, adminToken);
      setEditingCoupon(null);
      showToast("Coupon updated successfully!");
      await loadCoupons();
    } catch (err) {
      showToast(err.message || "Failed to update coupon", "error");
    } finally {
      setIsCouponSubmitting(false);
    }
  };

  const handleToggleCouponActive = async (coupon) => {
    try {
      const currentActive = coupon.isActive !== false && coupon.is_active !== false;
      await updateCoupon(coupon.id, { isActive: !currentActive }, adminToken);
      showToast(`Coupon "${coupon.code}" ${!currentActive ? "activated" : "deactivated"}.`);
      await loadCoupons();
    } catch (err) {
      showToast(err.message || "Failed to update coupon status", "error");
    }
  };

  const handleDeleteCoupon = async () => {
    if (!deletingCoupon) return;
    setIsCouponDeleting(true);
    try {
      await deleteCoupon(deletingCoupon.id, adminToken);
      showToast(`Coupon "${deletingCoupon.code}" deleted.`);
      setDeletingCoupon(null);
      await loadCoupons();
    } catch (err) {
      showToast(err.message || "Failed to delete coupon", "error");
    } finally {
      setIsCouponDeleting(false);
    }
  };

  // Metrics
  const totalEvents = events.length;
  const activeEvents = events.filter((e) => (e.status || "active") === "active").length;
  const featuredEvents = events.filter((e) => Boolean(e.featured)).length;
  const uniqueCities = new Set(events.map((e) => e.city).filter(Boolean)).size;

  const totalCategories = categories.length;
  const activeCategories = categories.filter((c) => c.isActive !== false && c.is_active !== false).length;

  const totalCoupons = coupons.length;
  const activeCoupons = coupons.filter((c) => c.isActive !== false && c.is_active !== false).length;
  const performerCoupons = coupons.filter((c) => (c.applicableTo || c.applicable_to) === "performer" || (c.applicableTo || c.applicable_to) === "both").length;
  const totalRedemptions = coupons.reduce((sum, c) => sum + (c.usedCount ?? c.used_count ?? 0), 0);

  const paidBookingsCount = bookingsSummary?.paidBookingsCount ?? bookings.filter((b) => b.status === "paid").length;
  const totalRevenue = bookingsSummary?.totalRevenue ?? 0;
  const totalTicketsSold = bookingsSummary?.totalTicketsSold ?? 0;
  const totalPerformersSold = bookingsSummary?.totalPerformers ?? 0;
  const totalAudienceSold = bookingsSummary?.totalAudience ?? 0;
  const performerBookingsCount = bookingsSummary?.performerBookingsCount ?? 0;
  const audienceBookingsCount = bookingsSummary?.audienceBookingsCount ?? 0;
  const performerRevenue = bookingsSummary?.performerRevenue ?? 0;
  const audienceRevenue = bookingsSummary?.audienceRevenue ?? 0;

  if (isCheckingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F9FAFB]">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-zinc-300 border-t-zinc-900 rounded-full animate-spin" />
          <span className="text-xs text-zinc-500 font-medium">Loading Admin Portal...</span>
        </div>
      </div>
    );
  }

  if (!isAuthenticated) {
    return <LoginForm onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F9FAFB] text-zinc-900 font-sans">
      {/* Toast Alert */}
      {toast && (
        <div className="fixed top-5 right-5 z-50 animate-in slide-in-from-top-3 duration-200 max-w-md">
          <div
            className={`flex items-start gap-2.5 px-4 py-3 rounded-xl shadow-lg border text-xs font-semibold ${toast.type === "error"
              ? "bg-red-950 text-white border-red-800"
              : "bg-zinc-950 text-white border-zinc-800"
              }`}
          >
            {toast.type === "error" ? (
              <XIcon className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            ) : (
              <CheckIcon className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
            )}
            <span className="leading-snug">{toast.message}</span>
          </div>
        </div>
      )}

      {/* Header */}
      <AdminHeader
        adminUser={adminUser}
        serverOnline={serverOnline}
        onLogout={handleLogout}
      />

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Tab Switcher & Top Actions */}
        {isSuperAdmin && (
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-200/80 pb-5">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => setActiveTab("events")}
                className={`px-4 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all ${activeTab === "events"
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "bg-white text-zinc-600 hover:bg-zinc-100 border border-zinc-200"
                  }`}
              >
                Live Events ({totalEvents})
              </button>
              <button
                onClick={() => setActiveTab("categories")}
                className={`px-4 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all ${activeTab === "categories"
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "bg-white text-zinc-600 hover:bg-zinc-100 border border-zinc-200"
                  }`}
              >
                Event Categories ({totalCategories})
              </button>
              <button
                onClick={() => setActiveTab("coupons")}
                className={`px-4 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all ${activeTab === "coupons"
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "bg-white text-zinc-600 hover:bg-zinc-100 border border-zinc-200"
                  }`}
              >
                Coupons & Discounts ({totalCoupons})
              </button>
              <button
                onClick={() => setActiveTab("sales")}
                className={`px-4 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all ${activeTab === "sales"
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "bg-white text-zinc-600 hover:bg-zinc-100 border border-zinc-200"
                  }`}
              >
                Ticket Sales & Data ({bookings.length})
              </button>
              <button
                onClick={() => setActiveTab("scanner")}
                className={`px-4 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all ${activeTab === "scanner"
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "bg-white text-zinc-600 hover:bg-zinc-100 border border-zinc-200"
                  }`}
              >
                QR Scanner
              </button>
              <button
                onClick={() => setActiveTab("staff")}
                className={`px-4 py-2 rounded-xl text-xs font-semibold tracking-wide transition-all ${activeTab === "staff"
                  ? "bg-zinc-900 text-white shadow-sm"
                  : "bg-white text-zinc-600 hover:bg-zinc-100 border border-zinc-200"
                  }`}
              >
                QR Staff ({staffList.length})
              </button>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 1: EVENTS MANAGEMENT                                       */}
        {/* ============================================================== */}
        {activeTab === "events" && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Metric Cards */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Total Events
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {totalEvents}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Across database records
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Active Events
                </div>
                <div className="text-2xl font-extrabold text-emerald-600 mt-1">
                  {activeEvents}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Visible on site
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Featured Carousel
                </div>
                <div className="text-2xl font-extrabold text-amber-600 mt-1">
                  {featuredEvents}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Homepage hero showcase
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Active Cities
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {uniqueCities}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Locations covered
                </div>
              </div>
            </div>

            {/* Events Table Component */}
            <EventsTable
              events={events}
              categories={categories}
              isLoading={isLoadingEvents}
              searchTerm={searchTerm}
              selectedCategory={selectedCategory}
              selectedCity={selectedCity}
              onSearchChange={setSearchTerm}
              onCategoryChange={setSelectedCategory}
              onCityChange={setSelectedCity}
              onRefresh={loadEvents}
              onAddNew={() => setIsAddModalOpen(true)}
              onEdit={(event) => setEditingEvent(event)}
              onDelete={(event) => setDeletingEvent(event)}
            />
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 2: CATEGORIES MANAGEMENT                                   */}
        {/* ============================================================== */}
        {activeTab === "categories" && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Metric Cards for Categories */}
            <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Total Categories
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {totalCategories}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Available in dropdowns & filters
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Active Categories
                </div>
                <div className="text-2xl font-extrabold text-emerald-600 mt-1">
                  {activeCategories}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Shown to public audience
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs col-span-2 md:col-span-1">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Total Live Events
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {totalEvents}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Assigned across categories
                </div>
              </div>
            </div>

            {/* Categories Table */}
            <CategoriesTable
              categories={categories}
              isLoading={isLoadingCategories}
              onRefresh={loadCategories}
              onAddNew={() => setIsAddCategoryOpen(true)}
              onEdit={(cat) => setEditingCategory(cat)}
              onDelete={(cat) => setDeletingCategory(cat)}
            />
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 3: COUPONS & DISCOUNTS MANAGEMENT                          */}
        {/* ============================================================== */}
        {activeTab === "coupons" && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Metric Cards for Coupons */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Total Coupons
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {totalCoupons}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Created promo codes
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Active Coupons
                </div>
                <div className="text-2xl font-extrabold text-emerald-600 mt-1">
                  {activeCoupons}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Live at checkout
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Performer Eligible
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {performerCoupons}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Performers & shared codes
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Total Redemptions
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {totalRedemptions}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  Successful uses recorded
                </div>
              </div>
            </div>

            {/* Coupons Table */}
            <CouponsTable
              coupons={coupons}
              isLoading={isLoadingCoupons}
              onRefresh={loadCoupons}
              onAddNew={() => setIsAddCouponOpen(true)}
              onEdit={(c) => setEditingCoupon(c)}
              onDelete={(c) => setDeletingCoupon(c)}
              onToggleActive={handleToggleCouponActive}
            />
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 4: TICKET SALES & COLLECTED DATA                           */}
        {/* ============================================================== */}
        {activeTab === "sales" && (
          <div className="space-y-6 animate-in fade-in duration-150">
            {/* Metric Cards for Sales & Data */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Total Ticket Revenue
                </div>
                <div className="text-2xl font-extrabold text-emerald-600 mt-1">
                  ₹{totalRevenue.toLocaleString("en-IN")}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  From {paidBookingsCount} confirmed booking{paidBookingsCount === 1 ? "" : "s"}
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Total Tickets Sold
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {totalTicketsSold}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  {totalPerformersSold} Performer • {totalAudienceSold} Audience
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Performer Data
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {performerBookingsCount}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  {totalPerformersSold} slot{totalPerformersSold === 1 ? "" : "s"} • ₹{performerRevenue.toLocaleString("en-IN")}
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-zinc-200/80 shadow-2xs">
                <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
                  Audience Registrations
                </div>
                <div className="text-2xl font-extrabold text-zinc-950 mt-1">
                  {audienceBookingsCount}
                </div>
                <div className="text-[11px] text-zinc-400 mt-1">
                  {totalAudienceSold} total guest pass{totalAudienceSold === 1 ? "" : "es"} • ₹{audienceRevenue.toLocaleString("en-IN")}
                </div>
              </div>
            </div>

            {/* Ticket Sales & Collected Performer/Audience Data Table */}
            <TicketSalesTable
              bookings={bookings}
              summary={bookingsSummary}
              events={events}
              isLoading={isLoadingBookings}
              lastSyncedAt={lastBookingsSync}
              onRefresh={() => loadBookings(false)}
              onViewDetails={(booking) => setSelectedBooking(booking)}
            />
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 5: QR TICKET SCANNER & ENTRY CHECK-IN                      */}
        {/* ============================================================== */}
        {(activeTab === "scanner" || isScannerRole) && (
          <div className="animate-in fade-in duration-150">
            <QrScannerSection
              onTicketCheckedIn={() => {
                if (isSuperAdmin) loadBookings(true);
              }}
            />
          </div>
        )}

        {/* ============================================================== */}
        {/* TAB 6: QR SCANNER STAFF MANAGEMENT (SUPERADMIN ONLY)           */}
        {/* ============================================================== */}
        {isSuperAdmin && activeTab === "staff" && (
          <div className="animate-in fade-in duration-150">
            <StaffManagementSection
              staff={staffList}
              isLoading={isLoadingStaff}
              onRefresh={loadStaff}
              onCreateStaff={async (payload) => {
                await createAdminStaff(payload, adminToken);
                showToast(`QR Admin "${payload.name}" created!`);
                await loadStaff();
              }}
              onUpdateStaff={async (id, payload) => {
                await updateAdminStaff(id, payload, adminToken);
                showToast("QR Admin updated successfully.");
                await loadStaff();
              }}
              onToggleActive={async (member) => {
                await updateAdminStaff(
                  member.id,
                  { isActive: !member.isActive },
                  adminToken
                );
                showToast(
                  `Account "${member.name}" ${
                    member.isActive ? "paused" : "activated"
                  }.`
                );
                await loadStaff();
              }}
              onDeleteStaff={async (id) => {
                await deleteAdminStaff(id, adminToken);
                showToast("QR Admin account deleted.");
                await loadStaff();
              }}
            />
          </div>
        )}
      </main>

      {/* Add Event Modal */}
      <EventModal
        isOpen={isAddModalOpen}
        mode="add"
        categories={categories}
        adminToken={adminToken}
        isSubmitting={isSubmitting}
        onClose={() => setIsAddModalOpen(false)}
        onSubmit={handleCreateEvent}
      />

      {/* Edit Event Modal */}
      <EventModal
        isOpen={Boolean(editingEvent)}
        mode="edit"
        categories={categories}
        eventData={editingEvent}
        adminToken={adminToken}
        isSubmitting={isSubmitting}
        onClose={() => setEditingEvent(null)}
        onSubmit={handleUpdateEvent}
      />

      {/* Delete Event Confirmation Modal */}
      <DeleteModal
        isOpen={Boolean(deletingEvent)}
        event={deletingEvent}
        isDeleting={isDeleting}
        onCancel={() => setDeletingEvent(null)}
        onConfirm={handleDeleteEvent}
      />

      {/* Add Category Modal */}
      <CategoryModal
        isOpen={isAddCategoryOpen}
        mode="add"
        isSubmitting={isCategorySubmitting}
        onClose={() => setIsAddCategoryOpen(false)}
        onSubmit={handleCreateCategory}
      />

      {/* Edit Category Modal */}
      <CategoryModal
        isOpen={Boolean(editingCategory)}
        mode="edit"
        categoryData={editingCategory}
        isSubmitting={isCategorySubmitting}
        onClose={() => setEditingCategory(null)}
        onSubmit={handleUpdateCategory}
      />

      {/* Delete Category Confirmation Modal */}
      <DeleteCategoryModal
        isOpen={Boolean(deletingCategory)}
        category={deletingCategory}
        isDeleting={isCategoryDeleting}
        onCancel={() => setDeletingCategory(null)}
        onConfirm={handleDeleteCategory}
      />

      {/* Add Coupon Modal */}
      <CouponModal
        isOpen={isAddCouponOpen}
        mode="add"
        events={events}
        isSubmitting={isCouponSubmitting}
        onClose={() => setIsAddCouponOpen(false)}
        onSubmit={handleCreateCoupon}
      />

      {/* Edit Coupon Modal */}
      <CouponModal
        isOpen={Boolean(editingCoupon)}
        mode="edit"
        couponData={editingCoupon}
        events={events}
        isSubmitting={isCouponSubmitting}
        onClose={() => setEditingCoupon(null)}
        onSubmit={handleUpdateCoupon}
      />

      {/* Delete Coupon Confirmation Modal */}
      <DeleteCouponModal
        isOpen={Boolean(deletingCoupon)}
        coupon={deletingCoupon}
        isDeleting={isCouponDeleting}
        onCancel={() => setDeletingCoupon(null)}
        onConfirm={handleDeleteCoupon}
      />

      {/* Booking & Attendee Details Modal */}
      <BookingDetailsModal
        isOpen={Boolean(selectedBooking)}
        booking={selectedBooking}
        onClose={() => setSelectedBooking(null)}
      />

      {/* Minimal Footer */}
      {/* <footer className="border-t border-zinc-200 bg-white py-6 mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between text-xs text-zinc-500 gap-2">
          <div>
            ONFOCUS Admin Panel • Connected to Express API Server ({serverOnline ? "Online" : "Connecting..."})
          </div>
          <div>
            Built with Next.js & Tailwind CSS
          </div>
        </div>
      </footer> */}
    </div>
  );
}
