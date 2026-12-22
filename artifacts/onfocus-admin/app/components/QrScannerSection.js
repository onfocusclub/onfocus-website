"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import jsQR from "jsqr";
import { scanTicketQr, markTicketEntered } from "../lib/api";

function formatEntryDateTime(val) {
  if (!val) return "—";
  try {
    return new Date(val).toLocaleString("en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });
  } catch {
    return String(val);
  }
}

export default function QrScannerSection({ onTicketCheckedIn }) {
  const [manualCode, setManualCode] = useState("");
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [isMarkingEntry, setIsMarkingEntry] = useState(false);
  const [scanResult, setScanResult] = useState(null);
  const [scanError, setScanError] = useState("");
  const [justMarkedNow, setJustMarkedNow] = useState(false);
  const [recentScans, setRecentScans] = useState([]);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const lastDecodedRef = useRef({ code: "", time: 0 });
  const fileInputRef = useRef(null);

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsCameraActive(false);
  }, []);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const addToRecentScans = useCallback((entry) => {
    setRecentScans((prev) => {
      const filtered = prev.filter((item) => item.ticketCode !== entry.ticketCode);
      return [entry, ...filtered].slice(0, 12);
    });
  }, []);

  const performLookup = useCallback(
    async (rawQrText) => {
      const clean = String(rawQrText || "").trim();
      if (!clean) return;

      setIsLookingUp(true);
      setScanError("");
      setJustMarkedNow(false);

      try {
        const data = await scanTicketQr(clean);
        setScanResult(data);
        setManualCode(data.ticketCode || clean);
        addToRecentScans({
          ticketCode: data.ticketCode,
          customerName: data.booking?.customerName || data.booking?.customer_name || "Attendee",
          ticketType: data.booking?.ticketType || data.booking?.ticket_type || "Pass",
          alreadyEntered: Boolean(data.alreadyEntered || data.checkedIn),
          checkedInAt: data.checkedInAt || data.booking?.checkedInAt || null,
          scannedAt: new Date().toISOString(),
        });
      } catch (err) {
        setScanResult(null);
        setScanError(err?.message || "Invalid QR code or ticket not found.");
      } finally {
        setIsLookingUp(false);
      }
    },
    [addToRecentScans]
  );

  const scanFrame = useCallback(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || !streamRef.current) return;

    if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0 && video.videoHeight > 0) {
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: "dontInvert",
        });

        if (decoded && decoded.data) {
          const now = Date.now();
          const code = decoded.data.trim();
          const isSameRecent =
            lastDecodedRef.current.code === code && now - lastDecodedRef.current.time < 3000;

          if (!isSameRecent) {
            lastDecodedRef.current = { code, time: now };
            stopCamera();
            performLookup(code);
            return;
          }
        }
      }
    }

    rafRef.current = requestAnimationFrame(scanFrame);
  }, [performLookup, stopCamera]);

  const startCamera = async () => {
    setCameraError("");
    setScanError("");

    if (!navigator?.mediaDevices?.getUserMedia) {
      setCameraError(
        "Camera API is unavailable in this browser/context. Use HTTPS or upload a QR image / enter Ticket ID below."
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      streamRef.current = stream;
      setIsCameraActive(true);

      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.setAttribute("playsinline", "true");
          videoRef.current.play().catch(() => {});
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      });
    } catch (err) {
      setCameraError(
        err?.message ||
          "Could not access camera. Please allow camera permission or scan from an uploaded ticket image."
      );
      stopCamera();
    }
  };

  const handleQrImageUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = "";

    setScanError("");
    setCameraError("");

    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          setScanError("Failed to read uploaded image.");
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
          inversionAttempts: "attemptBoth",
        });

        if (!decoded || !decoded.data) {
          setScanResult(null);
          setScanError(
            "No valid QR code found in that image. Please ensure the QR code is sharp and uncropped."
          );
          return;
        }

        performLookup(decoded.data);
      };
      img.onerror = () => {
        setScanError("Could not decode the selected image file.");
      };
      img.src = String(reader.result || "");
    };
    reader.readAsDataURL(file);
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    performLookup(manualCode.trim());
  };

  const handleMarkEntered = async () => {
    const ticketCode = scanResult?.ticketCode || scanResult?.booking?.ticketCode;
    if (!ticketCode) return;

    setIsMarkingEntry(true);
    setScanError("");

    try {
      const res = await markTicketEntered(ticketCode);
      const nextResult = {
        ...scanResult,
        valid: res.booking?.status === "paid",
        alreadyEntered: Boolean(res.alreadyEntered),
        checkedIn: true,
        checkedInAt: res.checkedInAt || res.booking?.checkedInAt,
        checkedInBy: res.checkedInBy || res.booking?.checkedInBy,
        booking: res.booking || scanResult.booking,
        event: res.event || scanResult.event,
        eventStats: res.eventStats || scanResult.eventStats,
      };
      setScanResult(nextResult);
      setJustMarkedNow(!res.alreadyEntered);

      addToRecentScans({
        ticketCode,
        customerName: nextResult.booking?.customerName || "Attendee",
        ticketType: nextResult.booking?.ticketType || "Pass",
        alreadyEntered: true,
        checkedInAt: nextResult.checkedInAt,
        scannedAt: new Date().toISOString(),
      });

      if (onTicketCheckedIn) {
        onTicketCheckedIn();
      }
    } catch (err) {
      setScanError(err?.message || "Failed to mark ticket as entered.");
    } finally {
      setIsMarkingEntry(false);
    }
  };

  const handleReset = () => {
    lastDecodedRef.current = { code: "", time: 0 };
    setScanResult(null);
    setScanError("");
    setJustMarkedNow(false);
    setManualCode("");
  };

  const booking = scanResult?.booking;
  const isEntered = Boolean(scanResult?.checkedIn || booking?.checkedIn);
  const entryTime = scanResult?.checkedInAt || booking?.checkedInAt;
  const enteredBy = scanResult?.checkedInBy || booking?.checkedInBy;
  const isPaid = booking?.status === "paid";

  return (
    <div className="space-y-6">
      {/* Page Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950 font-sans">
            QR Ticket Scanner & Entry Check-In
          </h1>
          <p className="text-sm text-zinc-500 mt-1">
            Scan pass QR codes via camera, upload a ticket image, or verify manually by Ticket ID.
          </p>
        </div>

        {(scanResult || scanError) && (
          <button
            type="button"
            onClick={() => {
              handleReset();
              startCamera();
            }}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors cursor-pointer"
          >
            <span>Scan Next Ticket</span>
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* LEFT COLUMN: Scanner Controls */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
            <div className="px-5 py-4 border-b border-zinc-100 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-zinc-900 text-white flex items-center justify-center">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 7V5a2 2 0 012-2h2M17 3h2a2 2 0 012 2v2M21 17v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2" />
                    <rect x="7" y="7" width="3" height="3" />
                    <rect x="14" y="7" width="3" height="3" />
                    <rect x="7" y="14" width="3" height="3" />
                    <path strokeLinecap="round" strokeLinejoin="round" d="M14 14h3v3h-3z" />
                  </svg>
                </div>
                <div>
                  <h2 className="text-sm font-bold text-zinc-950 font-sans">Camera Scanner</h2>
                  <p className="text-[11px] text-zinc-500">
                    {isCameraActive ? "Point camera at the QR code on the pass" : "Start live camera or upload QR image"}
                  </p>
                </div>
              </div>

              {isCameraActive ? (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-semibold hover:bg-red-100 transition-colors cursor-pointer"
                >
                  Stop Camera
                </button>
              ) : (
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-3.5 py-1.5 rounded-lg bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  Start Camera
                </button>
              )}
            </div>

            {/* Live Video Viewport */}
            <div className="p-4">
              <div className="relative rounded-xl overflow-hidden bg-zinc-950 aspect-[4/3] flex items-center justify-center border border-zinc-800">
                <video
                  ref={videoRef}
                  muted
                  playsInline
                  className={`w-full h-full object-cover ${isCameraActive ? "block" : "hidden"}`}
                />
                <canvas ref={canvasRef} className="hidden" />

                {isCameraActive ? (
                  <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                    <div className="w-48 h-48 sm:w-56 sm:h-56 border-2 border-emerald-400/90 rounded-2xl shadow-[0_0_0_9999px_rgba(0,0,0,0.45)] relative">
                      <span className="absolute -top-6 left-1/2 -translate-x-1/2 bg-black/75 text-white text-[10px] font-semibold px-2.5 py-0.5 rounded-full whitespace-nowrap">
                        Align QR inside frame
                      </span>
                    </div>
                  </div>
                ) : (
                  <div className="text-center p-6 space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-zinc-900 border border-zinc-800 text-zinc-400 flex items-center justify-center mx-auto">
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
                        <circle cx="12" cy="13" r="4" />
                      </svg>
                    </div>
                    <p className="text-xs text-zinc-400 max-w-xs mx-auto">
                      Click <span className="text-white font-semibold">Start Camera</span> to scan ticket QR codes in real time.
                    </p>
                  </div>
                )}
              </div>

              {cameraError && (
                <div className="mt-3 p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800">
                  {cameraError}
                </div>
              )}

              {/* Upload QR Image + Manual Lookup */}
              <div className="mt-4 pt-4 border-t border-zinc-100 space-y-3">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleQrImageUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full py-2.5 px-4 rounded-xl border border-zinc-200 bg-zinc-50 hover:bg-zinc-100 text-xs font-semibold text-zinc-800 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                >
                  <svg className="w-4 h-4 text-zinc-600" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" />
                  </svg>
                  <span>Scan QR from Ticket Screenshot / Image</span>
                </button>

                <form onSubmit={handleManualSubmit} className="flex gap-2">
                  <input
                    type="text"
                    value={manualCode}
                    onChange={(e) => setManualCode(e.target.value)}
                    placeholder="Or enter Ticket ID (e.g. OF-771047)"
                    className="flex-1 px-3.5 py-2.5 rounded-xl border border-zinc-200 text-xs font-mono text-zinc-900 placeholder:text-zinc-400 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 focus:border-zinc-900"
                  />
                  <button
                    type="submit"
                    disabled={isLookingUp || !manualCode.trim()}
                    className="px-4 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    {isLookingUp ? "Checking..." : "Lookup"}
                  </button>
                </form>
              </div>
            </div>
          </div>

          {/* Recent Session Scans */}
          {recentScans.length > 0 && (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                Recent Scans (This Session)
              </h3>
              <div className="divide-y divide-zinc-100">
                {recentScans.map((item) => (
                  <button
                    key={item.ticketCode}
                    type="button"
                    onClick={() => performLookup(item.ticketCode)}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-zinc-50 px-2 rounded-lg transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-900 truncate">
                        {item.customerName}
                      </div>
                      <div className="text-[11px] font-mono text-zinc-500">
                        {item.ticketCode} · {item.ticketType}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                        item.alreadyEntered
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : "bg-zinc-100 text-zinc-700 border-zinc-200"
                      }`}
                    >
                      {item.alreadyEntered ? "Entered" : "Scanned"}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT COLUMN: Scanned Ticket Verification & Registrant Details */}
        <div className="lg:col-span-7">
          {isLookingUp && (
            <div className="bg-white rounded-2xl border border-zinc-200 p-12 text-center shadow-xs">
              <div className="w-8 h-8 border-2 border-zinc-900 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
              <p className="text-sm font-medium text-zinc-700">Verifying ticket QR code...</p>
            </div>
          )}

          {!isLookingUp && scanError && (
            <div className="bg-white rounded-2xl border border-red-200 p-8 text-center shadow-xs space-y-4">
              <div className="w-16 h-16 rounded-full bg-red-50 text-red-600 border-4 border-red-100 flex items-center justify-center mx-auto">
                <svg className="w-8 h-8" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </div>
              <div>
                <h3 className="text-lg font-bold text-zinc-950 font-sans">Invalid or Unknown QR Code</h3>
                <p className="text-xs text-red-700 mt-1 max-w-md mx-auto">{scanError}</p>
              </div>
              <button
                type="button"
                onClick={handleReset}
                className="px-5 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Clear & Try Again
              </button>
            </div>
          )}

          {!isLookingUp && !scanError && !booking && (
            <div className="bg-white rounded-2xl border border-dashed border-zinc-300 p-12 text-center shadow-2xs space-y-3">
              <div className="w-14 h-14 rounded-2xl bg-zinc-100 text-zinc-500 flex items-center justify-center mx-auto">
                <svg className="w-7 h-7" fill="none" stroke="currentColor" strokeWidth={1.8} viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M3 7V5a2 2 0 012-2h2M17 3h2a2 2 0 012 2v2M21 17v2a2 2 0 01-2 2h-2M7 21H5a2 2 0 01-2-2v-2" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M7 12h10" />
                </svg>
              </div>
              <h3 className="text-base font-bold text-zinc-950 font-sans">
                Ready to Verify Pass
              </h3>
              <p className="text-xs text-zinc-500 max-w-md mx-auto">
                Scan a performer or audience QR ticket to view full registrant information, verify payment status, and mark event entry.
              </p>
            </div>
          )}

          {!isLookingUp && !scanError && booking && (() => {
            const eventInfo = scanResult?.event;
            const eventStats = scanResult?.eventStats || {
              totalPersons: (booking.performerCount || 0) + (booking.audienceCount || 0),
              checkedInPersons: isEntered
                ? (booking.performerCount || 0) + (booking.audienceCount || 0)
                : 0,
              checkedInPerformers: isEntered ? (booking.performerCount || 0) : 0,
              checkedInAudience: isEntered ? (booking.audienceCount || 0) : 0,
            };
            const perfCount = booking.performerCount || 0;
            const audCount = booking.audienceCount || 0;
            const totalPersons = perfCount + audCount;
            const isDuplicateBlocked = isEntered && !justMarkedNow;
            const personBreakdownParts = [];
            if (perfCount > 0) {
              personBreakdownParts.push(`${perfCount} Performer${perfCount === 1 ? "" : "s"}`);
            }
            if (audCount > 0) {
              personBreakdownParts.push(`${audCount} Guest${audCount === 1 ? "" : "s"}`);
            }
            const personBreakdownLabel = personBreakdownParts.join(" + ");

            return (
              <div className="space-y-4">
                {/* 1. DARK NAVY LIVE EVENT BANNER (matching Screenshot 2026-12-22 191745.png) */}
                <div className="bg-[#182233] text-white rounded-2xl p-4 sm:p-5 shadow-sm space-y-3">
                  <div>
                    <h3 className="text-lg font-bold tracking-tight text-white">
                      {eventInfo?.title || booking.eventTitle}
                    </h3>
                    <p className="text-xs text-slate-300 mt-0.5">
                      {[
                        eventInfo?.displayDate || eventInfo?.date,
                        eventInfo?.time,
                        eventInfo?.city || booking.city,
                      ]
                        .filter(Boolean)
                        .join(" · ") || "Event Entry Check-In"}
                    </p>
                  </div>

                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-3 py-1 rounded-full bg-slate-800/90 border border-slate-700 text-[11px] font-medium text-slate-200">
                        Checked in:{" "}
                        <strong className="text-white">
                          {eventStats.checkedInPersons}/{eventStats.totalPersons}
                        </strong>
                      </span>
                      <span className="px-3 py-1 rounded-full bg-slate-800/90 border border-slate-700 text-[11px] font-medium text-slate-200">
                        Performers:{" "}
                        <strong className="text-white">{eventStats.checkedInPerformers}</strong>
                      </span>
                      <span className="px-3 py-1 rounded-full bg-slate-800/90 border border-slate-700 text-[11px] font-medium text-slate-200">
                        Audience:{" "}
                        <strong className="text-white">{eventStats.checkedInAudience}</strong>
                      </span>
                    </div>

                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      Live
                    </span>
                  </div>
                </div>

                {/* 2. TICKET VERIFICATION & ATTENDEE CARD */}
                <div
                  className={`bg-white rounded-2xl overflow-hidden shadow-sm ${
                    isDuplicateBlocked
                      ? "border-2 border-[#BD1E1E]"
                      : "border border-zinc-200"
                  }`}
                >
                  {/* Colored Status Banner Header */}
                  {isDuplicateBlocked ? (
                    <div className="bg-[#BD1E1E] text-white px-5 py-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-10 h-10 rounded-full border-2 border-white/80 flex items-center justify-center shrink-0 mt-0.5">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <h4 className="text-base sm:text-lg font-extrabold tracking-tight uppercase leading-tight">
                            ALREADY USED - DO NOT ALLOW ENTRY
                          </h4>
                          <div>
                            <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#991B1B] border border-red-400/30 text-[10px] font-bold uppercase tracking-wider text-white">
                              DUPLICATE SCAN DETECTED - ACCESS DENIED
                            </span>
                          </div>
                          <p className="text-xs text-red-100 font-medium">
                            Scanned: <strong className="text-white">{formatEntryDateTime(entryTime)}</strong>
                            {enteredBy ? ` - By: ${enteredBy}` : ""}
                          </p>
                          <div className="pt-0.5">
                            <span className="inline-block px-3 py-0.5 rounded-full bg-[#991B1B] text-[11px] font-mono font-bold text-white">
                              ID: {booking.ticketCode}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : isEntered && justMarkedNow ? (
                    <div className="bg-[#0B9E68] text-white px-5 py-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-10 h-10 rounded-full border-2 border-white/90 flex items-center justify-center shrink-0 mt-0.5">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.8} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <h4 className="text-base sm:text-lg font-extrabold tracking-tight uppercase leading-tight">
                            ENTRY CONFIRMED - MARKED ENTERED
                          </h4>
                          <p className="text-xs text-emerald-50 font-medium">
                            Entry Time: <strong className="text-white">{formatEntryDateTime(entryTime)}</strong>
                            {enteredBy ? ` · By: ${enteredBy}` : ""}
                          </p>
                          <div className="pt-0.5">
                            <span className="inline-block px-3 py-0.5 rounded-full bg-[#06784F] text-[11px] font-mono font-bold text-white">
                              ID: {booking.ticketCode}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : isPaid ? (
                    <div className="bg-[#0B9E68] text-white px-5 py-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-10 h-10 rounded-full border-2 border-white/90 flex items-center justify-center shrink-0 mt-0.5">
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth={2.8} viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                          </svg>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <h4 className="text-base sm:text-lg font-extrabold tracking-tight uppercase leading-tight">
                            VALID TICKET - READY FOR ENTRY
                          </h4>
                          <p className="text-xs text-emerald-50">
                            Ticket verified · Confirm attendee units below to mark entered
                          </p>
                          <div className="pt-1">
                            <span className="inline-block px-3 py-0.5 rounded-full bg-[#06784F] text-[11px] font-mono font-bold text-white">
                              ID: {booking.ticketCode}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-amber-600 text-white px-5 py-4">
                      <div className="flex items-start gap-3.5">
                        <div className="w-10 h-10 rounded-full border-2 border-white/90 flex items-center justify-center shrink-0 font-bold text-lg">
                          !
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <h4 className="text-base sm:text-lg font-extrabold tracking-tight uppercase">
                            PAYMENT NOT COMPLETED ({booking.status})
                          </h4>
                          <p className="text-xs text-amber-50">
                            Entry cannot be marked until payment for this registration is completed.
                          </p>
                          <div className="pt-1">
                            <span className="inline-block px-3 py-0.5 rounded-full bg-amber-800 text-[11px] font-mono font-bold text-white">
                              ID: {booking.ticketCode}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* White Attendee Details Section */}
                  <div className="p-5 bg-white space-y-3">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 space-y-1">
                        <h5 className="text-lg font-bold text-zinc-950 truncate">
                          {booking.customerName}
                        </h5>
                        <p className="text-xs text-zinc-600 flex items-center gap-1.5 flex-wrap">
                          <span>Category / Performance:</span>
                          <span className="font-bold text-amber-700 uppercase inline-flex items-center gap-1">
                            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
                              <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8" />
                            </svg>
                            <span>
                              {booking.ticketType === "Performer"
                                ? booking.performanceType || "PERFORMER"
                                : "AUDIENCE"}
                            </span>
                          </span>
                        </p>
                        <p className="text-xs text-zinc-700 font-medium">
                          Mobile: <span className="font-semibold text-zinc-950">{booking.customerPhone}</span>
                          {booking.city ? ` · ${booking.city}` : ""}
                        </p>
                      </div>

                      <div className="text-right shrink-0">
                        <span className="text-[11px] text-zinc-500 block">Ticket ID:</span>
                        <span className="text-xs font-mono font-bold text-zinc-950">
                          {booking.ticketCode}
                        </span>
                      </div>
                    </div>

                    {/* Additional Registrant & Payment Info Strip */}
                    <div className="pt-3 border-t border-zinc-100 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px]">
                      <div>
                        <span className="text-zinc-400 block">Email</span>
                        <span className="font-medium text-zinc-800 truncate block">
                          {booking.customerEmail || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-400 block">Companions</span>
                        <span className="font-medium text-zinc-800 truncate block">
                          {booking.companionOption || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-400 block">Attended Before</span>
                        <span className="font-medium text-zinc-800 block">
                          {booking.attendedBefore || "—"}
                        </span>
                      </div>
                      <div>
                        <span className="text-zinc-400 block">Amount Paid</span>
                        <span className="font-bold text-zinc-950 block">
                          {booking.amount === 0 ? "Free" : `₹${booking.amount}`}
                          {booking.discountAmount > 0 && booking.couponCode
                            ? ` (${booking.couponCode})`
                            : ""}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* 3. PASS TYPES & UNITS TO ENTER CARD */}
                <div className="bg-white rounded-2xl border border-zinc-200 p-4 sm:p-5 shadow-xs space-y-3">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-950">
                    PASS TYPES & UNITS TO ENTER
                  </div>

                  <div className="space-y-2.5">
                    {perfCount > 0 && (
                      <div
                        className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 ${
                          isDuplicateBlocked
                            ? "bg-[#FEF2F2] border-[#FCA5A5]"
                            : "bg-[#FEF9E7] border-[#F5D782]"
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <svg
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              isDuplicateBlocked ? "text-[#BD1E1E]" : "text-amber-700"
                            }`}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2}
                            viewBox="0 0 24 24"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 1a3 3 0 00-3 3v8a3 3 0 006 0V4a3 3 0 00-3-3z" />
                            <path strokeLinecap="round" strokeLinejoin="round" d="M19 10v2a7 7 0 01-14 0v-2M12 19v4M8 23h8" />
                          </svg>
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-bold ${
                                isDuplicateBlocked ? "text-[#BD1E1E]" : "text-amber-900"
                              }`}
                            >
                              Performer Pass
                            </div>
                            <div className="text-[11px] text-zinc-600 truncate">
                              {booking.performanceType || "Stage Performer"}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-bold text-zinc-950">
                              {perfCount} Unit
                            </div>
                            {!isDuplicateBlocked && (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-[#FDE68A] text-amber-950 text-[10px] font-bold">
                                {perfCount} Pass
                              </span>
                            )}
                          </div>
                          {isDuplicateBlocked && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#BD1E1E] text-white text-[10px] font-bold">
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                              </svg>
                              Already Entered
                            </span>
                          )}
                        </div>
                      </div>
                    )}

                    {audCount > 0 && (
                      <div
                        className={`rounded-xl border px-4 py-3 flex items-center justify-between gap-3 ${
                          isDuplicateBlocked
                            ? "bg-[#FEF2F2] border-[#FCA5A5]"
                            : "bg-[#EFF6FF] border-[#93C5FD]"
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <svg
                            className={`w-4 h-4 mt-0.5 shrink-0 ${
                              isDuplicateBlocked ? "text-[#BD1E1E]" : "text-blue-700"
                            }`}
                            fill="none"
                            stroke="currentColor"
                            strokeWidth={2}
                            viewBox="0 0 24 24"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z" />
                          </svg>
                          <div className="min-w-0">
                            <div
                              className={`text-xs font-bold ${
                                isDuplicateBlocked ? "text-[#BD1E1E]" : "text-blue-800"
                              }`}
                            >
                              Audience Pass
                            </div>
                            <div className="text-[11px] text-zinc-600 truncate">
                              {booking.ticketType === "Performer"
                                ? booking.performanceType || "Guest Pass"
                                : "Open Seating"}
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <div className="text-right">
                            <div className="text-xs font-bold text-zinc-950">
                              {audCount} Unit
                            </div>
                            {!isDuplicateBlocked && (
                              <span className="inline-block px-2 py-0.5 rounded-md bg-[#DBEAFE] text-blue-900 text-[10px] font-bold">
                                {audCount} Pass
                              </span>
                            )}
                          </div>
                          {isDuplicateBlocked && (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#BD1E1E] text-white text-[10px] font-bold">
                              <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                              </svg>
                              Already Entered
                            </span>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Total Entry Allowed Row */}
                  <div className="pt-2 border-t border-zinc-100 flex items-center justify-between gap-2 text-xs">
                    <span className="font-extrabold uppercase tracking-wide text-zinc-950">
                      TOTAL ENTRY ALLOWED: {totalPersons} PERSON{totalPersons === 1 ? "" : "S"}
                    </span>
                    {personBreakdownLabel && (
                      <span className="text-[11px] text-zinc-500">
                        ({personBreakdownLabel})
                      </span>
                    )}
                  </div>
                </div>

                {/* Centered Divider Pill */}
                <div className="relative flex items-center justify-center py-1">
                  <div className="absolute inset-x-0 border-t border-zinc-200" />
                  <span className="relative px-3.5 py-1 rounded-full bg-zinc-100 border border-zinc-200 text-[11px] text-zinc-600">
                    Marking entry for:{" "}
                    <strong className="text-zinc-950">
                      {totalPersons} of {totalPersons} persons
                    </strong>
                  </span>
                </div>

                {/* 4. BOTTOM PRIMARY & SECONDARY ACTION BUTTONS */}
                <div className="space-y-2.5">
                  {isDuplicateBlocked ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleReset();
                        startCamera();
                      }}
                      className="w-full py-3.5 px-5 rounded-xl bg-[#18181B] hover:bg-zinc-900 border-2 border-[#BD1E1E] text-white text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
                    >
                      <span className="w-5 h-5 rounded-full border-2 border-[#EF4444] text-[#EF4444] flex items-center justify-center shrink-0">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                      </span>
                      <span>DISMISS & SCAN NEXT</span>
                    </button>
                  ) : isEntered && justMarkedNow ? (
                    <button
                      type="button"
                      onClick={() => {
                        handleReset();
                        startCamera();
                      }}
                      className="w-full py-3.5 px-5 rounded-xl bg-[#0B9E68] hover:bg-[#098A5B] text-white text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
                    >
                      <span className="w-5 h-5 rounded-full border-2 border-white flex items-center justify-center shrink-0">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.8} viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </span>
                      <span>ENTRY MARKED · SCAN NEXT TICKET</span>
                    </button>
                  ) : isPaid ? (
                    <button
                      type="button"
                      onClick={handleMarkEntered}
                      disabled={isMarkingEntry}
                      className="w-full py-3.5 px-5 rounded-xl bg-[#0B9E68] hover:bg-[#098A5B] text-white text-sm font-bold shadow-sm transition-colors disabled:opacity-60 flex items-center justify-center gap-2.5 cursor-pointer"
                    >
                      <span className="w-5 h-5 rounded-full border-2 border-white flex items-center justify-center shrink-0">
                        <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth={2.8} viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                        </svg>
                      </span>
                      <span>{isMarkingEntry ? "MARKING ENTRY..." : "CONFIRM & MARK ENTERED"}</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    onClick={() => {
                      handleReset();
                      startCamera();
                    }}
                    className="w-full py-3 px-5 rounded-xl bg-white border border-zinc-300 hover:bg-zinc-50 text-zinc-900 text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>← Cancel & Scan Another Ticket</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  );
}
