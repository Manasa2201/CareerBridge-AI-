import { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  Clock,
  Cloud,
  Loader2,
  Maximize,
  RotateCcw,
  ShieldCheck,
  Target,
  Trophy,
  X,
  XCircle,
} from "lucide-react";
import { apiRequest } from "../lib/api.js";

const mmss = (s) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;

// ---------------------------------------------------------------------------
// Full-screen helpers (some phones, e.g. iPhone Safari, don't support it)
// ---------------------------------------------------------------------------
const fsSupported = () => Boolean(document.fullscreenEnabled || document.webkitFullscreenEnabled);
const inFullscreen = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);
const enterFullscreen = () => {
  const el = document.documentElement;
  try {
    const p = el.requestFullscreen ? el.requestFullscreen({ navigationUI: "hide" }) : el.webkitRequestFullscreen?.();
    return Promise.resolve(p).catch(() => {});
  } catch {
    return Promise.resolve();
  }
};
const exitFullscreen = () => {
  if (!inFullscreen()) return;
  try {
    const p = document.exitFullscreen ? document.exitFullscreen() : document.webkitExitFullscreen?.();
    Promise.resolve(p).catch(() => {});
  } catch {
    /* already out */
  }
};

/**
 * Screening test, run in full-screen mode like a real online exam.
 * state = job.assessment from the jobs API; onDone(response) is called with the submit response.
 */
