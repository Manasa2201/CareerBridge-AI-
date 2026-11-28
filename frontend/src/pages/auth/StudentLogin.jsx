import { useEffect, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router-dom";

import {
  apiRequest,
  getAdminSession,
  getSession,
  saveAdminSession,
  saveSession,
  takeAuthMessage,
} from "../../lib/api.js";
import {
  GraduationCap,
  Eye,
  EyeOff,
  ArrowLeft,
  Sparkles,
  ShieldCheck,
  Brain,
  Target,
  Info,
  KeyRound,
  BriefcaseBusiness,
  ClipboardCheck,
  Users,
  ArrowUpCircle,
} from "lucide-react";
import { APP_NAME, PROJECT_TITLE, SHORT_TITLE, usePageTitle } from "../../lib/brand.js";

// Visual settings for each login type so the card can switch between them.
const ROLE_CONFIG = {
  student: {
    title: "Student Login",
    subtitle: "Welcome back to the Smart Placement & Internship Portal",
    badge: "Your career journey continues",
    icon: GraduationCap,
    emailPlaceholder: "Enter your email",
    buttonText: "Login to Your Account",
    logoClass:
      "bg-gradient-to-br from-blue-600 to-indigo-600 shadow-blue-200",
    badgeClass: "bg-blue-50 text-blue-600",
    focusClass: "focus:ring-blue-100 focus:border-blue-500",
    buttonClass:
      "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 shadow-blue-200",
    linkClass: "text-blue-600 hover:text-blue-700",
  },
  admin: {
    title: "Admin Login",
    subtitle: "Placement Officer / Administrator access",
    badge: "Manage placements & internships",
    icon: ShieldCheck,
    emailPlaceholder: "Enter your admin email",
    buttonText: "Login as Admin",
    logoClass:
      "bg-gradient-to-br from-violet-600 to-purple-600 shadow-violet-200",
    badgeClass: "bg-violet-50 text-violet-600",
    focusClass: "focus:ring-violet-100 focus:border-violet-500",
    buttonClass:
      "bg-gradient-to-r from-violet-600 to-purple-600 hover:from-violet-700 hover:to-purple-700 shadow-violet-200",
    linkClass: "text-violet-600 hover:text-violet-700",
  },
};

function StudentLogin({ defaultRole = "student" }) {
  const navigate = useNavigate();
  const location = useLocation();
  // Page the user tried to open before being sent to login.
  const from = location.state?.from || "";
  const returnTo = from && !from.startsWith("/admin") ? from : "/student-dashboard";
  const adminReturnTo = from.startsWith("/admin") ? from : "/admin";

  const [role, setRole] = useState(defaultRole);
  const [showPassword, setShowPassword] = useState(false);
  // Coming from "Create Account": fill in the new email so the student only types the password.
  const [email, setEmail] = useState(() => location.state?.registeredEmail || "");
  const [registeredName, setRegisteredName] = useState(() => location.state?.registeredName || ""); // shows the green "Account created" message
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // "Your session has expired" / "You have been logged out" from the previous page.
  const [notice, setNotice] = useState(() => takeAuthMessage() || "");
  const [alreadyLoggedIn] = useState(() => Boolean(getSession()));
  const [adminAlreadyLoggedIn] = useState(() => Boolean(getAdminSession()));
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [showForgot, setShowForgot] = useState(false); // "Forgot password?" help panel open/closed
  const [capsLock, setCapsLock] = useState(false); // warns when Caps Lock is on while typing the password

  // On the Admin tab: if no admin account exists yet, offer the first-time setup page.
  useEffect(() => {
    if (role !== "admin") return undefined;
    let cancelled = false;
    apiRequest("GET", "/api/admin/setup-status")
      .then((d) => !cancelled && setNeedsAdminSetup(Boolean(d.needs_setup)))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [role]);

  const config = ROLE_CONFIG[role];
  usePageTitle(role === "admin" ? "Admin Login" : "Student Login");
  const RoleIcon = config.icon;

  const switchRole = (newRole) => {
    if (newRole === role) return;
    setRole(newRole);
    setPassword("");
    setShowPassword(false);
    setShowForgot(false);
    setError("");
    setNotice("");
    // Keep the URL in sync so refresh / sharing opens the same tab.
    navigate(newRole === "admin" ? "/admin-login" : "/student-login", {
      replace: true,
    });
  };

  const handleStudentLogin = async () => {
    const data = await apiRequest("POST", "/api/students/login", {
      email: email.trim(),
      password,
    });

    // Save the login token + profile, then open the page they wanted (default: Overview).
    saveSession(data);
    // Password was reset by the placement cell -> choose a new one first.
    if (data.must_change_password) {
      navigate("/student-change-password", { replace: true });
      return;
    }
    navigate(returnTo, { replace: true });
  };

  const handleAdminLogin = async () => {
    const data = await apiRequest("POST", "/api/admin/login", {
      email: email.trim(),
      password,
    });
    // Admin session is stored separately from the student session.
    saveAdminSession(data);
    navigate(adminReturnTo, { replace: true });
  };

  const handleLogin = async (e) => {
    e.preventDefault();

    setError("");
    setNotice("");
    setRegisteredName("");
    setLoading(true);

    try {
      if (role === "admin") {
        await handleAdminLogin();
      } else {
        await handleStudentLogin();
      }
    } catch (err) {
      console.error("Login error:", err);
      setError(
        err instanceof TypeError
          ? "Cannot reach the server. Please make sure the backend is running."
          : err.message || "Something went wrong."
      );
    } finally {
      setLoading(false);
    }
  };

  // Already logged in: skip the form.
  if (alreadyLoggedIn && role === "student") {
    return <Navigate to={returnTo} replace />;
  }
  if (adminAlreadyLoggedIn && role === "admin") {
    return <Navigate to={adminReturnTo} replace />;
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-white to-indigo-50 px-4 py-8 sm:px-6">

      <div className="max-w-6xl mx-auto">

        {/* Back to Home */}
        <Link
          to="/"
          className="inline-flex items-center gap-2 text-slate-600 hover:text-blue-600 transition mb-8"
        >
          <ArrowLeft size={18} />
          Back to Home
        </Link>

        {/* Main Layout */}
        <div className="grid lg:grid-cols-2 gap-10 items-center">

          {/* Left Section */}
          <div className="hidden lg:block">
            {/* Admin tab: show what the placement cell console does (students see the text below instead) */}
            {role === "admin" ? (
              <div>
                <div className="inline-flex items-center gap-2 bg-white border border-violet-100 shadow-sm rounded-full px-4 py-2 text-violet-600 font-medium mb-6">
                  <ShieldCheck size={17} />
                  Placement Cell Console
                </div>
                <h2 className="text-5xl xl:text-6xl font-extrabold leading-tight text-slate-900">
                  Manage placements.
                  <br />
                  <span className="text-violet-600">Track every student.</span>
                </h2>
                <p className="text-lg text-slate-600 mt-6 max-w-xl leading-8">
                  Post jobs and internships, review applications, and see each student's readiness and skill gaps -
                  all in the admin portal of the <b>{PROJECT_TITLE}</b>.
                </p>
                <div className="grid grid-cols-3 gap-4 mt-8">
                  {[
                    [BriefcaseBusiness, "Job Postings", "Publish openings", "bg-violet-50 text-violet-600"],
                    [ClipboardCheck, "Applications", "Shortlist & offer", "bg-indigo-50 text-indigo-600"],
                    [Users, "Students", "Readiness & gaps", "bg-emerald-50 text-emerald-600"],
                  ].map(([Icon, title, text, tone]) => (
                    <div key={title} className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
                      <div className={`w-11 h-11 rounded-xl flex items-center justify-center mb-3 ${tone}`}>
                        <Icon size={22} />
                      </div>
                      <h3 className="font-semibold text-slate-800">{title}</h3>
                      <p className="text-sm text-slate-500 mt-1">{text}</p>
                    </div>
                  ))}
                </div>
                <p className="mt-6 flex items-center gap-2 text-sm text-slate-500">
                  <ShieldCheck size={15} className="text-violet-500" />
                  Secure access: 10 wrong passwords lock the account for 5 minutes, and sessions end after 30 minutes of inactivity.
                </p>
              </div>
            ) : (
            <>

            <div className="inline-flex items-center gap-2 bg-white border border-blue-100 shadow-sm rounded-full px-4 py-2 text-blue-600 font-medium mb-6">
              <Sparkles size={17} />
              AI-Powered Career Intelligence
            </div>

            <h2 className="text-5xl xl:text-6xl font-extrabold leading-tight text-slate-900">
              Your skills.
              <br />
              Your future.
              <br />
              <span className="text-blue-600">
                Your opportunity.
              </span>
            </h2>

            <p className="text-lg text-slate-600 mt-6 max-w-xl leading-8">
              Welcome back to the <b>{PROJECT_TITLE}</b>. Analyze your
              resume, close your skill gaps, and apply to placements and
              internships that match your profile.
            </p>

            {/* Feature Cards */}
            <div className="grid grid-cols-3 gap-4 mt-8">

              <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
                <div className="w-11 h-11 rounded-xl bg-blue-50 flex items-center justify-center text-blue-600 mb-3">
                  <ShieldCheck size={22} />
                </div>

                <h3 className="font-semibold text-slate-800">
                  Secure
                </h3>

                <p className="text-sm text-slate-500 mt-1">
                  Resume upload
                </p>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
                <div className="w-11 h-11 rounded-xl bg-purple-50 flex items-center justify-center text-purple-600 mb-3">
                  <Brain size={22} />
                </div>

                <h3 className="font-semibold text-slate-800">
                  AI Analysis
                </h3>

                <p className="text-sm text-slate-500 mt-1">
                  Smart insights
                </p>
              </div>

              <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm">
                <div className="w-11 h-11 rounded-xl bg-green-50 flex items-center justify-center text-green-600 mb-3">
                  <Target size={22} />
                </div>

                <h3 className="font-semibold text-slate-800">
                  Career Match
                </h3>

                <p className="text-sm text-slate-500 mt-1">
                  Find opportunities
                </p>
              </div>

            </div>
            </>
            )}

          </div>

          {/* Login Card */}
          <div className="w-full max-w-lg mx-auto">

            <div className="bg-white rounded-3xl shadow-2xl shadow-blue-100/70 border border-slate-100 p-8 sm:p-10">

              {/* Role Switch: Student | Admin */}
              <div
                role="tablist"
                aria-label="Choose login type"
                className="grid grid-cols-2 gap-1 p-1 mb-8 rounded-2xl bg-slate-100"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={role === "student"}
                  onClick={() => switchRole("student")}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition ${
                    role === "student"
                      ? "bg-white text-blue-600 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  <GraduationCap size={18} />
                  Student
                </button>

                <button
                  type="button"
                  role="tab"
                  aria-selected={role === "admin"}
                  onClick={() => switchRole("admin")}
                  className={`flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition ${
                    role === "admin"
                      ? "bg-white text-violet-600 shadow-sm"
                      : "text-slate-500 hover:text-slate-700"
                  }`}
                >
                  <ShieldCheck size={18} />
                  Admin
                </button>
              </div>

              {/* Logo */}
              <div className="flex justify-center mb-6">
                <div
                  className={`w-16 h-16 rounded-2xl flex items-center justify-center text-white shadow-xl ${config.logoClass}`}
                >
                  <RoleIcon size={34} />
                </div>
              </div>

              {/* Heading */}
              <div className="text-center mb-8">

                <h1 className="text-3xl font-bold text-slate-900">
                  {config.title}
                </h1>

                <p className="text-slate-500 mt-3">
                  {config.subtitle}
                </p>

                <div
                  className={`inline-flex items-center gap-2 mt-4 px-4 py-2 rounded-full text-sm font-medium ${config.badgeClass}`}
                >
                  <Sparkles size={16} />
                  {config.badge}
                </div>

              </div>

              {/* Shown once, right after the student creates an account */}
              {registeredName && role === "student" && (
                <div role="status" className="mb-5 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-sm">
                  <b>Account created successfully, {registeredName}!</b> Please log in with your email and password.
                </div>
              )}

              {/* Error */}
              {error && (
                <div
                  role="alert"
                  className="mb-5 p-4 rounded-xl bg-red-50 border border-red-200 text-red-600 text-sm"
                >
                  {error}
                </div>
              )}

              {/* Info notice (used by admin login until backend is ready) */}
              {notice && (
                <div
                  role="status"
                  className="mb-5 p-4 rounded-xl bg-violet-50 border border-violet-200 text-violet-700 text-sm flex items-start gap-2"
                >
                  <Info size={18} className="shrink-0 mt-0.5" />
                  {notice}
                </div>
              )}

              {/* Form */}
              <form onSubmit={handleLogin} className="space-y-5">

                {/* Email */}
                <div>
                  <label
                    htmlFor="login-email"
                    className="block text-sm font-semibold text-slate-700 mb-2"
                  >
                    Email Address
                  </label>

                  <input
                    id="login-email"
                    type="email"
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={config.emailPlaceholder}
                    required
                    className={`w-full px-4 py-3.5 rounded-xl border border-slate-200 outline-none focus:ring-4 transition ${config.focusClass}`}
                  />
                </div>

                {/* Password */}
                <div>
                  <label
                    htmlFor="login-password"
                    className="block text-sm font-semibold text-slate-700 mb-2"
                  >
                    Password
                  </label>

                  <div className="relative">

                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      autoFocus={Boolean(registeredName)} // email is already filled in -> cursor goes to the password
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onKeyUp={(e) => setCapsLock(e.getModifierState("CapsLock"))}
                      onBlur={() => setCapsLock(false)}
                      aria-describedby={capsLock ? "caps-warning" : undefined}
                      placeholder="Enter your password"
                      required
                      className={`w-full px-4 py-3.5 pr-12 rounded-xl border border-slate-200 outline-none focus:ring-4 transition ${config.focusClass}`}
                    />

                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-700 transition"
                    >
                      {showPassword ? (
                        <EyeOff size={20} />
                      ) : (
                        <Eye size={20} />
                      )}
                    </button>

                  </div>
                  {/* Caps Lock warning: a common reason for "wrong password" */}
                  {capsLock && (
                    <p id="caps-warning" className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-amber-600">
                      <ArrowUpCircle size={14} /> Caps Lock is on
                    </p>
                  )}
                </div>

                {/* Forgot Password */}
                <div className="flex justify-end">
                  <button
                    type="button"
                    className={`text-sm font-medium transition ${config.linkClass}`}
                    onClick={() => setShowForgot(!showForgot)}
                    aria-expanded={showForgot}
                    aria-controls="forgot-help"
                  >
                    Forgot password?
                  </button>
                </div>

                {/* How to reset a forgotten password (passwords are reset by the placement cell, no email needed) */}
                {showForgot && (
                  <div id="forgot-help" role="region" aria-label="Reset your password"
                    className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm text-slate-600">
                    <p className="flex items-center gap-2 font-semibold text-slate-800">
                      <KeyRound size={16} /> Reset your password
                    </p>
                    {role === "student" ? (
                      <ol className="mt-2 list-decimal space-y-1 pl-5">
                        <li>Contact your <b>placement cell / placement officer</b> and tell them the email you registered with.</li>
                        <li>They reset it from the admin portal and give you a <b>temporary password</b>.</li>
                        <li>Log in with it - you will be asked to choose your own new password straight away.</li>
                      </ol>
                    ) : (
                      <p className="mt-2">Ask your <b>Super Admin</b> to reset your password in <b>Manage Admins</b>. You will get a temporary password and choose a new one after logging in.</p>
                    )}
                  </div>
                )}

                {/* Login Button */}
                <button
                  type="submit"
                  disabled={loading}
                  className={`w-full disabled:opacity-60 text-white font-semibold py-4 rounded-xl shadow-lg transition-all duration-300 hover:shadow-xl hover:-translate-y-0.5 ${config.buttonClass}`}
                >
                  {loading ? "Logging in..." : config.buttonText}
                </button>

              </form>

              {/* Footer link under the form */}
              {role === "student" ? (
                <div className="text-center mt-7 text-sm text-slate-600">
                  Don't have an account?{" "}
                  <Link
                    to="/student-register"
                    className="text-blue-600 font-semibold hover:text-blue-700 transition"
                  >
                    Create Account
                  </Link>
                </div>
              ) : (
                <div className="text-center mt-7 text-sm text-slate-500">
                  {needsAdminSetup ? (
                    <Link to="/admin-setup" className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-violet-50 border border-violet-200 text-violet-700 font-semibold hover:bg-violet-100">
                      No admin account yet? Create the first admin account
                    </Link>
                  ) : (
                    <p>Admin accounts are created by your Super Admin in <b>Manage Admins</b>.</p>
                  )}
                </div>
              )}

            </div>

            {/* Footer */}
            <p className="text-center text-sm text-slate-400 mt-6">
              © {new Date().getFullYear()} {APP_NAME} · {SHORT_TITLE}
            </p>

          </div>

        </div>

      </div>
    </div>
  );
}

export default StudentLogin;
