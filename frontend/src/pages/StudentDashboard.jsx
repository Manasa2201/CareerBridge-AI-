import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  ArrowRight,
  BookOpen,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  Circle,
  FileText,
  GraduationCap,
  MapPin,
  RefreshCw,
  Rocket,
  Send,
  Sparkles,
  Target,
  TrendingUp,
  Trophy,
  X,
} from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, YAxis } from "recharts";

import StudentLayout from "../components/StudentLayout.jsx";
import { apiRequest, getSession, initialsOf } from "../lib/api.js";

const parseDate = (value) => (value ? new Date(String(value).replace(" ", "T")) : null);
const fmtDate = (value) =>
  parseDate(value)?.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) ?? "";
const fmtShort = (value) => parseDate(value)?.toLocaleDateString(undefined, { day: "numeric", month: "short" }) ?? "";

function timeAgo(value, now) {
  const d = parseDate(value);
  if (!d) return "";
  const mins = Math.round((now - d.getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  return fmtDate(value);
}

const greetingFor = (hour) => (hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");

// Colours for each application status (pill + small dot).
const STATUS_STYLES = {
  applied: { pill: "bg-sky-50 text-sky-700 ring-sky-200", dot: "bg-sky-500" },
  shortlisted: { pill: "bg-indigo-50 text-indigo-700 ring-indigo-200", dot: "bg-indigo-500" },
  interview: { pill: "bg-violet-50 text-violet-700 ring-violet-200", dot: "bg-violet-500" },
  offered: { pill: "bg-emerald-50 text-emerald-700 ring-emerald-200", dot: "bg-emerald-500" },
  rejected: { pill: "bg-slate-100 text-slate-600 ring-slate-200", dot: "bg-slate-400" },
  withdrawn: { pill: "bg-slate-100 text-slate-500 ring-slate-200", dot: "bg-slate-300" },
};

const ACTIVITY_ICONS = {
  resume: FileText,
  skill: CheckCircle2,
  learning: BookOpen,
  application: Send,
};

// Soft background colours for company initials (picked from the company name, so a company keeps its colour).
const AVATAR_TONES = [
  "bg-indigo-100 text-indigo-700", "bg-violet-100 text-violet-700", "bg-sky-100 text-sky-700",
  "bg-emerald-100 text-emerald-700", "bg-amber-100 text-amber-700", "bg-rose-100 text-rose-700",
];
const toneFor = (name = "") => AVATAR_TONES[[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) % AVATAR_TONES.length];

/** White card used for every section below the hero. */
function Card({ title, subtitle, icon: Icon, action, children, className = "" }) {
  return (
    <section className={`rounded-3xl border border-slate-200/70 bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] ${className}`}>
      {(title || action) && (
        <div className="mb-5 flex items-start justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            {Icon && (
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-50 to-violet-100 text-indigo-600">
                <Icon size={17} />
              </span>
            )}
            <div>
              <h2 className="text-[15px] font-bold text-slate-900">{title}</h2>
              {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

function LinkButton({ onClick, children }) {
  return (
    <button type="button" onClick={onClick}
      className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-xs font-semibold text-indigo-600 transition hover:bg-indigo-50">
      {children} <ArrowRight size={12} />
    </button>
  );
}

/** Circular progress ring (SVG) for the role match in the hero. */
function MatchRing({ value, label }) {
  const r = 54;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, value || 0));
  return (
    <div className="relative h-40 w-40" role="img" aria-label={label}>
      <svg viewBox="0 0 140 140" className="h-full w-full -rotate-90">
        <defs>
          <linearGradient id="ringGradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c7d2fe" />
            <stop offset="100%" stopColor="#f0abfc" />
          </linearGradient>
        </defs>
        <circle cx="70" cy="70" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="12" />
        <circle cx="70" cy="70" r={r} fill="none" stroke="url(#ringGradient)" strokeWidth="12" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} className="transition-[stroke-dashoffset] duration-1000 ease-out" />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-extrabold tabular-nums tracking-tight">{pct}%</span>
        <span className="text-[11px] font-medium uppercase tracking-wider text-indigo-200">role match</span>
      </div>
    </div>
  );
}

/** Tiny area chart of the match % over time (one series -> no legend; hover shows the value). */
function MatchTrend({ history }) {
  const points = history.map((h) => ({ date: fmtShort(h.recorded_at), value: h.match_percentage }));
  return (
    <div className="w-full">
      <div className="h-14 w-full" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={points} margin={{ top: 4, right: 4, bottom: 0, left: 4 }}>
            <defs>
              <linearGradient id="trendFill" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#ffffff" stopOpacity={0.35} />
                <stop offset="100%" stopColor="#ffffff" stopOpacity={0} />
              </linearGradient>
            </defs>
            {/* scale fitted to the data (with a little space) so small changes are visible */}
            <YAxis hide domain={[(min) => Math.max(0, min - 8), (max) => Math.min(100, max + 8)]} />
            <Tooltip
              cursor={{ stroke: "rgba(255,255,255,0.45)", strokeWidth: 1 }}
              content={({ active, payload }) =>
                active && payload?.length ? (
                  <div className="rounded-lg bg-slate-900/90 px-2.5 py-1 text-xs font-semibold text-white shadow-lg">
                    {payload[0].payload.date} · {payload[0].value}%
                  </div>
                ) : null
              }
            />
            <Area type="monotone" dataKey="value" stroke="#ffffff" strokeWidth={2} fill="url(#trendFill)"
              dot={false} activeDot={{ r: 4, fill: "#ffffff", stroke: "#4338ca", strokeWidth: 2 }} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      {/* Same data as text for screen readers */}
      <ul className="sr-only">
        {points.map((p, i) => <li key={i}>{p.date}: {p.value}% match</li>)}
      </ul>
    </div>
  );
}

/** Grey placeholder blocks shown while the dashboard loads. */
function DashboardSkeleton() {
  const block = "animate-pulse rounded-3xl bg-slate-200/70";
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading your dashboard">
      <div className={`${block} h-64`} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => <div key={i} className={`${block} h-36`} />)}
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className={`${block} h-80`} />
        <div className={`${block} h-80 lg:col-span-2`} />
      </div>
    </div>
  );
}

