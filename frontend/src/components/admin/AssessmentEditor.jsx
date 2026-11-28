import { useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Target,
  Trash2,
  X,
} from "lucide-react";
import { adminRequest } from "../../lib/api.js";

// Every question in the editor gets a local id so React can track it before it is saved.
let nextUid = 1;
const withUid = (q) => ({ ...q, uid: nextUid++ });
const blankQuestion = (skill) =>
  withUid({ question_id: null, question_text: "", options: ["", "", "", ""], correct_index: 0, skill: skill || "", explanation: "", source: "manual" });

const fmtDateTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "";

/** Placement cell: build and publish the screening test of one job. */
function AssessmentEditor({ jobId, onClose, onSaved }) {
  const [data, setData] = useState(null);
  const [settings, setSettings] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [tab, setTab] = useState("questions");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [genCount, setGenCount] = useState(10);
  const [genLevel, setGenLevel] = useState("medium");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dirty, setDirty] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);

  const load = (payload) => {
    setData(payload);
    setSettings({ ...payload.settings, questions_per_attempt: payload.settings.questions_per_attempt ?? "" });
    setQuestions(payload.questions.map(withUid));
    setDirty(false);
  };

  useEffect(() => {
    let cancelled = false;
    adminRequest("GET", `/api/admin/jobs/${jobId}/assessment`)
      .then((d) => !cancelled && load(d))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [jobId]);

  const tryClose = () => (dirty ? setConfirmClose(true) : onClose());

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && (dirty ? setConfirmClose(true) : onClose());
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [dirty, onClose]);

  const skills = useMemo(() => [...(data?.job.required_skills || []), ...(data?.job.preferred_skills || [])], [data]);

  const setS = (key) => (e) => {
    setSettings({ ...settings, [key]: e.target.type === "checkbox" ? e.target.checked : e.target.value });
    setDirty(true);
  };
  const updateQ = (uid, changes) => {
    setQuestions((qs) => qs.map((q) => (q.uid === uid ? { ...q, ...changes } : q)));
    setDirty(true);
  };
  const removeQ = (uid) => {
    setQuestions((qs) => qs.filter((q) => q.uid !== uid));
    setDirty(true);
  };
  const moveQ = (index, dir) => {
    setQuestions((qs) => {
      const next = [...qs];
      const [item] = next.splice(index, 1);
      next.splice(index + dir, 0, item);
      return next;
    });
    setDirty(true);
  };
  const addQ = () => {
    setQuestions((qs) => [...qs, blankQuestion(skills[0])]);
    setDirty(true);
  };

  const generate = async () => {
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const res = await adminRequest("POST", `/api/admin/jobs/${jobId}/assessment/generate`, { count: genCount, difficulty: genLevel });
      setQuestions((qs) => [...qs, ...res.questions.map((q) => withUid({ ...q, skill: q.skill || "", explanation: q.explanation || "", review: true }))]);
      setDirty(true);
      setNotice(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  };

  const save = async (publish) => {
    setError("");
    setNotice("");
    // Check the form here first so the admin sees exactly which question needs fixing.
    for (let i = 0; i < questions.length; i += 1) {
      const q = questions[i];
      if (q.question_text.trim().length < 5) return setError(`Question ${i + 1}: write the question (at least 5 characters).`);
      if (q.options.some((o) => !o.trim())) return setError(`Question ${i + 1}: fill in every answer option or remove the empty one.`);
      if (q.correct_index >= q.options.length) return setError(`Question ${i + 1}: choose the correct answer.`);
    }
    setSaving(true);
    try {
      const body = {
        is_published: publish,
        pass_percentage: Number(settings.pass_percentage),
        time_limit_minutes: Number(settings.time_limit_minutes),
        max_attempts: Number(settings.max_attempts),
        retake_wait_hours: Number(settings.retake_wait_hours),
        questions_per_attempt: settings.questions_per_attempt === "" ? null : Number(settings.questions_per_attempt),
        questions: questions.map((q) => ({
          question_id: q.question_id,
          question_text: q.question_text.trim(),
          options: q.options.map((o) => o.trim()),
          correct_index: q.correct_index,
          skill: (q.skill || "").trim() || null,
          explanation: (q.explanation || "").trim() || null,
          source: q.source === "ai" ? "ai" : "manual",
        })),
      };
      const res = await adminRequest("PUT", `/api/admin/jobs/${jobId}/assessment`, body);
      load(res);
      setNotice(res.message);
      onSaved?.(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const reviewCount = questions.filter((q) => q.review).length;
  const input = "w-full px-3 py-2 rounded-xl border border-slate-200 outline-none focus:ring-4 focus:ring-violet-100 focus:border-violet-500 text-sm";
  const lbl = "block text-xs font-semibold text-slate-600 mb-1";
  const published = data?.settings?.is_published;
  const results = data?.results;

  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label="Screening test">
      <div className="absolute inset-0 bg-slate-900/40" onClick={tryClose} />
      <div className="relative w-full max-w-3xl h-full bg-slate-50 shadow-2xl flex flex-col">
        {/* Header */}
        <div className="bg-white border-b border-slate-100 px-6 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wide text-violet-600 flex items-center gap-1.5">
                <ClipboardList size={14} /> Screening test
              </p>
              <h2 className="text-lg font-bold text-slate-900 truncate">{data ? `${data.job.title} · ${data.job.company}` : "Loading…"}</h2>
              {data && (
                <p className="text-xs text-slate-500 mt-0.5">
                  {published ? (
                    <span className="text-emerald-700 font-semibold">● Published — students must pass it to apply</span>
                  ) : data.exists ? (
                    <span className="text-amber-700 font-semibold">● Draft — students don't see it yet</span>
                  ) : (
                    "No test yet — students can apply directly."
                  )}
                  {data.job.min_skill_match > 0 && <> · Minimum skill match {data.job.min_skill_match}%</>}
                </p>
              )}
            </div>
            <button type="button" onClick={tryClose} aria-label="Close" className="p-2 rounded-lg text-slate-400 hover:bg-slate-50"><X size={20} /></button>
          </div>
          <div role="tablist" className="mt-3 flex gap-1 p-1 rounded-xl bg-slate-100 w-fit">
            {[["questions", `Questions (${questions.length})`], ["results", `Results${results ? ` (${results.summary.attempts})` : ""}`]].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${tab === k ? "bg-white shadow-sm text-violet-700" : "text-slate-500"}`}>{l}</button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-4">
          {error && (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700 flex gap-2">
              <AlertCircle size={16} className="shrink-0 mt-0.5" /> <span className="flex-1">{error}</span>
              <button onClick={() => setError("")} aria-label="Dismiss"><X size={14} /></button>
            </div>
          )}
          {notice && (
            <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-700 flex gap-2">
              <CheckCircle2 size={16} className="shrink-0 mt-0.5" /> <span className="flex-1">{notice}</span>
              <button onClick={() => setNotice("")} aria-label="Dismiss"><X size={14} /></button>
            </div>
          )}

          {loading || !settings ? (
            <div className="py-16 text-center"><Loader2 className="animate-spin text-violet-600 mx-auto" /></div>
          ) : tab === "results" ? (
            <ResultsTab results={results} settings={data.settings} />
          ) : (
            <>
              {/* Rules */}
              <section className="bg-white rounded-2xl border border-slate-100 p-4">
                <h3 className="text-sm font-bold text-slate-800 mb-3 flex items-center gap-2"><Target size={16} className="text-violet-600" /> Test rules</h3>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div>
                    <label htmlFor="as-pass" className={lbl}>Target marks %</label>
                    <input id="as-pass" type="number" min={1} max={100} value={settings.pass_percentage} onChange={setS("pass_percentage")} className={input} />
                  </div>
                  <div>
                    <label htmlFor="as-time" className={lbl}>Time (minutes)</label>
                    <input id="as-time" type="number" min={1} max={180} value={settings.time_limit_minutes} onChange={setS("time_limit_minutes")} className={input} />
                  </div>
                  <div>
                    <label htmlFor="as-att" className={lbl}>Attempts allowed</label>
                    <input id="as-att" type="number" min={1} max={10} value={settings.max_attempts} onChange={setS("max_attempts")} className={input} />
                  </div>
                  <div>
                    <label htmlFor="as-wait" className={lbl}>Wait between (hours)</label>
                    <input id="as-wait" type="number" min={0} max={720} value={settings.retake_wait_hours} onChange={setS("retake_wait_hours")} className={input} />
                  </div>
                  <div>
                    <label htmlFor="as-per" className={lbl}>Questions per attempt</label>
                    <input id="as-per" type="number" min={1} max={100} value={settings.questions_per_attempt} onChange={setS("questions_per_attempt")} className={input} placeholder={`All (${questions.length})`} />
                  </div>
                </div>
                <p className="text-[11px] text-slate-400 mt-2">
                  Each attempt shuffles the question and option order. If “Questions per attempt” is smaller than the total, every attempt gets a
                  random set, which makes retakes harder to memorise. Correct answers are never shown to students.
                </p>
              </section>

              {/* AI drafts */}
              <section className="rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50 to-indigo-50 p-4">
                <div className="flex flex-wrap items-end justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-800 flex items-center gap-2"><Sparkles size={16} className="text-violet-600" /> Generate questions with AI</h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Drafts multiple-choice questions from the job's skills: {skills.join(", ") || "add skills to the job first"}.
                      {data.ai_provider ? ` Engine: ${data.ai_provider}.` : ""}
                    </p>
                  </div>
                  <div className="flex items-end gap-2">
                    <div>
                      <label htmlFor="as-gcount" className={lbl}>How many</label>
                      <select id="as-gcount" value={genCount} onChange={(e) => setGenCount(Number(e.target.value))} className={input}>
                        {[5, 10, 15, 20].map((n) => <option key={n} value={n}>{n}</option>)}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="as-glevel" className={lbl}>Difficulty</label>
                      <select id="as-glevel" value={genLevel} onChange={(e) => setGenLevel(e.target.value)} className={input}>
                        <option value="easy">Easy</option>
                        <option value="medium">Medium</option>
                        <option value="hard">Hard</option>
                      </select>
                    </div>
                    <button type="button" onClick={generate} disabled={generating || !skills.length}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold disabled:opacity-50">
                      {generating ? <Loader2 size={14} className="animate-spin" /> : <Sparkles size={14} />}
                      {generating ? "Writing…" : "Generate"}
                    </button>
                  </div>
                </div>
                {reviewCount > 0 && (
                  <p className="mt-3 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg p-2">
                    {reviewCount} AI draft{reviewCount === 1 ? "" : "s"} below (marked “Review”). AI can make mistakes — check each question and its correct answer before publishing.
                  </p>
                )}
              </section>

              {/* Questions */}
              {questions.length === 0 ? (
                <div className="bg-white rounded-2xl border border-dashed border-slate-200 p-10 text-center">
                  <ClipboardList className="mx-auto text-slate-300" size={30} />
                  <p className="mt-2 text-sm font-semibold text-slate-700">No questions yet</p>
                  <p className="text-xs text-slate-500">Generate drafts with AI or add your own questions.</p>
                </div>
              ) : (
                questions.map((q, i) => (
                  <QuestionCard key={q.uid} q={q} index={i} total={questions.length} skills={skills}
                    onChange={(c) => updateQ(q.uid, c)} onRemove={() => removeQ(q.uid)} onMove={(d) => moveQ(i, d)} />
                ))
              )}
              <button type="button" onClick={addQ}
                className="w-full py-3 rounded-2xl border-2 border-dashed border-violet-200 text-violet-700 text-sm font-semibold hover:bg-violet-50 inline-flex items-center justify-center gap-2">
                <Plus size={16} /> Add question
              </button>
            </>
          )}
        </div>

        {/* Footer */}
        {tab === "questions" && settings && (
          <div className="bg-white border-t border-slate-100 px-6 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              {questions.length} question{questions.length === 1 ? "" : "s"} · pass at {settings.pass_percentage}% · {settings.time_limit_minutes} min
              {dirty && <span className="ml-2 text-amber-700 font-semibold">Unsaved changes</span>}
            </p>
            <div className="flex gap-2">
              {published ? (
                <button type="button" disabled={saving} onClick={() => save(false)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50">
                  <EyeOff size={14} /> Unpublish
                </button>
              ) : (
                <button type="button" disabled={saving} onClick={() => save(false)}
                  className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 inline-flex items-center gap-1.5 disabled:opacity-50">
                  <Save size={14} /> Save draft
                </button>
              )}
              <button type="button" disabled={saving || questions.length < 3} onClick={() => save(true)}
                title={questions.length < 3 ? "Add at least 3 questions to publish" : ""}
                className="px-4 py-2 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50">
                {saving ? <Loader2 size={14} className="animate-spin" /> : <Eye size={14} />}
                {published ? "Save & keep published" : "Publish test"}
              </button>
            </div>
          </div>
        )}

        {confirmClose && (
          <div className="absolute inset-0 z-10 bg-slate-900/30 flex items-center justify-center p-4">
            <div className="bg-white rounded-2xl p-5 max-w-sm shadow-xl">
              <p className="font-bold text-slate-900">Discard unsaved changes?</p>
              <p className="text-sm text-slate-500 mt-1">Your edits to this test will be lost.</p>
              <div className="mt-4 flex justify-end gap-2">
                <button onClick={() => setConfirmClose(false)} className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold">Keep editing</button>
                <button onClick={onClose} className="px-3 py-2 rounded-xl bg-red-600 text-white text-xs font-semibold">Discard</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function QuestionCard({ q, index, total, skills, onChange, onRemove, onMove }) {
  const input = "w-full px-3 py-2 rounded-lg border border-slate-200 outline-none focus:ring-2 focus:ring-violet-200 focus:border-violet-500 text-sm";
  const setOption = (k, value) => onChange({ options: q.options.map((o, j) => (j === k ? value : o)) });
  const removeOption = (k) =>
    onChange({
      options: q.options.filter((_, j) => j !== k),
      correct_index: q.correct_index === k ? 0 : q.correct_index > k ? q.correct_index - 1 : q.correct_index,
    });
  return (
    <article className={`bg-white rounded-2xl border p-4 ${q.review ? "border-amber-300 ring-2 ring-amber-100" : "border-slate-100"}`}>
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-lg bg-violet-600 text-white text-xs font-bold flex items-center justify-center">{index + 1}</span>
          {q.source === "ai" && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-50 text-violet-700">AI</span>}
          {q.review && (
            <button type="button" onClick={() => onChange({ review: false })}
              className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 hover:bg-amber-200" title="Click when you've checked this question">
              Review · mark as checked
            </button>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)} aria-label="Move up" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-50 disabled:opacity-30"><ArrowUp size={14} /></button>
          <button type="button" disabled={index === total - 1} onClick={() => onMove(1)} aria-label="Move down" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-50 disabled:opacity-30"><ArrowDown size={14} /></button>
          <button type="button" onClick={onRemove} aria-label={`Delete question ${index + 1}`} className="p-1.5 rounded-lg text-red-500 hover:bg-red-50"><Trash2 size={14} /></button>
        </div>
      </div>
      <textarea aria-label={`Question ${index + 1}`} rows={2} maxLength={1000} value={q.question_text}
        onChange={(e) => onChange({ question_text: e.target.value })} placeholder="Type the question…" className={input} />
      <p className="text-[11px] font-semibold text-slate-500 mt-3 mb-1.5">Answer options — select the correct one</p>
      <div className="space-y-2">
        {q.options.map((o, k) => (
          <div key={k} className={`flex items-center gap-2 rounded-lg p-1 ${q.correct_index === k ? "bg-emerald-50" : ""}`}>
            <input type="radio" name={`correct-${q.uid}`} checked={q.correct_index === k} onChange={() => onChange({ correct_index: k })}
              aria-label={`Option ${k + 1} is correct`} className="w-4 h-4 accent-emerald-600 shrink-0" />
            <span className="text-xs font-bold text-slate-400 w-4">{String.fromCharCode(65 + k)}</span>
            <input value={o} maxLength={300} onChange={(e) => setOption(k, e.target.value)} aria-label={`Option ${String.fromCharCode(65 + k)}`}
              className={`${input} ${q.correct_index === k ? "border-emerald-300" : ""}`} />
            {q.options.length > 2 && (
              <button type="button" onClick={() => removeOption(k)} aria-label="Remove option" className="p-1 text-slate-300 hover:text-red-500"><X size={14} /></button>
            )}
          </div>
        ))}
      </div>
      {q.options.length < 6 && (
        <button type="button" onClick={() => onChange({ options: [...q.options, ""] })} className="mt-2 text-xs font-semibold text-violet-600 hover:underline inline-flex items-center gap-1">
          <Plus size={12} /> Add option
        </button>
      )}
      <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1" htmlFor={`skill-${q.uid}`}>Skill tested</label>
          <input id={`skill-${q.uid}`} list={`skills-${q.uid}`} value={q.skill || ""} maxLength={60} onChange={(e) => onChange({ skill: e.target.value })} className={input} />
          <datalist id={`skills-${q.uid}`}>{skills.map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-500 mb-1" htmlFor={`exp-${q.uid}`}>Why it's correct <span className="font-normal">(admin only)</span></label>
          <input id={`exp-${q.uid}`} value={q.explanation || ""} maxLength={1000} onChange={(e) => onChange({ explanation: e.target.value })} className={input} />
        </div>
      </div>
    </article>
  );
}

function ResultsTab({ results, settings }) {
  if (!results || results.attempts.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-100 p-10 text-center">
        <BarChart3 className="mx-auto text-slate-300" size={30} />
        <p className="mt-2 text-sm font-semibold text-slate-700">No attempts yet</p>
        <p className="text-xs text-slate-500">Results appear here as soon as students take the test.</p>
      </div>
    );
  }
  const s = results.summary;
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[["Students", s.students], ["Passed", s.passed_students], ["Pass rate", `${s.pass_rate}%`], ["Average score", `${s.average_score}%`]].map(([l, v]) => (
          <div key={l} className="bg-white rounded-2xl border border-slate-100 p-4">
            <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{v}</p>
            <p className="text-xs text-slate-500">{l}</p>
          </div>
        ))}
      </div>
      <div className="bg-white rounded-2xl border border-slate-100 overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-[11px] uppercase text-slate-500">
            <tr>
              <th className="px-4 py-2.5">Student</th>
              <th className="px-4 py-2.5">Attempt</th>
              <th className="px-4 py-2.5">Score</th>
              <th className="px-4 py-2.5">Result</th>
              <th className="px-4 py-2.5">When</th>
            </tr>
          </thead>
          <tbody>
            {results.attempts.map((a) => (
              <tr key={a.attempt_id} className="border-t border-slate-100">
                <td className="px-4 py-2.5">
                  <p className="font-semibold text-slate-800">{a.student_name}</p>
                  <p className="text-[11px] text-slate-400">{a.student_email}</p>
                </td>
                <td className="px-4 py-2.5 text-slate-600">#{a.attempt_no}</td>
                <td className="px-4 py-2.5 tabular-nums">
                  {a.status === "in_progress" ? "—" : `${a.score_percentage}% (${a.correct_count}/${a.total_questions})`}
                </td>
                <td className="px-4 py-2.5">
                  {a.status === "in_progress" ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-sky-700"><Clock size={12} /> Taking now</span>
                  ) : a.passed ? (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Passed</span>
                  ) : (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-50 text-red-700">Below {a.pass_percentage}%</span>
                  )}
                  {a.end_reason === "time_up" && <span className="ml-1 text-[10px] text-slate-400 inline-flex items-center gap-0.5"><RotateCcw size={10} />time up</span>}
                  {a.end_reason === "violations" && <span className="ml-1 text-[10px] font-semibold text-red-600">auto-submitted: left the test</span>}
                  {a.violations > 0 && (
                    <span className="block mt-1 text-[10px] font-semibold text-amber-700" title="Times the student left full screen or switched tab">
                      ⚠ {a.violations} warning{a.violations === 1 ? "" : "s"}
                    </span>
                  )}
                </td>
                <td className="px-4 py-2.5 text-xs text-slate-500">{fmtDateTime(a.submitted_at || a.started_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-slate-400">Target marks now: {settings.pass_percentage}%. Each attempt is judged by the target that applied when it started.</p>
    </div>
  );
}

export default AssessmentEditor;
