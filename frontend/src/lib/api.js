// Shared API client + login session for every student page.

export const API_BASE = "http://127.0.0.1:8000";

const SESSION_KEY = "careerbridge.session";
const LEGACY_KEY = "loggedInStudent";
const AUTH_MESSAGE_KEY = "careerbridge.authMessage";

// ---------------------------------------------------------------------------
// Session
// ---------------------------------------------------------------------------

export function getSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (!session?.access_token || !session?.student_id) return null;
    if (session.expires_at && new Date(session.expires_at).getTime() <= Date.now()) {
      clearSession("Your session has expired. Please log in again.");
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveSession(data) {
  const session = {
    student_id: data.student_id,
    full_name: data.full_name,
    email: data.email,
    college: data.college,
    degree: data.degree,
    graduation_year: data.graduation_year,
    access_token: data.access_token,
    expires_at: data.expires_at,
    must_change_password: Boolean(data.must_change_password), // true after the placement cell resets the password
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  sessionStorage.removeItem(LEGACY_KEY); // old, token-less format
  return session;
}

// Change some fields of the saved login (e.g. after the student sets a new password).
export function updateSession(changes) {
  const session = getSession();
  if (!session) return null;
  const next = { ...session, ...changes };
  localStorage.setItem(SESSION_KEY, JSON.stringify(next));
  return next;
}

export function clearSession(message) {
  localStorage.removeItem(SESSION_KEY);
  sessionStorage.removeItem(LEGACY_KEY);
  if (message) sessionStorage.setItem(AUTH_MESSAGE_KEY, message);
}

// One-time message for the login page ("session expired", "logged out").
export function takeAuthMessage() {
  const message = sessionStorage.getItem(AUTH_MESSAGE_KEY);
  sessionStorage.removeItem(AUTH_MESSAGE_KEY);
  return message;
}

// ---------------------------------------------------------------------------
// Requests
// ---------------------------------------------------------------------------

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/**
 * apiRequest("GET", "/api/students/3/jobs")
 * apiRequest("POST", path, { json })          -> JSON body
 * apiRequest("POST", path, formData)           -> multipart upload (FormData)
 */
export async function apiRequest(method, path, body) {
  const session = getSession();
  const headers = {};
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;

  let payload;
  if (body instanceof FormData) {
    payload = body;
  } else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError("Cannot reach the server. Please make sure the backend is running.", 0);
  }

  let data = {};
  try {
    data = await response.json();
  } catch {
    /* empty body */
  }

  if (response.status === 401 && session) {
    clearSession(typeof data.detail === "string" ? data.detail : "Your session has expired. Please log in again.");
    window.location.replace("/student-login");
    throw new ApiError("Your session has expired. Please log in again.", 401);
  }

  if (!response.ok) {
    let message = typeof data.detail === "string" ? data.detail : null;
    if (Array.isArray(data.detail)) {
      // FastAPI validation errors -> first readable message
      message = data.detail
        .map((d) => (d.msg || "").replace(/^Value error, /, ""))
        .filter(Boolean)[0];
    }
    throw new ApiError(message || "Something went wrong. Please try again.", response.status);
  }
  return data;
}

/**
 * Streaming POST: calls onChunk(text) as each piece of the answer arrives.
 * Pass an AbortController's signal to support a Stop button.
 * Resolves with the full text.
 */
export async function apiStream(path, body, { onChunk, signal } = {}) {
  const session = getSession();
  const headers = { "Content-Type": "application/json" };
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") throw err;
    throw new ApiError("Cannot reach the server. Please make sure the backend is running.", 0);
  }

  if (!response.ok) {
    let data = {};
    try {
      data = await response.json();
    } catch {
      /* empty body */
    }
    if (response.status === 401 && session) {
      clearSession(typeof data.detail === "string" ? data.detail : "Your session has expired. Please log in again.");
      window.location.replace("/student-login");
    }
    const message = Array.isArray(data.detail)
      ? "Please type a question (up to 2000 characters)."
      : data.detail || "Something went wrong. Please try again.";
    throw new ApiError(message, response.status);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const text = decoder.decode(value, { stream: true });
    if (text) {
      full += text;
      onChunk?.(text, full);
    }
  }
  return full;
}

// ---------------------------------------------------------------------------
// Admin session (kept separate from the student session, so both can be open)
// ---------------------------------------------------------------------------

const ADMIN_SESSION_KEY = "careerbridge.adminSession";

export function getAdminSession() {
  try {
    const raw = localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return null;
    const session = JSON.parse(raw);
    if (!session?.access_token || !session?.admin_id) return null;
    if (session.expires_at && new Date(session.expires_at).getTime() <= Date.now()) {
      clearAdminSession("Your admin session has expired. Please log in again.");
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export function saveAdminSession(data) {
  const session = {
    admin_id: data.admin_id,
    full_name: data.full_name,
    email: data.email,
    role: data.role,
    must_change_password: Boolean(data.must_change_password),
    access_token: data.access_token,
    expires_at: data.expires_at,
    previous_login_at: data.previous_login_at || null, // shown on the dashboard as "Last login: ..."
  };
  localStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
  return session;
}

export function clearAdminSession(message) {
  localStorage.removeItem(ADMIN_SESSION_KEY);
  if (message) sessionStorage.setItem(AUTH_MESSAGE_KEY, message);
}

/** Same as apiRequest, but sends the admin token and sends expired admins to /admin-login. */
export async function adminRequest(method, path, body) {
  const session = getAdminSession();
  const headers = {};
  if (session?.access_token) headers.Authorization = `Bearer ${session.access_token}`;
  let payload;
  if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError("Cannot reach the server. Please make sure the backend is running.", 0);
  }
  let data = {};
  try {
    data = await response.json();
  } catch {
    /* empty body */
  }
  if (response.status === 401 && session) {
    clearAdminSession(typeof data.detail === "string" ? data.detail : "Your admin session has expired.");
    window.location.replace("/admin-login");
    throw new ApiError("Your admin session has expired. Please log in again.", 401);
  }
  if (!response.ok) {
    let message = typeof data.detail === "string" ? data.detail : null;
    if (Array.isArray(data.detail)) {
      message = data.detail.map((d) => (d.msg || "").replace(/^Value error, /, "")).filter(Boolean)[0];
    }
    throw new ApiError(message || "Something went wrong. Please try again.", response.status);
  }
  return data;
}

export const initialsOf = (name) =>
  (name || "Student")
    .split(" ")
    .filter(Boolean)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** Downloads a protected file (e.g. a resume) with the admin token and opens it in a new tab. */
export async function adminOpenFile(path) {
  const session = getAdminSession();
  const response = await fetch(`${API_BASE}${path}`, {
    headers: session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {},
  }).catch(() => {
    throw new ApiError("Cannot reach the server. Please make sure the backend is running.", 0);
  });
  if (!response.ok) {
    let detail = "Could not open the file.";
    try {
      detail = (await response.json()).detail || detail;
    } catch {
      /* not JSON */
    }
    throw new ApiError(detail, response.status);
  }
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement("a");
  link.href = url;
  link.target = "_blank";
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
