import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bot,
  FileText,
  GraduationCap,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  MessagesSquare,
  Send,
  Sparkles,
  Square,
  Target,
  Trash2,
  X,
} from "lucide-react";

import ChatMarkdown from "../components/ChatMarkdown.jsx";
import StudentLayout from "../components/StudentLayout.jsx";
import { apiRequest, apiStream, getSession, initialsOf } from "../lib/api.js";

const MAX_CHARS = 2000;

// What the answers are personalised with (keys sent by the backend).
const PERSONAL_LABELS = {
  target_role: "Your target role",
  missing_core: "Your skill gaps",
  current_skill: "Your roadmap step",
  resume_score: "Your resume score",
};
const SUGGESTION_ICONS = [GraduationCap, Target, FileText, Lightbulb];

/** The assistant's round avatar (gradient + robot icon). */
const BotAvatar = ({ size = 32 }) => (
  <div style={{ width: size, height: size }}
    className="shrink-0 rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-600 text-white flex items-center justify-center shadow-md shadow-indigo-200">
    <Bot size={Math.round(size / 2)} />
  </div>
);

const fmtWhen = (value) => {
  if (!value) return "";
  const d = new Date(String(value).replace(" ", "T"));
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
};

function AssistantChat() {
  const session = getSession();
  const studentId = session.student_id;
  const firstName = (session.full_name || "Student").split(" ")[0];

  const [overview, setOverview] = useState(null);       // status, conversations, suggestions
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState("");
  const [waitingFirstWord, setWaitingFirstWord] = useState(false);
  const [loadingChat, setLoadingChat] = useState(false);
  const [error, setError] = useState("");
  const [showList, setShowList] = useState(false);       // mobile conversation list

  const abortRef = useRef(null);
  const bottomRef = useRef(null);
  const inputRef = useRef(null);
  const localId = useRef(0);          // temporary ids for messages not yet reloaded from the server

  // First load: AI status, conversations, suggested questions.
  useEffect(() => {
    let cancelled = false;
    apiRequest("GET", `/api/students/${studentId}/assistant`)
      .then((data) => !cancelled && setOverview(data))
      .catch((err) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  // Keep the newest text in view while the answer streams in.
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, streamText, waitingFirstWord]);

  const refreshOverview = async () => {
    try {
      setOverview(await apiRequest("GET", `/api/students/${studentId}/assistant`));
    } catch {
      /* keep the old list */
    }
  };

  const openConversation = async (id) => {
    if (streaming) return;
    setActiveId(id);
    setShowList(false);
    setLoadingChat(true);
    setError("");
    try {
      const data = await apiRequest("GET", `/api/students/${studentId}/conversations/${id}`);
      setMessages(data.messages);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingChat(false);
    }
  };

  const newChat = () => {
    if (streaming) return;
    setActiveId(null);
    setMessages([]);
    setError("");
    setShowList(false);
    inputRef.current?.focus();
  };

  const deleteConversation = async (id) => {
    if (streaming) return;
    try {
      await apiRequest("DELETE", `/api/students/${studentId}/conversations/${id}`);
      if (id === activeId) newChat();
      await refreshOverview();
    } catch (err) {
      setError(err.message);
    }
  };

  const send = async (text) => {
    const question = (text ?? input).trim();
    if (!question || streaming) return;
    setError("");
    setInput("");

    let conversationId = activeId;
    try {
      if (!conversationId) {
        const conv = await apiRequest("POST", `/api/students/${studentId}/conversations`);
        conversationId = conv.conversation_id;
        setActiveId(conversationId);
      }
    } catch (err) {
      setError(err.message);
      setInput(question);
      return;
    }

    const userMsg = { message_id: `local-${++localId.current}`, role: "user", content: question };
    setMessages((prev) => [...prev, userMsg]);
    setStreaming(true);
    setWaitingFirstWord(true);
    setStreamText("");

    const controller = new AbortController();
    abortRef.current = controller;
    let full = "";
    try {
      full = await apiStream(
        `/api/students/${studentId}/conversations/${conversationId}/messages`,
        { content: question },
        {
          signal: controller.signal,
          onChunk: (_, soFar) => {
            full = soFar;
            setWaitingFirstWord(false);
            setStreamText(soFar);
          },
        }
      );
    } catch (err) {
      if (err?.name !== "AbortError") {
        // Nothing was saved on the server (busy / AI offline): undo the optimistic message.
        if (!full) {
          setMessages((prev) => prev.filter((m) => m !== userMsg));
          setInput(question);
        }
        setError(err.message);
      }
    } finally {
      if (full.trim()) {
        setMessages((prev) => [...prev, { message_id: `local-${++localId.current}`, role: "assistant", content: full }]);
      }
      setStreaming(false);
      setWaitingFirstWord(false);
      setStreamText("");
      abortRef.current = null;
      refreshOverview();
    }
  };

  const stop = () => abortRef.current?.abort();

  const onKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const status = overview?.status;
  const offline = status && !status.available;
  const conversations = overview?.conversations || [];
  const suggestions = overview?.suggestions || [];

  const conversationList = (
    <div className="flex flex-col h-full w-full min-w-0">
      <div className="p-3">
        <button
          type="button"
          onClick={newChat}
          disabled={streaming}
          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white text-sm font-semibold shadow-md shadow-indigo-200 transition disabled:opacity-50"
        >
          <MessageSquarePlus size={16} /> New chat
        </button>
      </div>
      <p className="px-4 pb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">Your conversations</p>
      <ul className="flex-1 overflow-y-auto px-2 pb-3 space-y-1">
        {conversations.length === 0 && (
          <li className="mx-2 rounded-2xl border border-dashed border-slate-200 px-3 py-6 text-center text-xs text-slate-400">
            <MessagesSquare size={20} className="mx-auto mb-1.5 text-slate-300" />
            No conversations yet
          </li>
        )}
        {conversations.map((c) => {
          const active = c.conversation_id === activeId;
          return (
            <li key={c.conversation_id}>
              <div
                className={`group relative flex items-center gap-2 rounded-2xl px-3 py-2.5 cursor-pointer transition ${
                  active ? "bg-gradient-to-r from-indigo-50 to-violet-50 text-indigo-800 ring-1 ring-indigo-100" : "hover:bg-slate-50 text-slate-700"
                }`}
              >
                {active && <span aria-hidden="true" className="absolute left-0 top-2.5 bottom-2.5 w-1 rounded-r-full bg-gradient-to-b from-indigo-500 to-violet-500" />}
                <MessagesSquare size={15} className={active ? "text-indigo-500" : "text-slate-400"} />
                <button type="button" onClick={() => openConversation(c.conversation_id)} className="flex-1 min-w-0 text-left">
                  <span className="block text-sm font-semibold truncate">{c.title}</span>
                  <span className="block text-[11px] text-slate-400">{fmtWhen(c.updated_at)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => deleteConversation(c.conversation_id)}
                  aria-label={`Delete conversation ${c.title}`}
                  className="opacity-0 group-hover:opacity-100 focus:opacity-100 rounded-lg p-1 text-slate-400 hover:bg-red-50 hover:text-red-500"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );

  const cardShadow = "shadow-[0_1px_2px_rgba(15,23,42,0.04),0_8px_24px_-12px_rgba(79,70,229,0.12)]";

  return (
    <StudentLayout
      title="AI Career Assistant"
      breadcrumb="Workspace / Ask your doubts"
      maxWidth="max-w-[1300px]"
      actions={
        <button type="button" onClick={() => setShowList(true)} className="lg:hidden inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-700 text-xs font-semibold">
          <MessagesSquare size={14} /> Chats
        </button>
      }
    >
      <div className="flex gap-5 h-[calc(100vh-190px)] min-h-[520px]">
        {/* Conversation list (desktop) */}
        <aside className={`hidden lg:flex w-72 shrink-0 bg-white rounded-3xl border border-slate-200/70 overflow-hidden ${cardShadow}`}>
          {conversationList}
        </aside>

        {/* Conversation list (mobile drawer) */}
        {showList && (
          <div className="lg:hidden fixed inset-0 z-[60] flex">
            <div className="absolute inset-0 bg-black/40" onClick={() => setShowList(false)} />
            <div className="relative w-72 bg-white h-full shadow-xl">
              <button onClick={() => setShowList(false)} aria-label="Close" className="absolute right-3 top-3 text-slate-400"><X size={18} /></button>
              <div className="pt-8 h-full">{conversationList}</div>
            </div>
          </div>
        )}

        {/* Chat */}
        <section className={`flex-1 min-w-0 flex flex-col bg-white rounded-3xl border border-slate-200/70 overflow-hidden ${cardShadow}`}>
          {/* header: who you are talking to + online status */}
          <header className="flex items-center gap-3 border-b border-slate-100 bg-gradient-to-r from-indigo-50/70 via-white to-violet-50/70 px-4 py-3 md:px-6">
            <BotAvatar size={38} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-bold text-slate-900">CareerBridge Assistant</p>
              <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                <span className={`h-2 w-2 rounded-full ${offline ? "bg-amber-400" : "bg-emerald-500"}`} aria-hidden="true" />
                {offline ? "Offline" : "Online"} · personalised for {firstName}
              </p>
            </div>
            {(messages.length > 0 || streaming) && (
              <button type="button" onClick={newChat} disabled={streaming}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-indigo-200 hover:text-indigo-700 disabled:opacity-50">
                <MessageSquarePlus size={14} /> New chat
              </button>
            )}
          </header>

          {offline && (
            <div className="m-4 mb-0 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 flex gap-2">
              <AlertCircle size={18} className="shrink-0 mt-0.5" />
              <span><b>The AI assistant is offline.</b> {status.reason}</span>
            </div>
          )}

          <div className="flex-1 overflow-y-auto bg-[radial-gradient(circle_at_1px_1px,rgba(99,102,241,0.07)_1px,transparent_0)] [background-size:22px_22px] px-4 md:px-8 py-6">
            {loadingChat ? (
              <div className="h-full flex items-center justify-center text-slate-400"><Loader2 className="animate-spin" /></div>
            ) : messages.length === 0 && !streaming ? (
              // Welcome screen with suggested questions
              <div className="max-w-2xl mx-auto text-center pt-4">
                <div className="relative mx-auto h-20 w-20">
                  <span aria-hidden="true" className="absolute inset-0 rounded-[28px] bg-gradient-to-br from-indigo-400 to-fuchsia-400 opacity-40 blur-xl" />
                  <div className="relative flex h-20 w-20 items-center justify-center rounded-[28px] bg-gradient-to-br from-indigo-500 via-violet-600 to-fuchsia-500 text-white shadow-xl shadow-indigo-300">
                    <Bot size={38} />
                  </div>
                </div>
                <h2 className="mt-5 text-2xl font-extrabold tracking-tight text-slate-900 md:text-3xl">
                  Hi {firstName}, what's your <span className="bg-gradient-to-r from-indigo-600 to-fuchsia-600 bg-clip-text text-transparent">doubt</span> today?
                </h2>
                <p className="mt-2 text-sm text-slate-500">
                  Ask about careers, skills, programming, projects, interviews or your resume.
                </p>
                {overview?.personalised_with?.length > 0 && (
                  <div className="mt-4 flex flex-wrap justify-center gap-1.5">
                    <span className="text-xs text-slate-400 self-center">Answers use:</span>
                    {overview.personalised_with.map((k) => (
                      <span key={k} className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 ring-1 ring-indigo-100">
                        <Sparkles size={11} /> {PERSONAL_LABELS[k] || k}
                      </span>
                    ))}
                  </div>
                )}
                {suggestions.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-7 text-left">
                    {suggestions.map((q, i) => {
                      const Icon = SUGGESTION_ICONS[i % SUGGESTION_ICONS.length];
                      return (
                        <button
                          key={q}
                          type="button"
                          onClick={() => send(q)}
                          disabled={offline || streaming}
                          className={`group flex items-start gap-3 rounded-2xl border border-slate-200/80 bg-white p-4 text-left text-sm text-slate-700 transition hover:-translate-y-0.5 hover:border-indigo-200 hover:shadow-[0_12px_28px_-14px_rgba(79,70,229,0.4)] disabled:opacity-50 ${cardShadow}`}
                        >
                          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-50 to-violet-100 text-indigo-600 transition group-hover:from-indigo-500 group-hover:to-violet-600 group-hover:text-white">
                            <Icon size={15} />
                          </span>
                          <span className="pt-1 font-medium leading-snug">{q}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : (
              <div className="max-w-3xl mx-auto space-y-5">
                {messages.map((m) => (
                  <div key={m.message_id} className={`flex gap-3 ${m.role === "user" ? "justify-end" : ""}`}>
                    {m.role === "assistant" && <BotAvatar />}
                    <div className={`max-w-[85%] px-4 py-3 ${
                      m.role === "user"
                        ? "rounded-2xl rounded-br-md bg-gradient-to-br from-indigo-600 to-violet-600 text-white text-sm whitespace-pre-wrap shadow-md shadow-indigo-200"
                        : "rounded-2xl rounded-tl-md bg-white ring-1 ring-slate-200/80 shadow-sm"
                    }`}>
                      {m.role === "user" ? m.content : <ChatMarkdown text={m.content} />}
                    </div>
                    {m.role === "user" && (
                      <div className="w-8 h-8 shrink-0 rounded-2xl bg-gradient-to-br from-slate-700 to-slate-900 text-white text-[11px] font-bold flex items-center justify-center">
                        {initialsOf(session.full_name)}
                      </div>
                    )}
                  </div>
                ))}

                {streaming && (
                  <div className="flex gap-3">
                    <BotAvatar />
                    <div className="max-w-[85%] rounded-2xl rounded-tl-md px-4 py-3 bg-white ring-1 ring-slate-200/80 shadow-sm">
                      {waitingFirstWord ? (
                        // "typing..." dots while the AI prepares its first words
                        <p className="flex items-center gap-1.5 py-1" aria-label="The assistant is typing">
                          {[0, 150, 300].map((delay) => (
                            <span key={delay} className="h-2 w-2 rounded-full bg-indigo-400 animate-bounce" style={{ animationDelay: `${delay}ms` }} />
                          ))}
                          <span className="ml-2 text-xs text-slate-400">Thinking about your question…</span>
                        </p>
                      ) : (
                        <>
                          <ChatMarkdown text={streamText} />
                          <span className="inline-block w-2 h-4 rounded-sm bg-indigo-500 animate-pulse align-middle" aria-hidden="true" />
                        </>
                      )}
                    </div>
                  </div>
                )}
                <div ref={bottomRef} />
              </div>
            )}
          </div>

          {error && (
            <div role="alert" className="mx-4 md:mx-8 mb-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 flex items-start justify-between gap-2">
              <span>{error}</span>
              <button onClick={() => setError("")} aria-label="Dismiss" className="text-red-400"><X size={14} /></button>
            </div>
          )}

          {/* Composer */}
          <div className="border-t border-slate-100 bg-white p-3 md:p-4">
            <div className="max-w-3xl mx-auto flex items-end gap-2 rounded-[22px] border border-slate-200 bg-slate-50/70 p-1.5 pl-2 transition focus-within:border-indigo-300 focus-within:bg-white focus-within:ring-4 focus-within:ring-indigo-100">
              <label htmlFor="chat-input" className="sr-only">Your question</label>
              <textarea
                id="chat-input"
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value.slice(0, MAX_CHARS))}
                onKeyDown={onKeyDown}
                rows={1}
                disabled={offline}
                placeholder={offline ? "The assistant is offline" : "Ask your doubt… (Enter to send, Shift+Enter for a new line)"}
                className="flex-1 resize-none max-h-40 min-h-[44px] bg-transparent px-3 py-2.5 text-sm focus:outline-none disabled:opacity-60"
              />
              {streaming ? (
                <button type="button" onClick={stop} className="h-11 px-4 rounded-2xl bg-slate-800 hover:bg-slate-900 text-white text-sm font-semibold inline-flex items-center gap-1.5">
                  <Square size={14} /> Stop
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => send()}
                  disabled={!input.trim() || offline}
                  aria-label="Send"
                  className="h-11 w-11 shrink-0 rounded-2xl bg-gradient-to-br from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white inline-flex items-center justify-center shadow-md shadow-indigo-200 transition disabled:from-slate-200 disabled:to-slate-200 disabled:text-slate-400 disabled:shadow-none"
                >
                  <Send size={17} />
                </button>
              )}
            </div>
            <p className="max-w-3xl mx-auto mt-1.5 px-1 text-[11px] text-slate-400 flex justify-between">
              <span>Runs privately on this computer ({status?.model || "local AI"}). AI can make mistakes — check important facts.</span>
              <span>{input.length}/{MAX_CHARS}</span>
            </p>
          </div>
        </section>
      </div>
    </StudentLayout>
  );
}

export default AssistantChat;
