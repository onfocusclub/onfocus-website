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

          {!isLookingUp && !scanError && booking && (
            <div className="bg-white rounded-2xl border border-zinc-200 shadow-sm overflow-hidden">
              {/* TOP ENTRY STATUS BANNER */}
              {isEntered ? (
                <div
                  className={`px-6 py-5 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                    justMarkedNow
                      ? "bg-emerald-50 border-emerald-200"
                      : "bg-amber-50 border-amber-200"
                  }`}
                >
                  <div className="flex items-start gap-3.5">
                    <div
                      className={`w-11 h-11 rounded-full flex items-center justify-center shrink-0 border-2 ${
                        justMarkedNow
                          ? "bg-emerald-600 text-white border-emerald-300"
                          : "bg-amber-600 text-white border-amber-300"
                      }`}
                    >
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <div>
                      <span
                        className={`inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full mb-1 ${
                          justMarkedNow
                            ? "bg-emerald-200/70 text-emerald-900"
                            : "bg-amber-200/80 text-amber-900"
                        }`}
                      >
                        {justMarkedNow ? "Entry Confirmed Just Now" : "Duplicate Scan Alert"}
                      </span>
                      <h3 className="text-lg font-extrabold text-zinc-950 font-sans">
                        MARKED ENTERED
                      </h3>
                      <p className="text-xs text-zinc-700 mt-0.5 font-medium">
                        Entry Time:{" "}
                        <span className="font-bold text-zinc-950">
                          {formatEntryDateTime(entryTime)}
                        </span>
                      </p>
                      {enteredBy && (
                        <p className="text-[11px] text-zinc-600 mt-0.5">
                          Checked in by: <span className="font-semibold">{enteredBy}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <span className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-zinc-200 text-xs font-bold text-zinc-900 shadow-2xs">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    Entry Recorded
                  </span>
                </div>
              ) : isPaid ? (
                <div className="px-6 py-5 bg-emerald-50/70 border-b border-emerald-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-full bg-emerald-100 text-emerald-700 border-2 border-emerald-300 flex items-center justify-center shrink-0">
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                      </svg>
                    </div>
                    <div>
                      <span className="inline-block text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-200/70 text-emerald-900 mb-1">
                        Verified Pass · Not Yet Entered
                      </span>
                      <h3 className="text-lg font-extrabold text-zinc-950 font-sans">
                        Valid Ticket — Ready for Check-In
                      </h3>
                      <p className="text-xs text-zinc-600 mt-0.5">
                        Verify attendee details below and click <strong>Mark Enter</strong> to log entry time.
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={handleMarkEntered}
                    disabled={isMarkingEntry}
                    className="shrink-0 px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-md transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {isMarkingEntry ? "Marking Entry..." : "Mark Enter"}
                  </button>
                </div>
              ) : (
                <div className="px-6 py-5 bg-amber-50 border-b border-amber-200 flex items-start gap-3.5">
                  <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 border-2 border-amber-300 flex items-center justify-center shrink-0">
                    <span className="font-bold text-base">!</span>
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-zinc-950 font-sans">
                      Payment Not Completed (Status: {booking.status})
                    </h3>
                    <p className="text-xs text-amber-800 mt-0.5">
                      This registration has not completed payment. Entry cannot be marked until payment is verified.
                    </p>
                  </div>
                </div>
              )}

              {/* TICKET & ATTENDEE FULL DETAILS */}
              <div className="p-6 space-y-5 text-xs">
                {/* Summary Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                      Ticket ID
                    </span>
                    <span className="font-mono text-sm font-extrabold text-zinc-950 mt-0.5 block">
                      {booking.ticketCode}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                      Pass Type
                    </span>
                    <span className="text-sm font-bold text-zinc-950 mt-0.5 block">
                      {booking.ticketType}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                      Total Entry Slots
                    </span>
                    <span className="text-sm font-extrabold text-zinc-950 mt-0.5 block">
                      {(booking.performerCount || 0) + (booking.audienceCount || 0)} Pass
                      {(booking.performerCount || 0) + (booking.audienceCount || 0) === 1 ? "" : "es"}
                    </span>
                  </div>

                  <div className="p-3 rounded-xl bg-zinc-50 border border-zinc-200/80">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                      Amount Paid
                    </span>
                    <span className="text-sm font-extrabold text-zinc-950 mt-0.5 block">
                      {booking.amount === 0 ? "Free" : `₹${booking.amount}`}
                    </span>
                  </div>
                </div>

                {/* Event Info */}
                <div className="p-4 rounded-xl bg-zinc-50/70 border border-zinc-200/80 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                      Event Name
                    </span>
                    <span className="text-sm font-bold text-zinc-950">{booking.eventTitle}</span>
                  </div>
                  <div className="text-right">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-400 block">
                      Booked On
                    </span>
                    <span className="text-xs font-medium text-zinc-700">
                      {formatEntryDateTime(booking.createdAt)}
                    </span>
                  </div>
                </div>

                {/* Registrant Contact Details */}
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2">
                    Attendee / Registrant Details
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl border border-zinc-200/80 bg-white">
                    <div>
                      <span className="text-[11px] text-zinc-400 block">Full Name</span>
                      <span className="text-sm font-bold text-zinc-950">{booking.customerName}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-400 block">Mobile / WhatsApp</span>
                      <span className="text-sm font-bold text-zinc-950">{booking.customerPhone}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-400 block">Email Address</span>
                      <span className="font-medium text-zinc-800 break-all">
                        {booking.customerEmail || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-400 block">City</span>
                      <span className="font-medium text-zinc-800">{booking.city || "—"}</span>
                    </div>
                  </div>
                </div>

                {/* Pass Breakdown & Questionnaire Data */}
                <div>
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 mb-2">
                    Pass Breakdown & Form Responses
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl border border-zinc-200/80 bg-white">
                    <div>
                      <span className="text-[11px] text-zinc-400 block">Performer Slots</span>
                      <span className="font-bold text-zinc-950">{booking.performerCount || 0}</span>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-400 block">Audience Passes</span>
                      <span className="font-bold text-zinc-950">{booking.audienceCount || 0}</span>
                    </div>
                    {booking.performanceType && (
                      <div className="sm:col-span-2">
                        <span className="text-[11px] text-zinc-400 block">Performance Act / Category</span>
                        <span className="font-bold text-zinc-950">{booking.performanceType}</span>
                      </div>
                    )}
                    <div>
                      <span className="text-[11px] text-zinc-400 block">Companions</span>
                      <span className="font-medium text-zinc-800">
                        {booking.companionOption || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[11px] text-zinc-400 block">Attended OnFocus Before</span>
                      <span className="font-medium text-zinc-800">
                        {booking.attendedBefore || "—"}
                      </span>
                    </div>
                    {(booking.discountAmount > 0 || booking.couponCode) && (
                      <div className="sm:col-span-2 pt-2 border-t border-zinc-100 flex items-center justify-between">
                        <span className="text-zinc-500">Coupon Applied:</span>
                        <span className="font-semibold text-emerald-700">
                          {booking.couponCode || "Promo"} (-₹{booking.discountAmount || 0})
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Bottom Action Strip for fast mobile thumb reach */}
                {!isEntered && isPaid && (
                  <button
                    type="button"
                    onClick={handleMarkEntered}
                    disabled={isMarkingEntry}
                    className="w-full py-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold shadow-md transition-colors disabled:opacity-60 cursor-pointer"
                  >
                    {isMarkingEntry ? "Marking Entry..." : "Confirm & Mark Enter"}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
