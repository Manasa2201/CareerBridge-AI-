import { useState } from "react";
import { Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Bot,
  Brain,
  BriefcaseBusiness,
  FileText,
  GraduationCap,
  KeyRound,
  LayoutDashboard,
  LogOut,
  Menu,
  Target,
  X,
} from "lucide-react";

import { clearSession, getSession, initialsOf } from "../lib/api.js";
import { APP_NAME, PROJECT_TITLE, usePageTitle } from "../lib/brand.js";

const NAV_ITEMS = [
  { label: "Overview", icon: LayoutDashboard, path: "/student-dashboard" },
  { label: "Resume Analyzer", icon: FileText, path: "/resume-upload" },
  { label: "Skill Gap Tracker", icon: Target, path: "/skill-gap" },
  { label: "Job Opportunities", icon: BriefcaseBusiness, path: "/jobs" },
  { label: "Learning Roadmap", icon: GraduationCap, path: "/roadmap" },
  { label: "AI Assistant", icon: Bot, path: "/assistant" },
];

/** Route guard: renders the student pages only when a valid login session exists. */
export function RequireStudent() {
  const location = useLocation();
  const session = getSession();
  if (!session) {
    return <Navigate to="/student-login" replace state={{ from: location.pathname + location.search }} />;
  }
  // Password was reset by the placement cell: the student must choose a new one before using the portal.
  if (session.must_change_password && location.pathname !== "/student-change-password") {
    return <Navigate to="/student-change-password" replace />;
  }
  return <Outlet />;
}

/** Sidebar + top bar shared by every student page. */
function StudentLayout({ title, breadcrumb, actions, children, maxWidth = "max-w-[1450px]" }) {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const session = getSession();
  const name = session?.full_name || "Student";
  usePageTitle(title);

  const logout = () => {
    clearSession("You have been logged out.");
    navigate("/student-login", { replace: true });
  };

  return (
    <div className="min-h-screen bg-[#F6F7FB] flex">
      {sidebarOpen && (
        <div className="fixed inset-0 bg-black/40 z-40 lg:hidden print:hidden" onClick={() => setSidebarOpen(false)} />
      )}

      <aside
        className={`print:hidden fixed lg:sticky top-0 left-0 z-50 h-screen w-[265px] bg-[#11152D] text-white flex flex-col transition-transform duration-300 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"
        }`}
      >
        <div className="px-6 py-7 border-b border-white/5">
          <div className="flex items-center justify-between">
            <button type="button" onClick={() => navigate("/student-dashboard")} className="flex items-center gap-3 text-left">
              <div className="w-11 h-11 bg-gradient-to-br from-indigo-500 to-violet-500 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-500/20">
                <Brain size={23} />
              </div>
              <div>
                <p className="text-lg font-bold tracking-tight">{APP_NAME}</p>
                <p className="text-[10px] text-indigo-300 font-medium leading-tight">Smart Placement &amp; Internship Portal</p>
              </div>
            </button>
            <button className="lg:hidden text-slate-400" aria-label="Close menu" onClick={() => setSidebarOpen(false)}>
              <X size={20} />
            </button>
          </div>
        </div>

        <div className="px-5 pt-7">
          <p className="text-[10px] font-bold tracking-[0.18em] text-slate-500 uppercase px-3 mb-4">Workspace</p>
          <nav className="space-y-1.5" aria-label="Student navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = location.pathname === item.path;
              return (
                <button
                  key={item.path}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => {
                    navigate(item.path);
                    setSidebarOpen(false);
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-sm transition-all ${
                    active
                      ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-lg shadow-indigo-900/30 font-semibold"
                      : "text-slate-400 hover:bg-white/5 hover:text-white font-medium"
                  }`}
                >
                  <Icon size={19} />
                  <span className="flex-1 text-left">{item.label}</span>
                  {active && <span className="w-1.5 h-1.5 rounded-full bg-white" />}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="mt-auto p-5 border-t border-white/10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-400 to-purple-500 flex items-center justify-center font-bold text-sm">
              {initialsOf(name)}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-white truncate">{name}</p>
              <p className="text-xs text-slate-400 truncate">{session?.email || "Student Account"}</p>
            </div>
            {/* Key button: opens the Change Password page. */}
            <button onClick={() => navigate("/student-change-password")} title="Change password" aria-label="Change password" className="text-slate-500 hover:text-indigo-300 transition">
              <KeyRound size={17} />
            </button>
            <button onClick={logout} title="Log out" aria-label="Log out" className="text-slate-500 hover:text-red-400 transition">
              <LogOut size={17} />
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0">
        <header className="print:hidden sticky top-0 z-30 bg-white/80 backdrop-blur-xl border-b border-slate-100">
          <div className="px-5 md:px-8 py-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <button onClick={() => setSidebarOpen(true)} aria-label="Open menu" className="lg:hidden p-2 rounded-lg hover:bg-slate-100">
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

        <div className={`p-5 md:p-8 lg:p-10 ${maxWidth} mx-auto`}>
          {children}
          <footer className="mt-12 py-6 border-t border-slate-200 text-center print:hidden">
            <p className="text-xs text-slate-400">
              © {new Date().getFullYear()} {APP_NAME} · {PROJECT_TITLE}
            </p>
          </footer>
        </div>
      </main>
    </div>
  );
}

export default StudentLayout;
