import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import StudentLayout from "../components/StudentLayout.jsx";
import { apiRequest, getSession } from "../lib/api.js";
import {
  AlertCircle,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Flag,
  Hammer,
  Loader2,
  RefreshCw,
  Rocket,
  Sparkles,
  TrendingUp,
  Trophy,
  Undo2,
  X,
} from "lucide-react";



const parseDate = (value) => (value ? new Date(String(value).replace(" ", "T").slice(0, 10) + "T00:00:00") : null);
const fmt = (value, withYear = false) =>
  parseDate(value)?.toLocaleDateString(undefined, { day: "numeric", month: "short", ...(withYear ? { year: "numeric" } : {}) }) ?? "";

/** Circular progress ring (SVG) used in the banner. */
function ProgressRing({ pct, size = 150 }) {
  const r = 60;
  const c = 2 * Math.PI * r;
  const value = Math.max(0, Math.min(100, pct || 0));
  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={`Roadmap ${value}% done`}>
      <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90">
        <defs>
          <linearGradient id="roadmapRing" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#c7d2fe" />
            <stop offset="100%" stopColor="#f0abfc" />
          </linearGradient>
        </defs>
        <circle cx="75" cy="75" r={r} fill="none" stroke="rgba(255,255,255,0.14)" strokeWidth="13" />
        <circle cx="75" cy="75" r={r} fill="none" stroke="url(#roadmapRing)" strokeWidth="13" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - value / 100)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-4xl font-extrabold tabular-nums tracking-tight">{value}%</span>
        <span className="text-[11px] font-medium text-indigo-200">roadmap done</span>
      </div>
    </div>
  );
}

const PRIORITY = {
  core: { label: "Core", tone: "bg-amber-50 text-amber-700 border-amber-200" },
  bonus: { label: "Bonus", tone: "bg-violet-50 text-violet-700 border-violet-200" },
  optional: { label: "Stretch", tone: "bg-slate-100 text-slate-600 border-slate-200" },
};

