import { useEffect, useState } from "react";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, UserCircle } from "lucide-react";

import AdminLayout from "../../components/AdminLayout.jsx";
import PlacementDefaultsCard from "../../components/admin/PlacementDefaultsCard.jsx";
import AdminProfileForm from "../../components/admin/AdminProfileForm.jsx";
import { adminRequest, getAdminSession, saveAdminSession } from "../../lib/api.js";

const ROLE_LABELS = { super_admin: "Super Admin", placement_officer: "Placement Officer" };
const fmt = (v) => (v ? new Date(String(v).replace(" ", "T")).toLocaleString() : "—");

function AdminSettings() {
  const [me, setMe] = useState(null);
  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");
  const [mustChange, setMustChange] = useState(() => Boolean(getAdminSession()?.must_change_password));

  useEffect(() => {
    let cancelled = false;
    adminRequest("GET", "/api/admin/me")
      .then((d) => !cancelled && setMe(d))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, []);

  const strongEnough = form.next.length >= 8 && /\d/.test(form.next) && /[a-z]/i.test(form.next);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    setDone("");
    if (!strongEnough) return setError("New password must be at least 8 characters with letters and a number.");
    if (form.next !== form.confirm) return setError("The new passwords do not match.");
    setSaving(true);
    try {
      const res = await adminRequest("POST", "/api/admin/change-password", {
        current_password: form.current,
        new_password: form.next,
      });
      setDone(res.message);
      setForm({ current: "", next: "", confirm: "" });
      // Clear the "must change password" flag in the saved session (token stays the same).
      saveAdminSession({ ...getAdminSession(), ...res });
      setMustChange(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full px-4 py-3 rounded-xl border border-slate-200 outline-none focus:ring-4 focus:ring-violet-100 focus:border-violet-500 transition text-sm";

  return (
    <AdminLayout title="Account Settings" breadcrumb="Admin Portal / Account">
      {mustChange && (
        <div role="alert" className="mb-6 max-w-5xl rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <b>Welcome!</b> You logged in with a temporary password. Please choose your own password below to
          continue using the admin portal.
        </div>
      )}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 max-w-5xl">
        <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6">
          <div className="flex items-center gap-2 mb-4">
            <UserCircle size={18} className="text-violet-600" />
            <h2 className="text-sm font-bold text-slate-800">Your account</h2>
          </div>
          {!me ? (
            <Loader2 className="animate-spin text-violet-600" />
          ) : (
            <dl className="space-y-3 text-sm">
              {[
                ["Name", me.full_name],
                ["Email", me.email],
                ["Role", ROLE_LABELS[me.role] || me.role],
                ["Last login", fmt(me.last_login_at)],
                ["Account created", fmt(me.created_at)],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 border-b border-slate-50 pb-2">
                  <dt className="text-slate-500">{k}</dt>
                  <dd className="font-medium text-slate-800 text-right">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {/* Edit your own name / email */}
          {me && <AdminProfileForm key={me.email} me={me} onSaved={setMe} />}
        </section>

        <section className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6">
          <div className="flex items-center gap-2 mb-4">
            <KeyRound size={18} className="text-violet-600" />
            <h2 className="text-sm font-bold text-slate-800">Change password</h2>
          </div>
          {done && (
            <p role="status" className="mb-4 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2">
              <CheckCircle2 size={16} /> {done}
            </p>
          )}
          {error && <p role="alert" className="mb-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{error}</p>}
          <form onSubmit={submit} className="space-y-4">
            {[
              ["current", "Current password", "current-password"],
              ["next", "New password", "new-password"],
              ["confirm", "Confirm new password", "new-password"],
            ].map(([key, label, ac]) => (
              <div key={key}>
                <label htmlFor={`pw-${key}`} className="block text-xs font-semibold text-slate-600 mb-1.5">{label}</label>
                <input
                  id={`pw-${key}`}
                  type={show ? "text" : "password"}
                  autoComplete={ac}
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  required
                  className={input}
                />
              </div>
            ))}
            <p className={`text-[11px] ${form.next && !strongEnough ? "text-amber-700" : "text-slate-400"}`}>
              At least 8 characters, with letters and at least one number.
            </p>
            <div className="flex items-center justify-between">
              <button type="button" onClick={() => setShow(!show)} className="text-xs text-slate-500 inline-flex items-center gap-1">
                {show ? <EyeOff size={14} /> : <Eye size={14} />} {show ? "Hide" : "Show"} passwords
              </button>
              <button type="submit" disabled={saving} className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center gap-2">
                {saving && <Loader2 size={15} className="animate-spin" />} Update password
              </button>
            </div>
          </form>
        </section>
      </div>
      {/* College-wide CGPA + batch rules used when importing jobs from the AI Job Assistant */}
      {!mustChange && <PlacementDefaultsCard />}
    </AdminLayout>
  );
}

export default AdminSettings;
