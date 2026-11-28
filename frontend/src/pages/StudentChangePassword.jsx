import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2, ShieldAlert } from "lucide-react";

import StudentLayout from "../components/StudentLayout.jsx";
import PasswordStrength, { passwordProblem } from "../components/PasswordStrength.jsx";
import { apiRequest, getSession, updateSession } from "../lib/api.js";

/**
 * Change Password page for students.
 * - Normal use: the student changes their password any time (key button in the sidebar).
 * - Forced use: after the placement cell resets a forgotten password, the student lands here
 *   and must choose a new password before they can use the portal.
 */
function StudentChangePassword() {
  const navigate = useNavigate();
  const session = getSession();
  const forced = Boolean(session?.must_change_password); // true = came here because of a password reset

  const [form, setForm] = useState({ current: "", next: "", confirm: "" });
  const [show, setShow] = useState(false);
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState("");
  const [done, setDone] = useState(false);
  const [saving, setSaving] = useState(false);

  const change = (key) => (e) => {
    setForm({ ...form, [key]: e.target.value });
    setErrors({ ...errors, [key]: "" });
    setApiError("");
  };

  const submit = async (e) => {
    e.preventDefault();
    // Check the form in the browser first (same rules as the backend).
    const found = {};
    if (!form.current) found.current = forced ? "Enter the temporary password you were given" : "Enter your current password";
    const problem = passwordProblem(form.next);
    if (problem) found.next = problem;
    else if (form.next === form.current) found.next = "The new password must be different from the current one";
    if (!form.confirm) found.confirm = "Please type the new password again";
    else if (form.confirm !== form.next) found.confirm = "Passwords do not match";
    setErrors(found);
    if (Object.keys(found).length) return;

    setSaving(true);
    try {
      await apiRequest("POST", `/api/students/${session.student_id}/change-password`, {
        current_password: form.current,
        new_password: form.next,
      });
      updateSession({ must_change_password: false }); // the portal is unlocked again
      setDone(true);
      setForm({ current: "", next: "", confirm: "" });
      if (forced) setTimeout(() => navigate("/student-dashboard", { replace: true }), 1500);
    } catch (err) {
      setApiError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const input =
    "w-full px-4 py-3 pr-12 rounded-xl border border-slate-200 outline-none focus:ring-4 focus:ring-indigo-100 focus:border-indigo-500 transition";
  const field = (key, label, autoComplete, extra = null) => (
    <div>
      <label htmlFor={`pw-${key}`} className="block text-sm font-semibold text-slate-700 mb-2">{label}</label>
      <div className="relative">
        <input
          id={`pw-${key}`}
          type={show ? "text" : "password"}
          autoComplete={autoComplete}
          value={form[key]}
          onChange={change(key)}
          aria-invalid={Boolean(errors[key])}
          aria-describedby={errors[key] ? `pw-${key}-error` : undefined}
          className={input}
        />
        {key === "current" && (
          <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide passwords" : "Show passwords"}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-indigo-600">
            {show ? <EyeOff size={19} /> : <Eye size={19} />}
          </button>
        )}
      </div>
      {errors[key] && <p id={`pw-${key}-error`} className="text-red-500 text-sm mt-1">{errors[key]}</p>}
      {extra}
    </div>
  );

  return (
    <StudentLayout title="Change Password" breadcrumb="Account / Change Password" maxWidth="max-w-xl">
      <div className="bg-white rounded-3xl border border-slate-100 shadow-sm p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-6">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center"><KeyRound size={24} /></div>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Change your password</h1>
            <p className="text-sm text-slate-500">Use at least 8 characters with letters and a number.</p>
          </div>
        </div>

        {/* Shown when the placement cell reset the password */}
        {forced && !done && (
          <div role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 flex gap-2">
            <ShieldAlert size={18} className="shrink-0 mt-0.5" />
            <span>Your password was reset by your placement cell. Enter the <b>temporary password</b> you were given, then choose your own new password to continue.</span>
          </div>
        )}
        {done && (
          <div role="status" className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-700 flex gap-2">
            <CheckCircle2 size={18} className="shrink-0 mt-0.5" />
            <span>Password changed successfully.{forced ? " Taking you to your dashboard…" : ""}</span>
          </div>
        )}
        {apiError && <div role="alert" className="mb-6 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{apiError}</div>}

        <form onSubmit={submit} noValidate className="space-y-5">
          {/* Hidden username field so the browser's password manager saves the new password for the right account */}
          <input type="email" name="username" autoComplete="username" value={session?.email || ""} readOnly hidden />
          {field("current", forced ? "Temporary password" : "Current password", "current-password")}
          {field("next", "New password", "new-password", <PasswordStrength password={form.next} />)}
          {field("confirm", "Confirm new password", "new-password")}
          <button type="submit" disabled={saving || (done && forced)}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-2">
            {saving && <Loader2 size={17} className="animate-spin" />} {saving ? "Saving…" : "Change password"}
          </button>
        </form>
      </div>
    </StudentLayout>
  );
}

export default StudentChangePassword;
