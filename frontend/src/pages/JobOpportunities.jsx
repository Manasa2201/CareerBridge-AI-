import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import StudentLayout from "../components/StudentLayout.jsx";
import AssessmentRunner from "../components/AssessmentRunner.jsx";
import { apiRequest, getSession, initialsOf } from "../lib/api.js";
import {
  AlertCircle,
  ArrowRight,
  Bookmark,
  BookmarkCheck,
  BriefcaseBusiness,
  Building2,
  CalendarClock,
  Check,
  CheckCircle2,
  Circle,
  ClipboardList,
  Clock,
  Lock,
  FileText,
  HelpCircle,
  IndianRupee,
  Loader2,
  MapPin,
  RefreshCw,
  Search,
  Send,
  Users,
  X,
  XCircle,
  Sparkles,
  Trophy,
} from "lucide-react";

const COVER_NOTE_MAX = 1000;


const parseDate = (value) => (value ? new Date(String(value).replace(" ", "T")) : null);
const formatDate = (value, withTime = false) =>
  parseDate(value)?.toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  }) ?? "";

const matchTone = (pct) =>
  pct >= 85
    ? "bg-emerald-50 text-emerald-700 border-emerald-200"
    : pct >= 60
    ? "bg-indigo-50 text-indigo-700 border-indigo-200"
    : "bg-amber-50 text-amber-700 border-amber-200";

const STATUS_STYLES = {
  applied: "bg-sky-50 text-sky-700 border-sky-200",
  shortlisted: "bg-indigo-50 text-indigo-700 border-indigo-200",
  interview: "bg-violet-50 text-violet-700 border-violet-200",
  offered: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-slate-100 text-slate-600 border-slate-200",
  withdrawn: "bg-slate-100 text-slate-500 border-slate-200",
};

const STAGE_LABELS = ["Applied", "Shortlisted", "Interview", "Offer"];

function deadlineLabel(job) {
  if (!job.is_open) return { text: "Closed", tone: "text-slate-400" };
  if (job.days_left === 0) return { text: "Closes today", tone: "text-red-600" };
  if (job.days_left === 1) return { text: "Closes tomorrow", tone: "text-red-600" };
  if (job.days_left <= 7) return { text: `Closes in ${job.days_left} days`, tone: "text-amber-600" };
  return { text: `Apply by ${formatDate(job.apply_deadline)}`, tone: "text-slate-500" };
}

function CompanyAvatar({ name }) {
  return (
    <div className="w-11 h-11 shrink-0 rounded-xl bg-gradient-to-br from-indigo-50 to-violet-100 text-indigo-700 font-bold text-sm flex items-center justify-center border border-indigo-100">
      {initialsOf(name)}
    </div>
  );
}

