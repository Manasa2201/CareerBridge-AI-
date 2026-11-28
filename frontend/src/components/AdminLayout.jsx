import { useEffect, useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  BriefcaseBusiness,
  ClipboardList,
  LayoutDashboard,
  LogOut,
  Menu,
  Settings,
  ShieldCheck,
  Timer,
  Sparkles,
  UserCog,
  Users,
  X,
} from "lucide-react";

import { clearAdminSession, getAdminSession, initialsOf } from "../lib/api.js";
import { APP_NAME, PROJECT_TITLE, usePageTitle } from "../lib/brand.js";

// "soon" items are the next modules of the admin portal.
const IDLE_MINUTES = 30;            // admin is logged out after this much inactivity
const IDLE_WARNING_SECONDS = 60;    // "Still there?" warning shown this long before
const ACTIVITY_KEY = "careerbridge.adminLastActive";

const ADMIN_NAV = [
  { label: "Dashboard", icon: LayoutDashboard, path: "/admin" },
  { label: "Job Postings", icon: BriefcaseBusiness, path: "/admin/jobs" },
  { label: "AI Job Assistant", icon: Sparkles, path: "/admin/job-search" },
  { label: "Applications", icon: ClipboardList, path: "/admin/applications" },
  { label: "Students", icon: Users, path: "/admin/students" },
  { label: "Manage Admins", icon: UserCog, path: "/admin/users", superOnly: true },
  { label: "Account Settings", icon: Settings, path: "/admin/settings" },
];

const ROLE_LABELS = { super_admin: "Super Admin", placement_officer: "Placement Officer" };

/** Route guard for /admin pages. */
export function RequireAdmin() {
  const location = useLocation();
  const session = getAdminSession();
  if (!session) {
    return <Navigate to="/admin-login" replace state={{ from: location.pathname }} />;
  }
  // Accounts created with a temporary password must set their own before using the portal.
  if (session.must_change_password && location.pathname !== "/admin/settings") {
    return <Navigate to="/admin/settings" replace />;
  }
  return <Outlet />;
}

