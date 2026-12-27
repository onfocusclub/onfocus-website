"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { XIcon, SparklesIcon, CloudUploadIcon, CheckIcon, SearchIcon } from "./Icons";
import { uploadEventImage, fetchListedArtists } from "../lib/api";

const CITIES = [
  "Delhi",
  "Mumbai",
  "Bangalore",
  "Pune",
  "Hyderabad",
  "Goa",
  "Kolkata",
  "Chennai",
  "Jaipur",
  "Chandigarh",
  "Lucknow",
  "Jhansi",
];

function isDisplayDateTba(val) {
  const s = String(val || "").trim().toLowerCase();
  return s === "tba" || s.includes("to be announced");
}

async function compressImageIfNeeded(file) {
  if (!file || typeof window === "undefined") return file;
  // Skip small files (< 3.5MB) or SVG/GIF animations
  const isSvgOrGif = /svg|gif/i.test(file.type || "") || /\.(svg|gif)$/i.test(file.name || "");
  if (isSvgOrGif || file.size <= 3.5 * 1024 * 1024) {
    return file;
  }

  return await new Promise((resolve) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      try {
        const maxDim = 2200;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }

        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          URL.revokeObjectURL(objectUrl);
          resolve(file);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            URL.revokeObjectURL(objectUrl);
            if (!blob || blob.size >= file.size) {
              resolve(file);
              return;
            }
            const baseName = String(file.name || "gallery").replace(/\.[^.]+$/, "");
            resolve(new File([blob], `${baseName}.jpg`, { type: "image/jpeg" }));
          },
          "image/jpeg",
          0.88
        );
      } catch {
        URL.revokeObjectURL(objectUrl);
        resolve(file);
      }
    };

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(file);
    };

    img.src = objectUrl;
  });
}

