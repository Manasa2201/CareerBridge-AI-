import { useEffect, useState } from "react";
import {
  AlertCircle,
  Award,
  BriefcaseBusiness,
  CalendarClock,
  FileText,
  Loader2,
  RefreshCw,
  Send,
  Target,
  TrendingDown,
  UserPlus,
  Users,
  X,
} from "lucide-react";

import AdminLayout from "../../components/AdminLayout.jsx";
import { adminRequest, getAdminSession } from "../../lib/api.js";

const STAGES = [
  ["applied", "Applied"],
  ["shortlisted", "Shortlisted"],
  ["interview", "Interview"],
  ["offered", "Offered"],
  ["rejected", "Not selected"],
  ["withdrawn", "Withdrawn"],
];

const STATUS_STYLES = {
  applied: "bg-sky-50 text-sky-700 border-sky-200",
  shortlisted: "bg-indigo-50 text-indigo-700 border-indigo-200",
  interview: "bg-violet-50 text-violet-700 border-violet-200",
  offered: "bg-emerald-50 text-emerald-700 border-emerald-200",
  rejected: "bg-slate-100 text-slate-600 border-slate-200",
  withdrawn: "bg-slate-100 text-slate-500 border-slate-200",
};

const fmtDate = (v) =>
  v ? new Date(String(v).replace(" ", "T")).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";

