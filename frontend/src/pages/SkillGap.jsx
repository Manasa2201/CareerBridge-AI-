import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import StudentLayout from "../components/StudentLayout.jsx";
import { apiRequest, getSession } from "../lib/api.js";
import {
  Target,
  BriefcaseBusiness,
  GraduationCap,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  TrendingUp,
  Lightbulb,
  X,
  Check,
  Plus,
  Clock,
  Layers,
  ExternalLink,
  Star,
  RefreshCw,
  History,
  ArrowDown,
  Trophy,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from "recharts";

const CHART_COLOR = "#4F46E5"; // validated: contrast >= 3:1 on white

const REASON_LABELS = {
  first_check: "First check",
  skill_added: "Skill added",
  skill_learned: "Finished learning a skill",
  skill_removed: "Skill removed",
  recalculated: "Resume updated",
};


const parseDate = (value) => (value ? new Date(value.replace(" ", "T")) : null);

const shortDate = (value) =>
  parseDate(value)?.toLocaleDateString(undefined, { day: "numeric", month: "short" }) ?? "";

const longDate = (value) =>
  parseDate(value)?.toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }) ?? "";

const matchTone = (pct, threshold = 85) =>
  pct >= threshold
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : pct >= 65
    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
    : "bg-amber-50 text-amber-700 border-amber-200";

// Colours for the ring / bars: green = Job Ready, indigo = getting close, amber = big gap.
const readinessTone = (pct, threshold = 85) =>
  pct >= threshold
    ? { from: "#34d399", to: "#059669", bar: "bg-emerald-500" }
    : pct >= 65
      ? { from: "#818cf8", to: "#7c3aed", bar: "bg-indigo-500" }
      : { from: "#fbbf24", to: "#ea580c", bar: "bg-amber-500" };

