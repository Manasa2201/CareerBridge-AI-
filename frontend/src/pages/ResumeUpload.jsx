import { useState, useEffect, useRef } from "react";
import StudentLayout from "../components/StudentLayout.jsx";
import NlpInsights from "../components/NlpInsights.jsx";
import { apiRequest, getSession } from "../lib/api.js";
import {
  FileText,
  Target,
  BriefcaseBusiness,
  GraduationCap,
  Brain,
  UploadCloud,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Award,
  TrendingUp,
  Lightbulb,
  X,
  ShieldCheck,
  FileCheck,
  Printer,
  Copy,
  Check,
  RefreshCw,
  ArrowDown,
  ChevronDown,
  MinusCircle,
  XCircle,
} from "lucide-react";

const MAX_FILE_BYTES = 5 * 1024 * 1024;

// Colour of a score: green = strong, indigo = good, amber = needs work (same rule everywhere on this page).
const scoreTone = (pct) =>
  pct >= 80
    ? { from: "#34d399", to: "#059669", bar: "from-emerald-400 to-emerald-600", chip: "bg-emerald-50 text-emerald-700 ring-emerald-200" }
    : pct >= 55
      ? { from: "#818cf8", to: "#7c3aed", bar: "from-indigo-500 to-violet-600", chip: "bg-indigo-50 text-indigo-700 ring-indigo-200" }
      : { from: "#fbbf24", to: "#ea580c", bar: "from-amber-400 to-orange-500", chip: "bg-amber-50 text-amber-700 ring-amber-200" };

/** Circular score ring (SVG). `dark` = white text for the purple banner. */
const ScoreRing = ({ score, size = 176, dark = false, id }) => {
  const r = 60;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score || 0));
  const tone = scoreTone(pct);
  return (
    <div className="relative" style={{ width: size, height: size }} role="img" aria-label={`ATS resume score ${pct} out of 100`}>
      <svg viewBox="0 0 150 150" className="h-full w-full -rotate-90">
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={tone.from} />
            <stop offset="100%" stopColor={tone.to} />
          </linearGradient>
        </defs>
        <circle cx="75" cy="75" r={r} fill="none" stroke={dark ? "rgba(255,255,255,0.14)" : "#eef0f6"} strokeWidth="13" />
        <circle cx="75" cy="75" r={r} fill="none" stroke={`url(#${id})`} strokeWidth="13" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className={`text-5xl font-extrabold tabular-nums tracking-tight ${dark ? "text-white" : "text-slate-900"}`}>{pct}</span>
        <span className={`text-xs font-medium ${dark ? "text-indigo-200" : "text-slate-400"}`}>out of 100</span>
      </div>
    </div>
  );
};

// Rubric rows used by the banner (strongest / focus area) and the rubric card.
const RUBRIC_LABELS = {
  contact_score: "Contact & Profiles", education_score: "Education", skills_score: "Technical Skills",
  projects_score: "Projects", experience_score: "Experience", certifications_score: "Certifications",
};
const rubricRows = (breakdown, scoreMax) =>
  Object.keys(RUBRIC_LABELS)
    .filter((k) => breakdown?.[k] != null && scoreMax?.[k])
    .map((k) => ({ key: k, label: RUBRIC_LABELS[k], pct: Math.round((100 * breakdown[k]) / scoreMax[k]) }));

// Error messages from the shared API client are already student-friendly.
const friendlyError = (err, fallback) => err?.message || fallback;

const AnalysisSection = ({ title, icon: Icon, items, color = "blue" }) => {
  if (!items?.length) return null;

  const colorStyles = {
    blue: "bg-blue-50 text-blue-600",
    purple: "bg-purple-50 text-purple-600",
    green: "bg-emerald-50 text-emerald-600",
    orange: "bg-orange-50 text-orange-600",
    pink: "bg-pink-50 text-pink-600",
    indigo: "bg-indigo-50 text-indigo-600",
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-100 p-6 shadow-sm hover:shadow-md transition-all duration-300">
      <div className="flex items-center gap-3 mb-5">
        <div className={`p-3 rounded-xl ${colorStyles[color]}`}>
          <Icon size={20} />
        </div>

        <div>
          <h3 className="font-bold text-slate-800">{title}</h3>
          <p className="text-xs text-slate-400 mt-1">
            {items.length} insights
          </p>
        </div>
      </div>

      <div className="space-y-3">
        {items.map((item, index) => (
          <div key={index} className="flex gap-3 items-start">
            <span className="w-1.5 h-1.5 rounded-full bg-indigo-400 mt-2 shrink-0" />
            <p className="text-sm text-slate-600 leading-relaxed">{item}</p>
          </div>
        ))}
      </div>
    </div>
  );
};


const displayValue = (value) => {
  if (Array.isArray(value)) return value.filter(Boolean).join(", ");
  if (value && typeof value === "object") return Object.values(value).filter(Boolean).join(" · ");
  return value || "Not mentioned in resume";
};

const safeExternalUrl = (value) => {
  if (!value || typeof value !== "string") return "";
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  try {
    const parsed = new URL(candidate);
    return ["http:", "https:"].includes(parsed.protocol) ? parsed.href : "";
  } catch {
    return "";
  }
};

const DetailField = ({ label, value }) => (
  <div className="min-w-0">
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">{label}</p>
    <p className="mt-1 text-sm text-slate-700 break-words">{displayValue(value)}</p>
  </div>
);

const StructuredCard = ({ title, subtitle, children }) => (
  <article className="bg-white rounded-2xl border border-slate-100 shadow-sm p-5 md:p-6">
    {(title || subtitle) && <div className="mb-4">
      {title && <h3 className="font-bold text-slate-800 text-base">{title}</h3>}
      {subtitle && <p className="text-sm text-slate-500 mt-1">{subtitle}</p>}
    </div>}
    {children}
  </article>
);

const ExternalLink = ({ label, url }) => {
  const href = safeExternalUrl(url);
  if (!href) return null;
  return <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-sm text-indigo-600 hover:text-indigo-800 hover:underline break-all">{label}</a>;
};


