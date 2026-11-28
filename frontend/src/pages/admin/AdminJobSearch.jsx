import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  Building2,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  Globe,
  Loader2,
  MapPin,
  MessageSquarePlus,
  MessagesSquare,
  Plus,
  RotateCcw,
  SendHorizontal,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";

import AdminLayout from "../../components/AdminLayout.jsx";
import JobForm from "../../components/admin/JobForm.jsx";
import ChatMarkdown from "../../components/ChatMarkdown.jsx";
import { adminRequest, getAdminSession } from "../../lib/api.js";

const EXAMPLES = [
  "React internships in Hyderabad",
  "Python developer jobs for freshers posted this week",
  "Remote data analyst jobs",
  "Java full-time jobs in Chennai",
];
const FIRST_SHOWN = 6;
const chatKey = () => `careerbridge.admin.jobChat.${getAdminSession()?.admin_id || "x"}`;

const WELCOME = {
  id: "welcome",
  role: "ai",
  text: "Hi! I'm your AI job assistant. Tell me what jobs you need for your students and I'll search live job sites and give you real openings with their links. You can then post any of them to students in one click.",
};

const fmtWhen = (value) =>
  value ? new Date(String(value).replace(" ", "T")).toLocaleDateString(undefined, { day: "numeric", month: "short" }) : "";

const ago = (iso) => {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  return `${Math.floor(days / 30)} mo ago`;
};

const hostOf = (url) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};

const inDays = (n) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

// Turn a search result into a ready-to-check job posting form.
const toPosting = (r) => {
  const remote = r.work_mode === "Remote";
  let description = r.description || r.snippet || "";
  if (description.length < 20) description = `${r.title} at ${r.company}. See the original listing for full details.`;
  return {
    title: r.title.slice(0, 150),
    company: r.company.slice(0, 150),
    job_type: r.job_type === "Internship" ? "Internship" : "Full-time",
    location: (remote ? "Remote" : r.location).slice(0, 100),
    work_mode: remote ? "Remote" : "On-site",
    compensation: (r.salary || "").slice(0, 60),
    description: description.slice(0, 5000),
    required_skills: r.skills.slice(0, 8),
    preferred_skills: r.skills.slice(8, 15),
    apply_deadline: inDays(14),
    apply_url: r.apply_url,
    source: r.publisher,
  };
};

