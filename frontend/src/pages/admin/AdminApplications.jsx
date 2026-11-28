import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  FileText,
  Loader2,
  Mail,
  Phone,
  RefreshCw,
  Search,
  X,
} from "lucide-react";

import AdminLayout from "../../components/AdminLayout.jsx";
import { adminOpenFile, adminRequest, initialsOf } from "../../lib/api.js";

const POLL_MS = 30_000;

const STATUS_STYLE = {
  applied: "bg-blue-50 text-blue-700",
  shortlisted: "bg-violet-50 text-violet-700",
  interview: "bg-amber-50 text-amber-700",
  offered: "bg-emerald-50 text-emerald-700",
  rejected: "bg-red-50 text-red-600",
  withdrawn: "bg-slate-100 text-slate-500",
};

const ACTION_STYLE = {
  shortlisted: "bg-violet-600 hover:bg-violet-700 text-white",
  interview: "bg-amber-500 hover:bg-amber-600 text-white",
  offered: "bg-emerald-600 hover:bg-emerald-700 text-white",
  rejected: "border border-red-200 text-red-600 hover:bg-red-50",
};

const ACTION_LABEL = { shortlisted: "Shortlist", interview: "Move to interview", offered: "Make offer", rejected: "Reject" };

const fmtDate = (s) => (s ? new Date(s.replace(" ", "T")).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");
const fmtDateTime = (s) => (s ? new Date(s.replace(" ", "T")).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const eduText = (e) => (typeof e === "string" ? e : [e.degree, e.institution, (e.years || []).join("–"), e.score].filter(Boolean).join(" · "));

const StatusPill = ({ status, label }) => (
  <span className={`text-[11px] font-bold px-2 py-0.5 rounded-full whitespace-nowrap ${STATUS_STYLE[status] || "bg-slate-100 text-slate-600"}`}>{label}</span>
);

function MatchBar({ value }) {
  const v = value ?? 0;
  const color = v >= 85 ? "bg-emerald-500" : v >= 60 ? "bg-violet-500" : v >= 40 ? "bg-amber-500" : "bg-red-400";
  return (
    <div className="flex items-center gap-2 min-w-[90px]">
      <div className="flex-1 h-1.5 rounded-full bg-slate-100 overflow-hidden"><div className={`h-full ${color}`} style={{ width: `${v}%` }} /></div>
      <span className="text-xs font-semibold text-slate-700 tabular-nums w-9 text-right">{value == null ? "—" : `${v}%`}</span>
    </div>
  );
}

/** Slide-in panel: everything needed to decide on one application. */
function ApplicationDrawer({ id, onClose, onChanged }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    adminRequest("GET", `/api/admin/applications/${id}`)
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

  const move = async (status) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await adminRequest("PATCH", `/api/admin/applications/${id}/status`, { status, note: note.trim() || null });
      setD(await adminRequest("GET", `/api/admin/applications/${id}`));
      setNote("");
      setNotice(res.message);
      onChanged();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const openResume = async () => {
    setError("");
    try {
      await adminOpenFile(`/api/admin/resumes/${d.student.resume_id}/file`);
    } catch (e) {
      setError(e.message);
    }
  };

  const s = d?.student;
  return (
    <div className="fixed inset-0 z-[60] flex justify-end" role="dialog" aria-modal="true" aria-label="Application details">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div className="relative w-full max-w-xl h-full bg-white shadow-2xl overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-100 px-6 py-4 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Application</h2>
          <button onClick={onClose} aria-label="Close" className="p-2 rounded-lg text-slate-400 hover:bg-slate-50"><X size={20} /></button>
        </div>

        {!d && !error && <div className="p-12 text-center"><Loader2 className="animate-spin text-violet-600 mx-auto" /></div>}
        {error && <p role="alert" className="m-6 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{error}</p>}

        {d && (
          <div className="p-6 space-y-6">
            <section className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-violet-100 text-violet-700 font-bold flex items-center justify-center shrink-0">{initialsOf(s.full_name)}</div>
              <div className="min-w-0 flex-1">
                <p className="font-bold text-slate-900">{s.full_name}</p>
                <p className="text-xs text-slate-500">{[s.degree, s.college, s.graduation_year && `Batch ${s.graduation_year}`].filter(Boolean).join(" · ")}</p>
                <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
                  <a href={`mailto:${s.email}`} className="inline-flex items-center gap-1 hover:text-violet-700"><Mail size={12} />{s.email}</a>
                  {s.phone && <span className="inline-flex items-center gap-1"><Phone size={12} />{s.phone}</span>}
                </div>
              </div>
              <StatusPill status={d.status} label={d.status_label} />
            </section>

            <section className="rounded-2xl bg-slate-50 p-4">
              <p className="text-xs text-slate-500">Applied for</p>
              <p className="font-semibold text-slate-900">{d.job.title} · {d.job.company}</p>
              <p className="text-xs text-slate-500 mt-0.5">Applied {fmtDate(d.applied_at)}</p>
            </section>

            <section className={`grid ${d.assessment_score != null ? "grid-cols-4" : "grid-cols-3"} gap-3 text-center`}>
              {[
                ["Skill match", d.match_now?.percentage != null ? `${d.match_now.percentage}%` : "—"],
                ...(d.assessment_score != null ? [["Test score", `${d.assessment_score}%`]] : []),
                ["ATS score", s.ats_score ?? "—"],
                ["CGPA", s.cgpa ?? "—"],
              ].map(([l, v]) => (
                <div key={l} className="rounded-2xl border border-slate-100 p-3">
                  <p className="text-xl font-extrabold text-slate-900 tabular-nums">{v}</p>
                  <p className="text-[11px] text-slate-500">{l}</p>
                </div>
              ))}
            </section>

            {d.match_now && (
              <section>
                <h3 className="text-sm font-bold text-slate-800 mb-2">Required skills</h3>
                <div className="flex flex-wrap gap-1.5">
                  {d.match_now.matched_required.map((x) => <span key={x} className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-xs font-medium">✓ {x}</span>)}
                  {d.match_now.missing_required.map((x) => <span key={x} className="px-2 py-0.5 rounded-md bg-red-50 text-red-600 text-xs font-medium">✗ {x}</span>)}
                </div>
                {(d.match_now.matched_preferred.length > 0 || d.match_now.missing_preferred.length > 0) && (
                  <>
                    <h3 className="text-sm font-bold text-slate-800 mt-3 mb-2">Nice-to-have</h3>
                    <div className="flex flex-wrap gap-1.5">
                      {d.match_now.matched_preferred.map((x) => <span key={x} className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-xs font-medium">✓ {x}</span>)}
                      {d.match_now.missing_preferred.map((x) => <span key={x} className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-xs font-medium">{x}</span>)}
                    </div>
                  </>
                )}
              </section>
            )}

            {d.cover_note && (
              <section>
                <h3 className="text-sm font-bold text-slate-800 mb-2">Cover note</h3>
                <p className="text-sm text-slate-700 whitespace-pre-wrap rounded-2xl border border-slate-100 p-3">{d.cover_note}</p>
              </section>
            )}

            {(d.education.length > 0 || d.projects.length > 0 || d.experience.length > 0) && (
              <section className="space-y-3 text-sm">
                {d.education.length > 0 && (
                  <div><p className="font-bold text-slate-800">Education</p>{d.education.map((e, i) => <p key={i} className="text-slate-600">{eduText(e)}</p>)}</div>
                )}
                {d.experience.length > 0 && (
                  <div><p className="font-bold text-slate-800">Experience</p>{d.experience.map((e) => <p key={e} className="text-slate-600">{e}</p>)}</div>
                )}
                {d.projects.length > 0 && (
                  <div><p className="font-bold text-slate-800">Projects</p>{d.projects.map((e) => <p key={e} className="text-slate-600">{e}</p>)}</div>
                )}
              </section>
            )}

            {s.resume_id && (
              <button onClick={openResume} className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-sm font-semibold text-slate-700">
                <FileText size={16} /> Open resume ({s.resume_file})
              </button>
            )}

            <section>
              <h3 className="text-sm font-bold text-slate-800 mb-2">Timeline</h3>
              <ol className="space-y-2.5 border-l-2 border-slate-100 pl-4">
                {d.events.map((e, i) => (
                  <li key={i} className="relative">
                    <span className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-violet-500" />
                    <p className="text-sm font-semibold text-slate-800">{e.label} <span className="text-xs font-normal text-slate-400">{fmtDateTime(e.created_at)}</span></p>
                    {e.note && <p className="text-xs text-slate-600">{e.note}</p>}
                  </li>
                ))}
              </ol>
            </section>

            <section className="rounded-2xl border border-slate-100 p-4 space-y-3">
              {notice && <p role="status" className="text-sm text-emerald-700 bg-emerald-50 rounded-xl p-2.5">{notice}</p>}
              {d.next_statuses.length === 0 ? (
                <p className="text-sm text-slate-500">This application is {d.status_label.toLowerCase()} — no further steps.</p>
              ) : (
                <>
                  <label htmlFor="app-note" className="block text-xs font-semibold text-slate-600">Note to the student (optional — shown on their timeline)</label>
                  <textarea id="app-note" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Interview on Monday 10 AM, Room 204"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm outline-none focus:ring-4 focus:ring-violet-100 focus:border-violet-500" />
                  <div className="flex flex-wrap gap-2">
                    {d.next_statuses.map((st) => (
                      <button key={st} disabled={busy} onClick={() => move(st)}
                        className={`px-4 py-2 rounded-xl text-sm font-semibold disabled:opacity-50 ${ACTION_STYLE[st]}`}>
                        {ACTION_LABEL[st]}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}

function AdminApplications() {
  const [params, setParams] = useSearchParams();
  const jobFilter = params.get("job") || "";
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  // Links from the dashboard: ?status=interview (a pipeline stage) or ?open=12 (one application)
  const [statusFilter, setStatusFilter] = useState(() => params.get("status") || "all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState([]);
  const [openId, setOpenId] = useState(() => Number(params.get("open")) || null);
  const [busy, setBusy] = useState(false);
  const [lastSync, setLastSync] = useState(null);
  const jobRef = useRef(jobFilter);

  const load = async (job = jobRef.current) => {
    const res = await adminRequest("GET", `/api/admin/applications${job ? `?job_id=${job}` : ""}`);
    if (job !== jobRef.current) return; // filter changed while loading
    setData(res);
    setLastSync(new Date());
  };

  useEffect(() => {
    jobRef.current = jobFilter;
    let cancelled = false;
    adminRequest("GET", `/api/admin/applications${jobFilter ? `?job_id=${jobFilter}` : ""}`)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setLastSync(new Date());
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));

    // Live updates: new applications from students appear without refreshing.
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load(jobFilter).catch(() => {});
    }, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [jobFilter]);

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (data?.applications || []).filter((a) => {
      if (statusFilter !== "all" && a.status !== statusFilter) return false;
      if (q && ![a.student.full_name, a.student.email, a.student.college, a.job.title, a.job.company].join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [data, query, statusFilter]);

  // Bulk actions only offer statuses that every selected application can move to.
  const bulkOptions = useMemo(() => {
    const chosen = (data?.applications || []).filter((a) => selected.includes(a.application_id));
    if (!chosen.length) return [];
    return ["shortlisted", "interview", "offered", "rejected"].filter((st) => chosen.some((a) => a.next_statuses.includes(st)));
  }, [data, selected]);

  const toggle = (id) => setSelected((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const allVisibleSelected = rows.length > 0 && rows.every((r) => selected.includes(r.application_id));
  const toggleAll = () =>
    setSelected(allVisibleSelected ? selected.filter((id) => !rows.some((r) => r.application_id === id)) : [...new Set([...selected, ...rows.map((r) => r.application_id)])]);

  const bulk = async (status) => {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await adminRequest("POST", "/api/admin/applications/bulk-status", { application_ids: selected, status });
      setNotice(res.message);
      setSelected([]);
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  const summary = data?.summary || {};
  const total = data?.applications?.length || 0;

  const actions = (
    <button onClick={refresh} disabled={loading} className="flex items-center gap-2 bg-violet-50 hover:bg-violet-100 text-violet-700 px-3.5 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-50">
      <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
    </button>
  );

  return (
    <AdminLayout title="Applications" breadcrumb="Admin Portal / Applications" actions={actions}>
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

        <section className="grid grid-cols-3 sm:grid-cols-6 gap-3">
          {[["all", "All", total], ...Object.entries(data?.status_labels || {}).map(([k, l]) => [k, l, summary[k] || 0])].map(([k, l, v]) => (
            <button key={k} onClick={() => setStatusFilter(k)} aria-pressed={statusFilter === k}
              className={`rounded-2xl border p-3 text-left transition ${statusFilter === k ? "border-violet-500 bg-violet-50" : "border-slate-100 bg-white hover:border-slate-200"}`}>
              <p className="text-xl font-extrabold text-slate-900 tabular-nums">{v}</p>
              <p className="text-[11px] text-slate-500">{l}</p>
            </button>
          ))}
        </section>

        <div className="bg-white rounded-2xl border border-slate-100 p-3 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[200px]">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <label htmlFor="app-q" className="sr-only">Search applications</label>
            <input id="app-q" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search student, email, college or job…"
              className="w-full pl-9 pr-3 py-2 text-sm rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-violet-500" />
          </div>
          <label htmlFor="app-job" className="sr-only">Filter by job</label>
          <select id="app-job" value={jobFilter} onChange={(e) => { setLoading(true); setSelected([]); setParams(e.target.value ? { job: e.target.value } : {}); }}
            className="px-3 py-2 text-sm rounded-xl border border-slate-200 max-w-[280px]">
            <option value="">All job postings</option>
            {(data?.jobs || []).map((j) => <option key={j.job_id} value={j.job_id}>{j.title} — {j.company}</option>)}
          </select>
          {lastSync && <span className="text-[11px] text-slate-400">Live · updated {lastSync.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>}
        </div>

        {selected.length > 0 && (
          <div className="sticky top-2 z-20 rounded-2xl bg-slate-900 text-white p-3 flex flex-wrap items-center gap-3 shadow-lg">
            <span className="text-sm font-semibold">{selected.length} selected</span>
            <div className="flex flex-wrap gap-2 ml-auto">
              {bulkOptions.map((st) => (
                <button key={st} disabled={busy} onClick={() => bulk(st)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold disabled:opacity-50 ${st === "rejected" ? "bg-red-500 hover:bg-red-600" : "bg-white/10 hover:bg-white/20"}`}>
                  {ACTION_LABEL[st]}
                </button>
              ))}
              {bulkOptions.length === 0 && <span className="text-xs text-slate-300">No common next step for these</span>}
              <button onClick={() => setSelected([])} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white">Clear</button>
            </div>
          </div>
        )}

        {loading && !data ? (
          <div className="bg-white rounded-3xl border border-slate-100 p-12 text-center"><Loader2 className="animate-spin text-violet-600 mx-auto" /></div>
        ) : rows.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-100 p-12 text-center">
            <ClipboardList className="mx-auto text-slate-300 mb-2" size={30} />
            <p className="text-sm font-semibold text-slate-700">{total ? "No applications match your filters" : "No applications yet"}</p>
            {!total && <p className="text-xs text-slate-500 mt-1">They appear here automatically as students apply.</p>}
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-100 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] uppercase tracking-wide text-slate-400 border-b border-slate-100">
                  <th className="p-3 w-10"><input type="checkbox" aria-label="Select all" checked={allVisibleSelected} onChange={toggleAll} /></th>
                  <th className="p-3">Student</th>
                  <th className="p-3">Job</th>
                  <th className="p-3">Match</th>
                  <th className="p-3">Test</th>
                  <th className="p-3">ATS</th>
                  <th className="p-3">CGPA</th>
                  <th className="p-3">Applied</th>
                  <th className="p-3">Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => (
                  <tr key={a.application_id} onClick={() => setOpenId(a.application_id)}
                    className="border-b border-slate-50 last:border-0 hover:bg-violet-50/40 cursor-pointer">
                    <td className="p-3" onClick={(e) => e.stopPropagation()}>
                      <input type="checkbox" aria-label={`Select ${a.student.full_name}`} checked={selected.includes(a.application_id)} onChange={() => toggle(a.application_id)} />
                    </td>
                    <td className="p-3">
                      <p className="font-semibold text-slate-900">{a.student.full_name}</p>
                      <p className="text-xs text-slate-500">{a.student.college || a.student.email}</p>
                    </td>
                    <td className="p-3">
                      <p className="font-medium text-slate-800">{a.job.title}</p>
                      <p className="text-xs text-slate-500">{a.job.company}</p>
                    </td>
                    <td className="p-3"><MatchBar value={a.match_percentage} /></td>
                    <td className="p-3 tabular-nums">
                      {a.assessment_score != null ? (
                        <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">{a.assessment_score}%</span>
                      ) : <span className="text-slate-300">—</span>}
                    </td>
                    <td className="p-3 tabular-nums">{a.student.ats_score ?? "—"}</td>
                    <td className="p-3 tabular-nums">{a.student.cgpa ?? "—"}</td>
                    <td className="p-3 text-xs text-slate-500 whitespace-nowrap">{fmtDate(a.applied_at)}</td>
                    <td className="p-3"><StatusPill status={a.status} label={a.status_label} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {openId && <ApplicationDrawer key={openId} id={openId} onClose={() => {
        setOpenId(null);
        if (params.get("open")) {
          const next = new URLSearchParams(params);
          next.delete("open");
          setParams(next, { replace: true });
        }
      }} onChanged={() => load().catch(() => {})} />}
    </AdminLayout>
  );
}

export default AdminApplications;