function AdminLayout({ title, breadcrumb, actions, children }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const session = getAdminSession();
  const name = session?.full_name || "Admin";
  usePageTitle(title ? `${title} · Admin` : "Admin");

  const logout = () => {
    clearAdminSession("You have been logged out of the admin portal.");
    navigate("/admin-login", { replace: true });
  };

  // Auto-logout after IDLE_MINUTES without mouse/keyboard activity, with a 1-minute warning.
  // The last-activity time is kept in localStorage, so all open admin tabs share it.
  const [idleSecondsLeft, setIdleSecondsLeft] = useState(null); // null = no warning showing
  useEffect(() => {
    const touch = () => localStorage.setItem(ACTIVITY_KEY, String(Date.now()));
    let lastTouch = 0;
    const onActivity = () => {
      const now = Date.now();
      if (now - lastTouch > 5000) { // save at most every 5 seconds
        lastTouch = now;
        touch();
      }
    };
    touch();
    const events = ["mousemove", "mousedown", "keydown", "scroll", "touchstart"];
    events.forEach((e) => window.addEventListener(e, onActivity, { passive: true }));
    const timer = setInterval(() => {
      const lastActive = Number(localStorage.getItem(ACTIVITY_KEY)) || Date.now();
      const left = Math.round((lastActive + IDLE_MINUTES * 60_000 - Date.now()) / 1000);
      if (left <= 0) {
        clearAdminSession(`You were logged out after ${IDLE_MINUTES} minutes of inactivity.`);
        navigate("/admin-login", { replace: true });
      } else {
        setIdleSecondsLeft(left <= IDLE_WARNING_SECONDS ? left : null);
      }
    }, 1000);
    return () => {
      events.forEach((e) => window.removeEventListener(e, onActivity));
      clearInterval(timer);
    };
  }, [navigate]);

  return (
    <div className="min-h-screen bg-[#F5F4FB] flex">
      {open && <div className="fixed inset-0 bg-black/40 z-40 lg:hidden" onClick={() => setOpen(false)} />}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-[265px] bg-[#1A1033] text-white flex flex-col transition-transform duration-300 ${
          open ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="px-6 py-7 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 bg-gradient-to-br from-violet-500 to-fuchsia-500 rounded-xl flex items-center justify-center shadow-lg shadow-violet-500/20">
              <ShieldCheck size={23} />
            </div>
            <div>
              <p className="text-lg font-bold tracking-tight">{APP_NAME}</p>
              <p className="text-[10px] text-violet-300 font-medium leading-tight">Placement Cell · Admin Portal</p>
            </div>
          </div>
          <button className="lg:hidden text-slate-400" aria-label="Close menu" onClick={() => setOpen(false)}>
            <X size={20} />
          </button>
        </div>

        <nav className="px-5 pt-7 space-y-1.5" aria-label="Admin navigation">
          <p className="text-[10px] font-bold tracking-[0.18em] text-slate-500 uppercase px-3 mb-4">Admin Portal</p>
          {ADMIN_NAV.filter((item) => !item.superOnly || session?.role === "super_admin").map((item) => {
            const Icon = item.icon;
            const active = location.pathname === item.path;
            return (
              <button
                key={item.path}
                type="button"
                disabled={item.soon}
                aria-current={active ? "page" : undefined}
                onClick={() => {
                  navigate(item.path);
                  setOpen(false);
                }}
                className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm transition-all ${
                  active
                    ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-900/30 font-semibold"
                    : item.soon
                    ? "text-slate-600 cursor-not-allowed"
                    : "text-slate-400 hover:bg-white/5 hover:text-white font-medium"
                }`}
              >
                <Icon size={19} />
                <span className="flex-1 text-left">{item.label}</span>
                {item.soon && <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-white/10 text-slate-400">SOON</span>}
              </button>
            );
          })}
        </nav>

        <div className="mt-auto p-5 border-t border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-violet-400 to-fuchsia-500 flex items-center justify-center font-bold text-sm">
              {initialsOf(name)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold truncate">{name}</p>
              <p className="text-xs text-slate-400 truncate">{ROLE_LABELS[session?.role] || "Admin"}</p>
            </div>
            <button onClick={logout} title="Log out" aria-label="Log out" className="text-slate-500 hover:text-red-400 transition">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      {/* Inactivity warning: any mouse move / key press, or the button, keeps the admin logged in */}
      {idleSecondsLeft !== null && (
        <div role="alertdialog" aria-live="assertive" aria-label="Inactivity warning"
          className="fixed bottom-5 right-5 z-[70] w-[320px] rounded-2xl border border-amber-200 bg-white p-4 shadow-2xl">
          <p className="flex items-center gap-2 text-sm font-bold text-slate-900"><Timer size={16} className="text-amber-600" /> Still there?</p>
          <p className="mt-1 text-sm text-slate-600">
            For security you will be logged out in <b className="tabular-nums">{idleSecondsLeft}s</b> because there has been no activity.
          </p>
          <div className="mt-3 flex gap-2">
            <button onClick={() => { localStorage.setItem(ACTIVITY_KEY, String(Date.now())); setIdleSecondsLeft(null); }}
              className="flex-1 rounded-xl bg-violet-600 px-3 py-2 text-sm font-semibold text-white hover:bg-violet-700">Stay logged in</button>
            <button onClick={logout} className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-50">Log out</button>
          </div>
        </div>
      )}

      <main className="flex-1 min-w-0">
        <header className="sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-slate-100">
          <div className="px-5 md:px-8 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button onClick={() => setOpen(true)} aria-label="Open menu" className="lg:hidden p-2 rounded-lg hover:bg-slate-100">
                <Menu size={20} />
              </button>
              <div className="min-w-0">
                <p className="text-xs text-slate-400 truncate">{breadcrumb}</p>
                <h1 className="font-bold text-slate-800 text-lg truncate">{title}</h1>
              </div>
            </div>
            {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
          </div>
        </header>
        <div className="p-5 md:p-8 lg:p-10 max-w-[1400px] mx-auto">
          {children}
          <footer className="mt-12 py-6 border-t border-slate-200 text-center">
            <p className="text-xs text-slate-400">© {new Date().getFullYear()} {APP_NAME} · {PROJECT_TITLE} · Admin Portal</p>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default AdminLayout;
