"use strict";

const byId = (id) => document.getElementById(id);
const REQUEST_TIMEOUT = 8000;
let profile = null;
let registration = false;
let sessionVersion = 0;

class ApiError extends Error {
  constructor(message, status = 0, uncertain = false, code = "") {
    super(message);
    this.status = status;
    this.uncertain = uncertain;
    this.code = code;
  }
}

async function fetchReply(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT)
  });
  let data = null;
  if (response.headers.get("content-type")?.includes("json")) {
    data = await response.json();
  }
  return { ok: response.ok, status: response.status, data };
}

async function api(path, { readOnly = false, ...options } = {}) {
  const version = sessionVersion;
  const headers = new Headers(options.headers);
  const post = options.method === "POST";
  if (post) {
    try {
      const token = await fetchReply("/api/auth/csrf");
      if (!token.ok || !token.data?.token) throw new Error();
      headers.set("X-CSRF-TOKEN", token.data.token);
    } catch {
      throw new ApiError("The form could not connect. Your action was not sent. Try again.");
    }
  }

  if (version !== sessionVersion) throw new ApiError("Sign in to continue.", 401);
  let reply;
  try {
    reply = await fetchReply(path, { ...options, headers });
  } catch (error) {
    const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
    const message = timedOut ? "Finora took too long to respond." : "Finora could not complete the connection.";
    throw new ApiError(message, 0, post && !readOnly);
  }
  if (version !== sessionVersion) {
    throw new ApiError("Your session changed. Check the latest activity.", 401, post && !readOnly);
  }
  if (!reply.ok) {
    const code = reply.data?.code || "";
    if (reply.status === 401 && profile && path !== "/api/auth/login") {
      endSession("Your session expired. Sign in to continue.", true);
    }
    if (code === "CSRF" && profile) {
      const check = await fetchReply("/api/auth/me").catch(() => null);
      if (check?.status === 401 && version === sessionVersion) {
        endSession("Your session expired. Sign in to continue.", true);
      }
    }
    const fallback = reply.status === 401 ? "Username or password is incorrect." :
      reply.status === 403 ? "Your role cannot perform this action." : "Finora could not complete the request.";
    throw new ApiError(reply.data?.message || fallback, reply.status, post && !readOnly && reply.status >= 500, code);
  }
  if (reply.status !== 204 && reply.data === null) {
    throw new ApiError("Finora returned an incomplete response.", 0, post && !readOnly);
  }
  return reply.data;
}

function postJson(path, body, options = {}) {
  return api(path, {
    ...options,
    method: "POST",
    headers: { "Content-Type": "application/json", ...options.headers },
    body: JSON.stringify(body)
  });
}

function fieldError(id, message, focus = false) {
  const input = byId(id);
  byId(id + "-error").textContent = message;
  if (message) {
    input.setAttribute("aria-invalid", "true");
    if (focus) input.focus();
  } else {
    input.removeAttribute("aria-invalid");
  }
}

function setView(id) {
  for (const view of ["access", "session-view", "dashboard"]) {
    byId(view).hidden = view !== id;
  }
  byId("skip-link").href = "#" + id;
}

function revealPassword(show) {
  byId("password").type = show ? "text" : "password";
  byId("toggle-password").textContent = show ? "Hide password" : "Show password";
  byId("toggle-password").setAttribute("aria-pressed", String(show));
}

function setMode(register) {
  if (registration !== register) {
    byId("password").value = "";
    revealPassword(false);
  }
  registration = register;
  fieldError("username", "");
  fieldError("password", "");
  authMessage("");
  byId("auth-title").textContent = register ? "Join Finora." : "Welcome back.";
  byId("auth-description").textContent = register ? "Create a customer login for your banking workspace." : "Sign in to your Finora workspace.";
  byId("auth-submit").textContent = register ? "Create login" : "Sign in";
  byId("login-mode").setAttribute("aria-pressed", String(!register));
  byId("register-mode").setAttribute("aria-pressed", String(register));
  byId("password").autocomplete = register ? "new-password" : "current-password";
  byId("username-help").hidden = !register;
  byId("password-help").hidden = !register;
  document.title = register ? "Register · Finora" : "Sign in · Finora";
}

function authMessage(message, error = false) {
  const status = byId("auth-status");
  status.classList.toggle("error", error);
  status.textContent = message;
}