function StatusBadge({ status, label }) {
  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full border text-[11px] font-bold ${STATUS_STYLES[status] || STATUS_STYLES.applied}`}>
      {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// Job card (list item)
// ---------------------------------------------------------------------------
function JobCard({ job, onOpen, onToggleSave, busy }) {
  const deadline = deadlineLabel(job);
  const application = job.application && job.application.status !== "withdrawn" ? job.application : null;
  return (
    <article
      className={`group bg-white rounded-3xl border border-slate-200/70 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-[0_14px_32px_-14px_rgba(79,70,229,0.35)] ${
        job.is_open ? "" : "opacity-75"
      }`}
    >
      <div className="flex items-start gap-3">
        <CompanyAvatar name={job.company} />
        <div className="flex-1 min-w-0">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => onOpen(job.job_id)}
                className="text-left text-[15px] font-bold text-slate-900 hover:text-indigo-700 leading-snug"
              >
                {job.title}
              </button>
              <p className="text-sm text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                {job.company}
                {job.is_sample && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-500" title="Demo posting until the placement cell publishes real openings">
                    Sample
                  </span>
                )}
                {job.source && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-sky-50 text-sky-700" title="Real opening found by your placement cell">
                    via {job.source}
                  </span>
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onToggleSave(job)}
              disabled={busy}
              aria-label={job.saved ? `Remove ${job.title} from saved` : `Save ${job.title}`}
              aria-pressed={job.saved}
              className={`p-2 rounded-lg transition disabled:opacity-50 ${
                job.saved ? "text-indigo-600 bg-indigo-50" : "text-slate-400 hover:text-indigo-600 hover:bg-slate-50"
              }`}
            >
              {job.saved ? <BookmarkCheck size={18} /> : <Bookmark size={18} />}
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1"><BriefcaseBusiness size={13} />{job.job_type}{job.duration ? ` · ${job.duration}` : ""}</span>
            <span className="inline-flex items-center gap-1"><MapPin size={13} />{job.location}{job.work_mode !== job.location ? ` · ${job.work_mode}` : ""}</span>
            {job.compensation && <span className="inline-flex items-center gap-1"><IndianRupee size={13} />{job.compensation.replace("₹", "")}</span>}
            <span className={`inline-flex items-center gap-1 font-medium ${deadline.tone}`}><CalendarClock size={13} />{deadline.text}</span>
          </div>

          <div className="mt-3 flex flex-wrap gap-1.5">
            {job.required_skills.map((skill) => {
              const have = job.match.matched_required.includes(skill);
              return (
                <span
                  key={skill}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium border ${
                    have ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-white text-slate-500 border-slate-200"
                  }`}
                >
                  {have ? <Check size={11} /> : <Circle size={9} />}
                  {skill}
                </span>
              );
            })}
          </div>

          {/* match bar: how many of the required skills you already have */}
          <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-slate-100" aria-hidden="true">
            <div className={`h-full rounded-full ${job.match.percentage >= 85 ? "bg-emerald-500" : job.match.percentage >= 60 ? "bg-indigo-500" : "bg-amber-500"}`}
              style={{ width: `${job.match.percentage}%` }} />
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${matchTone(job.match.percentage)}`}>
                {job.match.percentage}% skill match
              </span>
              {job.content_fit && (
                <span
                  className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-violet-200 bg-violet-50 text-violet-700"
                  title="NLP: how similar your projects and experience are to this job's description"
                >
                  {job.content_fit.percentage}% profile fit
                </span>
              )}
              {job.assessment?.required && (
                job.assessment.status === "passed" ? (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 inline-flex items-center gap-1"
                    title="You passed this job's screening test">
                    <CheckCircle2 size={12} /> Test passed {job.assessment.passed_score}%
                  </span>
                ) : (
                  <span className="text-xs font-semibold px-2.5 py-1 rounded-lg border border-sky-200 bg-sky-50 text-sky-700 inline-flex items-center gap-1"
                    title={`Pass a ${job.assessment.questions}-question test (${job.assessment.pass_percentage}% target) to apply`}>
                    <ClipboardList size={12} /> Test required · {job.assessment.pass_percentage}%
                  </span>
                )
              )}
            </div>

            {application ? (
              <div className="flex items-center gap-2">
                <StatusBadge status={application.status} label={application.status_label} />
                <button type="button" onClick={() => onOpen(job.job_id)} className="text-xs font-semibold text-indigo-600 hover:underline">
                  View
                </button>
              </div>
            ) : !job.is_open ? (
              <span className="text-xs font-semibold text-slate-400">Applications closed</span>
            ) : job.eligibility.eligible ? (
              <button
                type="button"
                onClick={() => onOpen(job.job_id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-xs font-semibold shadow-md shadow-indigo-200 transition group-hover:translate-x-0.5"
              >
                View & Apply <ArrowRight size={14} />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onOpen(job.job_id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-amber-200 bg-amber-50 text-amber-800 text-xs font-semibold"
                title={job.eligibility.reasons.join(" · ")}
              >
                <AlertCircle size={14} /> Not eligible yet
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Job details drawer with apply form
// ---------------------------------------------------------------------------
function JobDrawer({ job, onClose, onApply, onToggleSave, onTakeTest, busy, navigate, goToApplications }) {
  const [coverNote, setCoverNote] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const application = job.application && job.application.status !== "withdrawn" ? job.application : null;
  const deadline = deadlineLabel(job);

  const submit = async (e) => {
    e.preventDefault();
    if (!confirming) {
      setConfirming(true);
      return;
    }
    const ok = await onApply(job, coverNote);
    if (ok) {
      setCoverNote("");
      setConfirming(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label={`${job.title} at ${job.company}`}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative w-full max-w-2xl h-full bg-white shadow-2xl overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-100 px-6 py-5">
          <div className="flex items-start gap-3">
            <CompanyAvatar name={job.company} />
            <div className="flex-1 min-w-0">
              <h2 className="text-xl font-bold text-slate-900 leading-snug">{job.title}</h2>
              <p className="text-sm text-slate-500 mt-0.5 flex items-center gap-1.5">
                <Building2 size={14} /> {job.company}
              </p>
            </div>
            <button type="button" onClick={() => onToggleSave(job)} disabled={busy} aria-label={job.saved ? "Remove from saved" : "Save job"}
              className={`p-2 rounded-lg ${job.saved ? "text-indigo-600 bg-indigo-50" : "text-slate-400 hover:bg-slate-50"}`}>
              {job.saved ? <BookmarkCheck size={19} /> : <Bookmark size={19} />}
            </button>
            <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-lg text-slate-400 hover:bg-slate-50 hover:text-slate-700">
              <X size={20} />
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1"><BriefcaseBusiness size={13} />{job.job_type}{job.duration ? ` · ${job.duration}` : ""}</span>
            <span className="inline-flex items-center gap-1"><MapPin size={13} />{job.location}{job.work_mode !== job.location ? ` · ${job.work_mode}` : ""}</span>
            {job.compensation && <span className="inline-flex items-center gap-1"><IndianRupee size={13} />{job.compensation.replace("₹", "")}</span>}
            <span className="inline-flex items-center gap-1"><Users size={13} />{job.openings} opening{job.openings === 1 ? "" : "s"}</span>
            <span className={`inline-flex items-center gap-1 font-medium ${deadline.tone}`}><CalendarClock size={13} />{deadline.text}</span>
          </div>
        </div>

        <div className="px-6 py-6 space-y-6">
          {job.is_sample && (
            <p className="text-xs text-slate-500 bg-slate-50 border border-slate-100 rounded-xl p-3">
              This is a <b>sample posting</b> from a fictional company, shown until your placement cell publishes real openings.
            </p>
          )}

          {job.apply_url && (
            <section className="rounded-2xl border border-sky-100 bg-sky-50/60 p-4">
              <p className="text-sm text-slate-700">
                Your placement cell found this real opening{job.source ? <> on <b>{job.source}</b></> : null}. Apply on the company's site,
                then press <b>Apply now</b> below so the placement cell can track and support your application.
              </p>
              <a href={job.apply_url} target="_blank" rel="noopener noreferrer"
                className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold">
                Apply on company site <ArrowRight size={14} />
              </a>
            </section>
          )}

          {/* NLP profile fit */}
          {job.content_fit && (
            <section className="rounded-2xl border border-violet-100 bg-violet-50/40 p-4">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-bold text-slate-800">Profile fit (NLP)</h3>
                <span className="text-xs font-bold px-2.5 py-1 rounded-lg border border-violet-200 bg-white text-violet-700">
                  {job.content_fit.percentage}% · {job.content_fit.label}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-2 leading-relaxed">
                Natural language processing compared the <b>meaning</b> of your projects and experience with this
                job's description and responsibilities — even where different words are used.
              </p>
            </section>
          )}

          {/* Match summary */}
          <section className="rounded-2xl border border-slate-100 p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-bold text-slate-800">Your skill match</h3>
              <span className={`text-xs font-bold px-2.5 py-1 rounded-lg border ${matchTone(job.match.percentage)}`}>
                {job.match.percentage}%
              </span>
            </div>
            <div className="mt-3 space-y-3">
              <div>
                <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Required</p>
                <div className="flex flex-wrap gap-1.5">
                  {job.required_skills.map((s) => {
                    const have = job.match.matched_required.includes(s);
                    return (
                      <span key={s} className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs font-medium border ${have ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-amber-50 text-amber-800 border-amber-200"}`}>
                        {have ? <Check size={12} /> : <XCircle size={12} />}
                        {s}
                      </span>
                    );
                  })}
                </div>
              </div>
              {job.preferred_skills.length > 0 && (
                <div>
                  <p className="text-[10px] font-bold uppercase text-slate-400 mb-1.5">Nice to have</p>
                  <div className="flex flex-wrap gap-1.5">
                    {job.preferred_skills.map((s) => {
                      const have = job.match.matched_preferred.includes(s);
                      return (
                        <span key={s} className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs border ${have ? "bg-emerald-50 text-emerald-700 border-emerald-100" : "bg-white text-slate-500 border-slate-200"}`}>
                          {have && <Check size={12} />}
                          {s}
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}
              {job.match.missing_required.length > 0 && (
                <button type="button" onClick={() => navigate("/skill-gap")} className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1">
                  Plan how to learn {job.match.missing_required.slice(0, 2).join(" & ")} in the Skill Gap Tracker <ArrowRight size={12} />
                </button>
              )}
            </div>
          </section>

          {/* About */}
          <section>
            <h3 className="text-sm font-bold text-slate-800 mb-2">About the role</h3>
            <p className="text-sm text-slate-600 leading-relaxed">{job.description}</p>
            {job.responsibilities.length > 0 && (
              <ul className="mt-3 space-y-1.5">
                {job.responsibilities.map((r) => (
                  <li key={r} className="flex gap-2 text-sm text-slate-600">
                    <span className="mt-2 w-1.5 h-1.5 rounded-full bg-indigo-400 shrink-0" />
                    {r}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Eligibility */}
          <section>
            <h3 className="text-sm font-bold text-slate-800 mb-2">Eligibility</h3>
            <ul className="space-y-2">
              {job.eligibility.checks.map((c) => (
                <li key={c.label} className="flex items-start gap-2.5 text-sm">
                  {c.unknown ? (
                    <HelpCircle size={17} className="text-slate-400 shrink-0 mt-0.5" />
                  ) : c.ok ? (
                    <CheckCircle2 size={17} className="text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle size={17} className="text-red-500 shrink-0 mt-0.5" />
                  )}
                  <span>
                    <span className="font-semibold text-slate-800">{c.label}</span>
                    <span className="text-slate-500"> — {c.detail}</span>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* Apply */}
          <section className="rounded-2xl border border-indigo-100 bg-indigo-50/40 p-5">
            {application ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-slate-800">You applied on {formatDate(application.applied_at)}</p>
                  <p className="text-xs text-slate-500 mt-1">Current status:</p>
                  <div className="mt-1"><StatusBadge status={application.status} label={application.status_label} /></div>
                </div>
                <button type="button" onClick={goToApplications} className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold">
                  Track application <ArrowRight size={14} />
                </button>
              </div>
            ) : !job.is_open ? (
              <p className="text-sm font-semibold text-slate-500">Applications for this opening are closed.</p>
            ) : !job.eligibility.eligible ? (
              <div>
                <p className="text-sm font-bold text-slate-800">You can't apply yet</p>
                <ul className="mt-2 space-y-1 text-sm text-slate-600">
                  {job.eligibility.reasons.map((r) => <li key={r}>• {r}</li>)}
                </ul>
                {job.eligibility.reasons.some((r) => r.toLowerCase().includes("resume")) && (
                  <button type="button" onClick={() => navigate("/resume-upload")} className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">
                    <FileText size={14} /> Upload resume
                  </button>
                )}
              </div>
            ) : job.assessment?.required && job.assessment.status !== "passed" ? (
              <TestStep test={job.assessment} onTakeTest={() => onTakeTest(job)} />
            ) : (
              <form onSubmit={submit}>
                {job.assessment?.required && (
                  <p className="mb-3 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-lg p-2.5 inline-flex items-center gap-1.5">
                    <CheckCircle2 size={14} /> Step 1 done: you passed the screening test with {job.assessment.passed_score}%. Step 2: apply.
                  </p>
                )}
                <label htmlFor="cover-note" className="text-sm font-bold text-slate-800">
                  Why are you a good fit? <span className="font-normal text-slate-400">(optional)</span>
                </label>
                <textarea
                  id="cover-note"
                  value={coverNote}
                  onChange={(e) => {
                    setCoverNote(e.target.value.slice(0, COVER_NOTE_MAX));
                    setConfirming(false);
                  }}
                  rows={4}
                  placeholder="Mention a project or experience that matches this role..."
                  className="mt-2 w-full px-3.5 py-3 text-sm rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
                />
                <div className="flex items-center justify-between mt-1 text-[11px] text-slate-400">
                  <span>Your latest resume will be attached automatically.</span>
                  <span>{coverNote.length}/{COVER_NOTE_MAX}</span>
                </div>
                {confirming && (
                  <p className="mt-3 text-xs text-indigo-800 bg-indigo-100/60 rounded-lg p-2.5">
                    Send your application to <b>{job.company}</b> for <b>{job.title}</b>? Click again to confirm.
                  </p>
                )}
                <button
                  type="submit"
                  disabled={busy}
                  className="mt-3 w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold shadow-md shadow-indigo-100 disabled:opacity-60"
                >
                  {busy ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
                  {confirming ? "Confirm & submit application" : "Apply now"}
                </button>
              </form>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Screening test step (shown in the drawer before the apply form)
// ---------------------------------------------------------------------------
function TestStep({ test, onTakeTest }) {
  const when = test.next_attempt_at
    ? new Date(test.next_attempt_at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })
    : "";
  const last = test.last_result;
  return (
    <div>
      <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">Step 1 of 2 · Screening test</p>
      <p className="mt-1 text-sm font-bold text-slate-800">Pass the test to unlock the Apply button</p>
      <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
        {[
          [`${test.questions}`, "questions"],
          [`${test.time_limit_minutes} min`, "time limit"],
          [`${test.pass_percentage}%`, "target marks"],
          [`${test.attempts_left}/${test.max_attempts}`, "attempts left"],
        ].map(([v, l]) => (
          <div key={l} className="rounded-xl bg-white border border-indigo-100 p-2.5 text-center">
            <p className="text-base font-extrabold text-slate-900">{v}</p>
            <p className="text-[10px] text-slate-500">{l}</p>
          </div>
        ))}
      </div>
      {last && (
        <p className="mt-3 text-xs text-slate-600 bg-white border border-slate-100 rounded-lg p-2.5">
          Last attempt: <b>{last.score_percentage}%</b> ({last.correct_count}/{last.total_questions}) — target {last.pass_percentage}%.
        </p>
      )}
      {test.status === "in_progress" ? (
        <button type="button" onClick={onTakeTest} disabled={!test.can_resume}
          className="mt-3 w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-sm font-semibold disabled:opacity-50">
          <Clock size={16} /> Continue your test (timer is running)
        </button>
      ) : test.can_start ? (
        <button type="button" onClick={onTakeTest}
          className="mt-3 w-full inline-flex items-center justify-center gap-2 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-sm font-semibold shadow-md shadow-indigo-100">
          <ClipboardList size={16} /> {last ? "Retake the test" : "Take the test"}
        </button>
      ) : (
        <p className="mt-3 text-sm text-slate-700 bg-white border border-slate-200 rounded-xl p-3 flex gap-2">
          <Lock size={16} className="text-slate-400 shrink-0 mt-0.5" />
          <span>{test.status === "waiting" ? <>You can retake the test on <b>{when}</b>.</> : test.reason}</span>
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Application tracker card
// ---------------------------------------------------------------------------
function ApplicationCard({ app, onWithdraw, onOpenJob, busy }) {
  const [confirmWithdraw, setConfirmWithdraw] = useState(false);
  const ended = app.status === "rejected" || app.status === "withdrawn";
  const currentStage = app.stage_index ?? -1;

  return (
    <article className="bg-white rounded-3xl border border-slate-200/70 p-5 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
      <div className="flex items-start gap-3">
        <CompanyAvatar name={app.job.company} />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <button type="button" onClick={() => onOpenJob(app.job.job_id)} className="text-[15px] font-bold text-slate-900 hover:text-indigo-700 text-left">
                {app.job.title}
              </button>
              <p className="text-sm text-slate-500">{app.job.company} · {app.job.job_type} · {app.job.location}</p>
            </div>
            <StatusBadge status={app.status} label={app.status_label} />
          </div>

          <p className="text-xs text-slate-400 mt-2">
            Applied {formatDate(app.applied_at)}
            {app.match_percentage != null && <> · {app.match_percentage}% skill match when you applied</>}
          </p>

          {/* Stepper */}
          {!ended ? (
            <ol className="mt-4 grid grid-cols-4 gap-2" aria-label="Application progress">
              {STAGE_LABELS.map((label, i) => {
                const done = i <= currentStage;
                return (
                  <li key={label} className="flex flex-col gap-1.5">
                    <div className={`h-2 rounded-full ${done ? (app.status === "offered" ? "bg-gradient-to-r from-emerald-400 to-emerald-600" : "bg-gradient-to-r from-indigo-500 to-violet-500") : "bg-slate-100"}`} />
                    <span className={`text-[11px] font-semibold ${done ? "text-slate-800" : "text-slate-400"}`}>
                      {done && <Check size={11} className="inline mr-0.5" />}
                      {label}
                    </span>
                  </li>
                );
              })}
            </ol>
          ) : (
            <p className="mt-3 text-xs text-slate-500 bg-slate-50 rounded-lg p-2.5">
              {app.status === "withdrawn"
                ? "You withdrew this application. You can apply again while the opening is still open."
                : "This application was not taken forward. Keep building your skills — new openings are added regularly."}
            </p>
          )}

          {/* Timeline */}
          <details className="mt-4 group">
            <summary className="cursor-pointer select-none text-xs font-semibold text-indigo-600 hover:underline">
              Timeline ({app.events.length})
            </summary>
            <ol className="mt-3 border-l-2 border-slate-100 ml-1.5 space-y-3">
              {app.events.map((e, i) => (
                <li key={i} className="pl-4 relative">
                  <span className="absolute -left-[7px] top-1 w-3 h-3 rounded-full bg-white border-2 border-indigo-400" />
                  <p className="text-xs font-semibold text-slate-800">{e.label}</p>
                  <p className="text-[11px] text-slate-400">{formatDate(e.created_at, true)}{e.note ? ` · ${e.note}` : ""}</p>
                </li>
              ))}
            </ol>
            {app.cover_note && (
              <div className="mt-3 text-xs text-slate-600 bg-slate-50 rounded-lg p-3">
                <p className="font-semibold text-slate-700 mb-1">Your note</p>
                <p className="whitespace-pre-wrap">{app.cover_note}</p>
              </div>
            )}
          </details>

          {app.can_withdraw && (
            <div className="mt-4 flex items-center gap-2">
              {confirmWithdraw ? (
                <>
                  <span className="text-xs text-slate-600">Withdraw this application?</span>
                  <button type="button" disabled={busy} onClick={() => onWithdraw(app.application_id)} className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold disabled:opacity-50">
                    Yes, withdraw
                  </button>
                  <button type="button" onClick={() => setConfirmWithdraw(false)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold">
                    Keep it
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setConfirmWithdraw(true)} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-500 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600">
                  <XCircle size={13} /> Withdraw application
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
function JobOpportunities() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const student = getSession();
  const studentId = student?.student_id;

  const tab = ["browse", "applications", "saved"].includes(searchParams.get("tab")) ? searchParams.get("tab") : "browse";

  const [jobsData, setJobsData] = useState(null);
  const [appsData, setAppsData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [openJobId, setOpenJobId] = useState(null);
  const [testJobId, setTestJobId] = useState(null);    // job whose screening test is open

  const [query, setQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  const [modeFilter, setModeFilter] = useState("all");
  const [locationFilter, setLocationFilter] = useState("all");
  const [eligibleOnly, setEligibleOnly] = useState(false);
  const [sortBy, setSortBy] = useState("match");


  // First load
  useEffect(() => {
    if (!studentId) return undefined;
    let cancelled = false;
    Promise.all([
      apiRequest("GET", `/api/students/${studentId}/jobs`),
      apiRequest("GET", `/api/students/${studentId}/applications`),
    ])
      .then(([jobs, apps]) => {
        if (cancelled) return;
        setJobsData(jobs);
        setAppsData(apps);
      })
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

  // Live updates: new postings and status changes by the placement cell appear without refreshing.
  useEffect(() => {
    if (!studentId) return undefined;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      Promise.all([
        apiRequest("GET", `/api/students/${studentId}/jobs`),
        apiRequest("GET", `/api/students/${studentId}/applications`),
      ])
        .then(([jobs, apps]) => {
          setJobsData(jobs);
          setAppsData(apps);
        })
        .catch(() => {});
    }, 30000);
    return () => clearInterval(timer);
  }, [studentId]);

  const reload = async () => {
    const [jobs, apps] = await Promise.all([
      apiRequest("GET", `/api/students/${studentId}/jobs`),
      apiRequest("GET", `/api/students/${studentId}/applications`),
    ]);
    setJobsData(jobs);
    setAppsData(apps);
  };

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const run = async (action, successMessage) => {
    setBusy(true);
    setError("");
    try {
      const result = await action();
      await reload();
      setNotice(result?.message || successMessage || "");
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const applyToJob = (job, coverNote) =>
    run(() => apiRequest("POST", `/api/students/${studentId}/jobs/${job.job_id}/apply`, { cover_note: coverNote || null }));

  const toggleSave = (job) =>
    run(() => apiRequest(job.saved ? "DELETE" : "POST", `/api/students/${studentId}/jobs/${job.job_id}/save`));

  const withdraw = (applicationId) =>
    run(() => apiRequest("POST", `/api/students/${studentId}/applications/${applicationId}/withdraw`));

  const setTab = (next) => setSearchParams(next === "browse" ? {} : { tab: next });

  const jobs = useMemo(() => jobsData?.jobs || [], [jobsData]);
  const locations = useMemo(() => [...new Set(jobs.map((j) => j.location))].sort(), [jobs]);

  const filteredJobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = jobs.filter((j) => {
      if (!j.is_open) return false;
      if (typeFilter !== "all" && j.job_type !== typeFilter) return false;
      if (modeFilter !== "all" && j.work_mode !== modeFilter) return false;
      if (locationFilter !== "all" && j.location !== locationFilter) return false;
      if (eligibleOnly && !j.eligibility.eligible) return false;
      if (q) {
        const hay = [j.title, j.company, j.location, ...j.required_skills, ...j.preferred_skills].join(" ").toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const sorters = {
      match: (a, b) => b.match.percentage - a.match.percentage || a.days_left - b.days_left,
      newest: (a, b) => String(b.posted_at).localeCompare(String(a.posted_at)) || b.job_id - a.job_id,
      deadline: (a, b) => a.days_left - b.days_left,
    };
    return [...list].sort(sorters[sortBy]);
  }, [jobs, query, typeFilter, modeFilter, locationFilter, eligibleOnly, sortBy]);

  const savedJobs = jobs.filter((j) => j.saved);
  const openJob = jobs.find((j) => j.job_id === openJobId) || null;
  const testJob = jobs.find((j) => j.job_id === testJobId) || null;
  const filtersActive = query || typeFilter !== "all" || modeFilter !== "all" || locationFilter !== "all" || eligibleOnly;
  const clearFilters = () => {
    setQuery("");
    setTypeFilter("all");
    setModeFilter("all");
    setLocationFilter("all");
    setEligibleOnly(false);
  };

  const counts = jobsData?.counts || { open: 0, eligible: 0, applied: 0, saved: 0 };
  const applications = appsData?.applications || [];
  const activeApplications = applications.filter((a) => !a.is_final || a.status === "offered");

  const selectClass = "px-3 py-2 text-xs rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500";

  return (
    <StudentLayout title="Job Opportunities" breadcrumb="Workspace / Placements" maxWidth="max-w-[1300px]"
      actions={<button onClick={refresh} disabled={loading || busy} className="flex items-center gap-2 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition disabled:opacity-50"><RefreshCw size={14} className={loading ? "animate-spin" : ""} />Refresh</button>}>
      <div className="space-y-6">
          {/* Welcome banner: best match + application pipeline */}
          {jobsData && (() => {
            const firstName = (student?.full_name || "Student").split(" ")[0];
            const topMatch = [...jobs]
              .filter((j) => j.is_open && j.eligibility.eligible && !(j.application && j.application.status !== "withdrawn"))
              .sort((a, b) => b.match.percentage - a.match.percentage)[0];
            const summary = appsData?.summary || {};
            return (
              <section className="relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#1b1f4b] via-[#312e81] to-[#6d28d9] p-6 md:p-9 text-white shadow-[0_20px_60px_-20px_rgba(76,29,149,0.55)]">
                <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-fuchsia-400/25 blur-3xl" />
                <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-indigo-400/25 blur-3xl" />
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.08)_1px,transparent_0)] [background-size:22px_22px]" />
                <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-5">
                  <div className="lg:col-span-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100 ring-1 ring-white/15 backdrop-blur">
                      <Sparkles size={13} /> From your placement cell
                    </span>
                    <h1 className="mt-4 text-3xl font-extrabold tracking-tight md:text-[42px] md:leading-[1.1]">
                      Jobs for you, <span className="bg-gradient-to-r from-indigo-200 to-fuchsia-200 bg-clip-text text-transparent">{firstName}</span>
                    </h1>
                    <p className="mt-4 max-w-xl text-[15px] leading-relaxed text-indigo-50">
                      <b className="text-white">{counts.open}</b> open opportunit{counts.open === 1 ? "y" : "ies"} - you're eligible for <b className="text-white">{counts.eligible}</b>.
                      {topMatch && <> Your best match is <b className="text-white">{topMatch.title}</b> at {topMatch.company} (<b className="text-white">{topMatch.match.percentage}%</b>).</>}
                    </p>
                    <div className="mt-6 flex flex-wrap gap-3">
                      {topMatch && (
                        <button type="button" onClick={() => setOpenJobId(topMatch.job_id)}
                          className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-lg shadow-indigo-950/30 transition hover:-translate-y-0.5 hover:bg-indigo-50">
                          <Trophy size={16} /> View best match
                        </button>
                      )}
                      <button type="button" onClick={() => setTab("applications")}
                        className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-white/15">
                        <Send size={16} /> Track my applications
                      </button>
                    </div>
                  </div>
                  <div className="lg:col-span-2">
                    {/* application pipeline: how far your applications have gone */}
                    <div className="mx-auto max-w-sm rounded-3xl bg-white/[0.07] p-5 ring-1 ring-white/15 backdrop-blur-md">
                      <p className="text-sm font-semibold">Your application pipeline</p>
                      <ol className="mt-4 grid grid-cols-4 gap-2 text-center">
                        {[["applied", "Applied"], ["shortlisted", "Shortlisted"], ["interview", "Interview"], ["offered", "Offer"]].map(([key, label]) => (
                          <li key={key} className="rounded-2xl bg-white/[0.06] px-1 py-3 ring-1 ring-white/10">
                            <p className={`text-2xl font-extrabold tabular-nums ${summary[key] ? "text-white" : "text-indigo-300/60"}`}>{summary[key] || 0}</p>
                            <p className="mt-0.5 text-[10px] font-medium uppercase tracking-wide text-indigo-200">{label}</p>
                          </li>
                        ))}
                      </ol>
                      <p className="mt-4 text-center text-[11px] text-indigo-200">Status updates come from your placement cell</p>
                    </div>
                  </div>
                </div>
              </section>
            );
          })()}

          {/* Stat tiles */}
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { label: "Open opportunities", value: counts.open, icon: BriefcaseBusiness, tone: "from-indigo-500 to-blue-600" },
              { label: "You're eligible for", value: counts.eligible, icon: CheckCircle2, tone: "from-emerald-500 to-teal-600" },
              { label: "Applications", value: counts.applied, icon: Send, tone: "from-violet-500 to-purple-600" },
              { label: "Saved", value: counts.saved, icon: Bookmark, tone: "from-amber-400 to-orange-500" },
            ].map((s) => {
              const Icon = s.icon;
              return (
                <div key={s.label} className="bg-white rounded-3xl border border-slate-200/70 p-4 flex items-center gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
                  <div className={`flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-md ${s.tone}`}><Icon size={19} /></div>
                  <div>
                    <p className="text-2xl font-extrabold text-slate-900 leading-none">{loading && !jobsData ? "–" : s.value}</p>
                    <p className="text-xs text-slate-500 mt-1">{s.label}</p>
                  </div>
                </div>
              );
            })}
          </section>

          {/* Alerts */}
          {error && (
            <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-3 text-red-700">
                <AlertCircle size={19} className="shrink-0 mt-0.5" />
                <p className="text-sm">{error}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {!jobsData && <button onClick={refresh} className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold">Retry</button>}
                <button onClick={() => setError("")} aria-label="Dismiss" className="text-red-400 hover:text-red-600"><X size={16} /></button>
              </div>
            </div>
          )}
          {notice && (
            <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-center gap-3 text-emerald-700">
              <CheckCircle2 size={19} className="shrink-0" />
              <p className="text-sm">{notice}</p>
            </div>
          )}
          {jobsData && !jobsData.profile.has_resume && (
            <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-amber-800 flex items-center gap-2">
                <AlertCircle size={18} /> Upload your resume to see your real match scores and to apply.
              </p>
              <button onClick={() => navigate("/resume-upload")} className="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold">
                Upload Resume
              </button>
            </div>
          )}

          {/* Tabs */}
          <div role="tablist" aria-label="Job sections" className="flex flex-wrap gap-1 p-1.5 rounded-2xl bg-white border border-slate-200/70 w-fit shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
            {[
              ["browse", `Browse (${counts.open})`],
              ["applications", `My Applications (${applications.length})`],
              ["saved", `Saved (${savedJobs.length})`],
            ].map(([key, label]) => (
              <button key={key} role="tab" aria-selected={tab === key} onClick={() => setTab(key)}
                className={`px-4 py-2 rounded-xl text-sm font-semibold transition ${tab === key ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-200" : "text-slate-500 hover:bg-slate-50 hover:text-slate-800"}`}>
                {label}
              </button>
            ))}
          </div>

          {loading && !jobsData && (
            <div className="bg-white rounded-3xl border border-slate-100 p-12 text-center">
              <Loader2 className="animate-spin text-indigo-600 mx-auto mb-3" size={30} />
              <p className="text-sm font-semibold text-slate-700">Finding opportunities for you...</p>
            </div>
          )}

          {/* BROWSE */}
          {jobsData && tab === "browse" && (
            <section className="space-y-4">
              <div className="bg-white rounded-3xl border border-slate-200/70 p-4 flex flex-wrap items-center gap-3 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]">
                <div className="relative flex-1 min-w-[220px]">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <label htmlFor="job-search" className="sr-only">Search jobs</label>
                  <input id="job-search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, company or skill..."
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-indigo-500" />
                </div>
                <select aria-label="Job type" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className={selectClass}>
                  <option value="all">All types</option>
                  <option value="Internship">Internships</option>
                  <option value="Full-time">Full-time</option>
                </select>
                <select aria-label="Work mode" value={modeFilter} onChange={(e) => setModeFilter(e.target.value)} className={selectClass}>
                  <option value="all">Any work mode</option>
                  <option value="On-site">On-site</option>
                  <option value="Hybrid">Hybrid</option>
                  <option value="Remote">Remote</option>
                </select>
                <select aria-label="Location" value={locationFilter} onChange={(e) => setLocationFilter(e.target.value)} className={selectClass}>
                  <option value="all">All locations</option>
                  {locations.map((l) => <option key={l} value={l}>{l}</option>)}
                </select>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer select-none">
                  <input type="checkbox" checked={eligibleOnly} onChange={(e) => setEligibleOnly(e.target.checked)} className="w-4 h-4 accent-indigo-600" />
                  Eligible only
                </label>
                <select aria-label="Sort by" value={sortBy} onChange={(e) => setSortBy(e.target.value)} className={selectClass}>
                  <option value="match">Sort: Best match</option>
                  <option value="newest">Sort: Newest</option>
                  <option value="deadline">Sort: Closing soon</option>
                </select>
              </div>

              <div className="flex items-center justify-between text-xs text-slate-500">
                <span>{filteredJobs.length} opportunit{filteredJobs.length === 1 ? "y" : "ies"}</span>
                {filtersActive && <button onClick={clearFilters} className="font-semibold text-indigo-600 hover:underline">Clear filters</button>}
              </div>

              {filteredJobs.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-100 p-10 text-center">
                  <Search className="mx-auto text-slate-300 mb-2" size={28} />
                  <p className="text-sm font-semibold text-slate-700">No opportunities match your filters</p>
                  {filtersActive && <button onClick={clearFilters} className="mt-2 text-xs font-semibold text-indigo-600 hover:underline">Clear filters</button>}
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {filteredJobs.map((job) => (
                    <JobCard key={job.job_id} job={job} busy={busy} onOpen={setOpenJobId} onToggleSave={toggleSave} />
                  ))}
                </div>
              )}
            </section>
          )}

          {/* APPLICATIONS */}
          {jobsData && tab === "applications" && (
            <section className="space-y-4">
              {applications.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-100 p-10 text-center">
                  <Send className="mx-auto text-slate-300 mb-2" size={28} />
                  <p className="text-sm font-semibold text-slate-700">You haven't applied anywhere yet</p>
                  <p className="text-xs text-slate-500 mt-1">Find an opening that matches your skills and apply in one click.</p>
                  <button onClick={() => setTab("browse")} className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold">
                    Browse opportunities
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(appsData.summary).filter(([, n]) => n > 0).map(([status, n]) => (
                      <span key={status} className={`px-3 py-1.5 rounded-full border text-xs font-semibold ${STATUS_STYLES[status]}`}>
                        {n} {status === "offered" ? "offer" + (n === 1 ? "" : "s") : status}
                      </span>
                    ))}
                    <span className="px-3 py-1.5 text-xs text-slate-500 flex items-center gap-1">
                      <Clock size={13} /> {activeApplications.length} in progress — status updates come from your placement cell
                    </span>
                  </div>
                  <div className="space-y-4">
                    {applications.map((app) => (
                      <ApplicationCard key={app.application_id} app={app} busy={busy} onWithdraw={withdraw} onOpenJob={setOpenJobId} />
                    ))}
                  </div>
                </>
              )}
            </section>
          )}

          {/* SAVED */}
          {jobsData && tab === "saved" && (
            <section>
              {savedJobs.length === 0 ? (
                <div className="bg-white rounded-2xl border border-slate-100 p-10 text-center">
                  <Bookmark className="mx-auto text-slate-300 mb-2" size={28} />
                  <p className="text-sm font-semibold text-slate-700">No saved jobs</p>
                  <p className="text-xs text-slate-500 mt-1">Tap the bookmark on any opening to come back to it later.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {savedJobs.map((job) => (
                    <JobCard key={job.job_id} job={job} busy={busy} onOpen={setOpenJobId} onToggleSave={toggleSave} />
                  ))}
                </div>
              )}
            </section>
          )}

        </div>

      {openJob && (
        <JobDrawer
          key={openJob.job_id}
          job={openJob}
          busy={busy}
          navigate={navigate}
          onClose={() => setOpenJobId(null)}
          onApply={applyToJob}
          onToggleSave={toggleSave}
          onTakeTest={(j) => setTestJobId(j.job_id)}
          goToApplications={() => {
            setOpenJobId(null);
            setTab("applications");
          }}
        />
      )}

      {testJob && testJob.assessment?.required && (
        <AssessmentRunner
          key={testJob.job_id}
          studentId={studentId}
          job={testJob}
          state={testJob.assessment}
          onDone={(res) => {
            reload().catch(() => {});
            setNotice(res.message);
          }}
          onClose={() => {
            setTestJobId(null);
            reload().catch(() => {});
          }}
        />
      )}
    </StudentLayout>
  );
}

export default JobOpportunities;
