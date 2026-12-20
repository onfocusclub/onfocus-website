"use client";

import { useState } from "react";
import { PlusIcon, PencilIcon, TrashIcon, RefreshIcon, XIcon } from "./Icons";

function StaffFormModal({ isOpen, staffMember, onClose, onSave, isSaving }) {
  const isEditing = Boolean(staffMember?.id);
  const [name, setName] = useState(staffMember?.name || "");
  const [email, setEmail] = useState(staffMember?.email || "");
  const [username, setUsername] = useState(staffMember?.username || "");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(staffMember?.role || "scanner");
  const [isActive, setIsActive] = useState(
    staffMember?.isActive !== undefined ? Boolean(staffMember.isActive) : true
  );
  const [error, setError] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    if (!name.trim() || !email.trim()) {
      setError("Name and email address are required.");
      return;
    }
    if (!isEditing && password.trim().length < 6) {
      setError("Password must be at least 6 characters long.");
      return;
    }
    if (isEditing && password.trim() && password.trim().length < 6) {
      setError("New password must be at least 6 characters long.");
      return;
    }

    const payload = {
      name: name.trim(),
      email: email.trim().toLowerCase(),
      username: username.trim().toLowerCase() || null,
      role,
      isActive,
    };
    if (password.trim()) {
      payload.password = password.trim();
    }

    try {
      await onSave(payload, staffMember?.id);
    } catch (err) {
      setError(err?.message || "Failed to save QR admin account.");
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl border border-zinc-200">
        <div className="px-6 py-4 border-b border-zinc-200 flex items-center justify-between bg-zinc-50/50">
          <div>
            <h2 className="text-base font-bold text-zinc-950 font-sans">
              {isEditing ? "Edit QR Admin Account" : "Create QR Scanner Admin"}
            </h2>
            <p className="text-xs text-zinc-500 mt-0.5">
              {isEditing
                ? "Update account status, role, or reset password."
                : "Grant a team member access to scan passes & mark event entry."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-700 hover:bg-zinc-100 transition-colors cursor-pointer"
          >
            <XIcon className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-xs">
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 font-medium">
              {error}
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
              Full Name *
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Rohan Sharma (Gate 1)"
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 focus:border-zinc-900"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
                Login Email *
              </label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="gate1@onfocus.club"
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 focus:border-zinc-900"
                required
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
                Username (Optional)
              </label>
              <input
                type="text"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="gate1scanner"
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 focus:border-zinc-900"
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
              {isEditing ? "Reset Password (Leave blank to keep current)" : "Login Password *"}
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={isEditing ? "••••••••" : "Minimum 6 characters"}
              className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 focus:border-zinc-900"
              required={!isEditing}
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold uppercase tracking-wider text-zinc-500 mb-1.5">
                Access Role
              </label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-white text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-900/15 focus:border-zinc-900"
              >
                <option value="scanner">QR Scanner Admin</option>
                <option value="superadmin">Superadmin</option>
              </select>
            </div>

            <div className="flex flex-col justify-end pb-1">
              <label className="inline-flex items-center gap-2.5 cursor-pointer select-none px-3 py-2 rounded-xl border border-zinc-200 bg-zinc-50">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 accent-zinc-900 rounded"
                />
                <span className="font-semibold text-zinc-800">Account Active</span>
              </label>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-end gap-2 border-t border-zinc-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-zinc-200 text-zinc-700 font-semibold hover:bg-zinc-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="px-5 py-2 rounded-xl bg-zinc-900 text-white font-semibold hover:bg-zinc-800 disabled:opacity-60 cursor-pointer"
            >
              {isSaving ? "Saving..." : isEditing ? "Save Changes" : "Create QR Admin"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function StaffManagementSection({
  staff = [],
  isLoading = false,
  onRefresh,
  onCreateStaff,
  onUpdateStaff,
  onToggleActive,
  onDeleteStaff,
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editingMember, setEditingMember] = useState(null);
  const [deletingMember, setDeletingMember] = useState(null);
  const [isSaving, setIsSaving] = useState(false);

  const activeCount = staff.filter((s) => s.isActive).length;
  const scannerCount = staff.filter((s) => s.role === "scanner").length;

  const formatDate = (val) => {
    if (!val) return "Never logged in";
    try {
      return new Date(val).toLocaleString("en-IN", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return String(val);
    }
  };

  const handleSaveModal = async (payload, existingId) => {
    setIsSaving(true);
    try {
      if (existingId) {
        await onUpdateStaff(existingId, payload);
      } else {
        await onCreateStaff(payload);
      }
      setModalOpen(false);
      setEditingMember(null);
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deletingMember) return;
    setIsSaving(true);
    try {
      await onDeleteStaff(deletingMember.id);
      setDeletingMember(null);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-950 font-sans">
            QR Scanner Admins
          </h1>
          <p className="text-sm text-zinc-500 mt-1">
            Create login credentials for your entry-gate team so they can scan ticket QR codes and mark attendees entered.
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onRefresh}
            disabled={isLoading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-white text-zinc-700 text-xs font-semibold hover:bg-zinc-50 transition-colors cursor-pointer"
          >
            <RefreshIcon className={`w-3.5 h-3.5 ${isLoading ? "animate-spin" : ""}`} />
            <span>Refresh</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingMember(null);
              setModalOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors shadow-xs cursor-pointer"
          >
            <PlusIcon className="w-4 h-4" />
            <span>Create QR Admin</span>
          </button>
        </div>
      </div>

      {/* Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-2xs">
          <div className="text-xs font-medium text-zinc-500">Total Managed Admins</div>
          <div className="text-2xl font-extrabold text-zinc-950 mt-1">{staff.length}</div>
        </div>
        <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-2xs">
          <div className="text-xs font-medium text-zinc-500">QR Scanner Accounts</div>
          <div className="text-2xl font-extrabold text-zinc-950 mt-1">{scannerCount}</div>
        </div>
        <div className="bg-white rounded-2xl border border-zinc-200 p-4 shadow-2xs">
          <div className="text-xs font-medium text-zinc-500">Active Logins Enabled</div>
          <div className="text-2xl font-extrabold text-emerald-700 mt-1">{activeCount}</div>
        </div>
      </div>

      {/* Staff Table */}
      <div className="bg-white rounded-2xl border border-zinc-200 shadow-xs overflow-hidden">
        {isLoading && staff.length === 0 ? (
          <div className="p-12 text-center">
            <div className="w-6 h-6 border-2 border-zinc-900 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-zinc-500">Loading QR admin team...</p>
          </div>
        ) : staff.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <h3 className="text-base font-bold text-zinc-950 font-sans">
              No QR Scanner Admins Created Yet
            </h3>
            <p className="text-xs text-zinc-500 max-w-md mx-auto">
              Create an account for your gate check-in staff. When they log in at this admin portal, they will open straight into the QR Ticket Scanner.
            </p>
            <button
              type="button"
              onClick={() => {
                setEditingMember(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-zinc-900 text-white text-xs font-semibold hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <PlusIcon className="w-4 h-4" />
              <span>Create First QR Admin</span>
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-zinc-200 bg-zinc-50/70 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
                  <th className="py-3.5 px-4">Staff Name</th>
                  <th className="py-3.5 px-4">Login Credentials</th>
                  <th className="py-3.5 px-4">Role</th>
                  <th className="py-3.5 px-4">Status</th>
                  <th className="py-3.5 px-4">Last Login</th>
                  <th className="py-3.5 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-zinc-100">
                {staff.map((member) => (
                  <tr key={member.id} className="hover:bg-zinc-50/70 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-bold text-zinc-950 text-sm">{member.name}</div>
                      <div className="text-[11px] text-zinc-400 mt-0.5">
                        Added by {member.createdBy || "Superadmin"}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-zinc-800">{member.email}</div>
                      {member.username && (
                        <div className="text-[11px] font-mono text-zinc-500 mt-0.5">
                          @{member.username}
                        </div>
                      )}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                          member.role === "superadmin"
                            ? "bg-zinc-900 text-white"
                            : "bg-sky-50 text-sky-700 border border-sky-200"
                        }`}
                      >
                        {member.role === "superadmin" ? "Superadmin" : "QR Scanner Admin"}
                      </span>
                    </td>
                    <td className="py-3.5 px-4">
                      <button
                        type="button"
                        onClick={() => onToggleActive(member)}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors cursor-pointer ${
                          member.isActive
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                            : "bg-zinc-100 text-zinc-600 border-zinc-200 hover:bg-zinc-200"
                        }`}
                      >
                        <span
                          className={`w-1.5 h-1.5 rounded-full ${
                            member.isActive ? "bg-emerald-500" : "bg-zinc-400"
                          }`}
                        />
                        {member.isActive ? "Active" : "Paused"}
                      </button>
                    </td>
                    <td className="py-3.5 px-4 text-zinc-500">
                      {formatDate(member.lastLoginAt)}
                    </td>
                    <td className="py-3.5 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMember(member);
                            setModalOpen(true);
                          }}
                          title="Edit or Reset Password"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 transition-colors cursor-pointer"
                        >
                          <PencilIcon className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeletingMember(member)}
                          title="Remove Admin"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                        >
                          <TrashIcon className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      {modalOpen && (
        <StaffFormModal
          key={editingMember?.id || "new"}
          isOpen={modalOpen}
          staffMember={editingMember}
          onClose={() => {
            setModalOpen(false);
            setEditingMember(null);
          }}
          onSave={handleSaveModal}
          isSaving={isSaving}
        />
      )}

      {/* Delete Confirmation Modal */}
      {deletingMember && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-2xl border border-zinc-200 space-y-4">
            <h3 className="text-base font-bold text-zinc-950 font-sans">
              Delete QR Admin Account?
            </h3>
            <p className="text-xs text-zinc-600">
              Remove <strong>{deletingMember.name}</strong> ({deletingMember.email})? They will immediately lose access to the QR ticket scanner.
            </p>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletingMember(null)}
                className="px-4 py-2 rounded-xl border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                disabled={isSaving}
                className="px-4 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold hover:bg-red-700 disabled:opacity-60 cursor-pointer"
              >
                {isSaving ? "Removing..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
