import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  Award,
  FileText,
  GraduationCap,
  KeyRound,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Search,
  Users,
  X,
} from "lucide-react";

import AdminLayout from "../../components/AdminLayout.jsx";
import { adminOpenFile, adminRequest, initialsOf } from "../../lib/api.js";

const POLL_MS = 60_000;

const STATUS_STYLE = {
  applied: "bg-blue-50 text-blue-700",
  shortlisted: "bg-violet-50 text-violet-700",
  interview: "bg-amber-50 text-amber-700",
  offered: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-600",
  withdrawn: "bg-slate-100 text-slate-500",
};

const fmtDate = (s) => (s ? new Date(s.replace(" ", "T")).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");
const eduText = (e) => (typeof e === "string" ? e : [e.degree, e.institution, (e.years || []).join("–"), e.score].filter(Boolean).join(" · "));

function Readiness({ value }) {
  if (value == null) return <span className="text-xs text-slate-400">No resume</span>;
  const color = value >= 85 ? "bg-emerald-500" : value >= 60 ? "bg-violet-500" : value >= 40 ? "bg-amber-500" : "bg-red-400";
  return (
    <div className="flex items-center gap-2 min-w-[90px]">
      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${value}%` }} /></div>
      <span className="text-xs font-semibold text-slate-700 tabular-nums w-9 text-right">{value}%</span>
    </div>
  );
}

/** Slide-in panel with the full picture of one student. */
function StudentDrawer({ id, onClose }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  // Forgot-password help: confirm step, then the one-time password to give the student.
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [tempPassword, setTempPassword] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    adminRequest("GET", `/api/admin/students/${id}`)
      .then((x) => !cancelled && setD(x))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [id]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const openResume = async () => {
    setError("");
    try {
      await adminOpenFile(`/api/admin/resumes/${d.resume_id}/file`);
    } catch (e) {
      setError(e.message);
    }
  };

  const resetPassword = async () => {
    setResetting(true);
    setError("");
    try {
      const res = await adminRequest("POST", `/api/admin/students/${id}/reset-password`);
      setTempPassword(res.temporary_password); // shown once - the admin passes it to the student privately
      setConfirmReset(false);
    } catch (e) {
      setError(e.message);
    } finally {
      setResetting(false);
    }
  };

  const copyTemp = async () => {
    try {
      await navigator.clipboard.writeText(tempPassword);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const verdict = d?.resume?.verdict;
  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label="Student details">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative w-full max-w-xl h-full bg-white shadow-2xl overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Student profile</h2>
          <button onClick={onClose} aria-label="Close" className="p-2 rounded-lg text-slate-400 hover:bg-slate-50"><X size={20} /></button>
        </div>

        {!d && !error && <div className="p-12 text-center"><Loader2 className="animate-spin text-violet-600 mx-auto" /></div>}
        {error && <p role="alert" className="m-6 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{error}</p>}

        {d && (
          <div className="p-6 space-y-6">
            <section className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 font-bold flex items-center justify-center shrink-0">{initialsOf(d.full_name)}</div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900">{d.full_name}</p>
                <p className="text-xs text-slate-500">{[d.degree, d.college, d.graduation_year && `Batch ${d.graduation_year}`].filter(Boolean).join(" · ")}</p>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  <a href={`mailto:${d.email}`} className="inline-flex items-center gap-1 hover:text-violet-700"><Mail size={12} />{d.email}</a>
                  {d.phone && <span className="inline-flex items-center gap-1"><Phone size={12} />{d.phone}</span>}
                </div>
                <p className="text-[11px] text-slate-400 mt-1">Joined {fmtDate(d.created_at)}</p>
              </div>
              {d.placed && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 inline-flex items-center gap-1"><Award size={11} />PLACED</span>}
            </section>

            <section className="grid grid-cols-3 gap-3 text-center">
              {[
                ["ATS score", d.ats_score ?? "—"],
                ["CGPA", d.cgpa ?? "—"],
                ["Applications", d.applications],
              ].map(([l, v]) => (
                <div key={l} className="rounded-2xl border border-slate-100 p-3">
                  <p className="text-xl font-extrabold text-slate-900 tabular-nums">{v}</p>
                  <p className="text-[11px] text-slate-500">{l}</p>
                </div>
              ))}
            </section>

            {!d.resume_id ? (
              <p className="rounded-2xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-800">This student hasn't uploaded a resume yet, so there is no skill or readiness data.</p>
            ) : (
              <>
                <section className="rounded-2xl bg-slate-50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500">Target role {d.target_saved ? "(chosen by student)" : "(best match)"}</p>
                      <p className="font-semibold text-slate-900">{d.target_role}</p>
                    </div>
                    <p className="text-2xl font-extrabold text-violet-700 tabular-nums">{d.match_percentage}%</p>
                  </div>
                  {d.missing_core.length > 0 && (
                    <div className="mt-3">
                      <p className="text-xs font-semibold text-slate-600 mb-1.5">Skill gaps for this role</p>
                      <div className="flex flex-wrap gap-1.5">
                        {d.missing_core.map((x) => <span key={x} className="px-2 py-0.5 rounded-md bg-red-50 text-red-600 text-xs font-medium">{x}</span>)}
                      </div>
                    </div>
                  )}
                  {d.roadmap && (
                    <div className="mt-3">
                      <div className="flex justify-between text-xs text-slate-600 mb-1">
                        <span>Learning roadmap — {d.roadmap.skills_completed}/{d.roadmap.skills_total} skills{d.roadmap.current_skill ? ` · now learning ${d.roadmap.current_skill}` : ""}</span>
                        <span className="font-semibold">{d.roadmap.progress_pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-white overflow-hidden"><div className="h-full bg-violet-500" style={{ width: `${d.roadmap.progress_pct}%` }} /></div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        {d.roadmap.is_job_ready ? "Job ready for this role ✓" : d.roadmap.job_ready_date ? `Estimated job ready by ${fmtDate(d.roadmap.job_ready_date)}` : ""}
                      </p>
                    </div>
                  )}
                </section>

                <section>
                  <h3 className="text-sm font-bold text-slate-800 mb-2">Skills ({d.skills.length})</h3>
                  <div className="flex flex-wrap gap-1.5">
                    {d.skills.map((x) => <span key={x} className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 text-xs font-medium">{x}</span>)}
                    {d.learning.map((x) => <span key={x} className="px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 text-xs font-medium">{x} · learning</span>)}
                  </div>
                </section>

                <section className="space-y-3 text-sm">
                  {verdict && <p className="text-slate-600">Resume verdict: <b className="text-slate-800">{typeof verdict === "string" ? verdict : verdict.label}</b> · uploaded {fmtDate(d.resume.uploaded_at)}</p>}
                  {d.resume.education.length > 0 && (
                    <div><p className="font-bold text-slate-800 flex items-center gap-1"><GraduationCap size={14} />Education</p>{d.resume.education.map((e, i) => <p key={i} className="text-slate-600">{eduText(e)}</p>)}</div>
                  )}
                  {d.resume.experience.length > 0 && (
                    <div><p className="font-bold text-slate-800">Experience</p>{d.resume.experience.map((e) => <p key={e} className="text-slate-600">{e}</p>)}</div>
                  )}
                  {d.resume.projects.length > 0 && (
                    <div><p className="font-bold text-slate-800">Projects</p>{d.resume.projects.map((e) => <p key={e} className="text-slate-600">{e}</p>)}</div>
                  )}
                  {Object.keys(d.resume.links || {}).length > 0 && (
                    <div className="flex flex-wrap gap-3">
                      {Object.entries(d.resume.links).map(([k, v]) => (
                        <a key={k} href={v.startsWith("http") ? v : `https://${v}`} target="_blank" rel="noreferrer" className="text-xs font-semibold text-violet-700 hover:underline capitalize">{k} ↗</a>
                      ))}
                    </div>
                  )}
                </section>

                <button onClick={openResume} className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-700">
                  <FileText size={16} /> Open resume ({d.resume_file})
                </button>
              </>
            )}

            {/* Forgot password: give the student a temporary password (they must set a new one at login) */}
            <section className="rounded-2xl border border-slate-100 p-4">
              <h3 className="text-sm font-bold text-slate-800 mb-1 flex items-center gap-1.5"><KeyRound size={14} /> Password</h3>
              {tempPassword ? (
                <div className="space-y-2">
                  <p className="text-xs text-slate-600">Temporary password for {d.full_name}. Share it privately (in person or by phone). It is shown only once.</p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 rounded-lg bg-slate-900 px-3 py-2 text-center font-mono text-sm tracking-wider text-white">{tempPassword}</code>
                    <button onClick={copyTemp} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                      {copied ? "Copied ✓" : "Copy"}
                    </button>
                  </div>
                  <p className="text-[11px] text-slate-500">When the student logs in with it, they must choose a new password before using the portal.</p>
                </div>
              ) : confirmReset ? (
                <div className="space-y-2">
                  <p className="text-xs text-slate-600">Reset the password for <b>{d.full_name}</b>? Their current password will stop working.</p>
                  <div className="flex gap-2">
                    <button disabled={resetting} onClick={resetPassword}
                      className="px-3 py-2 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold disabled:opacity-60 inline-flex items-center gap-1.5">
                      {resetting && <Loader2 size={12} className="animate-spin" />} Yes, reset password
                    </button>
                    <button onClick={() => setConfirmReset(false)} className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600">Cancel</button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-3">
                  <p className="text-xs text-slate-500">Student forgot their password? Create a temporary one for them.</p>
                  <button onClick={() => setConfirmReset(true)} className="shrink-0 px-3 py-2 rounded-lg border border-violet-200 text-violet-700 text-xs font-semibold hover:bg-violet-50">
                    Reset password
                  </button>
                </div>
              )}
            </section>

            <section>
              <h3 className="text-sm font-bold text-slate-800 mb-2">Applications</h3>
              {d.applications_list.length === 0 ? (
                <p className="text-sm text-slate-500">No applications yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-100">
                  {d.applications_list.map((a) => (
                    <li key={a.application_id} className="p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-800 truncate">{a.job}</p>
                        <p className="text-xs text-slate-500">{a.company} · {a.match_percentage}% match · {fmtDate(a.applied_at)}</p>
                      </div>
                      <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full ${STATUS_STYLE[a.status] || ""}`}>{a.status_label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

const ATS_BANDS = { "80-100": [80, 100, "ATS 80–100 (strong)"], "65-79": [65, 79, "ATS 65–79 (competitive)"], "0-64": [0, 64, "ATS below 65"] };

function AdminStudents() {
  // Links from the dashboard open this page already filtered, e.g. ?ats=80-100, ?role=..., ?gap=Docker, ?open=5
  const [params, setParams] = useSearchParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(() => params.get("filter") || "all");
  const [batch, setBatch] = useState("");
  const [sort, setSort] = useState(() => params.get("sort") || "recent");
  const [openId, setOpenId] = useState(() => Number(params.get("open")) || null);
  const ats = ATS_BANDS[params.get("ats")] ? params.get("ats") : "";
  const role = params.get("role") || "";
  const gap = params.get("gap") || "";
  const dropParam = (key) => {
    const next = new URLSearchParams(params);
    next.delete(key);
    setParams(next, { replace: true });
  };

  useEffect(() => {
    let cancelled = false;
    adminRequest("GET", "/api/admin/students")
      .then((res) => !cancelled && setData(res))
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    // Live updates: newly registered students and new resumes appear automatically.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") {
        adminRequest("GET", "/api/admin/students").then((res) => !cancelled && setData(res)).catch(() => {});
      }
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      setData(await adminRequest("GET", "/api/admin/students"));
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const batches = useMemo(() => [...new Set((data?.students || []).map((s) => s.graduation_year).filter(Boolean))].sort(), [data]);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = (data?.students || []).filter((s) => {
      if (filter === "no_resume" && s.resume_id) return false;
      if (filter === "with_resume" && !s.resume_id) return false;
      if (ats && !(s.ats_score && s.ats_score >= ATS_BANDS[ats][0] && s.ats_score <= ATS_BANDS[ats][1])) return false;
      if (role && s.target_role !== role) return false;
      if (gap && !(s.missing_core || []).some((m) => m.toLowerCase() === gap.toLowerCase())) return false;
      if (filter === "placed" && !s.placed) return false;
      if (filter === "job_ready" && !(s.match_percentage >= 85)) return false;
      if (filter === "needs_help" && !(s.resume_id && s.match_percentage < 50)) return false;
      if (batch && String(s.graduation_year) !== batch) return false;
      if (q && ![s.full_name, s.email, s.college, s.target_role].join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
    const by = {
      recent: (a, b) => (b.created_at || "").localeCompare(a.created_at || ""),
      name: (a, b) => a.full_name.localeCompare(b.full_name),
      ats: (a, b) => (b.ats_score ?? -1) - (a.ats_score ?? -1),
      match: (a, b) => (b.match_percentage ?? -1) - (a.match_percentage ?? -1),
    };
    return [...list].sort(by[sort]);
  }, [data, query, filter, batch, sort, ats, role, gap]);

  // Filters that came from a dashboard link, shown as removable chips
  const chips = [
    ats && ["ats", ATS_BANDS[ats][2]],
    role && ["role", `Target role: ${role}`],
    gap && ["gap", `Missing skill: ${gap}`],
  ].filter(Boolean);

  const summary = data?.summary;
  const actions = (
    <button onClick={refresh} disabled={loading} className="flex items-center gap-2 bg-violet-50 hover:bg-violet-100 text-violet-700 px-3.5 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-50">
      <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
    </button>
  );

  return (
    <AdminLayout title="Students" breadcrumb="Admin Portal / Students" actions={actions}>
      <div className="space-y-5">
        {error && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3.5 text-sm text-red-700 flex justify-between gap-3">
            <span className="flex gap-2"><AlertCircle size={17} className="shrink-0 mt-0.5" />{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss"><X size={15} /></button>
          </div>
        )}

        {summary && (
          <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              ["Registered students", summary.total],
              ["Resumes uploaded", summary.with_resume],
              ["Job ready (85%+)", (data.students || []).filter((s) => s.match_percentage >= 85).length],
              ["Placed (offer received)", summary.placed],
            ].map(([l, v]) => (
              <div key={l} className="bg-white rounded-2xl border border-slate-100 p-4">
                <p className="text-2xl font-extrabold text-slate-900 tabular-nums">{v}</p>
                <p className="text-xs text-slate-500 mt-0.5">{l}</p>
              </div>
            ))}
          </section>
        )}

        <div className="bg-white rounded-2xl border border-slate-100 p-3 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <label htmlFor="stu-q" className="sr-only">Search students</label>
            <input id="stu-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, email, college or role…"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-violet-500" />
          </div>
          <label htmlFor="stu-f" className="sr-only">Filter</label>
          <select id="stu-f" value={filter} onChange={(e) => setFilter(e.target.value)} className="px-3 py-2 text-sm rounded-xl border border-slate-200">
            <option value="all">All students</option>
            <option value="job_ready">Job ready (85%+)</option>
            <option value="needs_help">Needs help (&lt;50%)</option>
            <option value="with_resume">Resume uploaded</option>
            <option value="no_resume">No resume yet</option>
            <option value="placed">Placed</option>
          </select>
          <label htmlFor="stu-b" className="sr-only">Batch</label>
          <select id="stu-b" value={batch} onChange={(e) => setBatch(e.target.value)} className="px-3 py-2 text-sm rounded-xl border border-slate-200">
            <option value="">All batches</option>
            {batches.map((b) => <option key={b} value={String(b)}>Batch {b}</option>)}
          </select>
          <label htmlFor="stu-s" className="sr-only">Sort</label>
          <select id="stu-s" value={sort} onChange={(e) => setSort(e.target.value)} className="px-3 py-2 text-sm rounded-xl border border-slate-200">
            <option value="recent">Newest first</option>
            <option value="name">Name A–Z</option>
            <option value="ats">Highest ATS</option>
            <option value="match">Highest readiness</option>
          </select>
        </div>

        {chips.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-500">Showing <b className="text-slate-800">{rows.length}</b> student{rows.length === 1 ? "" : "s"} ·</span>
            {chips.map(([key, label]) => (
              <span key={key} className="inline-flex items-center gap-1.5 rounded-full bg-violet-100 text-violet-800 pl-3 pr-1.5 py-1 text-xs font-semibold">
                {label}
                <button onClick={() => dropParam(key)} aria-label={`Remove filter ${label}`} className="rounded-full p-0.5 hover:bg-violet-200"><X size={12} /></button>
              </span>
            ))}
            <button onClick={() => setParams({}, { replace: true })} className="text-xs font-semibold text-slate-500 hover:text-slate-800 underline">Clear</button>
          </div>
        )}

        {loading && !data ? (
          <div className="bg-white rounded-3xl border border-slate-100 p-12 text-center"><Loader2 className="animate-spin text-violet-600 mx-auto" /></div>
        ) : rows.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-100 p-12 text-center">
            <Users className="mx-auto text-slate-300 mb-2" size={30} />
            <p className="text-sm font-semibold text-slate-700">{data?.students?.length ? "No students match your filters" : "No students have registered yet"}</p>
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-100 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
                  <th className="p-3">Student</th>
                  <th className="p-3">Batch</th>
                  <th className="p-3">ATS</th>
                  <th className="p-3">Target role · readiness</th>
                  <th className="p-3">Applications</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.student_id} onClick={() => setOpenId(s.student_id)} className="border-b border-slate-50 last:border-0 hover:bg-violet-50/40 cursor-pointer">
                    <td className="p-3">
                      <p className="font-semibold text-slate-900">{s.full_name}</p>
                      <p className="text-xs text-slate-500">{s.college || s.email}</p>
                    </td>
                    <td className="p-3 tabular-nums">{s.graduation_year || "—"}</td>
                    <td className="p-3 tabular-nums">{s.ats_score ?? "—"}</td>
                    <td className="p-3">
                      {s.target_role && <p className="text-xs text-slate-600 mb-1">{s.target_role}</p>}
                      <Readiness value={s.match_percentage} />
                    </td>
                    <td className="p-3 tabular-nums">{s.applications}{s.offers > 0 && <span className="text-xs text-emerald-600"> · {s.offers} offer{s.offers > 1 ? "s" : ""}</span>}</td>
                    <td className="p-3">
                      {s.placed ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Placed</span>
                      ) : !s.resume_id ? (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-700">No resume</span>
                      ) : (
                        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">Preparing</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openId && <StudentDrawer key={openId} id={openId} onClose={() => { setOpenId(null); if (params.get("open")) dropParam("open"); }} />}
    </AdminLayout>
  );
}

export default AdminStudents;
