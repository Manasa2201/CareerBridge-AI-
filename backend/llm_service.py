"""
One place for the AI models used by the admin's AI Job Assistant.

Order of preference:
  1. Google Gemini (cloud)  - used when GEMINI_API_KEY is set in backend/.env.
                              Fast (1-3 s) and can search Google live ("grounding").
  2. Ollama (local)         - llama3.2:3b on this computer, free and private but slow on a CPU.
  3. None                   - the caller falls back to simple word rules.

Get a free Gemini key at https://aistudio.google.com -> "Get API key".
"""

import json
import os
import time

import requests
from dotenv import load_dotenv

load_dotenv()

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
# Models are tried in this order. Google retires old models and the big ones are often busy (503),
# so if one fails the next one is used automatically. Override with GEMINI_MODELS=a,b,c in .env.
GEMINI_MODELS = [m.strip() for m in os.getenv(
    "GEMINI_MODELS", os.getenv("GEMINI_MODEL", "")
    or "gemini-3.1-flash-lite,gemini-flash-lite-latest,gemini-3.8-flash,gemini-flash-latest").split(",") if m.strip()]
GEMINI_MODEL = GEMINI_MODELS[0]
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

_skip_until = {}            # model -> time until which it is skipped (busy / quota / retired)
_search_blocked_until = 0   # Google Search grounding refused (e.g. needs billing) -> skip it for a while
SEARCH_BLOCKED_MESSAGE = ("Google Search through Gemini isn't included in this key's free plan. Turn on billing in "
                          "Google AI Studio (aistudio.google.com → Billing) to use it. Gemini still understands "
                          "messages and answers questions.")

OLLAMA_CHAT_URL = os.getenv("OLLAMA_URL", "http://localhost:11434/api/chat")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:3b")


class LLMError(RuntimeError):
    """Readable error from an AI provider (shown to the admin)."""


def gemini_enabled() -> bool:
    return bool(GEMINI_API_KEY)


def google_search_available() -> bool:
    return gemini_enabled() and time.time() >= _search_blocked_until


def _ollama_ok() -> bool:
    try:
        r = requests.get(OLLAMA_CHAT_URL.rsplit("/api/", 1)[0] + "/api/tags", timeout=2)
        names = [m.get("name", "") for m in r.json().get("models", [])]
        return any(n.split(":")[0] == OLLAMA_MODEL.split(":")[0] for n in names)
    except Exception:
        return False


def status() -> dict:
    if gemini_enabled():
        working = next((m for m in GEMINI_MODELS if time.time() >= _skip_until.get(m, 0)), GEMINI_MODEL)
        return {"available": True, "provider": "Google Gemini", "model": working,
                "google_search": google_search_available(),
                "reason": None if google_search_available() else SEARCH_BLOCKED_MESSAGE}
    if _ollama_ok():
        return {"available": True, "provider": "Ollama (local)", "model": OLLAMA_MODEL, "google_search": False,
                "reason": None}
    return {"available": False, "provider": None, "model": None, "google_search": False,
            "reason": "No AI connected. Add GEMINI_API_KEY to backend/.env (free at aistudio.google.com) or start Ollama."}


# ---------------------------------------------------------------------
# Google Gemini
# ---------------------------------------------------------------------

def _call_gemini(model, body, timeout):
    try:
        return requests.post(GEMINI_URL.format(model=model), json=body, timeout=timeout,
                             headers={"x-goog-api-key": GEMINI_API_KEY, "Content-Type": "application/json"})
    except requests.RequestException:
        return None