const ResumeDetailsDashboard = ({ data }) => {
  if (!data || typeof data !== "object") return null;
  const personal = data.personal_information || {};
  const skills = data.technical_skills || {};
  const skillLabels = {
    programming_languages: "Programming Languages", frontend: "Frontend Technologies",
    backend: "Backend Technologies", databases: "Databases", machine_learning: "Machine Learning",
    ai_generative_ai: "AI & Generative AI", data_science: "Data Science", cloud: "Cloud",
    devops: "DevOps", tools: "Tools", frameworks: "Frameworks", other: "Other Technical Skills"
  };
  const coding = data.coding_profiles || {};
  const skillEntries = Object.entries(skillLabels).filter(([key]) => (skills[key] || []).length);
  const hasPersonal = Object.values(personal).some(Boolean);
  const profileLinks = [
    ["LinkedIn", personal.linkedin], ["GitHub", personal.github], ["Portfolio", personal.portfolio],
  ].filter(([, url]) => url);
  const codingLinks = [
    ["GitHub", coding.github], ["LeetCode", coding.leetcode], ["HackerRank", coding.hackerrank],
    ["CodeChef", coding.codechef], ["GeeksforGeeks", coding.geeksforgeeks],
    ...(coding.other || []).map((item) => [item.name || "Coding Profile", item.url || item.link])
  ].filter(([, url]) => url);

  return <div className="space-y-5 mb-7">
    <div className="flex items-start justify-between gap-3 flex-wrap">
      <div><h2 className="text-xl md:text-2xl font-bold text-slate-900">Resume Intelligence · Extracted Details</h2>
      <p className="text-sm text-slate-500 mt-1">Information below is extracted from the uploaded resume. Missing details are not guessed.</p></div>
      <span className="px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">Resume-grounded data</span>
    </div>

    <StructuredCard title="Personal Profile">
      {hasPersonal ? <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <DetailField label="Full Name" value={personal.full_name}/><DetailField label="Email" value={personal.email}/>
        <DetailField label="Phone" value={personal.phone}/><DetailField label="Location" value={personal.location}/>
        <div className="sm:col-span-2 lg:col-span-3 flex flex-wrap gap-3">
          {profileLinks.map(([label,url]) => <ExternalLink key={label} label={label} url={url}/>)}
          {profileLinks.length === 0 && <p className="text-sm text-slate-500">Profiles and links not mentioned in resume.</p>}
        </div>
      </div> : <p className="text-sm text-slate-500">Personal information not mentioned in resume.</p>}
    </StructuredCard>

    {(data.professional_summary || data.career_objective) && <StructuredCard title="Professional Summary & Objective">
      {data.professional_summary && <div className="mb-3"><p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">Professional Summary</p><p className="text-sm leading-7 text-slate-700 whitespace-pre-wrap">{data.professional_summary}</p></div>}
      {data.career_objective && <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-400 mb-1">Career Objective</p><p className="text-sm leading-7 text-slate-700 whitespace-pre-wrap">{data.career_objective}</p></div>}
    </StructuredCard>}

    <StructuredCard title="Education" subtitle={`${(data.education || []).length} education entr${(data.education || []).length === 1 ? "y" : "ies"}`}>
      {(data.education || []).length ? <div className="grid grid-cols-1 md:grid-cols-2 gap-4">{data.education.map((edu, index) => <div key={index} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4">
        <h4 className="font-semibold text-slate-800">{edu.degree || edu.level || "Education"}</h4>
        {edu.institution && <p className="text-sm text-indigo-700 mt-1">{edu.institution}</p>}
        <div className="grid grid-cols-2 gap-3 mt-3"><DetailField label="Specialization" value={edu.specialization}/><DetailField label="Year" value={edu.duration || edu.graduation_year}/><DetailField label="CGPA / Percentage" value={edu.cgpa_percentage}/><DetailField label="Level" value={edu.level}/></div>
        {edu.details && <p className="text-sm text-slate-600 mt-3">{edu.details}</p>}
      </div>)}</div> : <p className="text-sm text-slate-500">Education details not mentioned in resume.</p>}
    </StructuredCard>

    <StructuredCard title="Technical Skills">
      {skillEntries.length ? <div className="space-y-4">{skillEntries.map(([key,label]) => <div key={key}><h4 className="text-sm font-semibold text-slate-700 mb-2">{label}</h4><div className="flex flex-wrap gap-2">{skills[key].map((skill,i)=><span key={i} className="px-3 py-1.5 rounded-lg bg-indigo-50 border border-indigo-100 text-indigo-700 text-sm">{skill}</span>)}</div></div>)}</div> : <p className="text-sm text-slate-500">Technical skills not mentioned in resume.</p>}
    </StructuredCard>

    <StructuredCard title="Projects" subtitle={`${(data.projects || []).length} project${(data.projects || []).length === 1 ? "" : "s"}`}>
      {(data.projects || []).length ? <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">{data.projects.map((project,index)=><div key={index} className="rounded-xl border border-slate-100 p-4">
        <div className="flex items-start justify-between gap-2"><h4 className="font-bold text-slate-800">{project.name || `Project ${index+1}`}</h4>{project.duration && <span className="shrink-0 px-2 py-0.5 rounded-md bg-slate-100 text-slate-500 text-xs">{project.duration}</span>}</div>{project.description && !(project.features || []).includes(project.description) && <p className="text-sm text-slate-600 leading-6 mt-2">{project.description}</p>}
        {project.technologies?.length > 0 && <div className="mt-3"><p className="text-xs font-semibold text-slate-400 mb-1">Technologies</p><div className="flex flex-wrap gap-1.5">{project.technologies.map((t,i)=><span key={i} className="px-2 py-1 bg-slate-100 text-slate-600 rounded-md text-xs">{t}</span>)}</div></div>}
        {project.features?.length > 0 && <div className="mt-3"><p className="text-xs font-semibold text-slate-400 mb-1">Features</p><ul className="list-disc pl-5 space-y-1 text-sm text-slate-600">{project.features.map((f,i)=><li key={i}>{f}</li>)}</ul></div>}
        <div className="flex flex-wrap gap-3 mt-3"><ExternalLink label="GitHub Repository" url={project.github_url}/><ExternalLink label="Project URL" url={project.project_url}/></div>
      </div>)}</div> : <p className="text-sm text-slate-500">Projects not mentioned in resume.</p>}
    </StructuredCard>

    <StructuredCard title="Internships & Work Experience" subtitle={`${(data.work_experience || []).length} experience entr${(data.work_experience || []).length === 1 ? "y" : "ies"}`}>
      {(data.work_experience || []).length ? <div className="space-y-4">{data.work_experience.map((work,index)=><div key={index} className="rounded-xl border border-slate-100 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2"><div><h4 className="font-bold text-slate-800">{work.role || work.type || "Experience"}</h4><p className="text-indigo-700 text-sm mt-1">{work.company || "Company not mentioned"}</p></div><span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-600 text-xs">{work.type || "Work Experience"}</span></div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3"><DetailField label="Duration" value={work.duration}/><DetailField label="Location" value={work.location}/><DetailField label="Technologies" value={work.technologies}/></div>
        {work.responsibilities?.length > 0 && <div className="mt-3"><p className="text-xs font-semibold text-slate-400 mb-1">Responsibilities</p><ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">{work.responsibilities.map((v,i)=><li key={i}>{v}</li>)}</ul></div>}
        {work.achievements?.length > 0 && <div className="mt-3"><p className="text-xs font-semibold text-slate-400 mb-1">Achievements</p><ul className="list-disc pl-5 text-sm text-slate-600 space-y-1">{work.achievements.map((v,i)=><li key={i}>{v}</li>)}</ul></div>}
      </div>)}</div> : (
        <div className="rounded-2xl border border-dashed border-indigo-200 bg-indigo-50/40 p-5 flex items-start gap-3.5">
          <div className="p-2 bg-indigo-100 text-indigo-700 rounded-xl shrink-0 mt-0.5">
            <Sparkles size={18} />
          </div>
          <div>
            <h4 className="text-sm font-bold text-slate-800">Fresher Candidate Profile</h4>
            <p className="text-xs text-slate-600 leading-relaxed mt-1">
              No formal corporate experience is listed yet. Your technical projects, academic credentials, and core competencies have been credited directly toward your ATS evaluation.
            </p>
          </div>
        </div>
      )}
    </StructuredCard>

    <StructuredCard title="Certifications">
      {(data.certifications || []).length ? <div className="grid grid-cols-1 md:grid-cols-2 gap-3">{data.certifications.map((cert,index)=><div key={index} className="rounded-xl border border-slate-100 p-4"><h4 className="font-semibold text-slate-800">{cert.name || "Certification"}</h4><p className="text-sm text-slate-600 mt-1">{cert.issuer || "Issuer not mentioned"}</p>{cert.description && <p className="text-xs text-slate-500 leading-5 mt-2">{cert.description}</p>}<div className="flex items-center justify-between gap-2 mt-2"><span className="text-xs text-slate-400">{cert.issue_date || "Date not mentioned"}</span><ExternalLink label="Certificate" url={cert.url}/></div></div>)}</div> : <p className="text-sm text-slate-500">Certifications not mentioned in resume.</p>}
    </StructuredCard>

    <StructuredCard title="Achievements & Awards">
      {(data.achievements || []).length ? <ul className="space-y-2">{data.achievements.map((item,index)=><li key={index} className="flex gap-2 text-sm text-slate-700"><span className="text-amber-500">✦</span><span>{typeof item === "string" ? item : displayValue(item)}</span></li>)}</ul> : <p className="text-sm text-slate-500">Achievements not mentioned in resume.</p>}
    </StructuredCard>

    <StructuredCard title="Coding Profiles & Online Links">
      {codingLinks.length ? <div className="flex flex-wrap gap-3">{codingLinks.map(([label,url],index)=><ExternalLink key={index} label={label} url={url}/>)}</div> : <p className="text-sm text-slate-500">Coding profiles not mentioned in resume.</p>}
    </StructuredCard>

    <StructuredCard title="Languages">
      {(data.languages || []).length ? <div className="flex flex-wrap gap-2">{data.languages.map((language,index)=><span key={index} className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-700">{typeof language === "string" ? language : `${language.name || "Language"}${language.proficiency ? ` · ${language.proficiency}` : ""}`}</span>)}</div> : <p className="text-sm text-slate-500">Languages not mentioned in resume.</p>}
    </StructuredCard>
  </div>;
};

// Fallback maxima for reports saved before the backend started sending score_max.
const DEFAULT_SCORE_MAX = {
  contact_score: 15, education_score: 15, skills_score: 25,
  projects_score: 25, experience_score: 10, certifications_score: 10,
};

const DETAIL_STYLE = {
  full: { icon: CheckCircle2, ring: "text-emerald-600", chip: "bg-emerald-50 text-emerald-700 border-emerald-200", label: "Earned" },
  partial: { icon: MinusCircle, ring: "text-amber-500", chip: "bg-amber-50 text-amber-700 border-amber-200", label: "Partly earned" },
  missing: { icon: XCircle, ring: "text-red-500", chip: "bg-red-50 text-red-700 border-red-200", label: "Missing" },
};

/** The checks behind one rubric category: what earned points, what is missing and how to fix it. */
const RubricDetail = ({ category, items, onClose }) => {
  const Icon = category.icon;
  const earned = items.filter((i) => i.status === "full");
  const todo = items.filter((i) => i.status !== "full");
  const available = Math.max(0, category.max - category.score);
  return (
    <div id={`rubric-detail-${category.key}`} role="region" aria-label={`${category.label} details`}
      className="mt-5 rounded-2xl border border-indigo-100 bg-gradient-to-br from-white to-indigo-50/40 p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className={`p-2.5 rounded-xl ${category.color}`}><Icon size={18} /></div>
          <div>
            <p className="text-sm font-bold text-slate-900">{category.label}: {category.score} / {category.max}</p>
            <p className="text-xs text-slate-500">
              {available > 0
                ? `${todo.length} check${todo.length === 1 ? "" : "s"} to improve · up to +${available} point${available === 1 ? "" : "s"} available`
                : "Full marks — every check in this category is met."}
            </p>
          </div>
        </div>
        <button type="button" onClick={onClose} aria-label="Close details" className="p-1.5 rounded-lg text-slate-400 hover:bg-white hover:text-slate-700"><X size={16} /></button>
      </div>

      <ul className="mt-4 space-y-2.5">
        {[...todo, ...earned].map((item) => {
          const st = DETAIL_STYLE[item.status] || DETAIL_STYLE.missing;
          const StatusIcon = st.icon;
          return (
            <li key={item.label} className="rounded-xl bg-white border border-slate-100 p-3.5">
              <div className="flex items-start gap-3">
                <StatusIcon size={18} className={`${st.ring} shrink-0 mt-0.5`} aria-hidden="true" />
                <div className="flex-1 min-w-0">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">{item.label}</p>
                    <span className={`text-[11px] font-bold px-2 py-0.5 rounded-md border ${st.chip}`}>
                      {item.earned} / {item.max} · {st.label}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 break-words">
                    <span className="font-semibold text-slate-600">Found in your resume:</span> {item.found}
                  </p>
                  {item.tip && (
                    <p className="text-xs text-indigo-700 bg-indigo-50/70 rounded-lg px-2.5 py-1.5 mt-2 flex gap-1.5">
                      <Lightbulb size={13} className="shrink-0 mt-0.5" />
                      <span><b>How to get +{item.max - item.earned}:</b> {item.tip}</span>
                    </p>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {items.reduce((sum, i) => sum + i.max, 0) > category.max && (
        <p className="mt-3 text-[11px] text-slate-400">The checks can add up to more than {category.max}; the category score is capped at {category.max}.</p>
      )}
    </div>
  );
};

const AtsBreakdownSection = ({ breakdown, scoreMax, details, verdict, profileType }) => {
  const [openKey, setOpenKey] = useState(null);
  if (!breakdown) return null;
  const max = { ...DEFAULT_SCORE_MAX, ...(scoreMax || {}) };

  const categories = [
    { key: "contact_score", label: "Contact & Profiles", score: breakdown.contact_score ?? 0, max: max.contact_score, icon: ShieldCheck, color: "text-blue-600 bg-blue-50" },
    { key: "education_score", label: "Education Credentials", score: breakdown.education_score ?? 0, max: max.education_score, icon: GraduationCap, color: "text-indigo-600 bg-indigo-50" },
    { key: "skills_score", label: "Technical Skills", score: breakdown.skills_score ?? 0, max: max.skills_score, icon: Target, color: "text-purple-600 bg-purple-50" },
    { key: "projects_score", label: "Project Portfolio", score: breakdown.projects_score ?? 0, max: max.projects_score, icon: Lightbulb, color: "text-emerald-600 bg-emerald-50" },
    { key: "experience_score", label: "Experience / Exposure", score: breakdown.experience_score ?? 0, max: max.experience_score, icon: BriefcaseBusiness, color: "text-orange-600 bg-orange-50" },
    { key: "certifications_score", label: "Certifications & Impact", score: breakdown.certifications_score ?? 0, max: max.certifications_score, icon: Award, color: "text-pink-600 bg-pink-50" },
  ];
  const hasDetails = Boolean(details && Object.keys(details).length);
  const open = categories.find((c) => c.key === openKey);
  const lowestPct = Math.min(...categories.map((c) => Math.round((100 * c.score) / c.max)));

  return (
    <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6 md:p-7 mb-7">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-lg font-bold text-slate-800">ATS Evaluation Rubric</h3>
            <span className="px-2.5 py-0.5 rounded-full bg-indigo-50 text-indigo-700 text-[11px] font-bold">
              Standardized
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            How your score was calculated — every point comes from what is in your resume.
            {hasDetails && <b className="text-indigo-600"> Click a category to see each check.</b>}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {profileType && (
            <span className="px-3.5 py-1.5 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold">
              {profileType}
            </span>
          )}
          {verdict && (
            <span className={`px-3.5 py-1.5 rounded-full text-xs font-bold ${
              verdict === "Excellent" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" :
              verdict === "Competitive" ? "bg-indigo-50 text-indigo-700 border border-indigo-200" :
              "bg-amber-50 text-amber-700 border border-amber-200"
            }`}>
              {verdict} Rating
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {categories.map((cat) => {
          const Icon = cat.icon;
          const pct = Math.min(100, Math.round((cat.score / cat.max) * 100));
          const tone = scoreTone(pct);
          // the weakest category gets a "Focus here" label
          const weakest = pct === lowestPct && pct < 80;
          const selected = openKey === cat.key;
          const items = details?.[cat.key] || [];
          const missing = items.filter((i) => i.status !== "full").length;
          return (
            <button
              key={cat.key}
              type="button"
              disabled={!hasDetails}
              onClick={() => setOpenKey(selected ? null : cat.key)}
              aria-expanded={selected}
              aria-controls={selected ? `rubric-detail-${cat.key}` : undefined}
              className={`relative text-left p-4 rounded-2xl border transition-all ${
                selected
                  ? "bg-white border-indigo-400 ring-4 ring-indigo-100 shadow-md"
                  : weakest
                  ? "bg-amber-50/40 border-amber-200 hover:border-amber-300"
                  : "bg-slate-50/70 border-slate-100/80 hover:bg-slate-50 hover:border-indigo-200"
              } ${hasDetails ? "cursor-pointer" : "cursor-default"}`}
            >
              {weakest && <span className="absolute -top-2.5 right-3 rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">Focus here</span>}
              <div className="flex items-center justify-between mb-2.5">
                <div className="flex items-center gap-2.5">
                  <div className={`p-2 rounded-xl ${cat.color}`}>
                    <Icon size={16} />
                  </div>
                  <span className="text-xs font-bold text-slate-700">{cat.label}</span>
                </div>
                <span className="text-xs font-extrabold text-slate-900 bg-white px-2 py-1 rounded-md border border-slate-200">
                  {cat.score} <span className="text-slate-400 font-normal">/ {cat.max}</span>
                </span>
              </div>
              <div className="w-full bg-slate-200/70 rounded-full h-2 overflow-hidden mt-3">
                <div
                  className={`bg-gradient-to-r ${tone.bar} h-2 rounded-full transition-all duration-700`}
                  style={{ width: `${pct}%` }}
                />
              </div>
              {hasDetails && (
                <p className="mt-2.5 flex items-center justify-between text-[11px] font-semibold">
                  <span className={missing ? "text-slate-500" : "text-emerald-600"}>
                    {missing ? `${missing} to improve` : "All checks met"}
                  </span>
                  <span className="text-indigo-600 inline-flex items-center gap-0.5">
                    {selected ? "Hide details" : "View details"}
                    <ChevronDown size={13} className={`transition-transform ${selected ? "rotate-180" : ""}`} />
                  </span>
                </p>
              )}
            </button>
          );
        })}
      </div>

      {open && <RubricDetail category={open} items={details[open.key] || []} onClose={() => setOpenKey(null)} />}
    </div>
  );
};

function ResumeUpload() {

  const student = getSession();

  const [file, setFile] = useState(null);
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [restoring, setRestoring] = useState(true);

  const [success, setSuccess] = useState("");
  const [error, setError] = useState("");

  const [resumeData, setResumeData] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef(null);
  const reportRef = useRef(null);


  // =====================================================
  // RESTORE PREVIOUS RESUME + SAVED AI ANALYSIS
  // =====================================================

  useEffect(() => {
    const restoreResume = async () => {
      if (!student?.student_id) {
        setRestoring(false);
        return;
      }

      try {
        setRestoring(true);
        setError("");
        setAnalysis(null);

        const result = await apiRequest("GET", `/api/students/${student.student_id}/latest-resume`);

        // New student: no resume saved yet.
        if (!result.exists || !result.resume) {
          setResumeData(null);
          setAnalysis(null);
          setSuccess("");
          return;
        }

        const savedResume = result.resume;

        // Restore resume information from MySQL.
        setResumeData({
          resume_id: savedResume.resume_id,
          student_id: savedResume.student_id,
          file_name: savedResume.file_name,
          text_length: savedResume.text_length,
          uploaded_at: savedResume.uploaded_at,
          resume_score: savedResume.resume_score,
        });

        // Restore saved analysis WITHOUT calling Ollama again.
        if (savedResume.analysis) {
          setAnalysis(savedResume.analysis);
          setSuccess("Your resume and AI analysis have been restored successfully.");
        } else {
          setAnalysis(null);
          setSuccess(
            "Your previously uploaded resume has been restored. Analyze it to generate your career report."
          );
        }
      } catch (err) {
        console.error("Resume restoration error:", err);
        setError(friendlyError(err, "Unable to restore your resume."));
      } finally {
        setRestoring(false);
      }
    };

    restoreResume();
  }, [student?.student_id]);

  // A file dropped outside the drop zone would make the browser open the PDF
  // and leave the app — block that for the whole page.
  useEffect(() => {
    const block = (e) => e.preventDefault();
    window.addEventListener("dragover", block);
    window.addEventListener("drop", block);
    return () => {
      window.removeEventListener("dragover", block);
      window.removeEventListener("drop", block);
    };
  }, []);

  // Bring the report into view as soon as a fresh analysis arrives.
  const scrollToReport = () => {
    setTimeout(() => {
      reportRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 150);
  };

  // =====================================================
  // SELECT RESUME (click or drag & drop)
  // =====================================================

  const selectFile = (selectedFile) => {
    setError("");
    setSuccess("");

    if (!selectedFile) {
      setFile(null);
      return;
    }

    const isPdf =
      selectedFile.type === "application/pdf" ||
      selectedFile.name.toLowerCase().endsWith(".pdf");

    if (!isPdf) {
      setError("Please upload a PDF file only.");
      setFile(null);
      return;
    }

    if (selectedFile.size === 0) {
      setError("This file is empty. Please choose another PDF.");
      setFile(null);
      return;
    }

    if (selectedFile.size > MAX_FILE_BYTES) {
      setError("Resume file is too large. Maximum allowed size is 5 MB.");
      setFile(null);
      return;
    }

    setFile(selectedFile);
  };

  const handleFileChange = (e) => {
    selectFile(e.target.files?.[0]);
    // Reset so choosing the same file again still triggers onChange.
    e.target.value = "";
  };

  const handleDrag = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true);
    } else if (e.type === "dragleave") {
      setDragActive(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (loading) return;
    selectFile(e.dataTransfer.files?.[0]);
  };

  const clearSelectedFile = () => {
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  // =====================================================
  // UPLOAD + ANALYZE (one step)
  // =====================================================

  const handleUpload = async (e) => {
    e.preventDefault();

    if (!file) {
      setError("Please select your resume first.");
      return;
    }

    if (!student?.student_id) {
      setError("Student information not found. Please login again.");
      return;
    }

    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const data = await apiRequest("POST", `/api/students/${student.student_id}/upload-resume`, formData);

      setResumeData({
        resume_id: data.resume_id,
        student_id: data.student_id,
        file_name: data.file_name,
        text_length: data.text_length,
        uploaded_at: data.uploaded_at,
        resume_score: data.resume_score,
      });

      clearSelectedFile();

      if (data.analysis) {
        setAnalysis(data.analysis);
        setSuccess("Resume uploaded and analyzed! Your report is ready below.");
        scrollToReport();
      } else {
        setAnalysis(null);
        setSuccess("Resume uploaded. Click “Analyze Resume” to generate your report.");
        if (data.analysis_error) setError(data.analysis_error);
      }
    } catch (err) {
      setError(friendlyError(err, "Something went wrong."));
    } finally {
      setLoading(false);
    }
  };

  // =====================================================
  // RE-ANALYZE THE SAVED RESUME
  // =====================================================

  const handleAnalyze = async () => {
    if (!student?.student_id || !resumeData?.resume_id) {
      setError("Student or resume information is missing.");
      return;
    }

    setAnalyzing(true);
    setError("");

    try {
      const data = await apiRequest(
        "POST",
        `/api/students/${student.student_id}/resumes/${resumeData.resume_id}/analyze?force=true`
      );

      setAnalysis(data.analysis);
      setResumeData((prev) => ({ ...prev, resume_score: data.analysis?.resume_score }));
      setSuccess("Resume analyzed successfully!");
      scrollToReport();
    } catch (err) {
      setError(friendlyError(err, "Resume analysis failed."));
    } finally {
      setAnalyzing(false);
    }
  };

  const handleCopySummary = async () => {
    if (!analysis?.summary) return;
    try {
      await navigator.clipboard.writeText(analysis.summary);
      setCopiedSummary(true);
      setTimeout(() => setCopiedSummary(false), 2000);
    } catch {
      setError("Could not copy automatically. Please select the summary text and copy it.");
    }
  };

  // =====================================================
  // SIDEBAR NAVIGATION
  // =====================================================

  return (
    <StudentLayout title="Resume Intelligence" breadcrumb="Workspace / Resume Analyzer" maxWidth="max-w-[1450px]"
      actions={<div className="hidden sm:flex items-center gap-2 bg-indigo-50 text-indigo-700 px-3 py-2 rounded-xl text-sm font-medium"><Sparkles size={16} />Instant Analysis</div>}>
      <div>

          {/* Hero */}
          <section className="print:hidden relative overflow-hidden rounded-[32px] bg-gradient-to-br from-[#1b1f4b] via-[#312e81] to-[#6d28d9] p-6 md:p-9 mb-8 text-white shadow-[0_20px_60px_-20px_rgba(76,29,149,0.55)]">
            {/* soft glowing shapes + dot pattern (decoration only) */}
            <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-fuchsia-400/25 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute -bottom-32 left-1/3 h-80 w-80 rounded-full bg-indigo-400/25 blur-3xl" />
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.08)_1px,transparent_0)] [background-size:22px_22px]" />

            <div className="relative z-10 grid grid-cols-1 items-center gap-8 lg:grid-cols-5">
              {analysis ? (
                // Resume already analyzed: show the student's own results first.
                (() => {
                  const rows = rubricRows(analysis.score_breakdown, analysis.score_max);
                  const strongest = rows.length ? rows.reduce((a, b) => (b.pct > a.pct ? b : a)) : null;
                  const focus = rows.length ? rows.reduce((a, b) => (b.pct < a.pct ? b : a)) : null;
                  const tone = scoreTone(analysis.resume_score || 0);
                  return (
                    <>
                      <div className="lg:col-span-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100 ring-1 ring-white/15 backdrop-blur">
                          <Sparkles size={13} /> Resume Intelligence
                        </span>
                        <h1 className="mt-4 text-3xl font-extrabold tracking-tight md:text-[42px] md:leading-[1.1]">Your resume report</h1>
                        <p className="mt-2 flex flex-wrap items-center gap-x-2 text-sm text-indigo-100/80">
                          <FileText size={14} /> {resumeData?.file_name || "Your resume"}
                          {analysis.analyzed_at && <span>· analyzed {new Date(analysis.analyzed_at).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</span>}
                        </p>
                        <p className="mt-5 max-w-xl text-[15px] leading-relaxed text-indigo-50">
                          Your resume is rated <b className="text-white">{analysis.ats_verdict || "analyzed"}</b>
                          {analysis.profile_type && <> as {/^[aeiou]/i.test(analysis.profile_type) ? "an" : "a"} <b className="text-white">{analysis.profile_type}</b></>}.
                          {strongest && <> Strongest area: <b className="text-white">{strongest.label}</b>.</>}
                          {focus && focus.pct < 80 && <> Improve <b className="text-white">{focus.label}</b> to raise your score.</>}
                        </p>
                        <div className="mt-6 flex flex-wrap gap-3">
                          <button type="button" onClick={() => reportRef.current?.scrollIntoView({ behavior: "smooth" })}
                            className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-indigo-700 shadow-lg shadow-indigo-950/30 transition hover:-translate-y-0.5 hover:bg-indigo-50">
                            <ArrowDown size={16} /> View full report
                          </button>
                          <button type="button" onClick={() => document.getElementById("resume-upload-box")?.scrollIntoView({ behavior: "smooth" })}
                            className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-3 text-sm font-semibold text-white ring-1 ring-white/20 backdrop-blur transition hover:bg-white/15">
                            <UploadCloud size={16} /> Upload a new version
                          </button>
                        </div>
                      </div>
                      <div className="lg:col-span-2">
                        <div className="mx-auto flex max-w-sm flex-col items-center rounded-3xl bg-white/[0.07] p-5 ring-1 ring-white/15 backdrop-blur-md">
                          <ScoreRing score={analysis.resume_score} size={164} dark id="heroScoreGradient" />
                          <span className={`mt-3 rounded-full px-3 py-1 text-xs font-bold ring-1 ${tone.chip}`}>
                            {analysis.ats_verdict || "ATS"} · ATS score
                          </span>
                          {/* quick facts found in the resume */}
                          <div className="mt-4 grid w-full grid-cols-3 gap-2 border-t border-white/10 pt-4 text-center">
                            {[
                              ["Skills", analysis.technical_skills?.length || 0],
                              ["Projects", analysis.projects?.length || 0],
                              ["Experience", analysis.experience?.length || 0],
                            ].map(([label, value]) => (
                              <div key={label}>
                                <p className="text-xl font-extrabold tabular-nums">{value}</p>
                                <p className="text-[11px] text-indigo-200">{label}</p>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    </>
                  );
                })()
              ) : (
                // First visit: explain what the analyzer does.
                <>
                  <div className="lg:col-span-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-indigo-100 ring-1 ring-white/15 backdrop-blur">
                      <Sparkles size={13} /> Intelligent Career Insights
                    </span>
                    <h1 className="mt-4 text-3xl font-extrabold leading-[1.1] tracking-tight md:text-[44px]">
                      Your resume.
                      <br />
                      Your potential.
                      <br />
                      <span className="bg-gradient-to-r from-indigo-200 to-fuchsia-200 bg-clip-text text-transparent">Your future.</span>
                    </h1>
                    <p className="mt-4 max-w-xl text-sm leading-relaxed text-indigo-100/80 md:text-base">
                      Let AI uncover your professional strengths, analyze your skills,
                      and help you discover the career opportunities you deserve.
                    </p>
                    <div className="mt-7 flex flex-wrap gap-2.5">
                      {[[ShieldCheck, "Secure Upload"], [Brain, "AI Analysis"], [Target, "Career Matching"]].map(([Icon, text]) => (
                        <span key={text} className="flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-medium text-white ring-1 ring-white/15">
                          <Icon size={15} /> {text}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="lg:col-span-2">
                    <div className="mx-auto max-w-sm rounded-3xl bg-white/[0.07] p-6 ring-1 ring-white/15 backdrop-blur-md">
                      <p className="text-sm font-semibold">What you'll get in about 10 seconds</p>
                      <ul className="mt-4 space-y-3 text-sm text-indigo-100">
                        {["ATS score out of 100 with a clear rubric", "Skills, projects & experience found automatically",
                          "Best-fit job roles and your skill gaps", "Specific tips to improve your resume"].map((t) => (
                          <li key={t} className="flex items-start gap-2.5"><CheckCircle2 size={17} className="mt-0.5 shrink-0 text-emerald-300" />{t}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </>
              )}
            </div>
          </section>

          {/* Restoration Loading */}
          {restoring && (
            <div className="mb-6 flex items-center gap-3 rounded-2xl border border-indigo-100 bg-white p-5 text-indigo-700 shadow-sm">
              <Loader2 className="animate-spin" size={20} />
              <div>
                <p className="font-semibold text-sm">
                  Restoring your previous resume
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  Please wait while we retrieve your saved report.
                </p>
              </div>
            </div>
          )}

          {/* Stats Row */}
          {!analysis && (
          <div className="print:hidden grid grid-cols-1 sm:grid-cols-3 gap-4 mb-8">

            <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 bg-blue-50 rounded-xl flex items-center justify-center text-blue-600">
                  <FileCheck size={21} />
                </div>
                <span className="text-xs text-slate-400">01</span>
              </div>

              <h3 className="font-bold text-slate-800 mt-4">
                Resume Analysis
              </h3>

              <p className="text-xs text-slate-500 mt-1">
                Understand your profile
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 bg-violet-50 rounded-xl flex items-center justify-center text-violet-600">
                  <Target size={21} />
                </div>
                <span className="text-xs text-slate-400">02</span>
              </div>

              <h3 className="font-bold text-slate-800 mt-4">
                Skill Discovery
              </h3>

              <p className="text-xs text-slate-500 mt-1">
                Identify your capabilities
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-100 p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <div className="w-11 h-11 bg-emerald-50 rounded-xl flex items-center justify-center text-emerald-600">
                  <BriefcaseBusiness size={21} />
                </div>
                <span className="text-xs text-slate-400">03</span>
              </div>

              <h3 className="font-bold text-slate-800 mt-4">
                Career Matching
              </h3>

              <p className="text-xs text-slate-500 mt-1">
                Explore suitable roles
              </p>
            </div>

          </div>
          )}

          {/* Upload Grid */}
          <div className="print:hidden grid grid-cols-1 xl:grid-cols-3 gap-6">

            {/* Upload Main */}
            <div id="resume-upload-box" className="xl:col-span-2 bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6 md:p-8 scroll-mt-24">

              <div className="flex items-start justify-between mb-6">
                <div>
                  <h2 className="text-xl font-bold text-slate-800">
                    {resumeData ? "Your saved resume" : "Upload your resume"}
                  </h2>

                  <p className="text-sm text-slate-500 mt-2">
                    {resumeData
                      ? "Your resume is saved. You can upload a new version whenever you want."
                      : "Start your personalized career analysis."}
                  </p>
                </div>

                <div className="hidden sm:flex w-12 h-12 bg-indigo-50 text-indigo-600 rounded-xl items-center justify-center">
                  <UploadCloud size={23} />
                </div>
              </div>

              <form onSubmit={handleUpload}>

                <label
                  onDragEnter={handleDrag}
                  onDragOver={handleDrag}
                  onDragLeave={handleDrag}
                  onDrop={handleDrop}
                  className={`group block cursor-pointer border-2 border-dashed rounded-2xl p-8 md:p-10 text-center transition-all duration-300 ${
                    dragActive
                      ? "border-indigo-500 bg-indigo-50 scale-[1.01]"
                      : "border-indigo-200 bg-[#F9F9FF] hover:bg-indigo-50/70 hover:border-indigo-400"
                  }`}
                >

                  <div className="w-16 h-16 bg-white rounded-2xl shadow-sm border border-indigo-100 flex items-center justify-center mx-auto mb-4 group-hover:-translate-y-1 transition-transform">
                    <UploadCloud size={29} className="text-indigo-600" />
                  </div>

                  <h3 className="text-base font-semibold text-slate-800">
                    {dragActive ? "Drop your resume here" : "Drag and drop your resume"}
                  </h3>

                  <p className="text-sm text-slate-400 mt-2">
                    or choose a file from your computer
                  </p>

                  <div className="inline-flex mt-5 px-5 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-semibold group-hover:bg-indigo-700 transition shadow-lg shadow-indigo-100">
                    Browse Resume
                  </div>

                  <p className="text-xs text-slate-400 mt-4">
                    Text-based PDF only · Max 5 MB
                  </p>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,application/pdf"
                    onChange={handleFileChange}
                    disabled={loading}
                    className="hidden"
                  />
                </label>

                {/* Selected file */}
                {file && (
                  <div className="mt-5 p-4 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center gap-3">
                    <div className="w-11 h-11 rounded-xl bg-white flex items-center justify-center text-indigo-600">
                      <FileText size={22} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-800 truncate">
                        {file.name}
                      </p>

                      <p className="text-xs text-slate-500 mt-1">
                        {(file.size / 1024).toFixed(2)} KB
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={clearSelectedFile}
                      aria-label="Remove selected file"
                      className="text-slate-400 hover:text-red-500"
                    >
                      <X size={18} />
                    </button>
                  </div>
                )}

                {/* Error */}
                {error && (
                  <div className="mt-4 flex gap-3 bg-red-50 border border-red-100 rounded-xl p-4 text-red-600">
                    <AlertCircle size={19} className="shrink-0" />
                    <p className="text-sm">{error}</p>
                  </div>
                )}

                {/* Success */}
                {success && (
                  <div className="mt-4 flex gap-3 bg-emerald-50 border border-emerald-100 rounded-xl p-4 text-emerald-700">
                    <CheckCircle2 size={19} className="shrink-0" />
                    <p className="text-sm">{success}</p>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!file || loading}
                  className="w-full mt-5 flex items-center justify-center gap-2 py-3.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 text-white font-semibold text-sm shadow-lg shadow-indigo-100 hover:shadow-xl hover:scale-[1.01] disabled:from-slate-100 disabled:to-slate-100 disabled:text-slate-400 disabled:shadow-none disabled:hover:scale-100 disabled:cursor-not-allowed transition-all"
                >
                  {loading ? (
                    <>
                      <Loader2 size={19} className="animate-spin" />
                      Uploading & analyzing...
                    </>
                  ) : (
                    <>
                      <UploadCloud size={19} />
                      {/* grey "Choose a PDF first" until a file is picked */}
                      {!file ? "Choose a PDF first" : resumeData ? "Upload New Version & Analyze" : "Upload & Analyze Resume"}
                    </>
                  )}
                </button>
              </form>

              {/* Analyze / Re-analyze the saved resume */}
              {resumeData && (
                <button
                  onClick={handleAnalyze}
                  disabled={analyzing || loading}
                  className="w-full mt-3 flex items-center justify-center gap-2 py-3.5 rounded-xl bg-[#171B37] text-white font-semibold text-sm hover:bg-[#242952] disabled:opacity-60 transition-all"
                >
                  {analyzing ? (
                    <>
                      <Loader2 size={19} className="animate-spin" />
                      Analyzing your resume...
                    </>
                  ) : analysis ? (
                    <>
                      <RefreshCw size={19} />
                      Re-analyze Saved Resume
                    </>
                  ) : (
                    <>
                      <Sparkles size={19} />
                      Analyze Resume
                    </>
                  )}
                </button>
              )}

              {/* Resume Details */}
              {resumeData && (
                <div className="mt-5 grid grid-cols-1 sm:grid-cols-3 gap-3">

                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-[10px] text-slate-400 font-bold tracking-wider">
                      RESUME ID
                    </p>

                    <p className="text-lg font-bold text-slate-800 mt-1">
                      #{resumeData.resume_id}
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-[10px] text-slate-400 font-bold tracking-wider">
                      FILE NAME
                    </p>

                    <p className="text-sm font-semibold text-slate-800 mt-1 break-all">
                      {resumeData.file_name}
                    </p>
                  </div>

                  <div className="rounded-xl bg-slate-50 p-4">
                    <p className="text-[10px] text-slate-400 font-bold tracking-wider">
                      EXTRACTED TEXT
                    </p>

                    <p className="text-lg font-bold text-slate-800 mt-1">
                      {resumeData.text_length?.toLocaleString()} chars
                    </p>
                  </div>

                </div>
              )}
            </div>

            {/* Right Panel */}
            <div className="space-y-5">

              {/* Steps */}
              <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-6">
                <h3 className="font-bold text-slate-800 mb-6">
                  Your analysis journey
                </h3>

                <div className="space-y-5">
                  {[
                    {
                      icon: UploadCloud,
                      title: "Upload your resume",
                      text: "Securely upload your PDF document",
                      color: "blue",
                    },
                    {
                      icon: Brain,
                      title: "AI analyzes your profile",
                      text: "Skills, projects and experience are identified",
                      color: "purple",
                    },
                    {
                      icon: TrendingUp,
                      title: "Discover your insights",
                      text: "Get your score and career recommendations",
                      color: "green",
                    },
                  ].map((step, index) => {
                    const Icon = step.icon;

                    return (
                      <div key={index} className="flex gap-4">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                            step.color === "blue"
                              ? "bg-blue-50 text-blue-600"
                              : step.color === "purple"
                              ? "bg-purple-50 text-purple-600"
                              : "bg-emerald-50 text-emerald-600"
                          }`}
                        >
                          <Icon size={20} />
                        </div>

                        <div>
                          <h4 className="text-sm font-semibold text-slate-800">
                            {step.title}
                          </h4>

                          <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                            {step.text}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Tip */}
              <div className="relative overflow-hidden bg-gradient-to-br from-[#EDE9FE] to-[#E0E7FF] rounded-3xl p-6">
                <div className="absolute right-0 top-0 opacity-10">
                  <Sparkles size={100} />
                </div>

                <div className="relative">
                  <div className="w-10 h-10 rounded-xl bg-white/80 flex items-center justify-center text-violet-600 mb-4">
                    <Lightbulb size={21} />
                  </div>

                  <h3 className="font-bold text-slate-800">
                    Pro Tip
                  </h3>

                  <p className="text-sm text-slate-600 leading-relaxed mt-2">
                    Keep your resume updated with measurable achievements,
                    relevant projects, and the skills you have actually learned.
                  </p>
                </div>
              </div>

            </div>
          </div>

          {/* AI Results */}
          {analysis && (
            <section ref={reportRef} className="mt-12 scroll-mt-24 print:mt-0">

              <div className="mb-7 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold mb-3">
                    <CheckCircle2 size={14} />
                    Analysis Completed
                  </div>

                  <h2 className="text-2xl md:text-3xl font-bold text-slate-900">
                    Your AI Career Report
                  </h2>

                  <p className="text-slate-500 mt-2">
                    Personalized insights and comprehensive ATS intelligence to help you get hired.
                  </p>

                  {(resumeData?.file_name || analysis.analyzed_at) && (
                    <p className="text-xs text-slate-400 mt-2">
                      {resumeData?.file_name && <>Resume: {resumeData.file_name}</>}
                      {analysis.analyzed_at && (
                        <> · Analyzed {new Date(analysis.analyzed_at).toLocaleString()}</>
                      )}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-3 print:hidden">
                  <button
                    onClick={handleCopySummary}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold shadow-sm transition"
                  >
                    {copiedSummary ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />}
                    {copiedSummary ? "Copied!" : "Copy Summary"}
                  </button>

                  <button
                    onClick={() => window.print()}
                    className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-md shadow-indigo-100 transition"
                  >
                    <Printer size={15} />
                    Print / Save PDF
                  </button>
                </div>
              </div>

              {/* Top Score + Executive Summary */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 mb-6">
                {/* Score */}
                <div className="bg-white rounded-3xl border border-slate-200/70 shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)] p-7 flex flex-col items-center justify-center">
                  <p className="text-sm font-semibold text-slate-500">
                    ATS Resume Score
                  </p>

                  <div className="my-5">
                    <ScoreRing score={analysis.resume_score} id="reportScoreGradient" />
                  </div>

                  <div className={`px-4 py-2 rounded-full text-sm font-semibold ring-1 ${scoreTone(analysis.resume_score || 0).chip}`}>
                    <Award size={15} className="inline mr-1" />
                    {analysis.ats_verdict
                      ? `${analysis.ats_verdict} · ${analysis.resume_score >= 80 ? "Top Tier" : analysis.resume_score >= 65 ? "Ready to Apply" : "Improve Before Applying"}`
                      : "AI Resume Rating"}
                  </div>
                </div>

                {/* Summary */}
                <div className="lg:col-span-2 bg-gradient-to-br from-[#1b1f4b] via-[#312e81] to-[#6d28d9] rounded-3xl p-7 text-white relative overflow-hidden shadow-[0_20px_50px_-24px_rgba(76,29,149,0.6)]">
                  <div aria-hidden="true" className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-fuchsia-400/20 blur-3xl" />
                  <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,rgba(255,255,255,0.07)_1px,transparent_0)] [background-size:22px_22px]" />

                  <div className="relative">
                    <div className="flex items-center gap-3 mb-5">
                      <div className="w-11 h-11 rounded-xl bg-white/10 flex items-center justify-center">
                        <Brain size={22} className="text-violet-200" />
                      </div>

                      <div>
                        <h3 className="font-bold text-lg">
                          Executive Profile Summary
                        </h3>

                        <p className="text-xs text-indigo-200 mt-1">
                          Generated from your resume
                        </p>
                      </div>
                    </div>

                    <p className="text-sm md:text-base text-indigo-100 leading-7">
                      {analysis.summary}
                    </p>

                    <div className="flex flex-wrap gap-2 mt-6">
                      <span className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 text-xs">
                        <ShieldCheck size={14} />
                        Resume-grounded
                      </span>

                      {analysis.profile_type && (
                        <span className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 text-xs">
                          <Target size={14} />
                          {analysis.profile_type}
                        </span>
                      )}

                      {analysis.analysis_engine && (
                        <span className="flex items-center gap-2 px-3 py-2 rounded-lg bg-white/10 text-xs">
                          <Sparkles size={14} />
                          {analysis.analysis_engine}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* ATS Metric Breakdown */}
              <AtsBreakdownSection
                breakdown={analysis.score_breakdown}
                scoreMax={analysis.score_max}
                details={analysis.score_details}
                verdict={analysis.ats_verdict}
                profileType={analysis.profile_type}
              />

              {/* NLP layer: writing quality, inferred skills, headings understood */}
              <NlpInsights nlp={analysis.nlp} studentId={student.student_id} />

              {/* Comprehensive Grounded Resume Profile */}
              <ResumeDetailsDashboard data={analysis.resume_data} />

              {/* Strategic Career Guidance Section */}
              <div className="mt-8 mb-6">
                <div className="mb-5">
                  <h3 className="text-xl font-bold text-slate-900">Strategic Career Intelligence</h3>
                  <p className="text-xs text-slate-500 mt-1">AI-driven actionable recommendations and career trajectory guidance</p>
                </div>

                {/* Recommended Careers */}
                <div className="mb-6">
                  <AnalysisSection
                    title="Recommended Career Paths"
                    icon={BriefcaseBusiness}
                    items={analysis.suitable_job_roles}
                    color="purple"
                  />
                </div>

                {/* Strengths, Areas to Improve, Soft Skills, Missing Skills, Suggestions */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
                  <AnalysisSection
                    title="Key Technical Strengths"
                    icon={CheckCircle2}
                    items={analysis.strengths}
                    color="green"
                  />

                  <AnalysisSection
                    title="Areas to Improve"
                    icon={TrendingUp}
                    items={analysis.weaknesses}
                    color="orange"
                  />

                  <AnalysisSection
                    title="Target Missing Skills for Growth"
                    icon={Target}
                    items={analysis.missing_skills}
                    color="indigo"
                  />

                  <AnalysisSection
                    title="Actionable Improvement Suggestions"
                    icon={TrendingUp}
                    items={analysis.improvement_suggestions}
                    color="orange"
                  />

                  <div className="lg:col-span-2">
                    <AnalysisSection
                      title="Professional Soft Skills & Competencies"
                      icon={Lightbulb}
                      items={analysis.soft_skills}
                      color="pink"
                    />
                  </div>
                </div>
              </div>

            </section>
          )}

          {/* Footer */}

        </div>
    </StudentLayout>
  );
}

export default ResumeUpload;