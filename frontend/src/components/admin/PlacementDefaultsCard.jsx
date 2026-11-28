import { useEffect, useState } from "react";
import { CheckCircle2, GraduationCap, Loader2 } from "lucide-react";

import { adminRequest } from "../../lib/api.js";

/**
 * The placement cell's standard eligibility rules (minimum CGPA + eligible batches).
 * Company job pages almost never state these, so "Post to students" in the AI Job Assistant
 * fills them from here - unless the job page states its own rule.
 */
function PlacementDefaultsCard() {
  const [cgpa, setCgpa] = useState("");
  const [batches, setBatches] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    adminRequest("GET", "/api/admin/placement-defaults")
      .then((d) => {
        if (cancelled) return;
        setCgpa(d.default_min_cgpa ?? "");
        setBatches((d.default_batches || []).join(", "));
      })
      .catch((e) => !cancelled && setError(e.message))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, []);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const years = batches.split(/[,\s]+/).map((x) => parseInt(x, 10)).filter((y) => y >= 1990 && y <= 2100);
      const res = await adminRequest("PUT", "/api/admin/placement-defaults", {
        default_min_cgpa: cgpa === "" ? null : Number(cgpa),
        default_batches: years,
      });
      setCgpa(res.default_min_cgpa ?? "");
      setBatches((res.default_batches || []).join(", "));
      setMessage(res.message);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const input = "w-full px-4 py-3 rounded-xl border border-slate-200 outline-none focus:ring-4 focus:ring-violet-100 focus:border-violet-500 transition text-sm";

  return (
    <section className="mt-6 max-w-5xl bg-white rounded-3xl border border-slate-100 shadow-sm p-6">
      <div className="flex items-center gap-2 mb-1">
        <GraduationCap size={18} className="text-violet-600" />
        <h2 className="text-sm font-bold text-slate-800">Placement defaults</h2>
      </div>
      <p className="text-xs text-slate-500 mb-4">
        Your college's standard eligibility rules. When you post a job from the AI Job Assistant and the company's page
        doesn't state its own CGPA or batch rule, these values are filled in automatically (you can still change them per job).
      </p>
      {loading ? (
        <Loader2 className="animate-spin text-violet-600" />
      ) : (
        <form onSubmit={save} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
          <div>
            <label htmlFor="pd-cgpa" className="block text-xs font-semibold text-slate-600 mb-1.5">Default minimum CGPA</label>
            <input id="pd-cgpa" type="number" step="0.1" min={0} max={10} value={cgpa} onChange={(e) => setCgpa(e.target.value)}
              placeholder="No minimum" className={input} />
          </div>
          <div>
            <label htmlFor="pd-batch" className="block text-xs font-semibold text-slate-600 mb-1.5">Default eligible batches</label>
            <input id="pd-batch" value={batches} onChange={(e) => setBatches(e.target.value)} placeholder="2026, 2027 (blank = all)" className={input} />
          </div>
          <button type="submit" disabled={saving}
            className="px-5 py-3 rounded-xl bg-violet-600 hover:bg-violet-700 text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center justify-center gap-2">
            {saving && <Loader2 size={15} className="animate-spin" />} Save defaults
          </button>
        </form>
      )}
      {message && (
        <p role="status" className="mt-4 text-sm text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex items-center gap-2">
          <CheckCircle2 size={16} /> {message}
        </p>
      )}
      {error && <p role="alert" className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl p-3">{error}</p>}
    </section>
  );
}

export default PlacementDefaultsCard;
