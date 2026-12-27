"use client";

import { LogOutIcon } from "./Icons";

export default function AdminHeader({ adminUser, serverOnline, onLogout }) {
  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-zinc-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Left: Brand */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex items-center gap-2">
              <img
                src="/logo.png"
                alt="OnFocus"
                className="h-9 w-9 object-contain rounded-full"
              />
              <span className="text-2xl font-bold tracking-tight text-zinc-950">OnFocus</span>
            </div>
            {adminUser?.role === "scanner" ? (
              <span className="px-2.5 py-0.5 rounded-full bg-sky-50 border border-sky-200 text-sky-700 text-[11px] font-bold uppercase tracking-wider">
                QR Scanner
              </span>
            ) : (
              <span className="px-2.5 py-0.5 rounded-full bg-zinc-900 text-white text-[11px] font-bold uppercase tracking-wider">
                Superadmin
              </span>
            )}
          </div>
        </div>

        {/* Right: Server Status & Admin Profile & Logout */}
        <div className="flex items-center gap-4">
          {/* Admin User */}
          <div className="flex items-center gap-3 pl-2 sm:border-l sm:border-zinc-200">
            <div className="hidden md:flex flex-col text-right">
              <span className="text-xs font-semibold text-zinc-900 leading-tight">
                {adminUser?.name || "Administrator"}
              </span>
              <span className="text-[11px] text-zinc-500 leading-tight">
                {adminUser?.email || "onfocusclub@gmail.com"}
              </span>
            </div>

            <button
              onClick={onLogout}
              title="Sign Out"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-200 text-xs font-medium text-zinc-700 hover:bg-zinc-50 hover:text-zinc-950 transition-colors"
            >
              <LogOutIcon className="w-3.5 h-3.5 text-zinc-500" />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