function StudentDashboard() {
  const navigate = useNavigate();
  const session = getSession();
  const studentId = session.student_id;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let cancelled = false;
    apiRequest("GET", `/api/students/${studentId}/dashboard`)
      .then((payload) => !cancelled && setData(payload))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      setData(await apiRequest("GET", `/api/students/${studentId}/dashboard`));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const firstName = (data?.profile.full_name || session.full_name || "Student").split(" ")[0];
  const greeting = greetingFor(new Date(now).getHours());

  const actions = (
    <button onClick={refresh} disabled={loading} className="flex items-center gap-2 rounded-xl bg-indigo-50 px-3.5 py-1.5 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100 disabled:opacity-50">
      <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
    </button>
  );

  return (
    <StudentLayout title="Overview" breadcrumb="Workspace / Overview" actions={actions}>
      <div className="space-y-6">
        {error && (
          <div role="alert" className="flex items-start justify-between gap-3 rounded-2xl border border-red-200 bg-red-50 p-4">
            <div className="flex items-start gap-3 text-red-700">
              <AlertCircle size={19} className="mt-0.5 shrink-0" />
              <p className="text-sm">{error}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {!data && <button onClick={refresh} className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700">Retry</button>}
              <button onClick={() => setError("")} aria-label="Dismiss" className="text-red-400 hover:text-red-600"><X size={16} /></button>
            </div>
          </div>
        )}

        {loading && !data && <DashboardSkeleton />}

        {data && (
          <>
            {/* Welcome + readiness */}
            <section className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#1b1f4b] via-[#312e81] to-[#6d28d9] p-6 text-white shadow-[0_20px_60px_-20px_rgba(76,29,149,0.55)] md:p-9">
              {/* soft glowing shapes in the background (decoration only) */}
              <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-fuchsia-400/25 blur-3xl" />
              <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-indigo-400/25 blur-3xl" />
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.08)_1px,transparent_0)] [background-size:22px_22px]" />

              <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-5">
                <div className="lg:col-span-3">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100 ring-1 ring-white/15 backdrop-blur">
                    <Sparkles size={13} /> {greeting}
                  </span>
                  <h2 className="mt-4 text-3xl font-extrabold tracking-tight md:text-[42px] md:leading-[1.1]">
                    Welcome back, {firstName} <span aria-hidden="true">👋</span>
                  </h2>
                  <p className="mt-2 text-sm text-indigo-100/80">
                    {[data.profile.degree, data.profile.college, data.profile.graduation_year && `Batch ${data.profile.graduation_year}`]
                      .filter(Boolean)
                      .join(" · ") || data.profile.email}
                  </p>

                  {data.career.target_role ? (
                    <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-indigo-50">
                      {data.roadmap.is_job_ready ? (
                        <>You're <b className="text-white">Job Ready</b> for <b className="text-white">{data.career.target_role}</b>. Time to apply! 🚀</>
                      ) : data.roadmap.job_ready_date ? (
                        <>On track to be Job Ready for <b className="text-white">{data.career.target_role}</b> by <b className="text-white">{fmtDate(data.roadmap.job_ready_date)}</b> at {data.roadmap.hours_per_week} hours a week.</>
                      ) : (
                        <>Your target role is <b className="text-white">{data.career.target_role}</b>.</>
                      )}
                    </p>
                  ) : null}

                  <div className="mt-6 flex flex-wrap gap-3">
                    {!data.resume.exists ? (
                      <button onClick={() => navigate("/resume-upload")} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-lg shadow-indigo-950/30 transition hover:-translate-y-0.5 hover:bg-indigo-50">
                        <FileText size={16} /> Upload your resume
                      </button>
                    ) : data.roadmap.current_skill ? (
                      <button onClick={() => navigate("/roadmap")} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-lg shadow-indigo-950/30 transition hover:-translate-y-0.5 hover:bg-indigo-50">
                        <GraduationCap size={16} /> Continue: {data.roadmap.current_skill}
                      </button>
                    ) : (
                      <button onClick={() => navigate("/jobs")} className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-lg shadow-indigo-950/30 transition hover:-translate-y-0.5 hover:bg-indigo-50">
                        <BriefcaseBusiness size={16} /> Find jobs
                      </button>
                    )}
                    <button onClick={() => navigate("/jobs")} className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-white/15">
                      <Rocket size={16} /> {data.jobs.eligible} job{data.jobs.eligible === 1 ? "" : "s"} you're eligible for
                    </button>
                  </div>
                </div>

                {/* Readiness ring */}
                <div className="lg:col-span-2">
                  <div className="mx-auto flex max-w-sm flex-col items-center rounded-3xl bg-white/[0.07] p-5 ring-1 ring-white/15 backdrop-blur-md">
                    <MatchRing value={data.career.match_percentage}
                      label={`${data.career.match_percentage}% match for ${data.career.target_role || "your best role"}`} />
                    <p className="mt-3 text-center text-sm font-semibold">
                      {data.career.target_role || "Best matching role"}
                      {!data.career.target_saved && data.career.target_role && <span className="font-normal text-indigo-200"> (suggested)</span>}
                    </p>
                    {data.career.history.length >= 2 ? (
                      <div className="mt-3 w-full border-t border-white/10 pt-3">
                        <p className="mb-1 flex items-center justify-between text-[11px] text-indigo-200">
                          <span>Match trend</span>
                          <span className="flex items-center gap-1 font-semibold text-emerald-300">
                            <TrendingUp size={12} />
                            {data.career.history[0].match_percentage}% → {data.career.history[data.career.history.length - 1].match_percentage}%
                          </span>
                        </p>
                        <MatchTrend history={data.career.history} />
                      </div>
                    ) : (
                      <p className="mt-2 text-center text-[11px] text-indigo-200">Learn skills to watch this number grow.</p>
                    )}
                  </div>
                </div>
              </div>
            </section>

            {/* Stat tiles */}
            <section className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {[
                {
                  label: "ATS resume score",
                  value: data.resume.score != null ? data.resume.score : "—",
                  suffix: data.resume.score != null ? "/100" : "",
                  sub: data.resume.verdict || (data.resume.exists ? "Analyzed" : "No resume yet"),
                  progress: data.resume.score,
                  icon: FileText, tone: "from-sky-500 to-blue-600", bar: "bg-sky-500", path: "/resume-upload",
                },
                {
                  label: "Your skills",
                  value: data.career.skills_count,
                  sub: data.career.learning_count ? `${data.career.learning_count} in progress` : "from resume + learned",
                  icon: Target, tone: "from-violet-500 to-purple-600", path: "/skill-gap",
                },
                {
                  label: "Applications",
                  value: data.applications.total,
                  sub: data.applications.active ? `${data.applications.active} in progress` : "none in progress",
                  icon: Send, tone: "from-emerald-500 to-teal-600", path: "/jobs?tab=applications",
                },
                {
                  label: "Roadmap progress",
                  value: data.roadmap.progress_pct,
                  suffix: "%",
                  sub: `${data.roadmap.skills_completed}/${data.roadmap.skills_total} skills done`,
                  progress: data.roadmap.progress_pct,
                  icon: GraduationCap, tone: "from-amber-400 to-orange-500", bar: "bg-amber-500", path: "/roadmap",
                },
              ].map((s) => {
                const Icon = s.icon;
                return (
                  <button key={s.label} type="button" onClick={() => navigate(s.path)}
                    className="group relative flex flex-col justify-start overflow-hidden rounded-3xl border border-slate-200/70 bg-white p-5 text-left shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-[0_12px_30px_-12px_rgba(79,70,229,0.25)]">
                    <div className="flex items-center justify-between">
                      <span className={`flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md ${s.tone}`}><Icon size={18} /></span>
                      <ArrowRight size={15} className="text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-indigo-500" />
                    </div>
                    <p className="mt-4 text-3xl font-extrabold tracking-tight text-slate-900 tabular-nums">
                      {s.value}<span className="text-base font-semibold text-slate-400">{s.suffix}</span>
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-slate-700">{s.label}</p>
                    <p className="mt-0.5 text-xs text-slate-400">{s.sub}</p>
                    {s.progress != null && (
                      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                        <div className={`h-full rounded-full ${s.bar}`} style={{ width: `${Math.min(100, s.progress)}%` }} />
                      </div>
                    )}
                  </button>
                );
              })}
            </section>

            {data.jobs.closing_soon.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-4">
                <p className="flex items-center gap-3 text-sm text-amber-900">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700"><CalendarClock size={18} /></span>
                  <span>
                    <b>Closing soon:</b>{" "}
                    {data.jobs.closing_soon.map((j) => `${j.title} at ${j.company} (${j.days_left === 0 ? "today" : `${j.days_left}d left`})`).join(" · ")}
                  </span>
                </p>
                <button onClick={() => navigate("/jobs")} className="rounded-xl bg-amber-600 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-amber-700">Apply now</button>
              </div>
            )}

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Next steps */}
              <Card title="Your journey" subtitle={`${data.steps_done} of ${data.next_steps.length} steps done`} icon={Trophy}>
                <div className="mb-5 h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar"
                  aria-valuenow={data.steps_done} aria-valuemin={0} aria-valuemax={data.next_steps.length} aria-label="Setup progress">
                  <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500 transition-all" style={{ width: `${(100 * data.steps_done) / data.next_steps.length}%` }} />
                </div>
                <ol className="relative space-y-1">
                  {data.next_steps.map((step, i) => (
                    <li key={step.key} className="relative">
                      {/* line joining the step circles */}
                      {i < data.next_steps.length - 1 && <span aria-hidden="true" className={`absolute left-[21px] top-9 h-[calc(100%-20px)] w-px ${step.done ? "bg-emerald-200" : "bg-slate-200"}`} />}
                      <button type="button" onClick={() => navigate(step.path)}
                        className={`relative flex w-full items-start gap-3 rounded-2xl px-2.5 py-2.5 text-left transition ${step.done ? "hover:bg-slate-50" : "hover:bg-indigo-50/70"}`}>
                        {step.done
                          ? <CheckCircle2 size={22} className="mt-0.5 shrink-0 text-emerald-500" />
                          : <Circle size={22} className="mt-0.5 shrink-0 text-slate-300" />}
                        <span className="min-w-0 flex-1">
                          <span className={`block text-sm font-semibold ${step.done ? "text-slate-400 line-through decoration-slate-300" : "text-slate-800"}`}>{step.title}</span>
                          <span className="block truncate text-xs text-slate-500">{step.detail}</span>
                        </span>
                        {!step.done && <ArrowRight size={14} className="mt-1 text-indigo-400" />}
                      </button>
                    </li>
                  ))}
                </ol>
              </Card>

              {/* Recommended jobs */}
              <Card title="Recommended for you" subtitle="Openings from your placement cell that match your skills" icon={BriefcaseBusiness} className="lg:col-span-2"
                action={<LinkButton onClick={() => navigate("/jobs")}>All jobs</LinkButton>}>
                {data.jobs.recommended.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 p-8 text-center">
                    <BriefcaseBusiness className="mx-auto text-slate-300" size={28} />
                    <p className="mt-2 text-sm text-slate-500">
                      {data.resume.exists ? "No new openings you're eligible for right now — check back soon." : "Upload your resume to get matched with openings."}
                    </p>
                  </div>
                ) : (
                  <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {data.jobs.recommended.map((j) => {
                      const tone = j.match_percentage >= 85 ? "text-emerald-600 bg-emerald-50 ring-emerald-200"
                        : j.match_percentage >= 60 ? "text-indigo-600 bg-indigo-50 ring-indigo-200" : "text-amber-600 bg-amber-50 ring-amber-200";
                      return (
                        <li key={j.job_id}>
                          <button type="button" onClick={() => navigate("/jobs")}
                            className="group flex h-full w-full flex-col rounded-2xl border border-slate-200/70 p-4 text-left transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-[0_10px_24px_-12px_rgba(79,70,229,0.3)]">
                            <div className="flex items-start gap-3">
                              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${toneFor(j.company)}`}>{initialsOf(j.company)}</span>
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-bold text-slate-900 group-hover:text-indigo-700">{j.title}</p>
                                <p className="truncate text-xs text-slate-500">
                                  {j.company}
                                  {j.is_sample && <span className="ml-1 rounded bg-slate-100 px-1 text-[10px]">Sample</span>}
                                </p>
                              </div>
                              <span className={`shrink-0 rounded-xl px-2.5 py-1 text-xs font-bold ring-1 ${tone}`}>{j.match_percentage}%</span>
                            </div>
                            <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-slate-500">
                              <span className="inline-flex items-center gap-1"><BriefcaseBusiness size={11} />{j.job_type}</span>
                              <span className="inline-flex items-center gap-1"><MapPin size={11} />{j.location}</span>
                              {j.compensation && <span className="font-semibold text-slate-600">{j.compensation}</span>}
                            </div>
                            {j.missing_required.length > 0 && (
                              <div className="mt-3 flex flex-wrap items-center gap-1">
                                <span className="text-[11px] text-slate-400">To learn:</span>
                                {j.missing_required.slice(0, 3).map((m) => (
                                  <span key={m} className="rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">{m}</span>
                                ))}
                              </div>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>
            </div>

            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              {/* Applications */}
              <Card title="Applications" subtitle={data.applications.total ? `${data.applications.total} sent · ${data.applications.active} in progress` : "Track every application here"} icon={Send}
                action={data.applications.total > 0 && <LinkButton onClick={() => navigate("/jobs?tab=applications")}>Track all</LinkButton>}>
                {data.applications.recent.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-slate-200 p-6 text-center">
                    <Send className="mx-auto text-slate-300" size={24} />
                    <p className="mt-2 text-sm text-slate-500">You haven't applied anywhere yet.</p>
                    <button onClick={() => navigate("/jobs")} className="mt-3 rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700">Browse jobs</button>
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {data.applications.recent.map((a) => {
                      const st = STATUS_STYLES[a.status] || STATUS_STYLES.applied;
                      return (
                        <li key={a.application_id} className="flex items-center gap-3 rounded-2xl bg-slate-50/80 px-3 py-2.5">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${st.dot}`} aria-hidden="true" />
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-semibold text-slate-800">{a.title}</p>
                            <p className="truncate text-[11px] text-slate-500">{a.company} · applied {fmtDate(a.applied_at)}</p>
                          </div>
                          <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${st.pill}`}>{a.status_label}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </Card>

              {/* Skills to learn */}
              <Card title="Skills to learn next" subtitle="Biggest boost to your match first" icon={Sparkles}
                action={<LinkButton onClick={() => navigate("/skill-gap")}>Skill gap</LinkButton>}>
                {data.career.next_skills.length === 0 ? (
                  <p className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-700">You have every skill your target roles ask for. 🎉</p>
                ) : (
                  <ul className="space-y-3">
                    {data.career.next_skills.map((s) => {
                      const maxGain = Math.max(...data.career.next_skills.map((x) => x.target_gain || 0), 1);
                      return (
                        <li key={s.skill}>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-semibold text-slate-800">{s.skill}</span>
                            <span className="text-[11px] text-slate-500">
                              {s.target_gain > 0 && <b className="text-emerald-600">+{s.target_gain}% · </b>}~{s.weeks} wk{s.weeks === 1 ? "" : "s"}
                            </span>
                          </div>
                          {/* bar length = how much this skill raises the match */}
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                            <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-violet-500" style={{ width: `${Math.max(8, (100 * (s.target_gain || 0)) / maxGain)}%` }} />
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {data.resume.top_suggestion && (
                  <div className="mt-5 rounded-2xl bg-gradient-to-br from-indigo-50 to-violet-50 p-4 ring-1 ring-indigo-100">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-500">Resume tip</p>
                    <p className="mt-1 text-xs leading-relaxed text-slate-700">{data.resume.top_suggestion}</p>
                  </div>
                )}
              </Card>

              {/* Activity */}
              <Card title="Recent activity" subtitle="What you did lately" icon={CalendarClock}>
                {data.activity.length === 0 ? (
                  <p className="text-sm text-slate-500">Your activity will show up here.</p>
                ) : (
                  <ol className="relative space-y-4 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-slate-200">
                    {data.activity.map((a, i) => {
                      const Icon = ACTIVITY_ICONS[a.type] || Circle;
                      return (
                        <li key={i} className="relative">
                          <button type="button" onClick={() => navigate(a.path)} className="group flex w-full items-start gap-3 text-left">
                            <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white text-slate-500 ring-1 ring-slate-200 transition group-hover:text-indigo-600 group-hover:ring-indigo-200">
                              <Icon size={14} />
                            </span>
                            <span className="min-w-0 pt-0.5">
                              <span className="block text-xs leading-snug text-slate-700 group-hover:text-slate-900">{a.text}</span>
                              <span className="block text-[11px] text-slate-400">{timeAgo(a.at, now)}</span>
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ol>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </StudentLayout>
  );
}

export default StudentDashboard;