def gemini_generate(user: str, system: str = None, *, json_mode=False, google_search=False,
                    max_tokens=400, temperature=0.2, timeout=30) -> dict:
    """Calls Gemini, trying each model in GEMINI_MODELS until one answers.
    Returns {"text", "grounding", "model"}. Raises LLMError with a readable message."""
    global _search_blocked_until
    if not gemini_enabled():
        raise LLMError("Google Gemini is not connected (GEMINI_API_KEY is missing).")
    if google_search and not google_search_available():
        raise LLMError(SEARCH_BLOCKED_MESSAGE)

    last_error = "Google Gemini did not respond. Check the internet connection."
    quota_hits = 0
    candidates = [m for m in GEMINI_MODELS if time.time() >= _skip_until.get(m, 0)] or GEMINI_MODELS
    for model in candidates:
        config = {"temperature": temperature, "maxOutputTokens": max_tokens}
        if json_mode and not google_search:          # JSON mode can't be combined with the search tool
            config["responseMimeType"] = "application/json"
        if model.startswith("gemini-2.5-flash"):     # older flash models: switch off slow "thinking"
            config["thinkingConfig"] = {"thinkingBudget": 0}
        body = {"contents": [{"role": "user", "parts": [{"text": user}]}], "generationConfig": config}
        if system:
            body["systemInstruction"] = {"parts": [{"text": system}]}
        if google_search:
            body["tools"] = [{"google_search": {}}]

        r = _call_gemini(model, body, timeout)
        if r is None:
            continue
        if r.ok:
            data = r.json()
            cand = (data.get("candidates") or [{}])[0]
            parts = (cand.get("content") or {}).get("parts", [])
            text = "".join(p.get("text", "") for p in parts if isinstance(p, dict))
            return {"text": text.strip(), "grounding": cand.get("groundingMetadata") or {}, "model": model}

        detail = ""
        try:
            detail = r.json().get("error", {}).get("message", "")
        except ValueError:
            pass
        if r.status_code in (401, 403) or "API key" in detail:
            raise LLMError("Google rejected the Gemini API key - check GEMINI_API_KEY in backend/.env.")
        if r.status_code == 404:                      # model retired for this key
            _skip_until[model] = time.time() + 24 * 3600
            last_error = "The Gemini model is no longer available."
        elif r.status_code == 429:                    # quota for this model used up
            quota_hits += 1
            if not google_search:
                _skip_until[model] = time.time() + 120
            last_error = "Google Gemini's free limit was reached for now - try again in a minute."
        elif r.status_code >= 500:                    # model busy - try the next one
            _skip_until[model] = time.time() + 60
            last_error = "Google Gemini is busy right now - try again shortly."
        else:
            raise LLMError(f"Google Gemini could not handle the request ({detail[:120] or r.status_code}).")

    if google_search and quota_hits:
        # Every model refused the search tool: on free keys this usually means it needs billing.
        _search_blocked_until = time.time() + 15 * 60
        raise LLMError(SEARCH_BLOCKED_MESSAGE)
    raise LLMError(last_error)


# ---------------------------------------------------------------------
# Ollama (local fallback)
# ---------------------------------------------------------------------

def _ollama(user, system=None, json_mode=False, max_tokens=220, temperature=0.2, timeout=90):
    messages = ([{"role": "system", "content": system}] if system else []) + [{"role": "user", "content": user}]
    body = {"model": OLLAMA_MODEL, "stream": False, "messages": messages,
            "options": {"temperature": temperature, "num_predict": max_tokens}}
    if json_mode:
        body["format"] = "json"
    r = requests.post(OLLAMA_CHAT_URL, json=body, timeout=(2, timeout))
    r.raise_for_status()
    return r.json()["message"]["content"].strip()


# ---------------------------------------------------------------------
# What the job assistant calls
# ---------------------------------------------------------------------

def ask_text(user, system=None, max_tokens=300, temperature=0.3):
    """Returns (answer, provider_name) or (None, None) if no AI is available."""
    if gemini_enabled():
        try:
            out = gemini_generate(user, system, max_tokens=max_tokens, temperature=temperature)
            if out["text"]:
                return out["text"], "Google Gemini"
        except LLMError:
            pass
    try:
        answer = _ollama(user, system, max_tokens=max_tokens, temperature=temperature)
        return (answer, "Ollama") if answer else (None, None)
    except Exception:
        return None, None


def ask_json(user, system=None, max_tokens=200):
    """Returns (dict, provider_name) or (None, None)."""
    if gemini_enabled():
        try:
            out = gemini_generate(user, system, json_mode=True, max_tokens=max_tokens, temperature=0)
            data = json.loads(out["text"])
            if isinstance(data, dict):
                return data, "Google Gemini"
        except (LLMError, ValueError):
            pass
    try:
        data = json.loads(_ollama(user, system, json_mode=True, max_tokens=max_tokens, temperature=0, timeout=25))
        return (data, "Ollama") if isinstance(data, dict) else (None, None)
    except Exception:
        return None, None
