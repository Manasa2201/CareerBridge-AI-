import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  BriefcaseBusiness,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Loader2,
  MapPin,
  Pencil,
  Plus,
  Power,
  RefreshCw,
  Search,
  Trash2,
  Users,
  X,
} from "lucide-react";

import AdminLayout from "../../components/AdminLayout.jsx";
import JobForm from "../../components/admin/JobForm.jsx";
import AssessmentEditor from "../../components/admin/AssessmentEditor.jsx";
import { adminRequest } from "../../lib/api.js";

const fmt = (iso) => new Date(iso + "T00:00:00").toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

function AdminJobs() {
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [skills, setSkills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);         // null = closed, {} = new, job = edit
  const [formError, setFormError] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [confirmSamples, setConfirmSamples] = useState(false);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [testJobId, setTestJobId] = useState(null);      // job whose screening test is open

  useEffect(() => {
    let cancelled = false;
    Promise.all([adminRequest("GET", "/api/admin/jobs"), adminRequest("GET", "/api/admin/skills")])
      .then(([jobs, sk]) => {
        if (cancelled) return;
        setData(jobs);
        setSkills(sk.skills);
      })
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const reload = async () => setData(await adminRequest("GET", "/api/admin/jobs"));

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

  const run = async (fn) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fn();
      await reload();
      if (res?.message) setNotice(res.message);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const save = async (body) => {
    setFormError("");
    setBusy(true);
    try {
      const isEdit = Boolean(editing?.job_id);
      const res = await adminRequest(isEdit ? "PUT" : "POST", isEdit ? `/api/admin/jobs/${editing.job_id}` : "/api/admin/jobs", body);
      await reload();
      setNotice(res.message);
      setEditing(null);
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const jobs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.jobs || []).filter((j) => {
      if (statusFilter === "open" && !j.is_open) return false;
      if (statusFilter === "closed" && j.is_open) return false;
      if (statusFilter === "sample" && !j.is_sample) return false;
      if (q && ![j.title, j.company, j.location, ...j.required_skills].join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, query, statusFilter]);

  const summary = data?.summary;
  const openSamples = (data?.jobs || []).filter((j) => j.is_sample && j.is_open).length;

  const actions = (
    <>
      <button onClick={refresh} disabled={loading} className="hidden sm:flex items-center gap-2 bg-violet-50 hover:bg-violet-100 text-violet-700 px-3.5 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-50">
        <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
      </button>
      <button onClick={() => { setFormError(""); setEditing({}); }} className="flex items-center gap-1.5 bg-violet-600 hover:bg-violet-700 text-white px-4 py-2 rounded-xl text-xs font-semibold">
        <Plus size={15} /> New posting
      </button>
    </>
  );

  return (
    <AdminLayout title="Job Postings" breadcrumb="Admin Portal / Job Postings" actions={actions}>
      <div className="space-y-5">
        {error && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 flex justify-between gap-3">
            <span className="flex gap-2"><AlertCircle size={17} className="shrink-0 mt-0.5" />{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss"><X size={15} /></button>
          </div>
        )}
        {notice && (
          <div role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3.5 text-sm text-emerald-700 flex justify-between gap-3">
            <span className="flex gap-2"><CheckCircle2 size={17} className="shrink-0 mt-0.5" />{notice}</span>
            <button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button>
          </div>
        )}

        {summary && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ["Total postings", summary.total],
              ["Open now", summary.open],
              ["Closed", summary.closed],
              ["Applicants", summary.applicants],
            ].map(([l, v]) => (
              <div key={l} className="bg-white rounded-2xl border border-slate-100 p-4">
                <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{v}</p>
                <p className="text-xs text-slate-500 mt-0.5">{l}</p>
              </div>
            ))}
          </section>
        )}

        {openSamples > 0 && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-amber-800">
              <b>{openSamples} sample posting{openSamples === 1 ? "" : "s"}</b> from fictional companies {openSamples === 1 ? "is" : "are"} still visible to students.
              Remove them once you've posted real openings.
            </p>
            {confirmSamples ? (
              <div className="flex gap-2">
                <button disabled={busy} onClick={() => { setConfirmSamples(false); run(() => adminRequest("POST", "/api/admin/jobs/remove-samples")); }}
                  className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold">Yes, remove samples</button>
                <button onClick={() => setConfirmSamples(false)} className="px-3 py-2 rounded-xl border border-amber-300 text-amber-800 text-xs font-semibold">Cancel</button>
              </div>
            ) : (
              <button onClick={() => setConfirmSamples(true)} className="px-3 py-2 rounded-xl bg-white border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-100">
                Remove sample postings
              </button>
            )}
          </div>
        )}

        <div className="bg-white rounded-2xl border border-slate-100 p-3 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <label htmlFor="job-q" className="sr-only">Search postings</label>
            <input id="job-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search title, company, location or skill…"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-violet-500" />
          </div>
          <div role="tablist" aria-label="Filter postings" className="flex gap-1 p-1 rounded-xl bg-slate-50">
            {[["all", "All"], ["open", "Open"], ["closed", "Closed"], ["sample", "Sample"]].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={statusFilter === k} onClick={() => setStatusFilter(k)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold ${statusFilter === k ? "bg-white shadow-sm text-violet-700" : "text-slate-500"}`}>{l}</button>
            ))}
          </div>
        </div>

        {loading && !data ? (
          <div className="bg-white rounded-3xl border border-slate-100 p-12 text-center"><Loader2 className="animate-spin text-violet-600 mx-auto" /></div>
        ) : jobs.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-100 p-12 text-center">
            <BriefcaseBusiness className="mx-auto text-slate-300 mb-2" size={30} />
            <p className="text-sm font-semibold text-slate-700">{data?.jobs?.length ? "No postings match your filters" : "No job postings yet"}</p>
            {!data?.jobs?.length && (
              <button onClick={() => setEditing({})} className="mt-3 px-4 py-2 rounded-xl bg-violet-600 text-white text-xs font-semibold">Post the first opening</button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {jobs.map((j) => (
              <article key={j.job_id} className={`bg-white rounded-2xl border p-5 ${j.is_open ? "border-slate-100" : "border-slate-100 opacity-80"}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-slate-900">{j.title}</h3>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${j.is_open ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>
                        {j.is_open ? "OPEN" : j.status === "closed" ? "CLOSED" : "DEADLINE PASSED"}
                      </span>
                      {j.is_sample && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">SAMPLE</span>}
                      {j.source && <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-50 text-sky-700">VIA {j.source.toUpperCase()}</span>}
                      {j.apply_url && (
                        <a href={j.apply_url} target="_blank" rel="noopener noreferrer" className="text-[11px] font-semibold text-sky-700 hover:underline">Original ↗</a>
                      )}
                    </div>
                    <p className="text-sm text-slate-500 mt-0.5">{j.company} · {j.job_type}{j.compensation ? ` · ${j.compensation}` : ""}</p>
                  </div>
                  <button onClick={() => navigate(`/admin/applications?job=${j.job_id}`)}
                    className="shrink-0 text-center rounded-xl bg-violet-50 hover:bg-violet-100 px-3 py-2">
                    <p className="text-lg font-extrabold text-violet-700 leading-none tabular-nums">{j.applicants}</p>
                    <p className="text-[10px] font-semibold text-violet-600 mt-1 flex items-center gap-1"><Users size={10} /> applicants</p>
                  </button>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1"><MapPin size={12} />{j.location} · {j.work_mode}</span>
                  <span className={`inline-flex items-center gap-1 ${j.is_open && j.days_left <= 3 ? "text-red-600 font-semibold" : ""}`}>
                    <CalendarClock size={12} /> Apply by {fmt(j.apply_deadline)}
                  </span>
                  <span>{j.openings} opening{j.openings === 1 ? "" : "s"}</span>
                  {j.min_cgpa != null && <span>CGPA {j.min_cgpa}+</span>}
                  {j.eligible_batches.length > 0 && <span>Batch {j.eligible_batches.join(", ")}</span>}
                  {j.min_skill_match > 0 && <span>Skill match {j.min_skill_match}%+</span>}
                </div>
                {/* Screening test status */}
                <div className="mt-3">
                  {j.assessment?.is_published ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-100">
                      <ClipboardList size={12} /> Test: {j.assessment.questions} questions · pass {j.assessment.pass_percentage}% · {j.assessment.time_limit_minutes} min
                      {j.assessment.students_taken > 0 && <> · {j.assessment.students_passed}/{j.assessment.students_taken} passed</>}
                    </span>
                  ) : j.assessment?.exists ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-100">
                      <ClipboardList size={12} /> Test draft ({j.assessment.questions} questions) — not published
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1 rounded-lg bg-slate-50 text-slate-500 border border-slate-100">
                      <ClipboardList size={12} /> No screening test — students apply directly
                    </span>
                  )}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {j.required_skills.map((s) => <span key={s} className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[11px] font-medium">{s}</span>)}
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center justify-end gap-2">
                  <button onClick={() => setTestJobId(j.job_id)} className="px-3 py-1.5 rounded-lg bg-violet-50 hover:bg-violet-100 text-xs font-semibold text-violet-700 inline-flex items-center gap-1">
                    <ClipboardList size={12} /> Screening test
                  </button>
                  <button onClick={() => { setFormError(""); setEditing(j); }} className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1">
                    <Pencil size={12} /> Edit
                  </button>
                  <button disabled={busy} onClick={() => run(() => adminRequest("PATCH", `/api/admin/jobs/${j.job_id}/status`, { status: j.is_open ? "closed" : "open" }))}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-600 inline-flex items-center gap-1 disabled:opacity-50">
                    <Power size={12} /> {j.is_open ? "Close" : "Reopen"}
                  </button>
                  {confirmDelete === j.job_id ? (
                    <>
                      <button disabled={busy} onClick={() => { setConfirmDelete(null); run(() => adminRequest("DELETE", `/api/admin/jobs/${j.job_id}`)); }}
                        className="px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-semibold">Delete permanently</button>
                      <button onClick={() => setConfirmDelete(null)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600">Cancel</button>
                    </>
                  ) : (
                    <button onClick={() => setConfirmDelete(j.job_id)} disabled={j.applicants > 0}
                      title={j.applicants > 0 ? "Postings with applicants can't be deleted — close them instead" : "Delete"}
                      className="px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed">
                      <Trash2 size={12} /> Delete
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      {testJobId && (
        <AssessmentEditor
          key={testJobId}
          jobId={testJobId}
          onClose={() => { setTestJobId(null); reload().catch(() => {}); }}
          onSaved={() => reload().catch(() => {})}
        />
      )}

      {editing && (
        <JobForm
          key={editing.job_id || "new"}
          job={editing.job_id ? editing : null}
          suggestions={skills}
          saving={busy}
          error={formError}
          onClose={() => setEditing(null)}
          onSave={save}
        />
      )}
    </AdminLayout>
  );
}

export default AdminJobs;
