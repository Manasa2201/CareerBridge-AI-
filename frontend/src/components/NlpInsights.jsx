import { useState } from "react";
import {
  AlertTriangle,
  BrainCircuit,
  Check,
  CheckCircle2,
  Heading,
  Loader2,
  PenLine,
  Plus,
  Sparkles,
} from "lucide-react";

import { apiRequest } from "../lib/api.js";

const ISSUE_LABELS = {
  weak_opening: "Weak opening",
  no_action_verb: "No action verb",
  passive_voice: "Passive voice",
  no_metric: "No measurable result",
  too_long: "Too long",
  too_short: "Too short",
};

const SECTION_LABELS = {
  summary: "Summary", objective: "Objective", education: "Education", skills: "Skills",
  experience: "Experience", projects: "Projects", certifications: "Certifications",
  achievements: "Achievements", languages: "Languages", soft_skills: "Soft skills", ignore: "Ignored",
};

function Stat({ label, value, tone = "text-slate-900" }) {
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2.5">
      <p className={`text-xl font-extrabold ${tone}`}>{value}</p>
      <p className="text-[11px] text-slate-500 mt-0.5">{label}</p>
    </div>
  );
}

/**
 * Shows what the NLP layer (spaCy + sentence embeddings) found in the resume.
 * nlp = analysis.nlp from the backend.
 */
function NlpInsights({ nlp, studentId }) {
  const [added, setAdded] = useState({});
  const [adding, setAdding] = useState(null);
  const [error, setError] = useState("");

  if (!nlp?.enabled) return null;
  const writing = nlp.writing;
  const inferred = nlp.inferred_skills || [];
  const headings = nlp.headings_detected || [];

  const addSkill = async (skill) => {
    setAdding(skill);
    setError("");
    try {
      await apiRequest("POST", `/api/students/${studentId}/skills`, { skill_name: skill, status: "learned" });
      setAdded((prev) => ({ ...prev, [skill]: true }));
    } catch (err) {
      if (err.status === 409) setAdded((prev) => ({ ...prev, [skill]: true }));
      else setError(err.message);
    } finally {
      setAdding(null);
    }
  };

  return (
    <section className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6 md:p-7 mb-7">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-violet-50 text-violet-600">
            <BrainCircuit size={20} />
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-800">NLP Insights</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              What natural language processing understood from your resume's wording
            </p>
          </div>
        </div>
        {nlp.engine && (
          <span className="px-3 py-1.5 rounded-full bg-violet-50 text-violet-700 text-[11px] font-semibold">
            {nlp.engine}
          </span>
        )}
      </div>

      {error && <p className="mb-4 text-xs text-red-600">{error}</p>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Writing quality */}
        {writing && writing.total > 0 && (
          <div className="rounded-2xl border border-slate-100 p-5">
            <div className="flex items-center gap-2 mb-3">
              <PenLine size={16} className="text-indigo-600" />
              <h4 className="text-sm font-bold text-slate-800">Bullet-point writing quality</h4>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <Stat label="strong bullets" value={`${writing.score}%`}
                tone={writing.score >= 80 ? "text-emerald-600" : writing.score >= 60 ? "text-indigo-600" : "text-amber-600"} />
              <Stat label="start with a verb" value={`${writing.action_verb_count}/${writing.total}`} />
              <Stat label="passive voice" value={writing.passive_count} tone={writing.passive_count ? "text-amber-600" : "text-slate-900"} />
              <Stat label="have numbers" value={`${writing.quantified_count}/${writing.total}`}
                tone={writing.quantified_count ? "text-slate-900" : "text-amber-600"} />
            </div>

            {writing.metrics_found?.length > 0 && (
              <p className="text-[11px] text-slate-500 mt-3">
                Measurable results found: {writing.metrics_found.map((m) => (
                  <span key={m} className="inline-block mr-1 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold">{m}</span>
                ))}
              </p>
            )}

            {writing.examples?.length > 0 && (
              <div className="mt-4">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400 mb-2">Bullets to improve</p>
                <ul className="space-y-2.5">
                  {writing.examples.map((ex) => (
                    <li key={ex.text} className="rounded-xl bg-amber-50/50 border border-amber-100 p-3">
                      <p className="text-xs text-slate-700 leading-relaxed">“{ex.text}”</p>
                      <div className="flex flex-wrap gap-1 mt-2">
                        {ex.issues.map((i) => (
                          <span key={i} className="inline-flex items-center gap-1 text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-amber-200 text-amber-800">
                            <AlertTriangle size={10} /> {ISSUE_LABELS[i] || i}
                          </span>
                        ))}
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1.5">{ex.tips[0]}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        <div className="space-y-5">
          {/* Inferred skills */}
          <div className="rounded-2xl border border-slate-100 p-5">
            <div className="flex items-center gap-2 mb-1">
              <Sparkles size={16} className="text-indigo-600" />
              <h4 className="text-sm font-bold text-slate-800">Skills found in your descriptions</h4>
            </div>
            <p className="text-[11px] text-slate-500 mb-3">
              Your bullet points show these skills, but your Skills section doesn't list them. ATS filters
              only see listed keywords.
            </p>
            {inferred.length === 0 ? (
              <p className="text-xs text-slate-500 flex items-center gap-1.5">
                <CheckCircle2 size={14} className="text-emerald-500" /> Nothing missing — your skills list covers what you describe.
              </p>
            ) : (
              <ul className="space-y-2">
                {inferred.map((s) => (
                  <li key={s.skill} className="flex items-start justify-between gap-3 rounded-xl bg-indigo-50/50 px-3 py-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-800">
                        {s.skill}
                        <span className="ml-2 text-[10px] font-normal text-slate-400">{Math.round(s.score * 100)}% similar</span>
                      </p>
                      <p className="text-[11px] text-slate-500 mt-0.5 line-clamp-2">from: “{s.evidence}”</p>
                    </div>
                    {added[s.skill] ? (
                      <span className="shrink-0 inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                        <Check size={13} /> Added
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => addSkill(s.skill)}
                        disabled={adding === s.skill}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold disabled:opacity-60"
                      >
                        {adding === s.skill ? <Loader2 size={12} className="animate-spin" /> : <Plus size={12} />}
                        Add to my skills
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Headings understood */}
          {headings.length > 0 && (
            <div className="rounded-2xl border border-slate-100 p-5">
              <div className="flex items-center gap-2 mb-1">
                <Heading size={16} className="text-indigo-600" />
                <h4 className="text-sm font-bold text-slate-800">Headings understood by meaning</h4>
              </div>
              <p className="text-[11px] text-slate-500 mb-3">Non-standard section titles NLP recognised.</p>
              <ul className="flex flex-wrap gap-2">
                {headings.map((h) => (
                  <li key={h.heading} className="text-xs px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-100">
                    “{h.heading}” → <b>{SECTION_LABELS[h.section] || h.section}</b>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

export default NlpInsights;