export default function EventModal({
  isOpen,
  mode = "add", // "add" | "edit"
  eventData = null,
  isSubmitting = false,
  categories = [],
  artists = [],
  adminToken = null,
  onClose,
  onSubmit,
}) {
  const availableCategories =
    categories.length > 0
      ? categories.map((c) => (typeof c === "string" ? c : c.name))
      : [];

  const [formData, setFormData] = useState({
    title: "",
    slug: "",
    subtitle: "",
    category: availableCategories[0] || "",
    genre: "Live Gig",
    tag: "Trending",
    date: "",
    time: "07:00 PM",
    displayDate: "",
    venue: "",
    address: "",
    city: "Delhi",
    price: "₹299 onwards",
    performerPrice: 499,
    audiencePrice: 299,
    image: "",
    bannerImage: "",
    galleryImages: [],
    duration: "2 Hours",
    language: "Hindi / English",
    artistLineup: "",
    about: "",
    performerTerms: "1. Performers must arrive 30 minutes before showtime.\n2. Stage slot duration must be strictly followed.",
    audienceTerms: "1. Digital pass mandatory at entry.\n2. Outside food and beverages are strictly prohibited.",
    featured: false,
    status: "active",
  });

  const [formError, setFormError] = useState("");
  const [isUploadingThumbnail, setIsUploadingThumbnail] = useState(false);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);
  const [isUploadingGallery, setIsUploadingGallery] = useState(false);
  const [galleryUploadProgress, setGalleryUploadProgress] = useState("");
  const [thumbnailUploadError, setThumbnailUploadError] = useState("");
  const [bannerUploadError, setBannerUploadError] = useState("");
  const [galleryUploadError, setGalleryUploadError] = useState("");
  const galleryInputRef = useRef(null);

  // Artist Lineup Search & Multi-Select State
  const [selectedArtists, setSelectedArtists] = useState([]);
  const [artistSearch, setArtistSearch] = useState("");
  const [listedArtists, setListedArtists] = useState(artists);
  const [isLoadingArtists, setIsLoadingArtists] = useState(false);
  const [artistsLoadError, setArtistsLoadError] = useState("");

  useEffect(() => {
    if (Array.isArray(artists) && artists.length > 0) {
      setListedArtists(artists);
    }
  }, [artists]);

  // Hydrate any name-only selectedArtists entries with matching id & profileImage once listedArtists loads
  useEffect(() => {
    if (listedArtists.length === 0) return;
    setSelectedArtists((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        if (item.id && (item.profileImage || item.coverImage)) return item;
        const match = listedArtists.find(
          (a) =>
            (item.id && Number(a.id) === Number(item.id)) ||
            String(a.name || "").trim().toLowerCase() ===
              String(item.name || "").trim().toLowerCase()
        );
        if (!match) return item;
        changed = true;
        return {
          id: match.id,
          name: match.name,
          category: match.category || null,
          city: match.city || null,
          profileImage:
            match.profileImage || match.profile_image || match.coverImage || match.cover_image || "",
          coverImage: match.coverImage || match.cover_image || "",
          verified: Boolean(match.verified),
        };
      });
      return changed ? next : prev;
    });
  }, [listedArtists]);

  // Populate form if in edit mode
  useEffect(() => {
    if (mode === "edit" && eventData) {
      const existingDetails = Array.isArray(eventData.artistLineupDetails)
        ? eventData.artistLineupDetails
        : [];
      const fallbackNames = Array.isArray(eventData.artistLineup || eventData.artist_lineup)
        ? eventData.artistLineup || eventData.artist_lineup
        : [];
      const initialArtists =
        existingDetails.length > 0
          ? existingDetails
          : fallbackNames.map((name) => ({ id: null, name, profileImage: "" }));
      setSelectedArtists(initialArtists);

      setFormData({
        title: eventData.title || "",
        slug: eventData.slug || "",
        subtitle: eventData.subtitle || "",
        category: eventData.category || (availableCategories[0] || ""),
        genre: eventData.genre || "",
        tag: eventData.tag || "",
        date: eventData.date || "",
        time: eventData.time ?? "",
        displayDate: eventData.displayDate || eventData.display_date || "",
        venue: eventData.venue || "",
        address: eventData.address || "",
        city: eventData.city || "Delhi",
        price: eventData.price || "₹299 onwards",
        performerPrice: eventData.performerPrice ?? eventData.performer_price ?? 499,
        audiencePrice: eventData.audiencePrice ?? eventData.audience_price ?? 299,
        image: eventData.image || "",
        bannerImage: eventData.bannerImage || eventData.banner_image || "",
        galleryImages: Array.isArray(eventData.galleryImages || eventData.gallery_images)
          ? eventData.galleryImages || eventData.gallery_images
          : [],
        duration: eventData.duration || "2 Hours",
        language: eventData.language || "Hindi / English",
        artistLineup: Array.isArray(eventData.artistLineup || eventData.artist_lineup)
          ? (eventData.artistLineup || eventData.artist_lineup).join(", ")
          : "",
        about: eventData.about || "",
        performerTerms: Array.isArray(eventData.performerTerms || eventData.performer_terms)
          ? (eventData.performerTerms || eventData.performer_terms).join("\n")
          : eventData.performerTerms || "",
        audienceTerms: Array.isArray(eventData.audienceTerms || eventData.audience_terms)
          ? (eventData.audienceTerms || eventData.audience_terms).join("\n")
          : eventData.audienceTerms || "",
        featured: Boolean(eventData.featured),
        status: eventData.status || "active",
      });
    } else if (mode === "add") {
      setFormData({
        title: "",
        slug: "",
        subtitle: "",
        category: availableCategories[0] || "",
        genre: "Live Gig",
        tag: "Trending",
        date: new Date().toISOString().split("T")[0],
        time: "07:00 PM",
        displayDate: "",
        venue: "",
        address: "",
        city: "Delhi",
        price: "₹299 onwards",
        performerPrice: 499,
        audiencePrice: 299,
        image: "",
        bannerImage: "",
        galleryImages: [],
        duration: "2 Hours",
        language: "Hindi / English",
        artistLineup: "",
        about: "",
        performerTerms: "1. Performers must arrive 30 minutes before showtime.\n2. Stage slot duration must be strictly followed.",
        audienceTerms: "1. Digital pass mandatory at entry.\n2. Outside food and beverages are strictly prohibited.",
        featured: false,
        status: "active",
      });
      setSelectedArtists([]);
    }
    setArtistSearch("");
    setFormError("");
    setThumbnailUploadError("");
    setBannerUploadError("");
    setGalleryUploadError("");
  }, [mode, eventData, isOpen]);

  const loadListedArtists = async () => {
    setIsLoadingArtists(true);
    setArtistsLoadError("");
    try {
      const rows = await fetchListedArtists({ limit: 500 });
      const normalized = Array.isArray(rows)
        ? rows
        : Array.isArray(rows?.listings)
          ? rows.listings
          : [];
      setListedArtists(normalized);
    } catch (err) {
      setArtistsLoadError(err?.message || "Failed to load listed artists.");
    } finally {
      setIsLoadingArtists(false);
    }
  };

  // Load lightweight artist list once if not already preloaded in memory
  useEffect(() => {
    if (!isOpen) return;
    if (listedArtists.length > 0) return;

    let cancelled = false;
    setIsLoadingArtists(true);
    setArtistsLoadError("");
    fetchListedArtists({ limit: 500 })
      .then((rows) => {
        if (cancelled) return;
        const normalized = Array.isArray(rows)
          ? rows
          : Array.isArray(rows?.listings)
            ? rows.listings
            : [];
        setListedArtists(normalized);
      })
      .catch((err) => {
        if (!cancelled) {
          setArtistsLoadError(err?.message || "Failed to load listed artists.");
        }
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingArtists(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, listedArtists.length]);

  const filteredArtists = useMemo(() => {
    const q = artistSearch.trim().toLowerCase();
    if (!q) return listedArtists;
    return listedArtists.filter((a) => {
      const hay = [
        a.name,
        a.category,
        a.city,
        ...(Array.isArray(a.tags) ? a.tags : []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [listedArtists, artistSearch]);

  if (!isOpen) return null;

  const isTbaSchedule = isDisplayDateTba(formData.displayDate);

  const handleToggleTba = () => {
    setFormData((prev) => {
      if (isDisplayDateTba(prev.displayDate)) {
        return {
          ...prev,
          displayDate: "",
          date: prev.date || new Date().toISOString().split("T")[0],
          time: prev.time || "07:00 PM",
        };
      }
      return {
        ...prev,
        displayDate: "To be announced",
        date: "",
        time: "",
      };
    });
  };

  const isArtistSelected = (artist) =>
    selectedArtists.some(
      (item) =>
        (item.id && artist.id && Number(item.id) === Number(artist.id)) ||
        String(item.name || "").trim().toLowerCase() ===
        String(artist.name || "").trim().toLowerCase()
    );

  const toggleArtistSelection = (artist) => {
    if (isArtistSelected(artist)) {
      setSelectedArtists((prev) =>
        prev.filter(
          (item) =>
            !(
              (item.id && artist.id && Number(item.id) === Number(artist.id)) ||
              String(item.name || "").trim().toLowerCase() ===
              String(artist.name || "").trim().toLowerCase()
            )
        )
      );
    } else {
      setSelectedArtists((prev) => [
        ...prev,
        {
          id: artist.id || null,
          name: artist.name,
          category: artist.category || null,
          city: artist.city || null,
          profileImage: artist.profileImage || artist.profile_image || artist.coverImage || artist.cover_image || "",
          coverImage: artist.coverImage || artist.cover_image || "",
          verified: Boolean(artist.verified),
        },
      ]);
    }
  };

  const removeSelectedArtist = (idx) => {
    setSelectedArtists((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target;
    setFormData((prev) => ({
      ...prev,
      [name]: type === "checkbox" ? checked : value,
    }));
  };

  const handleFileSelect = async (e, field) => {
    const inputEl = e.target;
    const file = inputEl?.files?.[0];
    if (!file) return;

    if (field === "image") {
      setIsUploadingThumbnail(true);
      setThumbnailUploadError("");
    } else {
      setIsUploadingBanner(true);
      setBannerUploadError("");
    }

    try {
      const preparedFile = await compressImageIfNeeded(file);
      const res = await uploadEventImage(preparedFile, adminToken);
      if (res && res.url) {
        setFormData((prev) => ({
          ...prev,
          [field]: res.url,
          ...(field === "image" && !prev.bannerImage ? { bannerImage: res.url } : {}),
        }));
      } else {
        throw new Error("No URL returned from Cloudinary upload");
      }
    } catch (err) {
      console.error("Cloudinary upload failed:", err);
      if (field === "image") {
        setThumbnailUploadError(err?.message || "Failed to upload image. Please try again.");
      } else {
        setBannerUploadError(err?.message || "Failed to upload banner. Please try again.");
      }
    } finally {
      if (field === "image") {
        setIsUploadingThumbnail(false);
      } else {
        setIsUploadingBanner(false);
      }
      if (inputEl) {
        inputEl.value = "";
      }
    }
  };

  const handleGalleryFilesSelect = async (e) => {
    const inputEl = e.target;
    const files = Array.from(inputEl?.files || []);
    if (files.length === 0) return;

    setIsUploadingGallery(true);
    setGalleryUploadError("");
    setGalleryUploadProgress(`0 / ${files.length}`);

    const uploadedUrls = [];
    const failedMessages = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setGalleryUploadProgress(`${i + 1} / ${files.length}`);
      try {
        const preparedFile = await compressImageIfNeeded(file);
        const res = await uploadEventImage(preparedFile, adminToken);
        if (res && res.url) {
          uploadedUrls.push(res.url);
          setFormData((prev) => ({
            ...prev,
            galleryImages: Array.from(
              new Set([
                ...(Array.isArray(prev.galleryImages) ? prev.galleryImages : []),
                res.url,
              ])
            ),
          }));
        } else {
          failedMessages.push(`${file.name}: No URL returned from server`);
        }
      } catch (err) {
        console.error("Cloudinary gallery upload failed:", err);
        failedMessages.push(`${file.name}: ${err?.message || "Upload failed"}`);
      }
    }

    if (failedMessages.length > 0) {
      setGalleryUploadError(
        `Failed to upload ${failedMessages.length} image${failedMessages.length > 1 ? "s" : ""}: ${failedMessages[0]}`
      );
    }

    setIsUploadingGallery(false);
    setGalleryUploadProgress("");
    if (inputEl) {
      inputEl.value = "";
    }
  };

  const handleRemoveGalleryImage = (indexToRemove) => {
    setFormData((prev) => ({
      ...prev,
      galleryImages: (Array.isArray(prev.galleryImages) ? prev.galleryImages : []).filter(
        (_, idx) => idx !== indexToRemove
      ),
    }));
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    setFormError("");

    if (!formData.title.trim()) {
      setFormError("Event Title is required.");
      return;
    }
    if (!isTbaSchedule && !formData.date.trim()) {
      setFormError("Event Date is required unless Display Date is set to To be announced.");
      return;
    }
    if (!isTbaSchedule && !formData.time.trim()) {
      setFormError("Event Time is required unless Display Date is set to To be announced.");
      return;
    }
    if (!formData.venue.trim()) {
      setFormError("Venue is required.");
      return;
    }
    if (!formData.about.trim()) {
      setFormError("Event description / About is required.");
      return;
    }
    if (!formData.image) {
      setFormError("Event Card Thumbnail is required. Please upload an image from your device.");
      return;
    }
    if (isUploadingThumbnail || isUploadingBanner || isUploadingGallery) {
      setFormError("Images are currently uploading to Cloudinary. Please wait a moment.");
      return;
    }

    const payload = {
      ...formData,
      bannerImage: formData.bannerImage || formData.image,
      galleryImages: Array.isArray(formData.galleryImages) ? formData.galleryImages : [],
      performerPrice: Number(formData.performerPrice) || 0,
      audiencePrice: Number(formData.audiencePrice) || 0,
      artistIds: selectedArtists
        .map((a) => Number(a.id))
        .filter((id) => Number.isInteger(id) && id > 0),
      artistLineup: selectedArtists.map((a) => String(a.name || "").trim()).filter(Boolean),
      guidelines: [],
      performerTerms: formData.performerTerms
        ? formData.performerTerms.split("\n").map((s) => s.trim()).filter(Boolean)
        : [],
      audienceTerms: formData.audienceTerms
        ? formData.audienceTerms.split("\n").map((s) => s.trim()).filter(Boolean)
        : [],
    };

    onSubmit(payload);
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl w-full max-w-3xl my-8 overflow-hidden shadow-2xl border border-zinc-200">
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50/50">
          <div>
            <h2 className="text-lg font-bold text-zinc-950 font-sans">
              {mode === "edit" ? "Edit Event" : "Create New Event"}
            </h2>
            <p className="text-xs text-zinc-500">
              {mode === "edit"
                ? `Updating event ID #${eventData?.id} (${eventData?.slug})`
                : "Add an event to the Onfocus platform and ticketing system"}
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
        <form onSubmit={handleFormSubmit} className="p-6 space-y-6 max-h-[75vh] overflow-y-auto">
          {/* Basic Details */}
          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 mb-3">
              1. Basic Information
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Event Title *
                </label>
                <input
                  type="text"
                  name="title"
                  required
                  value={formData.title}
                  onChange={handleChange}
                  placeholder="e.g. Delhi Indie Music Showcase"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Custom Slug (optional)
                </label>
                <input
                  type="text"
                  name="slug"
                  value={formData.slug}
                  onChange={handleChange}
                  placeholder="auto-generated-if-blank"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none font-mono text-xs"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Subtitle
                </label>
                <input
                  type="text"
                  name="subtitle"
                  value={formData.subtitle}
                  onChange={handleChange}
                  placeholder="e.g. Live acoustic session & open stage"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Category *
                </label>
                <select
                  name="category"
                  required
                  value={formData.category}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm bg-white focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                >
                  {availableCategories.length === 0 ? (
                    <option value="">No categories yet (Create in Categories tab first)</option>
                  ) : (
                    availableCategories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))
                  )}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Genre / Sub-type
                </label>
                <input
                  type="text"
                  name="genre"
                  value={formData.genre}
                  onChange={handleChange}
                  placeholder="e.g. Standup / Acoustic / Improv"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Tag Badge
                </label>
                <input
                  type="text"
                  name="tag"
                  value={formData.tag}
                  onChange={handleChange}
                  placeholder="e.g. Trending, Fast Filling, New"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Status
                </label>
                <select
                  name="status"
                  value={formData.status}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm bg-white focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                >
                  <option value="active">Active (Visible)</option>
                  <option value="inactive">Inactive (Draft / Hidden)</option>
                  <option value="sold_out">Sold Out</option>
                </select>
              </div>
            </div>
          </div>

          {/* Date, Time & Location */}
          <div className="pt-4 border-t border-zinc-100">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                2. Date, Time & Venue
              </h3>
              <button
                type="button"
                onClick={handleToggleTba}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${isTbaSchedule
                  ? "bg-zinc-900 text-white border-zinc-900"
                  : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:bg-zinc-100"
                  }`}
              >
                {isTbaSchedule ? "✓ Display Date: To be announced" : "Set To be announced"}
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Date (YYYY-MM-DD) {isTbaSchedule ? "(Optional)" : "*"}
                </label>
                <input
                  type="date"
                  name="date"
                  required={!isTbaSchedule}
                  value={formData.date}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Time {isTbaSchedule ? "(Optional)" : "*"}
                </label>
                <input
                  type="text"
                  name="time"
                  required={!isTbaSchedule}
                  value={formData.time}
                  onChange={handleChange}
                  placeholder={isTbaSchedule ? "Optional (To be announced)" : "e.g. 07:00 PM"}
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Display Date (Formatted)
                </label>
                <input
                  type="text"
                  name="displayDate"
                  value={formData.displayDate}
                  onChange={handleChange}
                  placeholder="e.g. Sun, 24 Nov 2026 or To be announced"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  City *
                </label>
                <select
                  name="city"
                  value={formData.city}
                  onChange={handleChange}
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm bg-white focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                >
                  {CITIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Venue Name *
                </label>
                <input
                  type="text"
                  name="venue"
                  required
                  value={formData.venue}
                  onChange={handleChange}
                  placeholder="e.g. The Habitat, Khar"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div className="md:col-span-3">
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Full Address
                </label>
                <input
                  type="text"
                  name="address"
                  value={formData.address}
                  onChange={handleChange}
                  placeholder="e.g. 1st Floor, Omaxe Square, Jasola District Centre"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Ticketing & Pricing */}
          <div className="pt-4 border-t border-zinc-100">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500 mb-3">
              3. Ticketing & Category Pricing
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Display Price Tag
                </label>
                <input
                  type="text"
                  name="price"
                  value={formData.price}
                  onChange={handleChange}
                  placeholder="e.g. ₹299 onwards"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Performer Ticket Price (₹)
                </label>
                <input
                  type="number"
                  name="performerPrice"
                  value={formData.performerPrice}
                  onChange={handleChange}
                  placeholder="499"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Audience Ticket Price (₹)
                </label>
                <input
                  type="number"
                  name="audiencePrice"
                  value={formData.audiencePrice}
                  onChange={handleChange}
                  placeholder="299"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Media & Artwork: Device Upload to Cloudinary */}
          <div className="pt-4 border-t border-zinc-100">
            <div className="mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                4. Event Images (Upload from Device to Cloudinary)
              </h3>
              <p className="text-[11px] text-zinc-400 mt-0.5">
                Choose images directly from your device. All files are automatically uploaded and optimized via Cloudinary CDN.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Card Thumbnail */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-zinc-700">
                    Card Thumbnail Image *
                  </label>
                  <span className="text-[10px] text-zinc-400 font-medium">Square or Poster (e.g. 600×600)</span>
                </div>

                {formData.image ? (
                  <div className="relative rounded-2xl border border-zinc-200 overflow-hidden bg-zinc-50 group">
                    <img
                      src={formData.image}
                      alt="Thumbnail Preview"
                      className="w-full h-44 object-cover"
                    />
                    <div className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-zinc-950/80 text-emerald-400 rounded-md text-[10px] font-semibold flex items-center gap-1 backdrop-blur-xs">
                      <CheckIcon className="w-3 h-3 text-emerald-400" />
                      <span>Cloudinary Uploaded</span>
                    </div>
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <label className="cursor-pointer px-3 py-1.5 bg-white text-zinc-900 rounded-xl text-xs font-semibold hover:bg-zinc-100 shadow-sm transition-all">
                        Change Image
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={isUploadingThumbnail}
                          onChange={(e) => handleFileSelect(e, "image")}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, image: "" }))}
                        className="px-3 py-1.5 bg-red-600 text-white rounded-xl text-xs font-semibold hover:bg-red-700 shadow-sm transition-all"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <label
                    className={`flex flex-col items-center justify-center w-full h-44 rounded-2xl border-2 border-dashed transition-all cursor-pointer ${isUploadingThumbnail
                      ? "border-zinc-400 bg-zinc-50 pointer-events-none"
                      : "border-zinc-300 hover:border-zinc-900 bg-zinc-50/50 hover:bg-zinc-50"
                      }`}
                  >
                    {isUploadingThumbnail ? (
                      <div className="flex flex-col items-center justify-center p-4 text-center">
                        <div className="w-6 h-6 border-2 border-zinc-300 border-t-zinc-900 rounded-full animate-spin mb-2" />
                        <p className="text-xs font-semibold text-zinc-800">Uploading to Cloudinary...</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">Please wait a moment</p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center p-4 text-center">
                        <div className="w-10 h-10 rounded-full bg-zinc-100 text-zinc-600 flex items-center justify-center mb-2">
                          <CloudUploadIcon className="w-5 h-5" />
                        </div>
                        <p className="text-xs font-semibold text-zinc-900">
                          Click to browse image from device
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-1">
                          JPG, PNG, WEBP up to 10MB
                        </p>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={isUploadingThumbnail}
                      onChange={(e) => handleFileSelect(e, "image")}
                    />
                  </label>
                )}
                {thumbnailUploadError && (
                  <p className="text-[11px] text-red-600 mt-1.5 font-medium">{thumbnailUploadError}</p>
                )}
              </div>

              {/* Hero Banner */}
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-semibold text-zinc-700">
                    Hero Header Banner
                  </label>
                  <span className="text-[10px] text-zinc-400 font-medium">Wide 16:9 (e.g. 1600×900)</span>
                </div>

                {formData.bannerImage ? (
                  <div className="relative rounded-2xl border border-zinc-200 overflow-hidden bg-zinc-50 group">
                    <img
                      src={formData.bannerImage}
                      alt="Banner Preview"
                      className="w-full h-44 object-cover"
                    />
                    <div className="absolute top-2.5 left-2.5 px-2 py-0.5 bg-zinc-950/80 text-emerald-400 rounded-md text-[10px] font-semibold flex items-center gap-1 backdrop-blur-xs">
                      <CheckIcon className="w-3 h-3 text-emerald-400" />
                      <span>Cloudinary Uploaded</span>
                    </div>
                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                      <label className="cursor-pointer px-3 py-1.5 bg-white text-zinc-900 rounded-xl text-xs font-semibold hover:bg-zinc-100 shadow-sm transition-all">
                        Change Banner
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          disabled={isUploadingBanner}
                          onChange={(e) => handleFileSelect(e, "bannerImage")}
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setFormData((prev) => ({ ...prev, bannerImage: "" }))}
                        className="px-3 py-1.5 bg-red-600 text-white rounded-xl text-xs font-semibold hover:bg-red-700 shadow-sm transition-all"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <label
                    className={`flex flex-col items-center justify-center w-full h-44 rounded-2xl border-2 border-dashed transition-all cursor-pointer ${isUploadingBanner
                      ? "border-zinc-400 bg-zinc-50 pointer-events-none"
                      : "border-zinc-300 hover:border-zinc-900 bg-zinc-50/50 hover:bg-zinc-50"
                      }`}
                  >
                    {isUploadingBanner ? (
                      <div className="flex flex-col items-center justify-center p-4 text-center">
                        <div className="w-6 h-6 border-2 border-zinc-300 border-t-zinc-900 rounded-full animate-spin mb-2" />
                        <p className="text-xs font-semibold text-zinc-800">Uploading to Cloudinary...</p>
                        <p className="text-[11px] text-zinc-400 mt-0.5">Please wait a moment</p>
                      </div>
                    ) : (
                      <div className="flex flex-col items-center justify-center p-4 text-center">
                        <div className="w-10 h-10 rounded-full bg-zinc-100 text-zinc-600 flex items-center justify-center mb-2">
                          <CloudUploadIcon className="w-5 h-5" />
                        </div>
                        <p className="text-xs font-semibold text-zinc-900">
                          Click to browse banner from device
                        </p>
                        <p className="text-[11px] text-zinc-400 mt-1">
                          Optional: will fallback to thumbnail
                        </p>
                      </div>
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      disabled={isUploadingBanner}
                      onChange={(e) => handleFileSelect(e, "bannerImage")}
                    />
                  </label>
                )}
                {bannerUploadError && (
                  <p className="text-[11px] text-red-600 mt-1.5 font-medium">{bannerUploadError}</p>
                )}
              </div>
            </div>

            {/* Event Gallery Images (Multi-upload to Cloudinary) */}
            <div className="pt-2">
              <input
                ref={galleryInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                disabled={isUploadingGallery}
                onChange={handleGalleryFilesSelect}
              />

              <div className="flex items-center justify-between mb-2">
                <div>
                  <label className="block text-xs font-semibold text-zinc-700">
                    Event Gallery Photos (Optional)
                  </label>
                  <p className="text-[11px] text-zinc-400">
                    Displayed in the Gallery section on the event page. Select one or multiple photos from your device.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="text-[11px] font-medium text-zinc-500">
                    {(formData.galleryImages || []).length} photo{(formData.galleryImages || []).length === 1 ? "" : "s"}
                  </span>
                  <button
                    type="button"
                    disabled={isUploadingGallery}
                    onClick={() => galleryInputRef.current?.click()}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${isUploadingGallery
                      ? "border-zinc-200 bg-zinc-100 text-zinc-400 cursor-not-allowed"
                      : "border-zinc-300 bg-white text-zinc-800 hover:border-zinc-900 hover:bg-zinc-50 shadow-xs"
                      }`}
                  >
                    <CloudUploadIcon className="w-3.5 h-3.5" />
                    <span>
                      {isUploadingGallery
                        ? `Uploading ${galleryUploadProgress || "..."}`
                        : "Add Photos"}
                    </span>
                  </button>
                </div>
              </div>

              {(formData.galleryImages || []).length > 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {(formData.galleryImages || []).map((imgUrl, idx) => (
                    <div
                      key={`${imgUrl}-${idx}`}
                      className="relative aspect-[16/10] rounded-xl border border-zinc-200 overflow-hidden bg-zinc-100 group"
                    >
                      <img
                        src={imgUrl}
                        alt={`Gallery ${idx + 1}`}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-1.5 left-1.5 px-1.5 py-0.5 bg-zinc-950/80 text-emerald-400 rounded text-[9px] font-semibold flex items-center gap-1 backdrop-blur-xs">
                        <CheckIcon className="w-2.5 h-2.5 text-emerald-400" />
                        <span>#{idx + 1}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveGalleryImage(idx)}
                        title="Remove gallery photo"
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-red-600/90 hover:bg-red-700 text-white text-xs font-bold flex items-center justify-center shadow-sm opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity cursor-pointer"
                      >
                        ×
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    disabled={isUploadingGallery}
                    onClick={() => galleryInputRef.current?.click()}
                    className={`aspect-[16/10] rounded-xl border-2 border-dashed flex flex-col items-center justify-center text-center p-2 transition-all cursor-pointer ${isUploadingGallery
                      ? "border-zinc-400 bg-zinc-50 cursor-not-allowed"
                      : "border-zinc-300 hover:border-zinc-900 bg-zinc-50/50 hover:bg-zinc-50"
                      }`}
                  >
                    {isUploadingGallery ? (
                      <>
                        <div className="w-5 h-5 border-2 border-zinc-300 border-t-zinc-900 rounded-full animate-spin mb-1" />
                        <span className="text-[11px] font-semibold text-zinc-700">
                          {galleryUploadProgress || "Uploading..."}
                        </span>
                      </>
                    ) : (
                      <>
                        <CloudUploadIcon className="w-4 h-4 text-zinc-500 mb-1" />
                        <span className="text-[11px] font-semibold text-zinc-800">+ Add More</span>
                      </>
                    )}
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={isUploadingGallery}
                  onClick={() => galleryInputRef.current?.click()}
                  className={`flex flex-col items-center justify-center w-full h-32 rounded-2xl border-2 border-dashed transition-all cursor-pointer ${isUploadingGallery
                    ? "border-zinc-400 bg-zinc-50 cursor-not-allowed"
                    : "border-zinc-300 hover:border-zinc-900 bg-zinc-50/50 hover:bg-zinc-50"
                    }`}
                >
                  {isUploadingGallery ? (
                    <div className="flex flex-col items-center justify-center p-4 text-center">
                      <div className="w-6 h-6 border-2 border-zinc-300 border-t-zinc-900 rounded-full animate-spin mb-2" />
                      <p className="text-xs font-semibold text-zinc-800">
                        Uploading gallery photos to Cloudinary ({galleryUploadProgress || "..."})
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">Please wait a moment</p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center p-4 text-center">
                      <div className="w-9 h-9 rounded-full bg-zinc-100 text-zinc-600 flex items-center justify-center mb-1.5">
                        <CloudUploadIcon className="w-4 h-4" />
                      </div>
                      <p className="text-xs font-semibold text-zinc-900">
                        Click to select gallery images from device
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Supports selecting multiple PNG, JPG, or WEBP photos at once
                      </p>
                    </div>
                  )}
                </button>
              )}
              {galleryUploadError && (
                <p className="text-[11px] text-red-600 mt-1.5 font-medium">{galleryUploadError}</p>
              )}
            </div>
          </div>

          {/* Additional Details */}
          <div className="pt-4 border-t border-zinc-100 space-y-4">
            <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              5. Event Content & Description
            </h3>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Duration
                </label>
                <input
                  type="text"
                  name="duration"
                  value={formData.duration}
                  onChange={handleChange}
                  placeholder="e.g. 2 Hours"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Language
                </label>
                <input
                  type="text"
                  name="language"
                  value={formData.language}
                  onChange={handleChange}
                  placeholder="e.g. Hindi / English"
                  className="w-full px-3.5 py-2 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>
            </div>

            {/* Artist Lineup Search & Multi-Select */}
            <div className="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/40 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-xs font-semibold text-zinc-900">
                    Artist Lineup (Search & Select Listed Artists)
                  </label>
                  <p className="text-[11px] text-zinc-500">
                    Search artists from OnFocus listings and click to add them with their profile picture.
                  </p>
                </div>
                <span className="px-2.5 py-0.5 rounded-full bg-zinc-900 text-white text-[11px] font-semibold">
                  {selectedArtists.length} Selected
                </span>
              </div>

              {/* Selected Artists Pills */}
              {selectedArtists.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {selectedArtists.map((artist, idx) => {
                    const thumb = artist.profileImage || artist.coverImage;
                    const initials = String(artist.name || "A")
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase();
                    return (
                      <div
                        key={`${artist.id || artist.name}-${idx}`}
                        className="inline-flex items-center gap-2 pl-1.5 pr-2.5 py-1 rounded-full bg-white border border-zinc-200 shadow-2xs"
                      >
                        {thumb ? (
                          <img
                            src={thumb}
                            alt={artist.name}
                            className="w-6 h-6 rounded-full object-cover border border-zinc-200 shrink-0"
                          />
                        ) : (
                          <span className="w-6 h-6 rounded-full bg-zinc-900 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                            {initials}
                          </span>
                        )}
                        <div className="text-left leading-tight">
                          <span className="text-xs font-semibold text-zinc-900 block">
                            {artist.name}
                          </span>
                          {(artist.category || artist.city) && (
                            <span className="text-[10px] text-zinc-500 block">
                              {[artist.category, artist.city].filter(Boolean).join(" · ")}
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => removeSelectedArtist(idx)}
                          className="ml-1 p-0.5 rounded-full text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                          title={`Remove ${artist.name}`}
                        >
                          <XIcon className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Search Box */}
              <div className="relative">
                <SearchIcon className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={artistSearch}
                  onChange={(e) => setArtistSearch(e.target.value)}
                  placeholder="Search listed artists by name, category, or city..."
                  className="w-full pl-9 pr-4 py-2 rounded-xl border border-zinc-200 bg-white text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none placeholder:text-zinc-400"
                />
              </div>

              {/* Matching Artists List (Instant 0ms in-memory filtering) */}
              <div className="max-h-52 overflow-y-auto rounded-xl border border-zinc-200 bg-white divide-y divide-zinc-100">
                {isLoadingArtists && listedArtists.length === 0 ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    Loading listed artists...
                  </div>
                ) : artistsLoadError && listedArtists.length === 0 ? (
                  <div className="p-4 text-center text-xs text-red-600 space-y-2">
                    <p>{artistsLoadError}</p>
                    <button
                      type="button"
                      onClick={loadListedArtists}
                      className="px-3 py-1 rounded-lg bg-zinc-900 text-white text-[11px] font-semibold hover:bg-zinc-800 cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                ) : filteredArtists.length === 0 ? (
                  <div className="p-4 text-center text-xs text-zinc-500">
                    {artistSearch.trim()
                      ? `No listed artists found matching "${artistSearch.trim()}".`
                      : "No listed artists found."}
                  </div>
                ) : (
                  filteredArtists.map((artist) => {
                    const checked = isArtistSelected(artist);
                    const thumb =
                      artist.profileImage ||
                      artist.profile_image ||
                      artist.coverImage ||
                      artist.cover_image;
                    const initials = String(artist.name || "A")
                      .split(" ")
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join("")
                      .toUpperCase();

                    return (
                      <button
                        key={artist.id}
                        type="button"
                        onClick={() => toggleArtistSelection(artist)}
                        className={`w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${checked ? "bg-zinc-900/5" : "hover:bg-zinc-50"
                          }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          {thumb ? (
                            <img
                              src={thumb}
                              alt={artist.name}
                              className="w-9 h-9 rounded-full object-cover border border-zinc-200 shrink-0"
                            />
                          ) : (
                            <span className="w-9 h-9 rounded-full bg-zinc-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                              {initials}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-zinc-950 truncate">
                              {artist.name}
                            </div>
                            <div className="text-[11px] text-zinc-500 truncate">
                              {[artist.category, artist.city].filter(Boolean).join(" · ") || "Artist"}
                            </div>
                          </div>
                        </div>

                        <span
                          className={`shrink-0 px-3 py-1 rounded-full text-[11px] font-semibold border transition-colors ${checked
                            ? "bg-zinc-900 text-white border-zinc-900"
                            : "bg-white text-zinc-700 border-zinc-200"
                            }`}
                        >
                          {checked ? "✓ Selected" : "+ Select"}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700 mb-1">
                About the Event *
              </label>
              <textarea
                name="about"
                required
                rows={4}
                value={formData.about}
                onChange={handleChange}
                placeholder="Write a clear, exciting summary of the event..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Performer Terms & Conditions (one per line)
                </label>
                <textarea
                  name="performerTerms"
                  rows={4}
                  value={formData.performerTerms}
                  onChange={handleChange}
                  placeholder="1. Report 30 minutes prior to showtime..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 mb-1">
                  Audience Terms & Conditions (one per line)
                </label>
                <textarea
                  name="audienceTerms"
                  rows={4}
                  value={formData.audienceTerms}
                  onChange={handleChange}
                  placeholder="1. Digital pass mandatory at entry..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-sm focus:border-zinc-900 focus:ring-1 focus:ring-zinc-900 focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <input
                type="checkbox"
                id="featured-checkbox"
                name="featured"
                checked={formData.featured}
                onChange={handleChange}
                className="w-4 h-4 rounded border-zinc-300 text-zinc-900 focus:ring-zinc-900"
              />
              <label htmlFor="featured-checkbox" className="text-sm font-medium text-zinc-800">
                Feature on Homepage Carousel
              </label>
            </div>
          </div>

          {/* Footer Controls */}
          <div className="pt-6 border-t border-zinc-200 flex items-center justify-end gap-3">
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
                  <span>Saving Event...</span>
                </>
              ) : mode === "edit" ? (
                "Update Event"
              ) : (
                "Create Event"
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