/** Circular match ring (SVG). `dark` = white text for the purple banner. */
function MatchRing({ pct, threshold, size = 160, dark = false, id, caption = "Job Readiness" }) {
  const r = 60;
  const c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, pct || 0));
  const tone = readinessTone(value, threshold);
  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={`${value}% match`}>
      <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={tone.from} />
            <stop offset="100%" stopColor={tone.to} />
          </linearGradient>
        </defs>
        <circle cx="75" cy="75" r={r} fill="none" stroke={dark ? "rgba(255,255,255,0.14)" : "#eef0f6"} strokeWidth="13" />
        <circle cx="75" cy="75" r={r} fill="none" stroke={`url(#${id})`} strokeWidth="13" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-4xl font-extrabold tabular-nums tracking-tight ${dark ? "text-white" : "text-slate-900"}`}>{value}%</span>
        <span className={`text-[11px] font-medium ${dark ? "text-indigo-200" : "text-slate-400"}`}>{caption}</span>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Progress chart: one series (match % over time) + Job Ready reference line
// ---------------------------------------------------------------------------
function ProgressTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const point = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 shadow-lg text-xs">
      <p className="font-bold text-slate-900">{point.match_percentage}% match</p>
      <p className="text-slate-500 mt-0.5">{REASON_LABELS[point.reason] || point.reason}</p>
      <p className="text-slate-400 mt-0.5">{longDate(point.recorded_at)}</p>
    </div>
  );
}

function ProgressChart({ points, threshold }) {
  const data = points.map((p, i) => ({ ...p, index: i }));
  return (
    <div>
      <div className="h-48" role="img" aria-label="Match percentage over time">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 10, right: 16, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="#EEF2F6" />
            <XAxis
              dataKey="index"
              tickFormatter={(i) => shortDate(data[i]?.recorded_at)}
              tick={{ fontSize: 11, fill: "#64748B" }}
              axisLine={{ stroke: "#E2E8F0" }}
              tickLine={false}
              interval="preserveStartEnd"
            />
            <YAxis
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              tick={{ fontSize: 11, fill: "#64748B" }}
              axisLine={false}
              tickLine={false}
              unit="%"
            />
            <ReferenceLine
              y={threshold}
              stroke="#94A3B8"
              strokeDasharray="4 4"
              label={{ value: "Job Ready", position: "insideTopRight", fontSize: 11, fill: "#64748B" }}
            />
            <Tooltip content={<ProgressTooltip />} cursor={{ stroke: "#CBD5E1" }} />
            <Line
              type="monotone"
              dataKey="match_percentage"
              stroke={CHART_COLOR}
              strokeWidth={2}
              dot={{ r: 4, fill: CHART_COLOR, stroke: "#fff", strokeWidth: 2 }}
              activeDot={{ r: 6, fill: CHART_COLOR, stroke: "#fff", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Table view of the same data (accessibility / exact values) */}
      <details className="mt-2 text-xs text-slate-500">
        <summary className="cursor-pointer select-none hover:text-slate-700">View as table</summary>
        <table className="mt-2 w-full text-left">
          <thead>
            <tr className="text-slate-400">
              <th className="py-1 font-semibold">Date</th>
              <th className="py-1 font-semibold">Match</th>
              <th className="py-1 font-semibold">Change</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p, i) => (
              <tr key={i} className="border-t border-slate-100 text-slate-600">
                <td className="py-1">{longDate(p.recorded_at)}</td>
                <td className="py-1 font-semibold">{p.match_percentage}%</td>
                <td className="py-1">{REASON_LABELS[p.reason] || p.reason}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  );
}

const DAY_MS = 24 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// "Best skills to learn next": exact gain from adding each skill
// ---------------------------------------------------------------------------
function RecommendationsCard({ items, targetTitle, busy, onStart, onLearned }) {
  return (
    <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6">
      <div className="flex items-center gap-2 mb-1">
        <div className="p-2 rounded-xl bg-indigo-50 text-indigo-600">
          <Sparkles size={18} />
        </div>
        <div>
          <h4 className="text-sm font-bold text-slate-800">Best skills to learn next</h4>
          <p className="text-[11px] text-slate-400">
            Ranked by how much each one raises your {targetTitle} match
          </p>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-500 mt-4">You already have every skill these roles ask for. 🎉</p>
      ) : (
        <ol className="mt-4 space-y-2">
          {items.map((item, index) => (
            <li
              key={item.skill}
              className="flex items-center gap-3 rounded-xl border border-slate-100 px-3 py-2.5 hover:border-indigo-100 transition"
            >
              <span className="w-6 h-6 shrink-0 rounded-lg bg-indigo-50 text-indigo-700 text-xs font-bold flex items-center justify-center">
                {index + 1}
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-800 flex items-center gap-2 flex-wrap">
                  {item.skill}
                  {item.is_core_for_target && (
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-50 text-amber-700">CORE</span>
                  )}
                </p>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  {item.target_gain > 0 ? (
                    <b className="text-emerald-600">+{item.target_gain}% {targetTitle}</b>
                  ) : (
                    <span>Not needed for {targetTitle}</span>
                  )}
                  {" · "}
                  <span title={item.role_titles.join(", ")}>
                    helps {item.roles_helped} of 6 roles
                  </span>
                  {" · "}~{item.weeks} wk{item.weeks === 1 ? "" : "s"}
                  {item.learn_url && (
                    <>
                      {" · "}
                      <a href={item.learn_url} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">
                        Learn
                      </a>
                    </>
                  )}
                </p>
              </div>
              {item.in_progress ? (
                <span className="shrink-0 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg bg-sky-50 text-sky-700">
                  Learning…
                </span>
              ) : (
                <div className="shrink-0 flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onStart(item.skill)}
                    disabled={busy}
                    className="px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold disabled:opacity-50"
                  >
                    Start
                  </button>
                  <button
                    type="button"
                    onClick={() => onLearned(item.skill)}
                    disabled={busy}
                    title={`I already know ${item.skill}`}
                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-600 text-[11px] font-semibold disabled:opacity-50"
                  >
                    I know it
                  </button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// "Currently learning": skills in progress with a time-based progress bar
// ---------------------------------------------------------------------------
function LearningCard({ items, now, busy, onFinish, onStop }) {
  return (
    <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6">
      <div className="flex items-center gap-2 mb-1">
        <div className="p-2 rounded-xl bg-sky-50 text-sky-600">
          <GraduationCap size={18} />
        </div>
        <div>
          <h4 className="text-sm font-bold text-slate-800">Currently learning ({items.length})</h4>
          <p className="text-[11px] text-slate-400">Counts toward your match once you mark it learned</p>
        </div>
      </div>

      {items.length === 0 ? (
        <p className="text-xs text-slate-500 mt-4 leading-relaxed">
          Nothing in progress. Click <b>Start</b> on a recommended skill to track your learning.
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {items.map((item) => {
            const started = parseDate(item.added_at);
            const days = started ? Math.max(0, Math.floor((now - started.getTime()) / DAY_MS)) : 0;
            const week = Math.floor(days / 7) + 1;
            const pct = Math.min(100, Math.round(((days + 1) / (item.weeks * 7)) * 100));
            const overdue = week > item.weeks;
            return (
              <li key={item.skill_id} className="rounded-xl border border-slate-100 p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-800">{item.skill_name}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Started {shortDate(item.added_at)} · week {week} of ~{item.weeks}
                      {overdue && <span className="text-amber-600"> · taking longer than usual</span>}
                      {item.learn_url && (
                        <>
                          {" · "}
                          <a href={item.learn_url} target="_blank" rel="noopener noreferrer" className="text-indigo-600 hover:underline">
                            Learn
                          </a>
                        </>
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onStop(item.skill_id)}
                    disabled={busy}
                    aria-label={`Stop tracking ${item.skill_name}`}
                    className="text-slate-300 hover:text-red-500 disabled:opacity-50"
                  >
                    <X size={15} />
                  </button>
                </div>
                <div
                  className="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${item.skill_name} time progress`}
                >
                  <div className="h-full rounded-full bg-sky-500" style={{ width: `${pct}%` }} />
                </div>
                <button
                  type="button"
                  onClick={() => onFinish(item.skill_id)}
                  disabled={busy}
                  className="mt-3 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  <CheckCircle2 size={14} />
                  Mark as learned
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// One missing skill with weeks estimate, learning link, Start and "I know this"
// ---------------------------------------------------------------------------
function MissingSkillRow({ item, tone, onLearned, onStart, isLearning, busy }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50/60 px-3 py-2.5 transition hover:border-slate-200 hover:bg-white">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-slate-800 truncate">{item.skill}</p>
        <p className="shrink-0 text-[11px] text-slate-400 flex items-center gap-2">
          <span className="inline-flex items-center gap-1 whitespace-nowrap">
            <Clock size={11} />~{item.weeks} wk{item.weeks === 1 ? "" : "s"}
          </span>
          {item.learn_url && (
            <a
              href={item.learn_url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 text-indigo-600 hover:underline"
            >
              Learn <ExternalLink size={10} />
            </a>
          )}
        </p>
      </div>
      <div className="mt-2 flex items-center justify-end gap-1.5">
        {isLearning ? (
          <span className="px-2 py-1.5 rounded-lg bg-sky-50 text-sky-700 text-[11px] font-semibold">Learning…</span>
        ) : (
          <button
            type="button"
            onClick={() => onStart(item.skill)}
            disabled={busy}
            title={`Start learning ${item.skill}`}
            className="px-2 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 text-[11px] font-semibold transition disabled:opacity-50"
          >
            Start
          </button>
        )}
        <button
          type="button"
          onClick={() => onLearned(item.skill)}
          disabled={busy}
          title={`Mark ${item.skill} as learned`}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition disabled:opacity-50 ${tone}`}
        >
          <Check size={12} />
          I know this
        </button>
      </div>
    </div>
  );
}

function SkillGap() {
  const navigate = useNavigate();

  const student = getSession();
  const studentId = student?.student_id;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [selectedRoleId, setSelectedRoleId] = useState(null);
  const [newSkillInput, setNewSkillInput] = useState("");
  const [now] = useState(() => Date.now()); // fixed "today" for learning progress bars


  // Keep the selected role if it still exists, otherwise show the target role.
  const applyPayload = (payload) => {
    setData(payload);
    setSelectedRoleId((current) =>
      current && payload.roles.some((r) => r.role_id === current) ? current : payload.target_role_id
    );
    if (payload.message) setNotice(payload.message);
  };

  // First load when the page opens.
  useEffect(() => {
    if (!studentId) return undefined;
    let cancelled = false;
    apiRequest("GET", `/api/students/${studentId}/skill-gap`)
      .then((payload) => {
        if (cancelled) return;
        setData(payload);
        setSelectedRoleId(payload.target_role_id);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  // Refresh / Retry buttons.
  const loadSkillGap = async () => {
    setLoading(true);
    setError("");
    try {
      applyPayload(await apiRequest("GET", `/api/students/${studentId}/skill-gap`));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  // Success messages disappear after a few seconds.
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(""), 3500);
    return () => clearTimeout(timer);
  }, [notice]);

  // All changes go through the backend, which recalculates and returns fresh data.
  const runAction = async (method, path, body) => {
    setBusy(true);
    setError("");
    try {
      applyPayload(await apiRequest(method, path, body));
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addSkill = (skillName) =>
    runAction("POST", `/api/students/${studentId}/skills`, { skill_name: skillName, status: "learned" });

  const startLearning = (skillName) =>
    runAction("POST", `/api/students/${studentId}/skills`, { skill_name: skillName, status: "learning" });

  const finishLearning = (skillId) =>
    runAction("PATCH", `/api/students/${studentId}/skills/${skillId}`, { status: "learned" });

  const handleAddCustomSkill = async (e) => {
    e.preventDefault();
    const value = newSkillInput.trim();
    if (!value) return;
    if (await addSkill(value)) setNewSkillInput("");
  };

  const removeSkill = (skillId) =>
    runAction("DELETE", `/api/students/${studentId}/skills/${skillId}`);

  const saveTargetRole = (roleId) =>
    runAction("PUT", `/api/students/${studentId}/target-role`, { role_id: roleId });

  const roles = data?.roles || [];
  const threshold = data?.job_ready_threshold ?? 85;
  const activeRole = roles.find((r) => r.role_id === selectedRoleId) || roles[0];
  const isTarget = activeRole && data?.target_role_saved && data.target_role_id === activeRole.role_id;
  const history = (activeRole && data?.history?.[activeRole.role_id]) || [];
  const firstPoint = history[0];
  const lastPoint = history[history.length - 1];
  const progressDelta = firstPoint && lastPoint ? lastPoint.match_percentage - firstPoint.match_percentage : 0;
  const steps = activeRole?.skills_to_job_ready || { core: 0, bonus: 0 };
  const stepsTotal = steps.core + steps.bonus;
  const suggestions = activeRole
    ? [...activeRole.missing_core, ...activeRole.missing_bonus]
    : [];
  const learningSkills = data?.learning_skills || [];
  const targetTitle = roles.find((r) => r.role_id === data?.target_role_id)?.title || "target role";

  return (
    <StudentLayout title="Skill Gap Tracker" breadcrumb="Workspace / Career Planning" maxWidth="max-w-[1450px]"
      actions={<button onClick={loadSkillGap} disabled={loading || busy} className="flex items-center gap-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} />Refresh</button>}>
      <div className="space-y-7">
          {/* Hero Banner */}
          <section className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#1b1f4b] via-[#312e81] to-[#6d28d9] p-6 md:p-9 text-white shadow-[0_20px_60px_-20px_rgba(76,29,149,0.55)]">
            {/* soft glowing shapes + dot pattern (decoration only) */}
            <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-fuchsia-400/25 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-indigo-400/25 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.08)_1px,transparent_0)] [background-size:22px_22px]" />

            <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-5">
              <div className="lg:col-span-3">
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100 ring-1 ring-white/15 backdrop-blur">
                  <Target size={13} /> Track your job readiness
                </span>
                {activeRole ? (
                  // The student's own gap for the selected role
                  <>
                    <h1 className="mt-4 text-3xl font-extrabold tracking-tight md:text-[42px] md:leading-[1.1]">
                      {stepsTotal === 0 ? "You're Job Ready" : "Your path to"} <span className="bg-gradient-to-r from-indigo-200 to-fuchsia-200 bg-clip-text text-transparent">{activeRole.title}</span>
                    </h1>
                    <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-indigo-50">
                      You have <b className="text-white">{activeRole.core_match}</b> core skills and{" "}
                      <b className="text-white">{activeRole.matched_bonus.length}/{activeRole.matched_bonus.length + activeRole.missing_bonus.length}</b> bonus skills for this role.{" "}
                      {stepsTotal === 0
                        ? <>Your skills meet the Job Ready level ({threshold}%) - start applying! 🎉</>
                        : <>Learn {steps.core > 0 && <b className="text-white">{steps.core} core</b>}{steps.core > 0 && steps.bonus > 0 && " + "}{steps.bonus > 0 && <b className="text-white">{steps.bonus} bonus</b>} skill{stepsTotal === 1 ? "" : "s"} - about <b className="text-white">{activeRole.weeks_to_job_ready} weeks</b> to reach Job Ready ({threshold}%).</>}
                    </p>
                    <div className="mt-6 flex flex-wrap gap-3">
                      <button type="button" onClick={() => document.getElementById("learn-next")?.scrollIntoView({ behavior: "smooth" })}
                        className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-lg shadow-indigo-950/30 transition hover:-translate-y-0.5 hover:bg-indigo-50">
                        <ArrowDown size={16} /> See what to learn next
                      </button>
                      <button type="button" onClick={() => navigate("/roadmap")}
                        className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-white/15">
                        <GraduationCap size={16} /> Open my roadmap
                      </button>
                    </div>
                  </>
                ) : (
                  // While loading / no data yet
                  <>
                    <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight md:text-[42px]">
                      Close the gap between your skills and your dream role
                    </h1>
                    <p className="mt-3 max-w-xl text-sm leading-relaxed text-indigo-100/80 md:text-base">
                      Your resume skills are compared with what each role requires. Mark skills as learned
                      and watch your readiness grow - every change is saved and tracked.
                    </p>
                  </>
                )}
              </div>

              {activeRole && (
                <div className="lg:col-span-2">
                  <div className="mx-auto flex max-w-sm flex-col items-center rounded-3xl bg-white/[0.07] p-5 ring-1 ring-white/15 backdrop-blur-md">
                    <MatchRing pct={activeRole.match_percentage} threshold={threshold} size={156} dark id="heroMatchGradient" caption="role match" />
                    {/* how far from the Job Ready line */}
                    <div className="mt-4 w-full">
                      <div className="flex justify-between text-[11px] text-indigo-200">
                        <span>Now {activeRole.match_percentage}%</span>
                        <span>Job Ready {threshold}%</span>
                      </div>
                      <div className="relative mt-1.5 h-2 rounded-full bg-white/15">
                        <div className="h-full rounded-full bg-gradient-to-r from-indigo-300 to-fuchsia-300" style={{ width: `${Math.min(100, activeRole.match_percentage)}%` }} />
                        <span aria-hidden="true" className="absolute -top-1 h-4 w-0.5 rounded bg-white" style={{ left: `${threshold}%` }} />
                      </div>
                    </div>
                    <div className="mt-4 grid w-full grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center">
                      {[
                        ["Your skills", data?.student_skills?.length || 0],
                        ["Core gaps", activeRole.missing_core.length],
                        ["Learning", learningSkills.length],
                      ].map(([label, value]) => (
                        <div key={label}>
                          <p className="text-xl font-extrabold tabular-nums">{value}</p>
                          <p className="text-[11px] text-indigo-200">{label}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Error */}
          {error && (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 text-red-700">
                <AlertCircle size={19} className="shrink-0 mt-0.5" />
                <p className="text-sm">{error}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!data && (
                  <button
                    onClick={loadSkillGap}
                    className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold"
                  >
                    Retry
                  </button>
                )}
                <button onClick={() => setError("")} aria-label="Dismiss" className="text-red-400 hover:text-red-600">
                  <X size={16} />
                </button>
              </div>
            </div>
          )}

          {/* Success notice */}
          {notice && (
            <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-emerald-700">
              <CheckCircle2 size={19} className="shrink-0" />
              <p className="text-sm">{notice}</p>
            </div>
          )}

          {/* Missing Resume Notice */}
          {!loading && data && !data.has_resume && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-amber-100 text-amber-800">
                  <AlertCircle size={20} />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-amber-900">No resume uploaded yet</h4>
                  <p className="text-xs text-amber-700 mt-0.5">
                    Upload your resume to import your skills automatically, or add skills manually below.
                  </p>
                </div>
              </div>
              <button
                onClick={() => navigate("/resume-upload")}
                className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold shadow-sm transition"
              >
                Upload Resume
              </button>
            </div>
          )}

          {/* Loading State */}
          {loading && !data && (
            <div className="bg-white rounded-3xl border border-slate-100 p-12 text-center shadow-sm">
              <Loader2 className="animate-spin text-indigo-600 mx-auto mb-3" size={32} />
              <p className="font-semibold text-slate-800 text-sm">Evaluating your skill gaps...</p>
            </div>
          )}

          {data && roles.length > 0 && activeRole && (
            <>
              {/* Role Selection Tabs */}
              <div>
                <div className="flex items-center justify-between mb-3 flex-wrap gap-2">
                  <h3 className="text-base font-bold text-slate-800">Choose a role to compare:</h3>
                  <span className="text-xs text-slate-500">Sorted by your best match</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                  {roles.map((role) => {
                    const isSelected = role.role_id === activeRole.role_id;
                    const isSavedTarget = data.target_role_saved && data.target_role_id === role.role_id;
                    return (
                      <button
                        key={role.role_id}
                        onClick={() => setSelectedRoleId(role.role_id)}
                        aria-pressed={isSelected}
                        className={`p-3.5 rounded-2xl border text-left transition-all duration-200 ${
                          isSelected
                            ? "bg-gradient-to-br from-indigo-50 to-white border-indigo-500 shadow-[0_10px_24px_-14px_rgba(79,70,229,0.5)] ring-2 ring-indigo-500/15"
                            : "bg-white border-slate-200/80 hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-sm"
                        }`}
                      >
                        <div className="flex items-center justify-between mb-2">
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${matchTone(role.match_percentage, threshold)}`}>
                            {role.match_percentage}% Match
                          </span>
                          {isSavedTarget && (
                            <Star size={14} className="text-amber-500 fill-amber-400" aria-label="Your target role" />
                          )}
                        </div>
                        <h4 className="text-xs font-bold text-slate-800 truncate">{role.title}</h4>
                        <p className="text-[10px] text-slate-400 mt-0.5 truncate">{role.category}</p>
                        {/* small bar = how close you are to this role */}
                        <div className="mt-2.5 h-1 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
                          <div className={`h-full rounded-full ${readinessTone(role.match_percentage, threshold).bar}`} style={{ width: `${role.match_percentage}%` }} />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Role Dashboard */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Score card */}
                <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6 flex flex-col items-center text-center">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-400">Role Match Score</span>

                  <div className="my-4">
                    <MatchRing pct={activeRole.match_percentage} threshold={threshold} id="cardMatchGradient" />
                  </div>

                  <div className={`px-3.5 py-1.5 rounded-full text-xs font-bold border ${matchTone(activeRole.match_percentage, threshold)}`}>
                    {activeRole.verdict}
                  </div>

                  {history.length >= 2 && progressDelta !== 0 && (
                    <p className={`mt-3 text-xs font-semibold flex items-center gap-1 ${progressDelta > 0 ? "text-emerald-600" : "text-slate-500"}`}>
                      <TrendingUp size={14} />
                      {progressDelta > 0 ? "+" : ""}
                      {progressDelta}% since {shortDate(firstPoint.recorded_at)}
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-3 w-full mt-5 pt-4 border-t border-slate-100 text-left">
                    <div className="p-2.5 rounded-xl bg-slate-50">
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Core skills</p>
                      <p className="text-sm font-bold text-slate-800 mt-0.5">{activeRole.core_match} matched</p>
                    </div>
                    <div className="p-2.5 rounded-xl bg-slate-50">
                      <p className="text-[10px] text-slate-400 font-bold uppercase">Bonus skills</p>
                      <p className="text-sm font-bold text-slate-800 mt-0.5">
                        {activeRole.matched_bonus.length}/{activeRole.matched_bonus.length + activeRole.missing_bonus.length} matched
                      </p>
                    </div>
                  </div>

                  <div className="w-full mt-3 p-3 rounded-xl bg-indigo-50/70 text-left">
                    {stepsTotal === 0 ? (
                      <p className="text-xs font-semibold text-emerald-700 flex items-center gap-1.5">
                        <CheckCircle2 size={14} /> You are Job Ready for this role!
                      </p>
                    ) : (
                      <>
                        <p className="text-[10px] text-indigo-500 font-bold uppercase">Path to Job Ready</p>
                        <p className="text-xs text-slate-700 mt-1 leading-relaxed">
                          Learn {steps.core > 0 && <b>{steps.core} core</b>}
                          {steps.core > 0 && steps.bonus > 0 && " + "}{steps.bonus > 0 && <b>{steps.bonus} bonus</b>} skill{stepsTotal === 1 ? "" : "s"} —
                          about <b>{activeRole.weeks_to_job_ready} weeks</b> of part-time study.
                        </p>
                      </>
                    )}
                  </div>
                </div>

                {/* Role details + progress */}
                <div className="lg:col-span-2 bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6 md:p-7 flex flex-col">
                  <div className="flex flex-wrap items-start justify-between gap-3 mb-3">
                    <div>
                      <span className="text-xs font-bold text-indigo-600 uppercase tracking-wider">{activeRole.category}</span>
                      <h2 className="text-2xl font-bold text-slate-900 mt-0.5">{activeRole.title}</h2>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isTarget ? (
                        <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 text-xs font-semibold">
                          <Star size={14} className="fill-amber-400 text-amber-500" />
                          Your target role
                        </span>
                      ) : (
                        <button
                          onClick={() => saveTargetRole(activeRole.role_id)}
                          disabled={busy}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-md shadow-indigo-100 transition disabled:opacity-60"
                        >
                          <Star size={14} />
                          Set as my target role
                        </button>
                      )}
                      <button
                        onClick={() => navigate("/roadmap")}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                      >
                        <GraduationCap size={15} />
                        View roadmap
                      </button>
                      <button
                        onClick={() => navigate("/jobs")}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition"
                      >
                        <BriefcaseBusiness size={15} />
                        View matching jobs
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-600 leading-relaxed">{activeRole.description}</p>

                  {/* Progress history */}
                  <div className="mt-5 pt-5 border-t border-slate-100 flex-1">
                    <div className="flex items-center gap-2 mb-2">
                      <History size={16} className="text-indigo-600" />
                      <h4 className="text-sm font-bold text-slate-800">Your progress for {activeRole.title}</h4>
                    </div>
                    {history.length >= 2 ? (
                      <ProgressChart points={history} threshold={threshold} />
                    ) : (
                      <p className="text-xs text-slate-500 leading-relaxed">
                        {history.length === 1
                          ? `Starting point saved: ${history[0].match_percentage}% on ${shortDate(history[0].recorded_at)}. `
                          : ""}
                        When you learn a skill, click <b>“I know this”</b> or add it below — your progress
                        will be charted here over time.
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* What to learn next + what is in progress */}
              <div id="learn-next" className="grid grid-cols-1 lg:grid-cols-5 gap-5 scroll-mt-24">
                <div className="lg:col-span-3">
                  <RecommendationsCard
                    items={data.recommendations || []}
                    targetTitle={targetTitle}
                    busy={busy}
                    onStart={startLearning}
                    onLearned={addSkill}
                  />
                </div>
                <div className="lg:col-span-2">
                  <LearningCard
                    items={learningSkills}
                    now={now}
                    busy={busy}
                    onFinish={finishLearning}
                    onStop={removeSkill}
                  />
                </div>
              </div>

              {/* Skill matrix */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
                {/* Matched */}
                <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-emerald-50 text-emerald-600">
                        <CheckCircle2 size={18} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-800">Skills You Have</h4>
                        <p className="text-[11px] text-slate-400">Required by this role</p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg">
                      {activeRole.total_matched}
                    </span>
                  </div>

                  {activeRole.total_matched > 0 ? (
                    <div className="space-y-3">
                      {activeRole.matched_core.length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Core</p>
                          <div className="flex flex-wrap gap-2">
                            {activeRole.matched_core.map((skill) => (
                              <span key={skill} className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-700 text-xs font-semibold">
                                <Check size={13} />
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {activeRole.matched_bonus.length > 0 && (
                        <div>
                          <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Bonus</p>
                          <div className="flex flex-wrap gap-1.5">
                            {activeRole.matched_bonus.map((skill) => (
                              <span key={skill} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-50 border border-purple-100 text-purple-700 text-xs font-medium">
                                <Check size={12} />
                                {skill}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic">No matching skills yet.</p>
                  )}
                </div>

                {/* Missing core */}
                <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-amber-50 text-amber-600">
                        <AlertCircle size={18} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-800">Critical Skill Gaps</h4>
                        <p className="text-[11px] text-slate-400">Must-have skills · learn these first</p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg">
                      {activeRole.missing_core.length} missing
                    </span>
                  </div>

                  {activeRole.missing_core_details.length > 0 ? (
                    <div className="space-y-2">
                      {activeRole.missing_core_details.map((item) => (
                        <MissingSkillRow
                          key={item.skill}
                          item={item}
                          busy={busy}
                          onLearned={addSkill}
                          onStart={startLearning}
                          isLearning={item.in_progress}
                          tone="bg-amber-100 hover:bg-amber-200 text-amber-800"
                        />
                      ))}
                    </div>
                  ) : (
                    <div className="flex flex-col items-center rounded-2xl bg-gradient-to-br from-emerald-50 to-teal-50 px-4 py-8 text-center ring-1 ring-emerald-100">
                      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-emerald-600 shadow-sm"><Trophy size={22} /></span>
                      <p className="mt-3 text-sm font-bold text-emerald-800">All core skills covered 🎉</p>
                      <p className="mt-1 text-xs text-emerald-700">You have every must-have skill. Bonus skills will make you stand out.</p>
                    </div>
                  )}
                </div>

                {/* Missing bonus */}
                <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6">
                  <div className="flex items-center justify-between mb-4">
                    <div className="flex items-center gap-2">
                      <div className="p-2 rounded-xl bg-purple-50 text-purple-600">
                        <Layers size={18} />
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-slate-800">Bonus Skills to Explore</h4>
                        <p className="text-[11px] text-slate-400">Give you a competitive edge</p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-purple-700 bg-purple-50 px-2.5 py-1 rounded-lg">
                      {activeRole.missing_bonus.length}
                    </span>
                  </div>

                  {activeRole.missing_bonus_details.length > 0 ? (
                    <div className="space-y-2">
                      {activeRole.missing_bonus_details.map((item) => (
                        <MissingSkillRow
                          key={item.skill}
                          item={item}
                          busy={busy}
                          onLearned={addSkill}
                          onStart={startLearning}
                          isLearning={item.in_progress}
                          tone="bg-purple-100 hover:bg-purple-200 text-purple-800"
                        />
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500">You have every bonus skill for this role.</p>
                  )}
                </div>
              </div>

              {/* Recommended projects */}
              <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6">
                <div className="flex items-center gap-2 mb-3">
                  <Lightbulb size={18} className="text-indigo-600" />
                  <h4 className="text-sm font-bold text-slate-800">Projects that prove these skills</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {activeRole.recommended_projects?.map((proj, idx) => (
                    <div key={proj} className="flex items-start gap-2.5 text-xs text-slate-700 bg-slate-50 p-3 rounded-xl border border-slate-100">
                      <span className="font-bold text-indigo-600 mt-0.5">0{idx + 1}.</span>
                      <span className="leading-relaxed font-medium">{proj}</span>
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}

          {/* Skills inventory */}
          {data && (
            <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6 md:p-7">
              <div className="flex flex-wrap items-start justify-between gap-4 mb-5">
                <div>
                  <h4 className="text-base font-bold text-slate-800">
                    Your Skills ({data.student_skills.length})
                  </h4>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Learned something new? Add it — every role's match is recalculated and saved.
                  </p>
                </div>

                <form onSubmit={handleAddCustomSkill} className="flex items-center gap-2">
                  <label htmlFor="new-skill" className="sr-only">Skill name</label>
                  <input
                    id="new-skill"
                    type="text"
                    list="skill-suggestions"
                    value={newSkillInput}
                    onChange={(e) => setNewSkillInput(e.target.value)}
                    maxLength={60}
                    placeholder="e.g. Docker, TypeScript..."
                    className="px-4 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500 bg-slate-50/50 w-56"
                  />
                  <datalist id="skill-suggestions">
                    {suggestions.map((s) => (
                      <option key={s} value={s} />
                    ))}
                  </datalist>
                  <button
                    type="submit"
                    disabled={busy || !newSkillInput.trim()}
                    className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold transition inline-flex items-center gap-1 shadow-sm disabled:opacity-50"
                  >
                    {busy ? <Loader2 size={14} className="animate-spin" /> : <Plus size={14} />}
                    Add Skill
                  </button>
                </form>
              </div>

              <div className="space-y-4">
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400 mb-2">
                    Added by you ({data.manual_skills.length})
                  </p>
                  {data.manual_skills.length > 0 ? (
                    <div className="flex flex-wrap gap-2">
                      {data.manual_skills.map((s) => (
                        <span
                          key={s.skill_id}
                          title={s.added_at ? `Added ${longDate(s.added_at)}` : undefined}
                          className="inline-flex items-center gap-1.5 pl-3 pr-1.5 py-1 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 text-xs font-semibold"
                        >
                          {s.skill_name}
                          {s.also_in_resume && <span className="text-[10px] font-normal text-indigo-400">(also in resume)</span>}
                          <button
                            type="button"
                            onClick={() => removeSkill(s.skill_id)}
                            disabled={busy}
                            aria-label={`Remove ${s.skill_name}`}
                            className="p-0.5 rounded hover:bg-indigo-100 text-indigo-400 hover:text-red-500 disabled:opacity-50"
                          >
                            <X size={13} />
                          </button>
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">Nothing added yet.</p>
                  )}
                </div>

                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400 mb-2 flex items-center gap-1.5">
                    <Sparkles size={11} />
                    From your resume ({data.resume_skills.length})
                    {data.resume_file_name && <span className="normal-case font-normal">· {data.resume_file_name}</span>}
                  </p>
                  {data.resume_skills.length > 0 ? (
                    <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto pt-1">
                      {data.resume_skills.map((s) => (
                        <span key={s} className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 text-xs font-medium">
                          {s}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      No resume skills yet — upload your resume in the Resume Analyzer.
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Footer */}
        </div>
    </StudentLayout>
  );
}

export default SkillGap;