function AssessmentRunner({ studentId, job, state, onClose, onDone }) {
  const [phase, setPhase] = useState("intro");           // intro | test | result
  const [paper, setPaper] = useState(null);
  const [answers, setAnswers] = useState({});
  const [current, setCurrent] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [saveState, setSaveState] = useState("saved");   // saved | saving | error
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [result, setResult] = useState(null);
  const [violations, setViolations] = useState(0);
  const [warning, setWarning] = useState(null);           // { kind: "fullscreen" | "tab" } while the student is "outside"

  const deadline = useRef(0);
  const saveTimer = useRef(null);
  const submitted = useRef(false);
  const latestAnswers = useRef({});
  const violationsRef = useRef(0);
  const lastViolationAt = useRef(0);
  const leaving = useRef(false);                          // Leave/Submit pressed: exiting full screen is not a violation

  const resuming = state.status === "in_progress";
  const maxViolations = paper?.max_violations || 3;
  const canFullscreen = fsSupported();

  const start = async () => {
    // Full screen must be requested straight from the click (browsers block it otherwise).
    if (canFullscreen) enterFullscreen();
    setBusy(true);
    setError("");
    try {
      const p = await apiRequest("POST", `/api/students/${studentId}/jobs/${job.job_id}/assessment/start`);
      setPaper(p);
      setAnswers(p.answers || {});
      latestAnswers.current = p.answers || {};
      violationsRef.current = p.violations || 0;
      setViolations(p.violations || 0);
      deadline.current = Date.now() + p.seconds_left * 1000;
      setSecondsLeft(p.seconds_left);
      setCurrent(0);
      submitted.current = false;
      leaving.current = false;
      setPhase("test");
    } catch (err) {
      exitFullscreen();
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const submit = useCallback(async (reason = "submitted") => {
    if (submitted.current || !paper) return;
    submitted.current = true;
    leaving.current = true;
    clearTimeout(saveTimer.current);
    setBusy(true);
    setConfirmSubmit(false);
    setWarning(null);
    setError("");
    try {
      const res = await apiRequest("POST", `/api/students/${studentId}/assessment-attempts/${paper.attempt_id}/submit`, {
        answers: latestAnswers.current,
        violations: violationsRef.current,
        end_reason: reason === "violations" ? "violations" : "submitted",
      });
      exitFullscreen();
      setResult({ ...res, reason });
      setPhase("result");
      onDone?.(res);
    } catch (err) {
      submitted.current = false;
      leaving.current = false;
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, [paper, studentId, onDone]);

  const saveNow = useCallback(async (nextAnswers) => {
    if (!paper || submitted.current) return;
    try {
      await apiRequest("PUT", `/api/students/${studentId}/assessment-attempts/${paper.attempt_id}/answers`, {
        answers: nextAnswers,
        violations: violationsRef.current,
      });
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }, [paper, studentId]);

  // Server-based countdown; submits automatically at 0.
  useEffect(() => {
    if (phase !== "test") return undefined;
    const tick = () => {
      const left = Math.max(0, Math.round((deadline.current - Date.now()) / 1000));
      setSecondsLeft(left);
      if (left === 0) submit("time_up");
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [phase, submit]);

  // ---- Proctoring: leaving full screen or switching tab/app is a warning.
  useEffect(() => {
    if (phase !== "test") return undefined;

    const violation = (kind) => {
      if (leaving.current || submitted.current) return;
      const now = Date.now();
      setWarning({ kind });
      if (now - lastViolationAt.current < 1500) return;   // one action (e.g. Alt+Tab) fires several events
      lastViolationAt.current = now;
      violationsRef.current += 1;
      setViolations(violationsRef.current);
      saveNow(latestAnswers.current);                     // the server keeps the count
      if (violationsRef.current >= maxViolations) submit("violations");
    };

    const onFsChange = () => {
      if (inFullscreen()) setWarning((w) => (w?.resume ? null : w));   // entered full screen: clear the "please enter" notice
      else violation("fullscreen");
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") violation("tab");
    };
    const onBlur = () => violation("tab");
    const block = (e) => e.preventDefault();
    const onKey = (e) => {
      const k = e.key.toLowerCase();
      if ((e.ctrlKey || e.metaKey) && ["c", "x", "v", "a", "p", "s", "u"].includes(k)) e.preventDefault();
      if (k === "f12" || k === "printscreen") e.preventDefault();
    };
    const warnUnload = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };

    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    document.addEventListener("contextmenu", block);
    document.addEventListener("copy", block);
    document.addEventListener("cut", block);
    document.addEventListener("paste", block);
    document.addEventListener("keydown", onKey);
    window.addEventListener("beforeunload", warnUnload);
    // Resuming from a reload: full screen can't be entered without a click, so ask for it.
    const askFullscreen = setTimeout(() => {
      if (canFullscreen && !inFullscreen() && !leaving.current) setWarning((w) => w || { kind: "fullscreen", resume: true });
    }, 900);
    return () => {
      clearTimeout(askFullscreen);
      document.removeEventListener("fullscreenchange", onFsChange);
      document.removeEventListener("webkitfullscreenchange", onFsChange);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("copy", block);
      document.removeEventListener("cut", block);
      document.removeEventListener("paste", block);
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("beforeunload", warnUnload);
    };
  }, [phase, canFullscreen, maxViolations, saveNow, submit]);

  // Always leave full screen when this window closes.
  useEffect(() => () => {
    clearTimeout(saveTimer.current);
    exitFullscreen();
  }, []);

  const backToTest = () => {
    if (canFullscreen && !inFullscreen()) enterFullscreen();
    setWarning(null);
  };

  const choose = (key, index) => {
    if (warning) return;
    const next = { ...latestAnswers.current, [key]: index };
    latestAnswers.current = next;
    setAnswers(next);
    setSaveState("saving");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => saveNow(next), 700);   // auto-save shortly after the last click
  };

  const leaveTest = () => {
    leaving.current = true;
    clearTimeout(saveTimer.current);
    saveNow(latestAnswers.current);
    exitFullscreen();
    onClose();
  };

  const questions = paper?.questions || [];
  const q = questions[current];
  const answeredCount = questions.filter((x) => answers[x.key] !== undefined).length;
  const lowTime = secondsLeft <= 60;
  const warningsLeft = Math.max(0, maxViolations - violations);

  const close = () => (phase === "test" ? setConfirmLeave(true) : onClose());

  // =====================================================================
  // TEST: full-screen exam page
  // =====================================================================
  if (phase === "test" && q) {
    return (
      <div className="fixed inset-0 z-[90] bg-slate-50 flex flex-col select-none" role="dialog" aria-modal="true" aria-label="Screening test in progress">
        {/* Exam bar */}
        <header className="bg-white border-b border-slate-200 px-4 sm:px-8 py-3 flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0">
            <ClipboardList size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">Screening test · in progress</p>
            <p className="text-sm font-bold text-slate-900 truncate">{job.title} · {job.company}</p>
          </div>
          <div className="hidden sm:flex items-center gap-1.5 text-xs text-slate-500">
            {saveState === "saving" ? <Loader2 size={13} className="animate-spin" /> : saveState === "error" ? <AlertCircle size={13} className="text-red-500" /> : <Cloud size={13} className="text-emerald-600" />}
            {saveState === "saving" ? "Saving…" : saveState === "error" ? "Not saved — check connection" : "All answers saved"}
          </div>
          {violations > 0 && (
            <span className="text-[11px] font-bold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 inline-flex items-center gap-1"
              title="Times you left full screen or switched tabs">
              <AlertTriangle size={12} /> {violations}/{maxViolations}
            </span>
          )}
          <div className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl font-mono text-base font-bold tabular-nums ${lowTime ? "bg-red-50 text-red-700 animate-pulse" : "bg-slate-100 text-slate-800"}`}
            aria-live={lowTime ? "assertive" : "off"} aria-label={`Time left ${mmss(secondsLeft)}`}>
            <Clock size={16} /> {mmss(secondsLeft)}
          </div>
          <button type="button" onClick={close} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50">
            Leave
          </button>
        </header>

        {/* Progress */}
        <div className="h-1 bg-slate-200">
          <div className="h-full bg-indigo-500 transition-all" style={{ width: `${(answeredCount / questions.length) * 100}%` }} />
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className={`max-w-6xl mx-auto px-4 sm:px-8 py-6 grid grid-cols-1 lg:grid-cols-[1fr_260px] gap-6 ${warning ? "blur-md pointer-events-none" : ""}`}
            aria-hidden={warning ? "true" : "false"}>
            {/* Question */}
            <main className="bg-white rounded-3xl border border-slate-100 p-5 sm:p-8 shadow-[0_8px_24px_-12px_rgba(79,70,229,0.15)]">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-slate-500">Question {current + 1} of {questions.length}</span>
                {q.skill && <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700">{q.skill}</span>}
              </div>
              <h3 className="mt-4 text-lg sm:text-xl font-bold text-slate-900 leading-relaxed whitespace-pre-wrap">{q.text}</h3>
              <div role="radiogroup" aria-label={`Answers for question ${current + 1}`} className="mt-6 space-y-3">
                {q.options.map((opt, k) => {
                  const chosen = answers[q.key] === k;
                  return (
                    <button key={k} type="button" role="radio" aria-checked={chosen} onClick={() => choose(q.key, k)}
                      className={`w-full text-left flex items-start gap-3 p-4 rounded-2xl border-2 transition ${chosen ? "border-indigo-500 bg-indigo-50" : "border-slate-200 hover:border-indigo-200 hover:bg-slate-50"}`}>
                      <span className={`w-8 h-8 rounded-lg text-sm font-bold flex items-center justify-center shrink-0 ${chosen ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                        {String.fromCharCode(65 + k)}
                      </span>
                      <span className="text-[15px] text-slate-800 pt-1">{opt}</span>
                    </button>
                  );
                })}
              </div>
              <div className="mt-8 flex items-center justify-between gap-2">
                <button type="button" disabled={current === 0} onClick={() => setCurrent(current - 1)}
                  className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 disabled:opacity-40 inline-flex items-center gap-1"><ArrowLeft size={15} /> Previous</button>
                {current < questions.length - 1 ? (
                  <button type="button" onClick={() => setCurrent(current + 1)}
                    className="px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold inline-flex items-center gap-1">Next <ArrowRight size={15} /></button>
                ) : (
                  <button type="button" disabled={busy} onClick={() => setConfirmSubmit(true)}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">
                    {busy ? <Loader2 size={15} className="animate-spin" /> : <CheckCircle2 size={15} />} Submit test
                  </button>
                )}
              </div>
            </main>

            {/* Side panel: palette + rules */}
            <aside className="space-y-4">
              <div className="bg-white rounded-3xl border border-slate-100 p-5">
                <p className="text-sm font-bold text-slate-800">{answeredCount}/{questions.length} answered</p>
                <div className="mt-3 grid grid-cols-5 gap-2">
                  {questions.map((x, i) => (
                    <button key={x.key} type="button" onClick={() => setCurrent(i)} aria-label={`Question ${i + 1}${answers[x.key] !== undefined ? ", answered" : ""}`}
                      className={`h-9 rounded-lg text-xs font-bold ${i === current ? "ring-2 ring-indigo-500 ring-offset-1" : ""} ${answers[x.key] !== undefined ? "bg-indigo-600 text-white" : "bg-slate-100 text-slate-500 hover:bg-slate-200"}`}>
                      {i + 1}
                    </button>
                  ))}
                </div>
                <div className="mt-3 flex gap-3 text-[11px] text-slate-500">
                  <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-indigo-600" /> Answered</span>
                  <span className="inline-flex items-center gap-1"><span className="w-3 h-3 rounded bg-slate-200" /> Not answered</span>
                </div>
                <button type="button" disabled={busy} onClick={() => setConfirmSubmit(true)}
                  className="mt-4 w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold disabled:opacity-50">
                  Submit test
                </button>
              </div>
              <div className="bg-white rounded-3xl border border-slate-100 p-5 text-xs text-slate-500 space-y-2">
                <p className="font-bold text-slate-700 text-sm">Exam rules</p>
                <p>Target: <b className="text-slate-800">{paper.pass_percentage}%</b></p>
                <p>Stay in full screen and on this tab. Leaving counts as a warning ({warningsLeft} left before the test is submitted automatically).</p>
                <p>Copy, paste and right-click are turned off.</p>
              </div>
            </aside>
          </div>
        </div>

        {/* Warning overlay: student left full screen / the tab */}
        {warning && (
          <div className="absolute inset-0 z-20 bg-slate-900/70 flex items-center justify-center p-4" role="alertdialog" aria-modal="true" aria-label="Return to the test">
            <div className="bg-white rounded-3xl p-6 max-w-md w-full shadow-2xl text-center">
              <div className={`w-14 h-14 mx-auto rounded-2xl flex items-center justify-center ${warning.resume ? "bg-indigo-50 text-indigo-600" : "bg-amber-50 text-amber-600"}`}>
                {warning.resume ? <Maximize size={26} /> : <AlertTriangle size={26} />}
              </div>
              {warning.resume ? (
                <>
                  <p className="mt-3 text-lg font-extrabold text-slate-900">Continue in full screen</p>
                  <p className="text-sm text-slate-500 mt-1">The test must be taken in full-screen mode. Your timer is running ({mmss(secondsLeft)} left).</p>
                </>
              ) : (
                <>
                  <p className="mt-3 text-lg font-extrabold text-slate-900">
                    {warning.kind === "fullscreen" ? "You left full-screen mode" : "You switched away from the test"}
                  </p>
                  <p className="text-sm text-slate-600 mt-1">
                    Warning <b>{violations} of {maxViolations}</b>. This has been recorded.
                    {warningsLeft > 0
                      ? ` ${warningsLeft === 1 ? "One more time and" : `After ${warningsLeft} more times,`} your test will be submitted automatically.`
                      : " Your test is being submitted."}
                  </p>
                </>
              )}
              <button type="button" onClick={backToTest} disabled={busy}
                className="mt-5 w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-sm font-bold inline-flex items-center justify-center gap-2 disabled:opacity-50">
                {busy ? <Loader2 size={16} className="animate-spin" /> : <Maximize size={16} />}
                {canFullscreen ? "Return to full screen" : "Return to the test"}
              </button>
            </div>
          </div>
        )}

        {/* Confirm submit */}
        {confirmSubmit && (
          <div className="absolute inset-0 z-30 bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl p-5 max-w-sm w-full shadow-xl">
              <p className="font-bold text-slate-900">Submit your test?</p>
              <p className="text-sm text-slate-500 mt-1">
                {answeredCount === questions.length
                  ? "You answered every question."
                  : `${questions.length - answeredCount} question${questions.length - answeredCount === 1 ? " is" : "s are"} not answered and will count as wrong.`}{" "}
                You can't change answers after submitting.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button onClick={() => setConfirmSubmit(false)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Review answers</button>
                <button onClick={() => submit("submitted")} className="px-3 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold">Submit now</button>
              </div>
            </div>
          </div>
        )}

        {/* Confirm leave */}
        {confirmLeave && (
          <div className="absolute inset-0 z-30 bg-slate-900/40 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl p-5 max-w-sm w-full shadow-xl">
              <p className="font-bold text-slate-900">Leave the test?</p>
              <p className="text-sm text-slate-500 mt-1">
                The timer keeps running ({mmss(secondsLeft)} left). Your answers are saved, and you can come back and continue before time runs out.
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button onClick={() => setConfirmLeave(false)} className="px-3 py-2 rounded-xl bg-indigo-600 text-white text-xs font-semibold">Stay in the test</button>
                <button onClick={leaveTest} className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Leave</button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =====================================================================
  // INTRO and RESULT: normal window
  // =====================================================================
  return (
    <div className="fixed inset-0 z-[80] bg-slate-900/60 flex items-stretch sm:items-center justify-center sm:p-4" role="dialog" aria-modal="true" aria-label="Screening test">
      <div className="relative w-full max-w-3xl bg-white sm:rounded-3xl shadow-2xl flex flex-col max-h-full sm:max-h-[92vh] overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-slate-100 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-indigo-600 to-violet-600 text-white flex items-center justify-center shrink-0">
            <ClipboardList size={19} />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-bold uppercase tracking-wide text-indigo-600">Screening test</p>
            <p className="text-sm font-bold text-slate-900 truncate">{job.title} · {job.company}</p>
          </div>
          <button type="button" onClick={close} aria-label="Close" className="p-2 rounded-lg text-slate-400 hover:bg-slate-50"><X size={20} /></button>
        </div>

        {error && (
          <div role="alert" className="mx-5 sm:mx-6 mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex gap-2">
            <AlertCircle size={16} className="shrink-0 mt-0.5" /> {error}
          </div>
        )}

        {phase === "intro" && (
          <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-6">
            <h2 className="text-xl font-extrabold text-slate-900">{resuming ? "Continue your test" : "Before you start"}</h2>
            <p className="text-sm text-slate-500 mt-1">
              {job.company} asks every applicant to pass this test. Score <b>{state.pass_percentage}%</b> or more to unlock the Apply button.
            </p>
            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[
                [ClipboardList, `${state.questions}`, "questions"],
                [Clock, `${state.time_limit_minutes} min`, "time limit"],
                [Target, `${state.pass_percentage}%`, "target marks"],
                [RotateCcw, `${state.attempts_left} of ${state.max_attempts}`, "attempts left"],
              ].map(([Icon, v, l]) => (
                <div key={l} className="rounded-2xl border border-slate-100 bg-slate-50 p-3">
                  <Icon size={16} className="text-indigo-600" />
                  <p className="text-lg font-extrabold text-slate-900 mt-1">{v}</p>
                  <p className="text-[11px] text-slate-500">{l}</p>
                </div>
              ))}
            </div>
            <ul className="mt-5 space-y-2 text-sm text-slate-600">
              {[
                canFullscreen
                  ? "The test opens in full-screen mode. Stay in full screen until you submit."
                  : "Stay on this screen until you submit (full-screen mode isn't available on this device).",
                "Leaving full screen, switching tabs or opening another app counts as a warning. After 3 warnings the test is submitted automatically.",
                "Copy, paste and right-click are turned off during the test.",
                "The timer keeps running even if you close this window. Answers are saved automatically, and when time runs out the test is submitted for you.",
                "Each question has one correct answer. There is no negative marking. Questions and options are shuffled for every attempt.",
                state.retake_wait_hours > 0
                  ? `If you don't reach the target, you can try again after ${state.retake_wait_hours} hours (while attempts are left).`
                  : "If you don't reach the target, you can try again while attempts are left.",
              ].map((t) => (
                <li key={t} className="flex gap-2"><ShieldCheck size={16} className="text-emerald-600 shrink-0 mt-0.5" /> {t}</li>
              ))}
            </ul>
            {!resuming && (
              <label className="mt-5 flex items-start gap-2.5 text-sm text-slate-700 cursor-pointer">
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="w-4 h-4 mt-0.5 accent-indigo-600" />
                I'm ready, and I'll answer on my own without help.
              </label>
            )}
            <button type="button" onClick={start} disabled={busy || (!resuming && !agreed)}
              className="mt-5 w-full py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white text-sm font-bold shadow-md shadow-indigo-200 disabled:opacity-50 inline-flex items-center justify-center gap-2">
              {busy ? <Loader2 size={16} className="animate-spin" /> : <Maximize size={16} />}
              {resuming ? "Continue test in full screen" : canFullscreen ? "Start test in full screen" : "Start test"}
            </button>
          </div>
        )}

        {phase === "result" && result && <ResultView result={result} onClose={onClose} />}
      </div>
    </div>
  );
}

function ResultView({ result, onClose }) {
  const r = result.result;
  const s = result.assessment;
  const skills = Object.entries(r.skill_breakdown || {});
  return (
    <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-6">
      <div className={`rounded-3xl p-6 text-center ${r.passed ? "bg-gradient-to-br from-emerald-50 to-teal-50" : "bg-gradient-to-br from-amber-50 to-orange-50"}`}>
        {r.passed ? <Trophy size={36} className="mx-auto text-emerald-600" /> : <XCircle size={36} className="mx-auto text-amber-600" />}
        <p className="mt-2 text-5xl font-extrabold tabular-nums text-slate-900">{r.score_percentage}%</p>
        <p className="text-sm text-slate-600 mt-1">{r.correct_count} of {r.total_questions} correct · target {r.pass_percentage}%</p>
        <p className={`mt-3 text-base font-bold ${r.passed ? "text-emerald-700" : "text-amber-800"}`}>
          {r.passed ? "You passed! The Apply button is now unlocked." : "You didn't reach the target this time."}
        </p>
        {r.end_reason === "time_up" && <p className="text-xs text-slate-500 mt-1">Time ran out, so your saved answers were submitted automatically.</p>}
        {r.end_reason === "violations" && (
          <p className="text-xs text-amber-800 mt-1">Your test was submitted automatically because you left the test screen {r.violations} times.</p>
        )}
      </div>

      {skills.length > 0 && (
        <section className="mt-5">
          <h3 className="text-sm font-bold text-slate-800 mb-2">Score by skill</h3>
          <div className="space-y-2.5">
            {skills.map(([skill, v]) => {
              const pct = Math.round((v.correct / v.total) * 100);
              return (
                <div key={skill}>
                  <div className="flex justify-between text-xs text-slate-600"><span className="font-semibold">{skill}</span><span>{v.correct}/{v.total}</span></div>
                  <div className="mt-1 h-2 rounded-full bg-slate-100 overflow-hidden">
                    <div className={`h-full rounded-full ${pct >= 70 ? "bg-emerald-500" : pct >= 40 ? "bg-indigo-500" : "bg-amber-500"}`} style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {!r.passed && s && (
        <p className="mt-5 text-sm text-slate-600 bg-slate-50 border border-slate-100 rounded-xl p-3">
          {s.status === "locked"
            ? "No attempts are left for this job. Practise the skills above and look out for other openings."
            : s.status === "waiting"
            ? `You can try again after ${s.retake_wait_hours} hours. ${s.attempts_left} attempt${s.attempts_left === 1 ? "" : "s"} left. Revise the weaker skills above first.`
            : `${s.attempts_left} attempt${s.attempts_left === 1 ? "" : "s"} left. Revise the weaker skills above, then try again.`}
        </p>
      )}

      <button type="button" onClick={onClose}
        className={`mt-5 w-full py-3 rounded-xl text-sm font-bold ${r.passed ? "bg-gradient-to-r from-indigo-600 to-violet-600 text-white" : "border border-slate-200 text-slate-700"}`}>
        {r.passed ? "Continue to apply" : "Close"}
      </button>
    </div>
  );
}

export default AssessmentRunner;