// ---------------------------------------------------------------------------
// One step of the roadmap
// ---------------------------------------------------------------------------
function RoadmapStep({ item, isOpen, onToggleOpen, onToggleTopic, onKnowIt, onUndo, pendingTopic, busy, isLast }) {
  const completed = item.status === "completed";
  const inProgress = item.status === "in_progress";
  const prio = PRIORITY[item.priority];
  const days = item.remaining_days ?? item.planned_days;

  return (
    <li className="relative pl-12">
      {/* Rail */}
      {!isLast && <span className={`absolute left-[19px] top-10 bottom-0 w-0.5 ${completed ? "bg-emerald-300" : "bg-slate-200"}`} aria-hidden="true" />}
      {/* Marker */}
      <span
        className={`absolute left-0 top-3 w-10 h-10 rounded-full border-2 flex items-center justify-center text-sm font-bold ${
          completed
            ? "bg-gradient-to-br from-emerald-400 to-emerald-600 border-transparent text-white shadow-md shadow-emerald-200"
            : inProgress
            ? "bg-gradient-to-br from-indigo-500 to-violet-600 border-transparent text-white shadow-lg shadow-indigo-300 ring-4 ring-indigo-100"
            : "bg-white border-slate-200 text-slate-400"
        }`}
        aria-hidden="true"
      >
        {completed ? <Check size={18} /> : item.step}
      </span>

      <div className={`rounded-3xl border bg-white transition ${inProgress ? "border-indigo-200 ring-4 ring-indigo-50 shadow-[0_14px_34px_-16px_rgba(79,70,229,0.45)]" : "border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] hover:border-indigo-200"}`}>
        <button
          type="button"
          onClick={onToggleOpen}
          aria-expanded={isOpen}
          className="w-full text-left p-4 md:p-5 flex items-start gap-3"
        >
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className={`font-bold ${completed ? "text-slate-500" : "text-slate-900"}`}>{item.skill}</h3>
              <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded border ${prio.tone}`}>{prio.label}</span>
              {inProgress && <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700">IN PROGRESS</span>}
            </div>
            <p className="text-xs text-slate-500 mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
              {completed ? (
                <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                  <CheckCircle2 size={13} /> Completed{item.learned_at ? ` on ${fmt(item.learned_at, true)}` : ""}
                </span>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1">
                    <CalendarDays size={13} /> {fmt(item.start_date)} – {fmt(item.end_date)}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock size={13} /> {days} day{days === 1 ? "" : "s"}{inProgress ? " left" : ""}
                  </span>
                  {item.match_after != null && (
                    <span className="font-semibold text-emerald-600">→ {item.match_after}% match</span>
                  )}
                </>
              )}
            </p>
            {!completed && (
              <div className="mt-2.5 flex items-center gap-2">
                <div
                  className="h-1.5 flex-1 max-w-[220px] rounded-full bg-slate-100 overflow-hidden"
                  role="progressbar"
                  aria-valuenow={item.progress_pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${item.skill} progress`}
                >
                  <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-300" style={{ width: `${item.progress_pct}%` }} />
                </div>
                <span className="text-[11px] text-slate-500">{item.topics_done}/{item.topics.length} topics</span>
              </div>
            )}
          </div>
          <ChevronDown size={18} className={`text-slate-400 shrink-0 mt-1 transition-transform ${isOpen ? "rotate-180" : ""}`} />
        </button>

        {isOpen && (
          <div className="px-4 md:px-5 pb-5 border-t border-slate-100 pt-4 space-y-4">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-2">Topics</p>
              <ul className="space-y-1.5">
                {item.topics.map((topic) => {
                  const checked = completed || topic.done;
                  const pending = pendingTopic === `${item.skill}:${topic.key}`;
                  return (
                    <li key={topic.key}>
                      <label className={`flex items-start gap-3 rounded-xl px-3 py-2 cursor-pointer transition ${checked ? "bg-emerald-50/60" : "hover:bg-slate-50"}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={completed || busy}
                          onChange={(e) => onToggleTopic(item.skill, topic.key, e.target.checked)}
                          className="mt-0.5 w-4 h-4 accent-emerald-600"
                        />
                        <span className={`text-sm flex-1 ${checked ? "text-slate-500 line-through decoration-slate-300" : "text-slate-700"}`}>
                          {topic.title}
                        </span>
                        {pending && <Loader2 size={14} className="animate-spin text-slate-400 mt-0.5" />}
                      </label>
                    </li>
                  );
                })}
              </ul>
            </div>

            <div className="rounded-xl bg-indigo-50/60 border border-indigo-100 p-3 flex gap-2.5">
              <Hammer size={16} className="text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <p className="text-xs font-bold text-slate-800">Mini project</p>
                <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{item.project}</p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {item.learn_url && (
                <a href={item.learn_url} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-semibold shadow-md shadow-indigo-200">
                  Start learning <ExternalLink size={13} />
                </a>
              )}
              {completed ? (
                item.skill_id && (
                  <button type="button" onClick={() => onUndo(item)} disabled={busy}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold disabled:opacity-50">
                    <Undo2 size={13} /> Mark as not finished
                  </button>
                )
              ) : (
                <button type="button" onClick={() => onKnowIt(item)} disabled={busy}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-600 text-xs font-semibold disabled:opacity-50">
                  <Check size={13} /> I already know this
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </li>
  );
}

function Milestone({ date, isReady }) {
  return (
    <li className="relative pl-12">
      <span className="absolute left-0 top-2 w-10 h-10 rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white flex items-center justify-center shadow-lg shadow-emerald-200 ring-4 ring-emerald-100" aria-hidden="true">
        <Trophy size={18} />
      </span>
      <div className="rounded-3xl border border-emerald-200 bg-gradient-to-r from-emerald-50 via-teal-50 to-white px-5 py-4 shadow-[0_10px_30px_-18px_rgba(5,150,105,0.5)]">
        <p className="text-sm font-bold text-emerald-800">🎯 Job Ready milestone</p>
        <p className="text-xs text-emerald-700 mt-0.5">
          {isReady ? "You've reached it — start applying!" : `Projected for ${fmt(date, true)} if you keep this pace.`}
        </p>
      </div>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
function LearningRoadmap() {
  const navigate = useNavigate();

  const student = getSession();
  const [today] = useState(() => Date.now()); // for "Job Ready in N days"
  const studentId = student?.student_id;

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pendingTopic, setPendingTopic] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [expanded, setExpanded] = useState({});
  const [showStretch, setShowStretch] = useState(false);


  useEffect(() => {
    if (!studentId) return undefined;
    let cancelled = false;
    apiRequest("GET", `/api/students/${studentId}/roadmap`)
      .then((payload) => !cancelled && setData(payload))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  useEffect(() => {
    if (!notice) return undefined;
    const t = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(t);
  }, [notice]);

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      setData(await apiRequest("GET", `/api/students/${studentId}/roadmap`));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      const payload = await action();
      if (payload?.items) setData(payload);
      else setData(await apiRequest("GET", `/api/students/${studentId}/roadmap`));
      if (payload?.message && payload.message !== "Progress saved.") setNotice(payload.message);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Tick a topic: update the checkbox instantly, then sync with the server.
  const toggleTopic = async (skill, topicKey, done) => {
    setPendingTopic(`${skill}:${topicKey}`);
    setData((prev) => ({
      ...prev,
      items: prev.items.map((it) =>
        it.skill !== skill
          ? it
          : {
              ...it,
              topics: it.topics.map((t) => (t.key === topicKey ? { ...t, done } : t)),
              topics_done: it.topics_done + (done ? 1 : -1),
              progress_pct: Math.round((100 * (it.topics_done + (done ? 1 : -1))) / it.topics.length),
            }
      ),
    }));
    const ok = await run(() =>
      apiRequest("POST", `/api/students/${studentId}/roadmap/topics`, { skill, topic_key: topicKey, done })
    );
    if (!ok) await refresh();
    setPendingTopic(null);
  };

  const knowIt = (item) =>
    run(async () => {
      const res = await apiRequest("POST", `/api/students/${studentId}/skills`, { skill_name: item.skill, status: "learned" });
      return { message: res.message };
    });

  const undo = (item) =>
    run(async () => {
      const res = await apiRequest("PATCH", `/api/students/${studentId}/skills/${item.skill_id}`, { status: "learning" });
      return { message: res.message };
    });

  const updateSettings = (body) => run(() => apiRequest("PUT", `/api/students/${studentId}/roadmap`, body));

  const items = data?.items || [];
  const planItems = items.filter((i) => i.priority !== "optional");
  const stretchItems = items.filter((i) => i.priority === "optional");
  const isOpen = (item) => expanded[item.skill] ?? item.skill === data?.current_skill;
  const toggleOpen = (item) => setExpanded((prev) => ({ ...prev, [item.skill]: !isOpen(item) }));
  const milestoneAfter = data?.job_ready_after_skill;
  const summary = data?.summary;

  const renderStep = (item, list, idx) => (
    <RoadmapStep
      key={item.skill}
      item={item}
      isOpen={isOpen(item)}
      onToggleOpen={() => toggleOpen(item)}
      onToggleTopic={toggleTopic}
      onKnowIt={knowIt}
      onUndo={undo}
      pendingTopic={pendingTopic}
      busy={busy}
      isLast={idx === list.length - 1 && !(milestoneAfter === item.skill)}
    />
  );

  return (
    <StudentLayout title="Learning Roadmap" breadcrumb="Workspace / Career Planning" maxWidth="max-w-[1100px]"
      actions={<button onClick={refresh} disabled={loading || busy} className="flex items-center gap-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} />Refresh</button>}>
      <div className="space-y-6">
          {error && (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 text-red-700"><AlertCircle size={19} className="shrink-0 mt-0.5" /><p className="text-sm">{error}</p></div>
              <div className="flex items-center gap-2 shrink-0">
                {!data && <button onClick={refresh} className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold">Retry</button>}
                <button onClick={() => setError("")} aria-label="Dismiss" className="text-red-400 hover:text-red-600"><X size={16} /></button>
              </div>
            </div>
          )}
          {notice && (
            <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-emerald-700">
              <CheckCircle2 size={19} className="shrink-0" /><p className="text-sm">{notice}</p>
            </div>
          )}

          {loading && !data && (
            <div className="bg-white rounded-3xl border border-slate-200/70 p-12 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
              <Loader2 className="animate-spin text-indigo-600 mx-auto mb-3" size={30} />
              <p className="text-sm font-semibold text-slate-700">Building your roadmap...</p>
            </div>
          )}

          {data && (
            <>
              {/* Plan header */}
              <section className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#1b1f4b] via-[#312e81] to-[#6d28d9] p-6 md:p-9 text-white shadow-[0_20px_60px_-20px_rgba(76,29,149,0.55)]">
                {/* soft glowing shapes + dot pattern (decoration only) */}
                <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-fuchsia-400/25 blur-3xl" />
                <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-indigo-400/25 blur-3xl" />
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.08)_1px,transparent_0)] [background-size:22px_22px]" />
                <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-5">
                  <div className="lg:col-span-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100 ring-1 ring-white/15 backdrop-blur">
                      <Sparkles size={13} /> Your learning roadmap
                    </span>
                    <h1 className="mt-4 text-3xl font-extrabold tracking-tight md:text-[42px] md:leading-[1.1]">
                      Your path to <span className="bg-gradient-to-r from-indigo-200 to-fuchsia-200 bg-clip-text text-transparent">{data.role.title}</span>
                    </h1>
                    <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-indigo-50">
                      {data.is_job_ready ? (
                        <>You're already Job Ready at <b className="text-white">{data.current_match}%</b>. Keep going with the stretch skills to stand out.</>
                      ) : data.job_ready_date ? (
                        <>You're at <b className="text-white">{data.current_match}%</b>. At {data.hours_per_week} hours a week you'll be <b className="text-white">Job Ready by {fmt(data.job_ready_date, true)}</b>.</>
                      ) : (
                        <>You're at <b className="text-white">{data.current_match}%</b>. Complete the steps below to close your skill gaps.</>
                      )}
                    </p>
                    {/* change the target role or weekly study hours - dates are recalculated */}
                    <div className="mt-6 flex flex-wrap gap-3">
                      <label className="text-xs">
                        <span className="mb-1 block font-medium text-indigo-200">Target role</span>
                        <select
                          value={data.role.role_id}
                          disabled={busy}
                          onChange={(e) => updateSettings({ role_id: e.target.value })}
                          className="rounded-xl bg-white/10 px-3 py-2.5 text-sm text-white ring-1 ring-white/20 backdrop-blur focus:outline-none focus:ring-2 focus:ring-white/50 [&>option]:text-slate-900"
                        >
                          {data.roles.map((r) => (
                            <option key={r.role_id} value={r.role_id}>{r.title} ({r.match_percentage}%)</option>
                          ))}
                        </select>
                      </label>
                      <label className="text-xs">
                        <span className="mb-1 block font-medium text-indigo-200">Study pace</span>
                        <select
                          value={data.hours_per_week}
                          disabled={busy}
                          onChange={(e) => updateSettings({ hours_per_week: Number(e.target.value) })}
                          className="rounded-xl bg-white/10 px-3 py-2.5 text-sm text-white ring-1 ring-white/20 backdrop-blur focus:outline-none focus:ring-2 focus:ring-white/50 [&>option]:text-slate-900"
                        >
                          {[...new Set([...data.pace_options, data.hours_per_week])].sort((a, b) => a - b).map((h) => (
                            <option key={h} value={h}>{h} hours / week</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>

                  <div className="lg:col-span-2">
                    <div className="mx-auto flex max-w-sm flex-col items-center rounded-3xl bg-white/[0.07] p-5 ring-1 ring-white/15 backdrop-blur-md">
                      <ProgressRing pct={summary.progress_pct} />
                      {/* countdown to the Job Ready date */}
                      {(() => {
                        const daysLeft = data.job_ready_date ? Math.max(0, Math.ceil((parseDate(data.job_ready_date) - today) / 86_400_000)) : null;
                        return (
                          <p className="mt-3 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold ring-1 ring-white/15">
                            {data.is_job_ready ? "You're Job Ready 🎉" : daysLeft != null ? `Job Ready in ${daysLeft} day${daysLeft === 1 ? "" : "s"}` : "Keep learning to set a date"}
                          </p>
                        );
                      })()}
                      <div className="mt-4 w-full">
                        <div className="flex justify-between text-[11px] text-indigo-200">
                          <span>Match now {data.current_match}%</span>
                          <span>Job Ready {data.job_ready_threshold}%</span>
                        </div>
                        <div className="relative mt-1.5 h-2 rounded-full bg-white/15">
                          <div className="h-full rounded-full bg-gradient-to-r from-indigo-300 to-fuchsia-300" style={{ width: `${Math.min(100, data.current_match)}%` }} />
                          <span aria-hidden="true" className="absolute -top-1 h-4 w-0.5 rounded bg-white" style={{ left: `${data.job_ready_threshold}%` }} />
                        </div>
                      </div>
                      <div className="mt-4 grid w-full grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center">
                        {[
                          ["Topics", `${summary.topics_done}/${summary.topics_total}`],
                          ["Skills", `${summary.skills_completed}/${summary.skills_total}`],
                          ["Hours/wk", data.hours_per_week],
                        ].map(([label, value]) => (
                          <div key={label}>
                            <p className="text-lg font-extrabold tabular-nums">{value}</p>
                            <p className="text-[11px] text-indigo-200">{label}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </section>

              {!data.has_resume && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
                  <p className="text-sm text-amber-800 flex items-center gap-2"><AlertCircle size={18} /> Upload your resume so skills you already have are skipped.</p>
                  <button onClick={() => navigate("/resume-upload")} className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold">Upload Resume</button>
                </div>
              )}

              {/* Progress tiles */}
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white rounded-3xl border border-slate-200/70 p-5 col-span-2 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
                  <div className="flex items-center justify-between">
                    <p className="flex items-center gap-2 text-xs font-semibold text-slate-500"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white shadow-md"><TrendingUp size={15} /></span>Roadmap progress</p>
                    <p className="text-xs text-slate-400">{summary.topics_done}/{summary.topics_total} topics</p>
                  </div>
                  <p className="text-3xl font-extrabold tracking-tight text-slate-900 mt-2 tabular-nums">{summary.progress_pct}%</p>
                  <div className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuenow={summary.progress_pct} aria-valuemin={0} aria-valuemax={100} aria-label="Roadmap progress">
                    <div className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-violet-500 transition-all duration-500" style={{ width: `${summary.progress_pct}%` }} />
                  </div>
                </div>
                <div className="bg-white rounded-3xl border border-slate-200/70 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
                  <p className="flex items-center gap-2 text-xs font-semibold text-slate-500"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white shadow-md"><CheckCircle2 size={15} /></span>Skills completed</p>
                  <p className="text-3xl font-extrabold tracking-tight text-slate-900 mt-2 tabular-nums">{summary.skills_completed}<span className="text-base text-slate-400 font-semibold">/{summary.skills_total}</span></p>
                  <p className="text-[11px] text-slate-400 mt-1">core + bonus steps</p>
                </div>
                <div className="bg-white rounded-3xl border border-slate-200/70 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
                  <p className="flex items-center gap-2 text-xs font-semibold text-slate-500"><span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-md"><Rocket size={15} /></span>Up next</p>
                  <p className="text-xl font-extrabold text-slate-900 mt-2 truncate">{data.current_skill || "All done 🎉"}</p>
                  {data.finish_date && <p className="text-[11px] text-slate-400 mt-1">Plan ends {fmt(data.finish_date, true)}</p>}
                </div>
              </section>

              {/* Timeline */}
              {planItems.length === 0 ? (
                <div className="bg-white rounded-3xl border border-slate-200/70 p-10 text-center shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
                  <Rocket className="mx-auto text-emerald-500 mb-2" size={30} />
                  <p className="text-sm font-semibold text-slate-700">You already have every core and bonus skill for {data.role.title}.</p>
                  <button onClick={() => navigate("/jobs")} className="mt-3 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">Find matching jobs</button>
                </div>
              ) : (
                <section>
                  <div className="flex items-center gap-2 mb-4">
                    <Flag size={16} className="text-indigo-600" />
                    <h2 className="text-base font-bold text-slate-800">Your plan</h2>
                    <span className="text-xs text-slate-400">· tick topics as you learn — dates update automatically</span>
                  </div>
                  <ol className="space-y-4">
                    {planItems.map((item, idx) => (
                      <FragmentWithMilestone key={item.skill} show={milestoneAfter === item.skill} date={data.job_ready_date}>
                        {renderStep(item, planItems, idx)}
                      </FragmentWithMilestone>
                    ))}
                    {data.is_job_ready && <Milestone isReady />}
                  </ol>
                </section>
              )}

              {stretchItems.length > 0 && (
                <section>
                  <button type="button" onClick={() => setShowStretch((v) => !v)} aria-expanded={showStretch}
                    className="flex w-full items-center gap-2 rounded-2xl border border-slate-200/70 bg-white px-4 py-3 text-left text-sm font-bold text-slate-700 transition hover:border-indigo-200 hover:text-indigo-700 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
                    <ChevronDown size={16} className={`transition-transform ${showStretch ? "rotate-180" : ""}`} />
                    Stretch goals ({stretchItems.length}) — optional skills that make you stand out
                  </button>
                  {showStretch && (
                    <ol className="space-y-4 mt-4">
                      {stretchItems.map((item, idx) => (
                        <FragmentWithMilestone key={item.skill} show={milestoneAfter === item.skill} date={data.job_ready_date}>
                          {renderStep(item, stretchItems, idx)}
                        </FragmentWithMilestone>
                      ))}
                    </ol>
                  )}
                </section>
              )}
            </>
          )}

        </div>
    </StudentLayout>
  );
}

function FragmentWithMilestone({ show, date, children }) {
  return (
    <>
      {children}
      {show && <Milestone date={date} />}
    </>
  );
}

export default LearningRoadmap;