// Horizontal bars: one colour (magnitude), value printed at the end of each bar.
function BarList({ rows, color = "bg-violet-500", empty }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length || rows.every((r) => r.value === 0)) return <p className="text-sm text-slate-500">{empty}</p>;
  return (
    <ul className="space-y-2.5">
      {rows.map((r) => (
        <li key={r.label}>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="font-medium text-slate-700">{r.label}</span>
            <span className="font-semibold text-slate-900 tabular-nums">{r.value}</span>
          </div>
          <div className="h-2 rounded-full bg-slate-100 overflow-hidden" title={`${r.label}: ${r.value}`}>
            <div className={`h-full rounded-full ${color} transition-all duration-500`} style={{ width: `${(100 * r.value) / max}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function Card({ title, icon: Icon, children, className = "" }) {
  return (
    <section className={`bg-white rounded-3xl border border-slate-100 shadow-sm p-6 ${className}`}>
      <div className="flex items-center gap-2 mb-4">
        {Icon && <Icon size={18} className="text-violet-600" />}
        <h2 className="text-sm font-bold text-slate-800">{title}</h2>
      </div>
      {children}
    </section>
  );
}

function AdminDashboard() {
  const admin = getAdminSession();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    adminRequest("GET", "/api/admin/dashboard")
      .then((d) => !cancelled && setData(d))
      .catch((err) => !cancelled && setError(err.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const refresh = async () => {
    setLoading(true);
    setError("");
    try {
      setData(await adminRequest("GET", "/api/admin/dashboard"));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  const actions = (
    <button onClick={refresh} disabled={loading} className="flex items-center gap-2 bg-violet-50 hover:bg-violet-100 text-violet-700 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition disabled:opacity-50">
      <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
    </button>
  );

  return (
    <AdminLayout title="Placement Dashboard" breadcrumb="Admin Portal / Dashboard" actions={actions}>
      <div className="space-y-6">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Welcome, {(admin?.full_name || "Admin").split(" ")[0]} 👋</h2>
          <p className="text-sm text-slate-500 mt-1">Live overview of students, openings and placements.</p>
          {/* Previous login time: if it wasn't you, change your password in Account Settings */}
          <p className="text-xs text-slate-400 mt-1">
            {admin?.previous_login_at
              ? `Last login: ${new Date(String(admin.previous_login_at).replace(" ", "T")).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} · Not you? Change your password in Account Settings.`
              : "This is your first login on this account."}
          </p>
        </div>

        {error && (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-4 flex items-start justify-between gap-3 text-red-700">
            <span className="flex items-start gap-2 text-sm"><AlertCircle size={18} className="shrink-0 mt-0.5" />{error}</span>
            <button onClick={() => setError("")} aria-label="Dismiss"><X size={16} /></button>
          </div>
        )}

        {loading && !data && (
          <div className="bg-white rounded-3xl border border-slate-100 p-12 text-center">
            <Loader2 className="animate-spin text-violet-600 mx-auto mb-3" size={30} />
            <p className="text-sm font-semibold text-slate-700">Loading placement data…</p>
          </div>
        )}

        {data && (
          <>
            {/* KPI tiles */}
            <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              {[
                { label: "Registered students", value: data.students.total, sub: `+${data.students.new_this_week} this week`, icon: Users, tone: "text-violet-600 bg-violet-50" },
                { label: "Resumes uploaded", value: data.students.with_resume, sub: data.students.avg_ats_score != null ? `avg ATS score ${data.students.avg_ats_score}` : "no resumes yet", icon: FileText, tone: "text-blue-600 bg-blue-50" },
                { label: "Open job postings", value: data.jobs.open, sub: data.jobs.sample ? `${data.jobs.sample} are sample postings` : `${data.jobs.total} in total`, icon: BriefcaseBusiness, tone: "text-amber-600 bg-amber-50" },
                { label: "Students placed", value: data.applications.placed_students, sub: `${data.applications.placement_rate}% placement rate`, icon: Award, tone: "text-emerald-600 bg-emerald-50" },
              ].map((k) => {
                const Icon = k.icon;
                return (
                  <div key={k.label} className="bg-white rounded-2xl border border-slate-100 p-4">
                    <div className={`p-2 rounded-xl w-fit ${k.tone}`}><Icon size={18} /></div>
                    <p className="text-3xl font-extrabold text-slate-900 mt-3 tabular-nums">{k.value}</p>
                    <p className="text-xs font-semibold text-slate-600 mt-0.5">{k.label}</p>
                    <p className="text-[11px] text-slate-400 mt-0.5">{k.sub}</p>
                  </div>
                );
              })}
            </section>

            {data.jobs.sample > 0 && (
              <p className="text-xs text-slate-500 bg-white border border-slate-100 rounded-xl px-4 py-2.5">
                The {data.jobs.sample} current postings are <b>sample data</b> from fictional companies. Posting real
                openings comes with the <b>Job Postings</b> module (next step).
              </p>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card title={`Application pipeline · ${data.applications.total} active`} icon={Send}>
                <BarList
                  rows={STAGES.map(([key, label]) => ({ label, value: data.applications.by_status[key] || 0 }))}
                  empty="No applications yet."
                />
              </Card>

              <Card title="Resume ATS scores" icon={FileText}>
                <BarList
                  color="bg-blue-500"
                  rows={[
                    { label: "Strong (80–100)", value: data.students.score_bands["80-100"] },
                    { label: "Competitive (65–79)", value: data.students.score_bands["65-79"] },
                    { label: "Needs work (below 65)", value: data.students.score_bands["0-64"] },
                  ]}
                  empty="No resumes analysed yet."
                />
                {data.students.without_resume > 0 && (
                  <p className="text-[11px] text-amber-700 mt-4">{data.students.without_resume} student(s) have not uploaded a resume.</p>
                )}
              </Card>

              <Card title="Students' target roles" icon={Target}>
                <BarList
                  color="bg-fuchsia-500"
                  rows={data.target_roles.map((r) => ({ label: r.role, value: r.students }))}
                  empty="No students with resumes yet."
                />
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <Card title="Most common skill gaps" icon={TrendingDown}>
                <p className="text-[11px] text-slate-500 -mt-2 mb-3">Core skills students are missing for their target role — ideas for training sessions.</p>
                <BarList
                  color="bg-amber-500"
                  rows={data.top_skill_gaps.map((g) => ({ label: g.skill, value: g.students }))}
                  empty="No skill-gap data yet."
                />
              </Card>

              <Card title="Recent applications" icon={Send} className="lg:col-span-2">
                {data.recent_applications.length === 0 ? (
                  <p className="text-sm text-slate-500">No applications yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="text-[11px] uppercase tracking-wide text-slate-400">
                          <th className="pb-2 font-semibold">Student</th>
                          <th className="pb-2 font-semibold">Job</th>
                          <th className="pb-2 font-semibold">Match</th>
                          <th className="pb-2 font-semibold">Status</th>
                          <th className="pb-2 font-semibold">Applied</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.recent_applications.map((a) => (
                          <tr key={a.application_id} className="border-t border-slate-100">
                            <td className="py-2.5 font-medium text-slate-800">{a.student}</td>
                            <td className="py-2.5 text-slate-600">{a.job}<span className="text-slate-400"> · {a.company}</span></td>
                            <td className="py-2.5 tabular-nums">{a.match_percentage != null ? `${a.match_percentage}%` : "—"}</td>
                            <td className="py-2.5">
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${STATUS_STYLES[a.status]}`}>{a.status_label}</span>
                            </td>
                            <td className="py-2.5 text-slate-500">{fmtDate(a.applied_at)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </Card>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <Card title="Newly registered students" icon={UserPlus}>
                {data.recent_students.length === 0 ? (
                  <p className="text-sm text-slate-500">No students yet.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {data.recent_students.map((s) => (
                      <li key={s.student_id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-800 truncate">{s.full_name}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {[s.degree, s.college, s.graduation_year && `Batch ${s.graduation_year}`].filter(Boolean).join(" · ") || "Profile incomplete"}
                          </p>
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0">{fmtDate(s.created_at)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card title="Openings closing this week" icon={CalendarClock}>
                {data.jobs.closing_soon.length === 0 ? (
                  <p className="text-sm text-slate-500">No openings close in the next 7 days.</p>
                ) : (
                  <ul className="divide-y divide-slate-100">
                    {data.jobs.closing_soon.map((j) => (
                      <li key={j.job_id} className="py-2.5 flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-800 truncate">{j.title}</p>
                          <p className="text-[11px] text-slate-500">{j.company} · {j.applicants} applicant{j.applicants === 1 ? "" : "s"}</p>
                        </div>
                        <span className={`text-[11px] font-semibold shrink-0 ${j.days_left <= 2 ? "text-red-600" : "text-amber-600"}`}>
                          {j.days_left === 0 ? "Closes today" : `${j.days_left} day${j.days_left === 1 ? "" : "s"} left`}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
    </AdminLayout>
  );
}

export default AdminDashboard;