function JobLink({ r, n, onImport, extracting, busy }) {
  const posted = ago(r.posted_at);
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-3.5 hover:border-violet-300 transition">
      <div className="flex items-start gap-3">
        <span className="shrink-0 w-6 h-6 rounded-lg bg-violet-100 text-violet-700 text-xs font-bold flex items-center justify-center">{n}</span>
        <div className="min-w-0 flex-1">
          <a href={r.apply_url} target="_blank" rel="noopener noreferrer" className="font-semibold text-slate-900 hover:text-violet-700 hover:underline leading-snug">
            {r.title}
          </a>
          <div className="mt-1 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1"><Building2 size={11} />{r.company}</span>
            <span className="inline-flex items-center gap-1"><MapPin size={11} />{r.location}</span>
            <span className="font-medium text-slate-600">{r.job_type}</span>
            {r.salary && <span>{r.salary}</span>}
            {posted && <span className="inline-flex items-center gap-1"><Clock size={11} />{posted}</span>}
          </div>
          {r.skills.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {r.skills.slice(0, 6).map((s) => <span key={s} className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">{s}</span>)}
            </div>
          )}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <a href={r.apply_url} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 text-xs font-semibold">
              <ExternalLink size={11} /> {hostOf(r.apply_url) || "Open job"}
            </a>
            <span className="text-[10px] text-slate-400">via {r.publisher}</span>
            <span className="flex-1" />
            {r.imported_job_id ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 size={12} /> On the portal</span>
            ) : (
              <button onClick={() => onImport(r)} disabled={busy}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-semibold disabled:opacity-60">
                {/* while the original job page is being read, the button shows a spinner */}
                {extracting ? <><Loader2 size={11} className="animate-spin" /> Reading job page…</> : <><Plus size={11} /> Post to students</>}
              </button>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

function AiMessage({ m, onImport, onRetry, extractingId }) {
  const [showAll, setShowAll] = useState(false);
  const res = m.result;
  const q = res?.query;
  const list = res?.results || [];
  const shown = showAll ? list : list.slice(0, FIRST_SHOWN);
  return (
    <div className="flex gap-3 max-w-3xl">
      <div className="shrink-0 w-8 h-8 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center"><Bot size={16} /></div>
      <div className="min-w-0 flex-1 space-y-2.5">
        <div className={`rounded-2xl rounded-tl-md px-4 py-3 text-sm leading-relaxed ${m.error ? "bg-red-50 text-red-700 border border-red-100" : "bg-slate-100 text-slate-800"}`}>
          {m.error ? <span className="flex gap-2"><AlertCircle size={16} className="shrink-0 mt-0.5" />{m.text}</span> : <ChatMarkdown text={m.text} />}
          {m.error && onRetry && (
            <button onClick={onRetry} className="mt-2 flex items-center gap-1 text-xs font-semibold text-red-700 hover:underline"><RotateCcw size={12} /> Try again</button>
          )}
        </div>

        {q?.searched && (
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="text-slate-400">{q.understood_by === "ai" ? `${q.ai_provider === "Google Gemini" ? "Google Gemini" : "AI"} understood:` : q.understood_by === "follow_up" ? "Updated search:" : "Searched:"}</span>
            <span className="px-2 py-0.5 rounded-md bg-violet-50 text-violet-700 font-semibold">{q.label || q.keywords}</span>
            {q.experience === "fresher" && <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700">Freshers</span>}
            {q.location && <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">{q.location}</span>}
            {q.job_type && <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">{q.job_type}</span>}
            {q.remote && <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">Remote</span>}
            {q.posted_within_days && <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-600">Last {q.posted_within_days} days</span>}
            {res.took_ms > 0 && <span className="text-slate-400">· {(res.took_ms / 1000).toFixed(1)}s</span>}
          </div>
        )}

        {list.length > 0 && (
          <>
            <ol className="space-y-2">
              {shown.map((r, i) => (
                <JobLink key={r.id} r={r} n={i + 1} onImport={onImport} extracting={extractingId === r.id} busy={Boolean(extractingId)} />
              ))}
            </ol>
            {list.length > FIRST_SHOWN && (
              <button onClick={() => setShowAll(!showAll)} className="text-xs font-semibold text-violet-600 inline-flex items-center gap-1 hover:underline">
                {showAll ? "Show fewer" : `Show all ${list.length} jobs`} <ChevronDown size={12} className={showAll ? "rotate-180" : ""} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function AdminJobSearch() {
  const [messages, setMessages] = useState([WELCOME]);
  // Saved chats (database): each admin sees only their own.
  const [chats, setChats] = useState([]);
  const [activeId, setActiveId] = useState(null);         // open chat (null = new, not saved yet)
  const [loadingChat, setLoadingChat] = useState(false);
  const [showChats, setShowChats] = useState(false);      // chat list drawer on small screens
  const [text, setText] = useState("");
  const [useAi, setUseAi] = useState(true);
  const [info, setInfo] = useState(null);
  const [sending, setSending] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const [skills, setSkills] = useState([]);
  const [importing, setImporting] = useState(null);       // { r, initial, info } for the posting form
  const [extractingId, setExtractingId] = useState(null); // job whose original page is being read
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const bottomRef = useRef(null);

  useEffect(() => {
    adminRequest("GET", "/api/admin/job-search/sources").then(setInfo).catch(() => {});
    adminRequest("GET", "/api/admin/skills").then((x) => setSkills(x.skills)).catch(() => {});
  }, []);

  // Open a saved chat: its messages and job results come back from the database.
  const openChat = async (id) => {
    if (sending) return;
    setShowChats(false);
    setLoadingChat(true);
    setNotice("");
    try {
      const data = await adminRequest("GET", `/api/admin/job-chats/${id}`);
      setActiveId(id);
      setMessages(data.messages.length ? data.messages : [WELCOME]);
    } catch (e) {
      setNotice("");
      setMessages([WELCOME, { id: newId(), role: "ai", error: true, text: e.message }]);
    } finally {
      setLoadingChat(false);
    }
  };

  const refreshChats = async () => {
    try {
      setChats((await adminRequest("GET", "/api/admin/job-chats")).conversations);
    } catch {
      /* keep the old list */
    }
  };

  // First visit: load the chat list and reopen the most recent chat.
  useEffect(() => {
    localStorage.removeItem(chatKey()); // chats used to be kept only in this browser - now they are in the database
    let cancelled = false;
    adminRequest("GET", "/api/admin/job-chats")
      .then(async (d) => {
        if (cancelled) return;
        setChats(d.conversations);
        if (d.conversations.length) {
          const latest = d.conversations[0].conversation_id;
          const data = await adminRequest("GET", `/api/admin/job-chats/${latest}`);
          if (!cancelled && data.messages.length) {
            setActiveId(latest);
            setMessages(data.messages);
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const newChat = () => {
    if (sending) return;
    setActiveId(null);
    setMessages([WELCOME]);
    setNotice("");
    setShowChats(false);
  };

  const deleteChat = async (id) => {
    if (sending) return;
    try {
      await adminRequest("DELETE", `/api/admin/job-chats/${id}`);
      if (id === activeId) newChat();
      refreshChats();
    } catch (e) {
      setNotice(e.message);
    }
  };

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, sending]);

  const aiOnline = Boolean(info?.ai?.available);
  const aiName = info?.ai?.provider || "AI";
  const isGemini = aiName === "Google Gemini";
  const newId = () => crypto.randomUUID();

  const send = async (raw) => {
    const message = (raw ?? text).trim();
    if (!message || sending) return;
    // The last search's filters let the admin reply "only internships" or "now in Pune".
    const previous = [...messages].reverse().find((m) => m.result?.query?.searched)?.result.query || null;
    const adminId = newId();
    setText("");
    setNotice("");
    setMessages((cur) => [...cur, { id: adminId, role: "admin", text: message }]);
    setSending(true);
    try {
      const res = await adminRequest("POST", "/api/admin/job-search", {
        query: message, use_ai: useAi && aiOnline, previous, conversation_id: activeId,
      });
      setMessages((cur) => [...cur, { id: `${adminId}-r`, role: "ai", text: res.reply || res.summary, result: res }]);
      setActiveId(res.conversation_id); // the server saved both messages in this chat
      refreshChats();
    } catch (e) {
      setMessages((cur) => [...cur, { id: `${adminId}-r`, role: "ai", error: true, text: e.message, retry: message }]);
    } finally {
      setSending(false);
    }
  };

  // "Post to students": read the job's original page so the form arrives already filled in
  // (description, responsibilities, skills, salary, dates...). If the page can't be read,
  // the form still opens with what the search found, and says what to fill in.
  const importJob = async (r) => {
    if (extractingId) return;
    setFormError("");
    setExtractingId(r.id);
    let initial = toPosting(r);
    let info;
    try {
      const res = await adminRequest("POST", "/api/admin/job-search/extract", {
        url: r.apply_url, company: r.company, title: r.title, source: r.publisher,
      });
      const filled = Object.fromEntries(
        Object.entries(res.fields).filter(([, v]) => v !== null && v !== "" && !(Array.isArray(v) && v.length === 0))
      );
      initial = { ...initial, ...filled };
      info = { found: res.found, warnings: res.warnings, readFrom: res.read_from };
    } catch (e) {
      info = { error: e.message };
    } finally {
      setExtractingId(null);
    }
    setImporting({ r, initial, info });
  };

  const save = async (body) => {
    setSaving(true);
    setFormError("");
    try {
      const res = await adminRequest("POST", "/api/admin/jobs", body);
      setMessages((cur) =>
        cur.map((m) =>
          m.result
            ? { ...m, result: { ...m.result, results: m.result.results.map((r) => (r.apply_url === body.apply_url ? { ...r, imported_job_id: res.job.job_id } : r)) } }
            : m
        )
      );
      setNotice(res.message);
      setImporting(null);
    } catch (e) {
      setFormError(e.message);
    } finally {
      setSaving(false);
    }
  };

  const missingKeys = (info?.sources || []).filter((s) => !s.enabled);
  const actions = (
    <div className="flex items-center gap-2">
      <button onClick={() => setShowChats(true)} className="lg:hidden flex items-center gap-1.5 bg-violet-50 text-violet-700 px-3 py-1.5 rounded-xl text-xs font-semibold">
        <MessagesSquare size={13} /> Chats
      </button>
      <button onClick={newChat} disabled={sending}
        className="flex items-center gap-1.5 bg-violet-50 hover:bg-violet-100 text-violet-700 px-3.5 py-1.5 rounded-xl text-xs font-semibold disabled:opacity-50">
        <RotateCcw size={13} /> New chat
      </button>
    </div>
  );

  // "Previous chats" list (sidebar on laptops, drawer on phones)
  const chatList = (
    <div className="flex h-full w-full min-w-0 flex-col">
      <div className="p-3">
        <button type="button" onClick={newChat} disabled={sending}
          className="w-full inline-flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 to-indigo-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-violet-200 transition hover:from-violet-700 hover:to-indigo-700 disabled:opacity-50">
          <MessageSquarePlus size={16} /> New chat
        </button>
      </div>
      <p className="px-4 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Previous chats</p>
      <ul className="flex-1 space-y-1 overflow-y-auto px-2 pb-3">
        {chats.length === 0 && (
          <li className="mx-2 rounded-2xl border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-400">
            <MessagesSquare size={20} className="mx-auto mb-1.5 text-slate-300" />
            Your chats will appear here
          </li>
        )}
        {chats.map((c) => {
          const active = c.conversation_id === activeId;
          return (
            <li key={c.conversation_id}>
              <div className={`group relative flex items-center gap-2 rounded-2xl px-3 py-2.5 transition ${
                active ? "bg-gradient-to-r from-violet-50 to-indigo-50 text-violet-800 ring-1 ring-violet-100" : "text-slate-700 hover:bg-slate-50"}`}>
                {active && <span aria-hidden="true" className="absolute bottom-2.5 left-0 top-2.5 w-1 rounded-r-full bg-gradient-to-b from-violet-500 to-indigo-500" />}
                <MessagesSquare size={15} className={active ? "text-violet-500" : "text-slate-400"} />
                <button type="button" onClick={() => openChat(c.conversation_id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-sm font-semibold">{c.title}</span>
                  <span className="block text-[11px] text-slate-400">{fmtWhen(c.updated_at)} · {Math.ceil(c.messages / 2)} search{Math.ceil(c.messages / 2) === 1 ? "" : "es"}</span>
                </button>
                <button type="button" onClick={() => deleteChat(c.conversation_id)} aria-label={`Delete chat ${c.title}`}
                  className="rounded-lg p-1 text-slate-400 opacity-0 hover:bg-red-50 hover:text-red-500 focus:opacity-100 group-hover:opacity-100">
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );

  return (
    <AdminLayout title="AI Job Assistant" breadcrumb="Admin Portal / AI Job Assistant" actions={actions}>
      <div className="flex gap-5 h-[calc(100vh-9rem)] min-h-[520px]">
      <aside className="hidden lg:flex w-72 shrink-0 overflow-hidden rounded-3xl border border-slate-100 bg-white">
        {chatList}
      </aside>
      {showChats && (
        <div className="fixed inset-0 z-[60] flex lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setShowChats(false)} />
          <div className="relative h-full w-72 bg-white shadow-xl">
            <button onClick={() => setShowChats(false)} aria-label="Close" className="absolute right-3 top-3 text-slate-400"><X size={18} /></button>
            <div className="h-full pt-8">{chatList}</div>
          </div>
        </div>
      )}
      <div className="flex-1 min-w-0 flex flex-col bg-white rounded-3xl border border-slate-100 overflow-hidden">
        {missingKeys.length > 0 && (
          <div className="border-b border-sky-100 bg-sky-50 px-5 py-2.5">
            <button onClick={() => setShowSources(!showSources)} className="w-full flex items-center justify-between gap-3 text-left text-xs text-sky-900">
              <span className="flex items-center gap-1.5"><Globe size={13} /><b>Searching {(info?.sources || []).filter((x) => x.enabled).length} live job sources</b> incl. Indian company career pages. Optional: connect more (LinkedIn / Naukri via Google).</span>
              <ChevronDown size={14} className={`shrink-0 ${showSources ? "rotate-180" : ""}`} />
            </button>
            {showSources && (
              <ul className="mt-2 space-y-1.5 text-xs text-sky-900">
                {(info?.sources || []).map((s) => (
                  <li key={s.id} className="flex gap-2">
                    {s.enabled ? <CheckCircle2 size={13} className="text-emerald-600 shrink-0 mt-0.5" /> : <Globe size={13} className="text-sky-500 shrink-0 mt-0.5" />}
                    <span><b>{s.name}</b> — {s.covers}. {s.enabled ? "Connected." : s.setup}</span>
                  </li>
                ))}
                <li className="text-sky-700">After adding a key, restart the backend.</li>
              </ul>
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 space-y-5" aria-live="polite">
          {/* spinner while a previous chat is being opened */}
          {loadingChat && <div className="flex justify-center py-10 text-violet-500"><Loader2 className="animate-spin" /></div>}
          {!loadingChat && messages.map((m) =>
            m.role === "admin" ? (
              <div key={m.id} className="flex justify-end">
                <p className="max-w-[80%] rounded-2xl rounded-tr-md bg-violet-600 text-white px-4 py-2.5 text-sm whitespace-pre-wrap">{m.text}</p>
              </div>
            ) : (
              <AiMessage key={m.id} m={m} onImport={importJob} extractingId={extractingId} onRetry={m.retry ? () => send(m.retry) : null} />
            )
          )}

          {messages.length === 1 && !sending && (
            <div className="pl-11 flex flex-wrap gap-2">
              {EXAMPLES.map((x) => (
                <button key={x} onClick={() => send(x)} className="px-3 py-1.5 rounded-full border border-violet-200 text-violet-700 text-xs font-medium hover:bg-violet-50">{x}</button>
              ))}
            </div>
          )}

          {sending && (
            <div className="flex gap-3">
              <div className="shrink-0 w-8 h-8 rounded-xl bg-gradient-to-br from-violet-600 to-indigo-600 text-white flex items-center justify-center"><Bot size={16} /></div>
              <div className="rounded-2xl rounded-tl-md bg-slate-100 px-4 py-3 text-sm text-slate-600 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-violet-600" />
                {isGemini ? "Google Gemini is reading your message and searching Google & job sites… (5–20 s)"
                  : useAi && aiOnline ? "Reading your message and searching live job sites… (15–40 s)" : "Searching live job sites… (5–15 s)"}
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {notice && (
          <div role="status" className="mx-4 mb-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700 flex justify-between gap-3">
            <span className="flex gap-1.5"><CheckCircle2 size={14} className="shrink-0" />{notice}</span>
            <button onClick={() => setNotice("")} aria-label="Dismiss"><X size={13} /></button>
          </div>
        )}

        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="border-t border-slate-100 p-3 sm:p-4">
          <div className="flex items-end gap-2">
            <label htmlFor="ajs-msg" className="sr-only">Message the AI job assistant</label>
            <textarea id="ajs-msg" rows={1} value={text} maxLength={300} onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="Message the AI… e.g. “Python internships in Hyderabad” or “only full-time”"
              className="flex-1 resize-none max-h-32 px-4 py-3 rounded-2xl border border-slate-200 text-sm outline-none focus:ring-4 focus:ring-violet-100 focus:border-violet-500" />
            <button type="submit" disabled={sending || !text.trim()} aria-label="Send"
              className="h-[46px] w-[46px] shrink-0 rounded-2xl bg-violet-600 hover:bg-violet-700 text-white flex items-center justify-center disabled:opacity-50">
              {sending ? <Loader2 size={18} className="animate-spin" /> : <SendHorizontal size={18} />}
            </button>
          </div>
          <label className={`mt-2 inline-flex items-center gap-1.5 text-[11px] ${aiOnline ? "text-slate-500" : "text-slate-400"}`}>
            <input type="checkbox" checked={useAi && aiOnline} disabled={!aiOnline} onChange={(e) => setUseAi(e.target.checked)} />
            <Sparkles size={11} /> {aiOnline
              ? `Use ${aiName} to understand any wording${isGemini ? "" : " (slower)"}`
              : "AI offline — using quick keyword understanding (add GEMINI_API_KEY or start Ollama)"}
          </label>
        </form>
      </div>
      </div>

      {importing && (
        <JobForm
          key={importing.r.id}
          initial={importing.initial}
          importInfo={importing.info}
          suggestions={skills}
          saving={saving}
          error={formError}
          onClose={() => setImporting(null)}
          onSave={save}
        />
      )}
    </AdminLayout>
  );
}

export default AdminJobSearch;