function endSession(message, expired = false) {
  const previousUser = profile?.username;
  sessionVersion++;
  profile = null;
  for (const dialog of document.querySelectorAll("dialog[open]")) dialog.close();
  byId("user-bar").hidden = true;
  byId("workspace-label").hidden = false;
  byId("username").value = expired ? previousUser || "" : "";
  byId("password").value = "";
  revealPassword(false);
  setMode(false);
  setView("access");
  authMessage(message, expired);
  byId("auth-title").focus();
}

function openWorkspace(user, fromLogin = false) {
  sessionVersion++;
  profile = user;
  const isAdmin = user.role === "ADMIN";
  byId("profile").textContent = user.username;
  byId("profile-full").textContent = user.username;
  byId("profile").closest("details").open = false;
  byId("profile-role").textContent = isAdmin ? "Administrator" : "Customer";
  byId("workspace-label").hidden = true;
  byId("user-bar").hidden = false;
  document.title = isAdmin ? "Admin overview · Finora" : "Account overview · Finora";
  setupDashboard();
  setView("dashboard");
  if (fromLogin) byId("dashboard-title").focus();
}

async function restoreSession() {
  setView("session-view");
  byId("session-status").textContent = "Checking your session…";
  byId("retry-session").hidden = true;
  try {
    openWorkspace(await api("/api/auth/me"));
  } catch (error) {
    if (error.status === 401) {
      setView("access");
      return;
    }
    byId("session-status").textContent = "Cannot reach Finora. Start the local application, then retry the connection.";
    byId("retry-session").hidden = false;
  }
}

byId("skip-link").addEventListener("click", (event) => {
  event.preventDefault();
  const main = document.querySelector(byId("skip-link").getAttribute("href"));
  main.focus();
  main.scrollIntoView({ block: "start" });
});
byId("retry-session").addEventListener("click", restoreSession);
byId("login-mode").addEventListener("click", () => setMode(false));
byId("register-mode").addEventListener("click", () => setMode(true));
byId("toggle-password").addEventListener("click", () => revealPassword(byId("password").type === "password"));
for (const id of ["username", "password"]) byId(id).addEventListener("input", () => fieldError(id, ""));

byId("auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = byId("auth-submit");
  if (submit.disabled) return;

  const username = byId("username").value.trim();
  const password = byId("password").value;
  if (!username || (registration && (!/^[a-z0-9_]{3,32}$/i.test(username) || username.toLowerCase() === "admin"))) {
    fieldError("username", registration ? "Choose a customer username with 3–32 letters, digits or underscores." :
      "Enter your username.", true);
    return;
  }
  if (!password || (registration && password.length < 10)) {
    fieldError("password", registration ? "Use at least 10 characters." : "Enter your password.", true);
    return;
  }
  if (registration && new TextEncoder().encode(password).length > 72) {
    fieldError("password", "This password is too long when encoded. Use a shorter password.", true);
    return;
  }

  const wasRegistering = registration;
  let created = false;
  const controls = [submit, byId("login-mode"), byId("register-mode")];
  controls.forEach(control => { control.disabled = true; });
  authMessage(wasRegistering ? "Creating login…" : "Signing in…");
  try {
    if (wasRegistering) {
      await postJson("/api/auth/register", { username, password });
      created = true;
      setMode(false);
      authMessage("Login created. Signing in…");
    }
    await api("/api/auth/login", { method: "POST", body: new URLSearchParams({ username, password }) });
    const user = await api("/api/auth/me");
    byId("auth-form").reset();
    revealPassword(false);
    authMessage("");
    openWorkspace(user, true);
  } catch (error) {
    if (created) {
      authMessage("Your login was created. Enter your password to sign in.", true);
      byId("password").focus();
    } else if (wasRegistering && error.status === 409) {
      authMessage("");
      fieldError("username", error.message, true);
    } else if (wasRegistering && error.uncertain) {
      setMode(false);
      authMessage("Check whether your login was created by trying to sign in.", true);
    } else {
      authMessage(error.message, true);
    }
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
});

byId("logout").addEventListener("click", async () => {
  const button = byId("logout");
  button.disabled = true;
  button.textContent = "Signing out…";
  try {
    await api("/api/auth/logout", { method: "POST" });
    endSession("Signed out.");
  } catch (error) {
    showNotice("notice", error.message, true);
  } finally {
    button.disabled = false;
    button.textContent = "Sign out";
  }
});

window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
document.querySelectorAll(".artwork").forEach(box => box.append(byId("architecture").content.cloneNode(true)));
document.addEventListener("DOMContentLoaded", restoreSession);
