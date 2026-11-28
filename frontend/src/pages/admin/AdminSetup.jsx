import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CheckCircle2, Eye, EyeOff, Loader2, ShieldCheck } from "lucide-react";

import { apiRequest, saveAdminSession } from "../../lib/api.js";
import { PROJECT_TITLE, usePageTitle } from "../../lib/brand.js";

/**
 * First-time setup: create the very first (Super) Admin from the website.
 * The backend only allows this while no admin exists, and only on the server computer.
 */
function AdminSetup() {
  const navigate = useNavigate();
  usePageTitle("Admin Setup");
  const [needsSetup, setNeedsSetup] = useState(null);
  const [form, setForm] = useState({ full_name: "", email: "", password: "", confirm: "" });
  const [show, setShow] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    apiRequest("GET", "/api/admin/setup-status")
      .then((d) => !cancelled && setNeedsSetup(d.needs_setup))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, []);

  const strong = form.password.length >= 8 && /\d/.test(form.password) && /[a-z]/i.test(form.password);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!strong) return setError("Password must be at least 8 characters with letters and a number.");
    if (form.password !== form.confirm) return setError("Passwords do not match.");
    setSaving(true);
    try {
      const data = await apiRequest("POST", "/api/admin/setup", {
        full_name: form.full_name.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      saveAdminSession(data);
      navigate("/admin", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full px-4 py-3 rounded-xl border border-slate-200 outline-none focus:ring-4 focus:ring-violet-100 focus:border-violet-500 transition text-sm";

  return (
    <div className="min-h-screen bg-gradient-to-br from-violet-50 via-white to-fuchsia-50 px-4 py-10">
      <div className="max-w-lg mx-auto">
        <Link to="/admin-login" className="inline-flex items-center gap-2 text-slate-600 hover:text-violet-600 mb-8">
          <ArrowLeft size={18} /> Back to Admin Login
        </Link>

        <div className="bg-white rounded-3xl shadow-2xl shadow-violet-100/70 border border-slate-100 p-8 sm:p-10">
          <div className="w-16 h-16 mx-auto rounded-2xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white flex items-center justify-center shadow-xl shadow-violet-200">
            <ShieldCheck size={32} />
          </div>
          <h1 className="text-2xl font-bold text-slate-900 text-center mt-5">Set up the Admin Portal</h1>
          <p className="text-xs text-violet-600 font-semibold text-center mt-1">{PROJECT_TITLE}</p>

          {needsSetup === null && !error && (
            <div className="flex justify-center mt-6"><Loader2 className="animate-spin text-violet-600" /></div>
          )}

          {needsSetup === false && (
            <div className="mt-5 text-center">
              <p className="text-sm text-slate-600 flex items-center justify-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600" /> Setup is already complete.
              </p>
              <p className="text-sm text-slate-500 mt-2">
                Ask your Super Admin to create an account for you, then log in with the temporary password they give you.
              </p>
              <Link to="/admin-login" className="inline-block mt-5 px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold">
                Go to Admin Login
              </Link>
            </div>
          )}

          {needsSetup && (
            <>
              <p className="text-sm text-slate-500 text-center mt-2">
                No admin account exists yet. Create the first one — it becomes the <b>Super Admin</b>, who can
                add placement officers later. This page closes after it is used.
              </p>
              {error && <p role="alert" className="mt-5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{error}</p>}
              <form onSubmit={submit} className="space-y-4 mt-6">
                <div>
                  <label htmlFor="setup-name" className="block text-xs font-semibold text-slate-600 mb-1.5">Full name</label>
                  <input id="setup-name" required value={form.full_name} onChange={(e) => setForm({ ...form, full_name: e.target.value })} className={input} />
                </div>
                <div>
                  <label htmlFor="setup-email" className="block text-xs font-semibold text-slate-600 mb-1.5">Work email</label>
                  <input id="setup-email" type="email" autoComplete="email" required value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={input} />
                </div>
                <div>
                  <label htmlFor="setup-pw" className="block text-xs font-semibold text-slate-600 mb-1.5">Password</label>
                  <input id="setup-pw" type={show ? "text" : "password"} autoComplete="new-password" required value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={input} />
                </div>
                <div>
                  <label htmlFor="setup-pw2" className="block text-xs font-semibold text-slate-600 mb-1.5">Confirm password</label>
                  <input id="setup-pw2" type={show ? "text" : "password"} autoComplete="new-password" required value={form.confirm} onChange={(e) => setForm({ ...form, confirm: e.target.value })} className={input} />
                </div>
                <div className="flex items-center justify-between text-[11px]">
                  <span className={form.password && !strong ? "text-amber-700" : "text-slate-400"}>8+ characters, letters and a number</span>
                  <button type="button" onClick={() => setShow(!show)} className="text-slate-500 inline-flex items-center gap-1">
                    {show ? <EyeOff size={13} /> : <Eye size={13} />} {show ? "Hide" : "Show"}
                  </button>
                </div>
                <button type="submit" disabled={saving} className="w-full py-3.5 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white font-semibold shadow-lg shadow-violet-200 disabled:opacity-60 inline-flex items-center justify-center gap-2">
                  {saving && <Loader2 size={16} className="animate-spin" />} Create Super Admin account
                </button>
              </form>
            </>
          )}

          {error && needsSetup === null && (
            <p role="alert" className="mt-5 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{error}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export default AdminSetup;
