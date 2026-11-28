import { useEffect, useState } from "react";
import {
  AlertCircle,
  Check,
  Copy,
  KeyRound,
  Loader2,
  Lock,
  Power,
  ShieldCheck,
  UserPlus,
  X,
} from "lucide-react";

import AdminLayout from "../../components/AdminLayout.jsx";
import { adminRequest } from "../../lib/api.js";

const ROLE_LABELS = { super_admin: "Super Admin", placement_officer: "Placement Officer" };
const fmt = (v) =>
  v ? new Date(String(v).replace(" ", "T")).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "Never";

// Shown once after creating an account or resetting a password.
function TempPasswordDialog({ info, onClose }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(info.password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Temporary password">
      <div className="absolute inset-0 bg-slate-900/50" />
      <div className="relative bg-white rounded-3xl shadow-2xl max-w-md w-full p-6">
        <div className="flex items-center gap-2">
          <KeyRound size={20} className="text-violet-600" />
          <h2 className="text-lg font-bold text-slate-900">{info.title}</h2>
        </div>
        <p className="text-sm text-slate-600 mt-3">
          Give this <b>temporary password</b> to <b>{info.name}</b> ({info.email}). They will be asked to choose their
          own password the first time they log in.
        </p>
        <div className="mt-4 flex items-center gap-2 rounded-xl bg-slate-900 text-white px-4 py-3">
          <code className="flex-1 text-lg tracking-wider font-mono">{info.password}</code>
          <button type="button" onClick={copy} className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20">
            {copied ? <Check size={13} /> : <Copy size={13} />} {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="text-[11px] text-amber-700 mt-3 flex items-start gap-1.5">
          <AlertCircle size={13} className="shrink-0 mt-0.5" /> This password will not be shown again. Share it privately (not in a group chat).
        </p>
        <button type="button" onClick={onClose} className="mt-5 w-full py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold">
          I've saved it
        </button>
      </div>
    </div>
  );
}

function AdminUsers() {
  const [admins, setAdmins] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busyId, setBusyId] = useState(null);
  const [form, setForm] = useState({ full_name: "", email: "", role: "placement_officer" });
  const [creating, setCreating] = useState(false);
  const [tempInfo, setTempInfo] = useState(null);
  const [confirmReset, setConfirmReset] = useState(null);

  useEffect(() => {
    let cancelled = false;
    adminRequest("GET", "/api/admin/admins")
      .then((d) => !cancelled && setAdmins(d.admins))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, []);

  const reload = async () => setAdmins((await adminRequest("GET", "/api/admin/admins")).admins);

  const create = async (e) => {
    e.preventDefault();
    setError("");
    setNotice("");
    setCreating(true);
    try {
      const res = await adminRequest("POST", "/api/admin/admins", {
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        role: form.role,
      });
      setTempInfo({ title: "Account created", name: res.admin.full_name, email: res.admin.email, password: res.temporary_password });
      setForm({ full_name: "", email: "", role: "placement_officer" });
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setCreating(false);
    }
  };

  const update = async (a, body, label) => {
    setBusyId(a.admin_id);
    setError("");
    setNotice("");
    try {
      await adminRequest("PATCH", `/api/admin/admins/${a.admin_id}`, body);
      setNotice(label);
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const resetPassword = async (a) => {
    setConfirmReset(null);
    setBusyId(a.admin_id);
    setError("");
    try {
      const res = await adminRequest("POST", `/api/admin/admins/${a.admin_id}/reset-password`);
      setTempInfo({ title: "Password reset", name: a.full_name, email: a.email, password: res.temporary_password });
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  };

  const input = "w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-4 focus:ring-violet-100 focus:border-violet-500 text-sm";

  return (
    <AdminLayout title="Manage Admins" breadcrumb="Admin Portal / Admin accounts">
      <div className="space-y-6">
        {error && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 flex justify-between gap-3">
            <span>{error}</span><button onClick={() => setError("")} aria-label="Dismiss"><X size={15} /></button>
          </div>
        )}
        {notice && (
          <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700 flex justify-between gap-3">
            <span>{notice}</span><button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button>
          </div>
        )}

        {/* Create account */}
        <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6">
          <div className="flex items-center gap-2 mb-1">
            <UserPlus size={18} className="text-violet-600" />
            <h2 className="text-sm font-bold text-slate-800">Add an admin account</h2>
          </div>
          <p className="text-xs text-slate-500 mb-4">
            A temporary password is generated for the new person. They must set their own password at first login.
          </p>
          <form onSubmit={create} className="grid grid-cols-1 md:grid-cols-4 gap-3 items-end">
            <div>
              <label htmlFor="new-name" className="block text-xs font-semibold text-slate-600 mb-1.5">Full name</label>
              <input id="new-name" required minLength={2} value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={input} />
            </div>
            <div>
              <label htmlFor="new-email" className="block text-xs font-semibold text-slate-600 mb-1.5">Email</label>
              <input id="new-email" type="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} />
            </div>
            <div>
              <label htmlFor="new-role" className="block text-xs font-semibold text-slate-600 mb-1.5">Role</label>
              <select id="new-role" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className={input}>
                <option value="placement_officer">Placement Officer</option>
                <option value="super_admin">Super Admin</option>
              </select>
            </div>
            <button type="submit" disabled={creating} className="h-[42px] rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-2">
              {creating ? <Loader2 size={15} className="animate-spin" /> : <UserPlus size={15} />} Create account
            </button>
          </form>
          <p className="text-[11px] text-slate-400 mt-3">
            <b>Placement Officer:</b> dashboard, jobs, applications and students. <b>Super Admin:</b> everything, plus managing admin accounts.
          </p>
        </section>

        {/* Accounts list */}
        <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6">
          <div className="flex items-center gap-2 mb-4">
            <ShieldCheck size={18} className="text-violet-600" />
            <h2 className="text-sm font-bold text-slate-800">Admin accounts {admins && `(${admins.length})`}</h2>
          </div>
          {!admins ? (
            <Loader2 className="animate-spin text-violet-600" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="text-[11px] uppercase tracking-wide text-slate-400">
                    <th className="pb-2 font-semibold">Name</th>
                    <th className="pb-2 font-semibold">Role</th>
                    <th className="pb-2 font-semibold">Status</th>
                    <th className="pb-2 font-semibold">Last login</th>
                    <th className="pb-2 font-semibold">Added by</th>
                    <th className="pb-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {admins.map((a) => (
                    <tr key={a.admin_id} className="border-t border-slate-100 align-top">
                      <td className="py-3">
                        <p className="font-semibold text-slate-800">{a.full_name}{a.is_me && <span className="ml-1.5 text-[10px] font-bold text-violet-600">(you)</span>}</p>
                        <p className="text-[11px] text-slate-500">{a.email}</p>
                      </td>
                      <td className="py-3">
                        <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${a.role === "super_admin" ? "bg-violet-50 text-violet-700" : "bg-slate-100 text-slate-600"}`}>
                          {ROLE_LABELS[a.role]}
                        </span>
                      </td>
                      <td className="py-3 text-xs">
                        {!a.is_active ? (
                          <span className="font-semibold text-red-600">Deactivated</span>
                        ) : a.locked ? (
                          <span className="font-semibold text-amber-600 inline-flex items-center gap-1"><Lock size={12} /> Locked</span>
                        ) : a.must_change_password ? (
                          <span className="text-amber-700">Must set password</span>
                        ) : (
                          <span className="font-semibold text-emerald-600">Active</span>
                        )}
                      </td>
                      <td className="py-3 text-xs text-slate-500">{fmt(a.last_login_at)}</td>
                      <td className="py-3 text-xs text-slate-500">{a.created_by || "Setup"}</td>
                      <td className="py-3">
                        {a.is_me ? (
                          <p className="text-right text-[11px] text-slate-400">Use Account Settings</p>
                        ) : (
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button type="button" disabled={busyId === a.admin_id}
                              onClick={() => update(a, { role: a.role === "super_admin" ? "placement_officer" : "super_admin" }, `${a.full_name} is now a ${a.role === "super_admin" ? "Placement Officer" : "Super Admin"}.`)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-600 disabled:opacity-50">
                              {a.role === "super_admin" ? "Make Officer" : "Make Super Admin"}
                            </button>
                            {confirmReset === a.admin_id ? (
                              <>
                                <button type="button" onClick={() => resetPassword(a)} className="px-2.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-semibold">Confirm reset</button>
                                <button type="button" onClick={() => setConfirmReset(null)} className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-[11px] font-semibold text-slate-600">Cancel</button>
                              </>
                            ) : (
                              <button type="button" disabled={busyId === a.admin_id} onClick={() => setConfirmReset(a.admin_id)}
                                className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-600 inline-flex items-center gap-1 disabled:opacity-50">
                                <KeyRound size={12} /> Reset password
                              </button>
                            )}
                            <button type="button" disabled={busyId === a.admin_id}
                              onClick={() => update(a, { is_active: !a.is_active }, `${a.full_name} has been ${a.is_active ? "deactivated" : "reactivated"}.`)}
                              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50 ${a.is_active ? "border border-red-200 text-red-600 hover:bg-red-50" : "bg-emerald-600 hover:bg-emerald-700 text-white"}`}>
                              <Power size={12} /> {a.is_active ? "Deactivate" : "Reactivate"}
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
      {tempInfo && <TempPasswordDialog info={tempInfo} onClose={() => setTempInfo(null)} />}
    </AdminLayout>
  );
}

export default AdminUsers;
