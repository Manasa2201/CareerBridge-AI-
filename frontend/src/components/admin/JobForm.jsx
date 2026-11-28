import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Plus, Sparkles, X } from "lucide-react";

const todayISO = () => new Date().toISOString().slice(0, 10);

const EMPTY = {
  title: "", company: "", job_type: "Internship", location: "", work_mode: "On-site",
  compensation: "", duration: "", description: "", responsibilities: [""],
  required_skills: [], preferred_skills: [], min_cgpa: "", eligible_batches: [], openings: 1,
  apply_deadline: "", status: "open", apply_url: "", source: "", min_skill_match: 0,
};

// Chip input for skills: type, then press Enter or comma (suggestions from the skill catalog).
function SkillInput({ id, label, value, onChange, suggestions, hint }) {
  const [text, setText] = useState("");
  const add = (raw) => {
    const skill = raw.trim().replace(/,$/, "");
    if (!skill) return;
    if (!value.some((v) => v.toLowerCase() === skill.toLowerCase()) && value.length < 15) onChange([...value, skill]);
    setText("");
  };
  return (
    <div>
      <label htmlFor={id} className="block text-xs font-semibold text-slate-600 mb-1.5">{label}</label>
      <div className="flex flex-wrap gap-1.5 p-2 rounded-xl border border-slate-200 focus-within:ring-4 focus-within:ring-violet-100 focus-within:border-violet-500">
        {value.map((s) => (
          <span key={s} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-violet-50 text-violet-700 text-xs font-semibold">
            {s}
            <button type="button" onClick={() => onChange(value.filter((v) => v !== s))} aria-label={`Remove ${s}`}><X size={12} /></button>
          </span>
        ))}
        <input
          id={id}
          list={`${id}-list`}
          value={text}
          onChange={(e) => (e.target.value.endsWith(",") ? add(e.target.value) : setText(e.target.value))}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add(text);
            } else if (e.key === "Backspace" && !text && value.length) {
              onChange(value.slice(0, -1));
            }
          }}
          onBlur={() => add(text)}
          placeholder={value.length ? "" : "Type a skill and press Enter"}
          className="flex-1 min-w-[140px] px-1 py-1 text-sm outline-none"
        />
        <datalist id={`${id}-list`}>
          {suggestions.map((s) => <option key={s} value={s} />)}
        </datalist>
      </div>
      {hint && <p className="text-[11px] text-slate-400 mt-1">{hint}</p>}
    </div>
  );
}

