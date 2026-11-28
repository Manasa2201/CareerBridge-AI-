import { useState } from "react";
import { CheckCircle2, Eye, EyeOff, Loader2, Pencil } from "lucide-react";

import { adminRequest, getAdminSession, saveAdminSession } from "../../lib/api.js";

/**
 * "Edit profile" for the logged-in admin: change your name and email.
 * The email is your login ID, so changing it needs your current password.
 */
function AdminProfileForm({ me, onSaved }) {
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ full_name: me.full_name, email: me.email, current_password: "" });
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const emailChanged = form.email.trim().toLowerCase() !== (me.email || "").toLowerCase();

  const open = () => {
    setForm({ full_name: me.full_name, email: me.email, current_password: "" });
    setError("");
    setMessage("");
    setEditing(true);
  };

  const save = async (e) => {
    e.preventDefault();
    setError("");
    if (form.full_name.trim().length < 2) return setError("Please enter your full name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) return setError("Please enter a valid email address.");
    if (emailChanged && !form.current_password) return setError("Enter your current password to change your email.");
    setSaving(true);
    try {
      const res = await adminRequest("PATCH", "/api/admin/me", {
        full_name: form.full_name.trim(),
        email: form.email.trim().toLowerCase(),
        current_password: form.current_password || null,
      });
      // Keep the saved login in step, so the sidebar shows the new name/email straight away.
      saveAdminSession({ ...getAdminSession(), full_name: res.full_name, email: res.email });
      onSaved(res);
      setMessage(res.message);
      setEditing(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full px-4 py-3 rounded-xl border border-slate-200 outline-none focus:ring-4 focus:ring-violet-100 focus:border-violet-500 transition text-sm";

  if (!editing) {
    return (
      <div className="mt-4">
        {message && (
          <p role="status" className="mb-3 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2">
            <CheckCircle2 size={16} /> {message}
          </p>
        )}
        <button type="button" onClick={open}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-violet-200 text-violet-700 text-sm font-semibold hover:bg-violet-50">
          <Pencil size={14} /> Edit name or email
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={save} noValidate className="mt-4 space-y-4 rounded-2xl border border-violet-100 bg-violet-50/40 p-4">
      {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{error}</p>}
      <div>
        <label htmlFor="ap-name" className="block text-xs font-semibold text-slate-600 mb-1.5">Full name</label>
        <input id="ap-name" autoComplete="name" value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={input} />
      </div>
      <div>
        <label htmlFor="ap-email" className="block text-xs font-semibold text-slate-600 mb-1.5">Email (your login ID)</label>
        <input id="ap-email" type="email" autoComplete="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} />
      </div>
      {/* Only asked when the email changes - it protects your login */}
      {emailChanged && (
        <div>
          <label htmlFor="ap-pw" className="block text-xs font-semibold text-slate-600 mb-1.5">Current password (to confirm the new email)</label>
          <div className="relative">
            <input id="ap-pw" type={show ? "text" : "password"} autoComplete="current-password" value={form.current_password}
              onChange={(e) => setForm({ ...form, current_password: e.target.value })} className={`${input} pr-12`} />
            <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"}
              className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500">
              {show ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">After saving, log in with the new email.</p>
        </div>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={() => setEditing(false)} className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-white">Cancel</button>
        <button type="submit" disabled={saving}
          className="px-5 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center gap-2">
          {saving && <Loader2 size={15} className="animate-spin" />} Save changes
        </button>
      </div>
    </form>
  );
}

export default AdminProfileForm;