/** Create / edit a job posting in a slide-in panel. */
function JobForm({ job, initial, importInfo, suggestions, onClose, onSave, saving, error }) {
  const [form, setForm] = useState(() =>
    job
      ? {
          ...EMPTY,
          ...job,
          compensation: job.compensation || "",
          duration: job.duration || "",
          min_cgpa: job.min_cgpa ?? "",
          responsibilities: job.responsibilities?.length ? job.responsibilities : [""],
          eligible_batches: (job.eligible_batches || []).map(Number),
          status: job.status === "closed" ? "closed" : "open",
          apply_url: job.apply_url || "",
          source: job.source || "",
          min_skill_match: job.min_skill_match ?? 0,
        }
      : { ...EMPTY, ...(initial || {}) }
  );
  const [batchText, setBatchText] = useState(() => (job?.eligible_batches || initial?.eligible_batches || []).join(", "));

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const set = (key) => (e) => setForm({ ...form, [key]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const batches = batchText.split(/[,\s]+/).map((x) => parseInt(x, 10)).filter((y) => y >= 1990 && y <= 2100);
    onSave({
      ...form,
      title: form.title.trim(),
      company: form.company.trim(),
      location: form.location.trim(),
      description: form.description.trim(),
      compensation: form.compensation.trim() || null,
      duration: form.duration.trim() || null,
      responsibilities: form.responsibilities.map((r) => r.trim()).filter(Boolean),
      min_cgpa: form.min_cgpa === "" ? null : Number(form.min_cgpa),
      eligible_batches: batches,
      openings: Number(form.openings) || 1,
      apply_url: form.apply_url.trim() || null,
      source: form.source.trim() || null,
      min_skill_match: Math.min(100, Math.max(0, parseInt(form.min_skill_match, 10) || 0)),
    });
  };

  const input = "w-full px-3.5 py-2.5 rounded-xl border border-slate-200 outline-none focus:ring-4 focus:ring-violet-100 focus:border-violet-500 text-sm";
  const lbl = "block text-xs font-semibold text-slate-600 mb-1.5";

  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label={job ? "Edit posting" : "New posting"}>
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <form onSubmit={submit} className="relative w-full max-w-2xl h-full bg-white shadow-2xl overflow-y-auto flex flex-col">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{job ? "Edit job posting" : "New job posting"}</h2>
            <p className="text-xs text-slate-500">
              {initial && !job ? "Imported from a real listing — check the details and set a deadline." : "Students see this as soon as it is saved with status “Open”."}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="p-2 rounded-lg text-slate-400 hover:bg-slate-50"><X size={20} /></button>
        </div>

        <div className="p-6 space-y-5 flex-1">
          {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{error}</p>}

          {/* Auto-fill report: what was read from the original job page, and what to check */}
          {importInfo && !importInfo.error && (
            <div className="rounded-2xl border border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50 p-4">
              <p className="flex items-center gap-2 text-sm font-bold text-emerald-800">
                <Sparkles size={16} /> Auto-filled from the original job page
              </p>
              <p className="mt-1 text-xs text-emerald-700">
                Read from: {importInfo.readFrom}. Filled in: {importInfo.found.join(", ")}.
              </p>
              {importInfo.warnings.length > 0 && (
                <ul className="mt-3 space-y-1.5">
                  {importInfo.warnings.map((w) => (
                    <li key={w} className="flex items-start gap-2 text-xs text-amber-800">
                      <AlertTriangle size={14} className="mt-0.5 shrink-0 text-amber-500" /> {w}
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-3 flex items-center gap-1.5 text-[11px] text-emerald-700">
                <CheckCircle2 size={13} /> Please check the details before publishing.
              </p>
            </div>
          )}
          {importInfo?.error && (
            <div role="status" className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
              <p className="flex items-center gap-2 font-semibold"><AlertTriangle size={16} /> Couldn't read the original job page</p>
              <p className="mt-1 text-xs">{importInfo.error} The basic details from the search are filled in - please add the description, responsibilities and skills.</p>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="jf-title" className={lbl}>Job title *</label>
              <input id="jf-title" required minLength={3} value={form.title} onChange={set("title")} className={input} placeholder="e.g. Software Engineer Intern" />
            </div>
            <div>
              <label htmlFor="jf-company" className={lbl}>Company *</label>
              <input id="jf-company" required minLength={2} value={form.company} onChange={set("company")} className={input} />
            </div>
            <div>
              <label htmlFor="jf-type" className={lbl}>Type *</label>
              <select id="jf-type" value={form.job_type} onChange={set("job_type")} className={input}>
                <option>Internship</option>
                <option>Full-time</option>
              </select>
            </div>
            <div>
              <label htmlFor="jf-mode" className={lbl}>Work mode *</label>
              <select id="jf-mode" value={form.work_mode} onChange={set("work_mode")} className={input}>
                <option>On-site</option>
                <option>Hybrid</option>
                <option>Remote</option>
              </select>
            </div>
            <div>
              <label htmlFor="jf-loc" className={lbl}>Location *</label>
              <input id="jf-loc" required minLength={2} value={form.location} onChange={set("location")} className={input} placeholder="e.g. Hyderabad" />
            </div>
            <div>
              <label htmlFor="jf-pay" className={lbl}>{form.job_type === "Internship" ? "Stipend" : "Salary"}</label>
              <input id="jf-pay" value={form.compensation} onChange={set("compensation")} className={input} placeholder={form.job_type === "Internship" ? "₹15,000/month" : "₹6–8 LPA"} />
            </div>
            {form.job_type === "Internship" && (
              <div>
                <label htmlFor="jf-dur" className={lbl}>Duration</label>
                <input id="jf-dur" value={form.duration} onChange={set("duration")} className={input} placeholder="6 months" />
              </div>
            )}
            <div>
              <label htmlFor="jf-open" className={lbl}>Openings *</label>
              <input id="jf-open" type="number" min={1} max={500} required value={form.openings} onChange={set("openings")} className={input} />
            </div>
          </div>

          <div>
            <label htmlFor="jf-desc" className={lbl}>Description * <span className="font-normal text-slate-400">(at least 20 characters)</span></label>
            <textarea id="jf-desc" required minLength={20} rows={4} value={form.description} onChange={set("description")} className={input} />
          </div>

          <div>
            <p className={lbl}>Responsibilities</p>
            <div className="space-y-2">
              {form.responsibilities.map((r, i) => (
                <div key={i} className="flex gap-2">
                  <input
                    aria-label={`Responsibility ${i + 1}`}
                    value={r}
                    maxLength={300}
                    onChange={(e) => setForm({ ...form, responsibilities: form.responsibilities.map((x, k) => (k === i ? e.target.value : x)) })}
                    className={input}
                  />
                  <button type="button" onClick={() => setForm({ ...form, responsibilities: form.responsibilities.filter((_, k) => k !== i) })}
                    aria-label="Remove responsibility" className="px-2 text-slate-400 hover:text-red-500"><X size={16} /></button>
                </div>
              ))}
              {form.responsibilities.length < 15 && (
                <button type="button" onClick={() => setForm({ ...form, responsibilities: [...form.responsibilities, ""] })}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-violet-600 hover:underline">
                  <Plus size={13} /> Add responsibility
                </button>
              )}
            </div>
          </div>

          <div>
            <label htmlFor="jf-url" className={lbl}>Original listing link <span className="font-normal text-slate-400">(optional — students get an “Apply on company site” button)</span></label>
            <input id="jf-url" type="url" value={form.apply_url} onChange={set("apply_url")} className={input} placeholder="https://…" />
            {form.source && <p className="text-[11px] text-slate-400 mt-1">Source: {form.source}</p>}
          </div>

          <SkillInput id="jf-req" label="Required skills *" value={form.required_skills} suggestions={suggestions}
            onChange={(v) => setForm({ ...form, required_skills: v })} hint="Students are matched mainly on these (75% of the match score)." />
          <SkillInput id="jf-pref" label="Nice-to-have skills" value={form.preferred_skills} suggestions={suggestions}
            onChange={(v) => setForm({ ...form, preferred_skills: v })} hint="Bonus skills (25% of the match score)." />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label htmlFor="jf-cgpa" className={lbl}>Minimum CGPA</label>
              <input id="jf-cgpa" type="number" step="0.1" min={0} max={10} value={form.min_cgpa} onChange={set("min_cgpa")} className={input} placeholder="No minimum" />
            </div>
            <div>
              <label htmlFor="jf-batch" className={lbl}>Eligible batches</label>
              <input id="jf-batch" value={batchText} onChange={(e) => setBatchText(e.target.value)} className={input} placeholder="2026, 2027 (blank = all)" />
            </div>
            <div>
              <label htmlFor="jf-dead" className={lbl}>Apply by *</label>
              <input id="jf-dead" type="date" required min={job ? undefined : todayISO()} value={form.apply_deadline} onChange={set("apply_deadline")} className={input} />
            </div>
          </div>

          {/* Only students whose skills match enough can take the test and apply */}
          <div>
            <label htmlFor="jf-minmatch" className={lbl}>
              Minimum skill match to apply: <b className="text-violet-700">{Number(form.min_skill_match) > 0 ? `${form.min_skill_match}%` : "no limit"}</b>
            </label>
            <div className="flex items-center gap-3">
              <input id="jf-minmatch" type="range" min={0} max={100} step={5} value={form.min_skill_match}
                onChange={set("min_skill_match")} className="flex-1 accent-violet-600" />
              <input type="number" min={0} max={100} value={form.min_skill_match} onChange={set("min_skill_match")}
                aria-label="Minimum skill match percent" className="w-20 px-2 py-1.5 rounded-lg border border-slate-200 text-sm text-center" />
            </div>
            <p className="text-[11px] text-slate-400 mt-1">
              Students below this match (from their resume + learned skills) see the job as “not eligible” and can't take the screening test. 0 = everyone can apply.
            </p>
          </div>

          <div>
            <p className={lbl}>Status</p>
            <div className="flex gap-2">
              {[["open", "Open — students can apply"], ["closed", "Closed"]].map(([v, l]) => (
                <label key={v} className={`flex-1 cursor-pointer rounded-xl border px-3 py-2.5 text-sm ${form.status === v ? "border-violet-500 bg-violet-50 text-violet-800 font-semibold" : "border-slate-200 text-slate-600"}`}>
                  <input type="radio" name="jf-status" value={v} checked={form.status === v} onChange={set("status")} className="sr-only" />
                  {l}
                </label>
              ))}
            </div>
          </div>
        </div>

        <div className="sticky bottom-0 bg-white border-t border-slate-100 px-6 py-4 flex justify-end gap-2">
          <button type="button" onClick={onClose} className="px-4 py-2.5 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Cancel</button>
          <button type="submit" disabled={saving || form.required_skills.length === 0}
            className="px-5 py-2.5 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center gap-2">
            {saving && <Loader2 size={15} className="animate-spin" />} {job ? "Save changes" : "Publish posting"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default JobForm;
