"use strict";

/* auth.js: helpers every other file uses, the API wrapper, sign in / register, and the session. */

const byId = (id) => document.getElementById(id);
const REQUEST_TIMEOUT = 8000;
let profile = null;
let registration = false;
let sessionVersion = 0;

/* ---------- Small DOM helpers ---------- */

// el("button", { class: "btn", text: "Hi", onclick: fn }, child1, child2) builds an element without innerHTML.
function el(tag, props = {}, ...kids) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value === undefined || value === null || value === false) continue;
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...kids.flat().filter(kid => kid !== null && kid !== undefined && kid !== false));
  return node;
}

/* ---------- Profile pictures ---------- */
// Each student's picture is asked from the server once, then kept. "" means the student has none.
const photoCache = {};

function photoFor(username) {
  const key = String(username || "").trim().toLowerCase().replace(/-/g, "_");
  if (!key) return Promise.resolve("");
  if (!(key in photoCache)) {
    photoCache[key] = fetch("/api/auth/photo/" + encodeURIComponent(key), { headers: { Accept: "application/json" } })
      .then(reply => reply.ok ? reply.json() : { photo: "" })
      .then(reply => reply.photo || "")
      .catch(() => "");
  }
  return photoCache[key];
}

// Puts a student's picture on a round avatar. Without a picture, the look from styles.css stays.
function paintAvatar(node, username) {
  photoFor(username).then(photo => {
    node.style.background = photo ? `center / cover no-repeat url("${photo}")` : "";
    node.classList.toggle("has-photo", Boolean(photo));
  });
  return node;
}

function icon(name, extra = "") {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("class", ("ic " + extra).trim());
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(ns, "use");
  use.setAttribute("href", "#i-" + name);
  svg.append(use);
  return svg;
}

/* ---------- Money, dates and names ---------- */

const dhakaStamp = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true
});
const dhakaClock = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Dhaka", hour: "numeric", minute: "2-digit", hour12: true });
const dhakaDay = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric" });

function moneyText(decimal) {
  const [whole, fraction = "00"] = String(decimal).split(".");
  return "৳" + BigInt(whole).toLocaleString("en-BD") + "." + fraction.padEnd(2, "0");
}

// "1500.5" becomes 150050n so two amounts can be compared exactly.
function cents(decimal) {
  const [whole, fraction = ""] = String(decimal).split(".");
  return BigInt(whole + fraction.padEnd(2, "0").slice(0, 2));
}

function centsText(value) {
  const negative = value < 0n;
  const abs = negative ? -value : value;
  return (negative ? "−" : "") + moneyText((abs / 100n) + "." + (abs % 100n).toString().padStart(2, "0"));
}

function timeText(value) { return dhakaStamp.format(new Date(value)); }
function clockText(value) { return dhakaClock.format(new Date(value)).toLowerCase(); }
function dayKey(value) { return new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Dhaka" }); }

function dayLabel(value) {
  const key = dayKey(value);
  if (key === dayKey(new Date())) return "Today";
  if (key === dayKey(new Date(Date.now() - 864e5))) return "Yesterday";
  return dhakaDay.format(new Date(value));
}

function ago(value) {
  const minutes = Math.round((Date.now() - new Date(value).getTime()) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return minutes + " min ago";
  if (minutes < 60 * 24) return Math.round(minutes / 60) + " h ago";
  return dayLabel(value);
}

function acctNo(id) { return String(id).padStart(4, "0"); }

// Student IDs are stored as 252_15_001 because usernames cannot contain hyphens.
function studentName(username) {
  return /^\d{3}_\d{2}_\d{3,6}$/.test(username || "") ? username.replaceAll("_", "-") : username || "";
}

function digits(text) {
  return text.trim().replace(/[০-৯]/g, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
}

// "#0003", "3" and "০০০৩" all mean account 3.
function referenceNumber(text) {
  const value = digits(text).replace(/^#\s*/, "");
  if (!/^\d{1,19}$/.test(value)) return "";
  const number = BigInt(value);
  return number > 0n && number <= 9223372036854775807n ? number.toString() : "";
}

function normalizedAmount(text) {
  const input = digits(text).replace(/^৳\s*/, "");
  const [whole, fraction = "", remainder] = input.split(".");
  const grouped = /^\d{1,3}(,\d{3})+$/.test(whole) || /^\d{1,2}(,\d{2})*,\d{3}$/.test(whole);
  const numerals = grouped ? whole.replaceAll(",", "") : whole;
  if (remainder !== undefined || !/^\d{1,13}$/.test(numerals) ||
      (input.includes(".") && !/^\d{1,2}$/.test(fraction))) return "";
  const decimal = fraction.padEnd(2, "0");
  if (BigInt(numerals + decimal) === 0n) return "";
  return BigInt(numerals) + "." + decimal;
}

/* ---------- Browser storage (always optional) ---------- */

function local(key) {
  try { return localStorage.getItem("finora." + key); } catch { return null; }
}
function saveLocal(key, value) {
  try {
    if (value === null) localStorage.removeItem("finora." + key);
    else localStorage.setItem("finora." + key, value);
  } catch { /* the app works without storage */ }
}

/* ---------- Theme ---------- */

function applyTheme(choice) {
  const root = document.documentElement;
  if (choice === "light" || choice === "dark") root.dataset.theme = choice;
  else delete root.dataset.theme;
  saveLocal("theme", choice === "light" || choice === "dark" ? choice : null);
  for (const name of ["light", "dark", "system"]) {
    const button = byId("theme-" + name);
    if (button) button.setAttribute("aria-pressed", String((choice || "system") === name));
  }
}

// Sign-in page: one button at the top right switches between light and dark.
function isDarkNow() {
  const chosen = document.documentElement.dataset.theme;
  return chosen ? chosen === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
}

function labelThemeButton() {
  byId("auth-theme").setAttribute("aria-label", isDarkNow() ? "Switch to light mode" : "Switch to dark mode");
}

byId("auth-theme").addEventListener("click", () => {
  applyTheme(isDarkNow() ? "light" : "dark");
  labelThemeButton();
});
labelThemeButton();

/* ---------- Talking to the server ---------- */

class ApiError extends Error {
  constructor(message, status = 0, uncertain = false, code = "") {
    super(message);
    this.status = status;
    this.uncertain = uncertain;
    this.code = code;
  }
}

async function fetchReply(path, options = {}) {
  const response = await fetch(path, { ...options, cache: "no-store", signal: AbortSignal.timeout(REQUEST_TIMEOUT) });
  let data = null;
  if (response.headers.get("content-type")?.includes("json")) data = await response.json();
  return { ok: response.ok, status: response.status, data };
}

async function api(path, { readOnly = false, ...options } = {}) {
  const version = sessionVersion;
  const headers = new Headers(options.headers);
  const post = options.method === "POST";
  let reply;
  try {
    reply = await fetchReply(path, { ...options, headers });
  } catch (error) {
    const timedOut = error.name === "TimeoutError" || error.name === "AbortError";
    throw new ApiError(timedOut ? "Finora took too long to respond." : "Couldn't reach Finora. Check your connection.",
      0, post && !readOnly);
  }
  if (version !== sessionVersion) throw new ApiError("Your session changed. Check the latest activity.", 401, post && !readOnly);
  if (!reply.ok) {
    if (reply.status === 401 && profile && path !== "/api/auth/login") endSession("Your session ended. Sign in again.", true);
    const fallback = reply.status === 401 ? "Your username or password is incorrect." :
      reply.status === 403 ? "Your role can't do this." : "Finora couldn't finish that.";
    throw new ApiError(reply.data?.message || fallback, reply.status, post && !readOnly && reply.status >= 500, reply.data?.code || "");
  }
  if (reply.status !== 204 && reply.data === null) throw new ApiError("Finora sent an incomplete answer.", 0, post && !readOnly);
  return reply.data;
}

function postJson(path, body, options = {}) {
  return api(path, { ...options, method: "POST", headers: { "Content-Type": "application/json", ...options.headers }, body: JSON.stringify(body) });
}

function fieldError(id, message, focus = false) {
  const input = byId(id);
  const target = byId(id + "-error");
  if (target) target.textContent = message;
  if (message) {
    input.setAttribute("aria-invalid", "true");
    if (focus) input.focus();
  } else {
    input.removeAttribute("aria-invalid");
  }
}

/* ---------- Toasts ---------- */

let toastTimer = 0;
function toast(message, isError = false) {
  const box = byId("toast");
  box.textContent = message;
  box.classList.toggle("error", isError);
  box.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { box.hidden = true; }, isError ? 6000 : 3500);
}

/* ---------- Finora loader ---------- */
// Shows the handwritten "finora" over a blurred screen while `work` (a promise) runs.
// The loader shows the glass F over a blurred screen. It always stays until its drawing has finished,
// even when the work is quicker. Modes:
//   "first"  the F and "finora" written under it (app start)
//   "money"  note bundles fly from one account to another (send money, add money, cash out)
//   ""       only the F (sign in and register)
// If the work is still running when the drawing ends, only the F stays, breathing, until it is done ("waiting").
const LOADER_TIME = { first: 2800, money: 1900, quick: 1300 };
let loadersOpen = 0;

async function withLoader(work, mode = "", labels = ["From", "To"]) {
  const box = byId("intro");
  loadersOpen++;
  if (box.hidden || box.classList.contains("done")) {
    box.hidden = false;
    box.classList.remove("done", "play", "waiting", "first", "money");
    box.querySelector(".from small").textContent = labels[0];
    box.querySelector(".to small").textContent = labels[1];
    void box.offsetWidth;          // lets the animation start again from the beginning
    box.classList.add("play");
    if (mode) box.classList.add(mode);
    SmoothScroll.lock("loader");
  }
  let finished = false;
  const job = Promise.resolve(work).finally(() => { finished = true; });
  const drawing = new Promise(resolve => setTimeout(resolve, LOADER_TIME[mode || "quick"]));
  drawing.then(() => { if (!finished) box.classList.add("waiting"); });
  try {
    return await job;
  } finally {
    await drawing;
    loadersOpen--;
    if (loadersOpen === 0) {
      box.classList.remove("waiting");
      box.classList.add("done");
      SmoothScroll.unlock("loader");
      setTimeout(() => { if (loadersOpen === 0) box.hidden = true; }, 350);
    }
  }
}

/* ---------- Views: session check, sign in, app ---------- */

function setView(id) {
  for (const view of ["access", "session-view", "app"]) byId(view).hidden = view !== id;
  byId("skip-link").href = "#" + (id === "app" ? "main" : id);
}

function revealPassword(show) {
  byId("password").type = show ? "text" : "password";
  const button = byId("toggle-password");
  button.setAttribute("aria-pressed", String(show));
  button.setAttribute("aria-label", show ? "Hide password" : "Show password");
  button.replaceChildren(icon(show ? "eye-off" : "eye"));
}

// At least 8 characters, with a letter and a number or symbol (the server checks the same rule).
function passwordProblem(password) {
  if (password.length < 8) return "Use at least 8 characters.";
  if (!/[A-Za-z]/.test(password) || !/[^A-Za-z]/.test(password)) return "Use letters and at least one number or symbol.";
  return "";
}

function passwordStrength(password) {
  if (passwordProblem(password)) return 0;
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(pattern => pattern.test(password)).length;
  return password.length >= 14 && kinds >= 3 ? 3 : kinds >= 2 ? 2 : 1;
}

function showStrength() {
  const level = passwordStrength(byId("password").value);
  const box = byId("strength");
  box.hidden = !registration || !byId("password").value;
  box.dataset.level = level;
  byId("strength-text").textContent = ["Too weak", "Okay", "Good", "Strong"][level];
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
  byId("auth-title").textContent = register ? "Join Finora" : "Welcome back";
  byId("auth-description").textContent = register ? "Create your login. Next you add your name and account type." : "Sign in with your DIU student ID.";
  byId("auth-submit").textContent = register ? "Create login" : "Sign in";
  byId("login-mode").setAttribute("aria-pressed", String(!register));
  byId("register-mode").setAttribute("aria-pressed", String(register));
  byId("password").autocomplete = register ? "new-password" : "current-password";
  byId("username-help").hidden = !register;
  byId("password-help").hidden = !register;
  byId("help-line").hidden = register;
  byId("demo").hidden = register;
  document.title = register ? "Register · Finora" : "Sign in · Finora";
  showStrength();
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
  document.body.dataset.role = "";
  byId("username").value = expired && previousUser ? studentName(previousUser) : "";
  byId("password").value = "";
  revealPassword(false);
  setMode(false);
  setView("access");
  authMessage(message, expired);
  document.title = "Sign in · Finora";
  byId("auth-title").focus();
}

function openWorkspace(user, fromLogin = false, justRegistered = false) {
  sessionVersion++;
  profile = user;
  setView("app");
  startApp(fromLogin, justRegistered);
}

async function restoreSession() {
  setView("session-view");
  byId("session-status").textContent = "Checking your session…";
  byId("retry-session").hidden = true;
  try {
    openWorkspace(await withLoader(api("/api/auth/me"), "first"));
  } catch (error) {
    if (error.status === 401) {
      setView("access");
      return;
    }
    byId("session-status").textContent = "Can't reach Finora. Start the application, then try again.";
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
byId("password").addEventListener("input", () => { fieldError("password", ""); showStrength(); });
byId("username").addEventListener("input", () => fieldError("username", ""));

byId("auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = byId("auth-submit");
  if (submit.disabled) return;

  // Student IDs have hyphens (252-15-001); usernames are stored with underscores.
  const username = byId("username").value.trim().toLowerCase().replaceAll("-", "_");
  const password = byId("password").value;
  if (!username || (registration && (!/^[a-z0-9_]{3,32}$/.test(username) || username === "admin"))) {
    fieldError("username", registration ? "Use your student ID, like 252-15-001, or 3 to 32 letters, digits or underscores." :
      "Enter your student ID or username.", true);
    return;
  }
  if (!password || (registration && passwordProblem(password))) {
    fieldError("password", registration ? passwordProblem(password) : "Enter your password.", true);
    return;
  }
  if (registration && new TextEncoder().encode(password).length > 72) {
    fieldError("password", "This password is too long. Use a shorter one.", true);
    return;
  }

  const wasRegistering = registration;
  let created = false;
  const controls = [submit, byId("login-mode"), byId("register-mode"), ...document.querySelectorAll(".demo-btn")];
  controls.forEach(control => { control.disabled = true; });
  authMessage(wasRegistering ? "Creating your login…" : "Signing in…");
  try {
    const user = await withLoader((async () => {
      if (wasRegistering) {
        await postJson("/api/auth/register", { username, password });
        created = true;
        setMode(false);
        authMessage("Login created. Signing in…");
      }
      await api("/api/auth/login", { method: "POST", body: new URLSearchParams({ username, password }) });
      return api("/api/auth/me");
    })());
    byId("auth-form").reset();
    revealPassword(false);
    authMessage("");
    openWorkspace(user, true, wasRegistering);
  } catch (error) {
    if (created) {
      authMessage("Your login was created. Enter your password to sign in.", true);
      byId("password").focus();
    } else if (wasRegistering && error.status === 409) {
      authMessage("");
      fieldError("username", error.message, true);
    } else if (wasRegistering && error.uncertain) {
      setMode(false);
      authMessage("Try signing in to check whether your login was created.", true);
    } else {
      authMessage(error.message, true);
    }
  } finally {
    controls.forEach(control => { control.disabled = false; });
  }
});

// The "Demo accounts" button opens and closes the list of demo students.
byId("demo-toggle").addEventListener("click", () => {
  const list = byId("demo-list");
  list.hidden = !list.hidden;
  byId("demo-toggle").setAttribute("aria-expanded", String(!list.hidden));
  if (!list.hidden) for (const button of list.querySelectorAll(".demo-btn")) paintAvatar(button.querySelector(".avatar"), button.dataset.user);
});

// Demo accounts (from data.sql): one click fills the form and signs in.
for (const button of document.querySelectorAll(".demo-btn")) {
  button.addEventListener("click", () => {
    setMode(false);
    byId("username").value = button.dataset.user;
    byId("password").value = button.dataset.password;
    byId("auth-form").requestSubmit();
  });
}

byId("logout").addEventListener("click", async () => {
  const button = byId("logout");
  button.disabled = true;
  try {
    await api("/api/auth/logout", { method: "POST" });
    endSession("Signed out.");
  } catch (error) {
    toast(error.message, true);
  } finally {
    button.disabled = false;
  }
});

/* ---------- Smooth scrolling ----------
   Lenis (loaded in index.html) glides the wheel and touch scrolling. Keyboard and scrollbar stay native.
   Without internet, or with "reduce motion", the page scrolls the normal way.
   lock("reason") stops it while a dialog or the loader is open; unlock("reason") starts it again. */
const SmoothScroll = (() => {
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  const locks = new Set();
  let lenis = null;
  function setup() {
    if (lenis) { lenis.destroy(); lenis = null; }
    if (motion.matches || !window.Lenis) return;
    const ios = /OS (\d+)[_\d]* like Mac OS X/.exec(navigator.userAgent);
    lenis = new Lenis({
      autoRaf: true, smoothWheel: true, lerp: 0.1,
      syncTouch: !ios || Number(ios[1]) >= 16, syncTouchLerp: 0.085, touchInertiaExponent: 1.7,
      overscroll: false, allowNestedScroll: true, anchors: false
    });
    if (locks.size) lenis.stop();
  }
  motion.addEventListener("change", setup);
  setup();
  return {
    lock(reason) { locks.add(reason); if (lenis) lenis.stop(); },
    unlock(reason) { locks.delete(reason); if (!locks.size && lenis) lenis.start(); },
    toTop() {
      if (lenis) { lenis.resize(); lenis.scrollTo(0, { immediate: true, force: true }); }
      else window.scrollTo(0, 0);
    }
  };
})();

/* ---------- Glass cursor ----------
   A rounded glass arrowhead (no tail) with a glowing edge. Over cards and list rows it becomes a small
   glass bubble with a short label, over typing fields a glass text beam. It tilts and leaves a glow while
   moving, lifts over buttons and links, and presses with a ripple on click. Phones and "reduce motion"
   keep the normal pointer. The pieces are popovers so they stay above the open dialog (top layer). */
const FG_SHAPE = "M4.54 3.18 Q3 1.6 3 3.8 L3 20.8 Q3 23.2 4.78 21.59 L8.16 18.54 Q9.2 17.6 10.6 17.54 L15.8 17.31 Q18.2 17.2 16.53 15.48 Z";
const FG_ARROW = '<svg viewBox="0 0 26 28" aria-hidden="true"><defs>' +
  '<linearGradient id="fg-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#8ff0ff"/><stop offset=".3" stop-color="#2a86f5"/><stop offset=".7" stop-color="#0d2f9a"/><stop offset="1" stop-color="#1a5fe0"/></linearGradient>' +
  '<linearGradient id="fg-edge" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e6fdff"/><stop offset=".5" stop-color="#5fd3ff"/><stop offset="1" stop-color="#2a7cf0"/></linearGradient>' +
  '<linearGradient id="fg-frost" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset=".45" stop-color="#bff3ff"/><stop offset="1" stop-color="#4aa6ff"/></linearGradient></defs>' +
  '<path d="' + FG_SHAPE + '" fill="none" stroke="#06164a" stroke-opacity=".6" stroke-width="3.2" stroke-linejoin="round"/>' +
  '<path d="' + FG_SHAPE + '" fill="url(#fg-body)" fill-opacity=".92" stroke="url(#fg-edge)" stroke-width="1.4" stroke-linejoin="round"/>' +
  '<path class="frost" d="' + FG_SHAPE + '" fill="url(#fg-frost)"/>' +
  '<path d="M5 6.6 L5 16.6" stroke="#fff" stroke-opacity=".8" stroke-width="1.3" stroke-linecap="round"/>' +
  '<path d="M6.8 7.8 L12 13.6" stroke="#fff" stroke-opacity=".35" stroke-width="1" stroke-linecap="round"/>' +
  '<path class="rim" pathLength="74" d="' + FG_SHAPE + '" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg>';
const FG_BEAM = '<svg viewBox="0 0 14 26" aria-hidden="true"><path d="M3 2.5 Q7 2.5 7 6 L7 20 Q7 23.5 3 23.5 M11 2.5 Q7 2.5 7 6 M11 23.5 Q7 23.5 7 20 M4.5 13 L9.5 13" fill="none" stroke="#06164a" stroke-opacity=".55" stroke-width="3.6" stroke-linecap="round"/>' +
  '<path d="M3 2.5 Q7 2.5 7 6 L7 20 Q7 23.5 3 23.5 M11 2.5 Q7 2.5 7 6 M11 23.5 Q7 23.5 7 20 M4.5 13 L9.5 13" fill="none" stroke="url(#fg-edge)" stroke-width="1.9" stroke-linecap="round"/></svg>';
const FG_CARDS = "[data-cur], .acard, .tx, .qrow, tr.click";   // these show the small bubble
const FG_TYPING = 'input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=button]):not([type=submit]):not([type=file]), textarea, [contenteditable]:not([contenteditable="false"])';
const FG_LINKS = 'a, button, summary, label, select, [role="button"], [role="tab"]';

function createGlassCursor(follow = 0.16) {
  const root = document.documentElement;
  const fine = matchMedia("(hover:hover) and (pointer:fine)");
  const motion = matchMedia("(prefers-reduced-motion:reduce)");
  function make(className, html) {
    const piece = document.createElement("div");
    piece.className = className;
    piece.innerHTML = html;
    piece.setAttribute("aria-hidden", "true");
    piece.popover = "manual";
    document.body.append(piece);
    return piece;
  }
  const glow = make("fg-glow", ""), orb = make("fg-orb", "<b><i></i></b>"), beam = make("fg-beam", FG_BEAM);
  const arrow = make("fg-arrow", '<div class="fg-tilt">' + FG_ARROW + "</div>");
  const tiltBox = arrow.firstChild, svg = tiltBox.firstChild, bubble = orb.firstChild, label = orb.querySelector("i");
  const pieces = [glow, orb, beam, arrow];
  let x = 0, y = 0, ox = 0, oy = 0, gx = 0, gy = 0, vx = 0, tilt = 0;
  let frame = 0, last = 0, visible = false, mode = "arrow", dialogOpen = false;

  function raise() {   // popovers shown later sit higher: this lifts the cursor above a freshly opened dialog
    for (const piece of pieces) { try { piece.hidePopover(); piece.showPopover(); } catch (e) { /* no popover support */ } }
  }
  function hide() {
    visible = false;
    root.classList.remove("fg-active");
    cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
  }
  function draw(time) {
    frame = 0;
    if (!visible) return;
    const k = last ? Math.min(64, time - last) / (1000 / 60) : 1;
    last = time;
    const a = 1 - Math.pow(1 - follow, k), b = 1 - Math.pow(1 - follow * 0.7, k);
    ox += (x - ox) * a; oy += (y - oy) * a;
    gx += (x + 6 - gx) * b; gy += (y + 9 - gy) * b;
    vx *= Math.pow(0.82, k);
    tilt += (Math.max(-14, Math.min(14, vx * 0.9)) - tilt) * a;
    const speed = mode === "arrow" ? Math.min(1, Math.hypot(x + 6 - gx, y + 9 - gy) / 40) : 0;
    tiltBox.style.transform = `rotate(${tilt.toFixed(2)}deg)`;
    orb.style.transform = `translate3d(${ox}px,${oy}px,0)`;
    glow.style.transform = `translate3d(${gx}px,${gy}px,0)`;
    glow.style.setProperty("--go", (speed * 0.9).toFixed(2));
    if (Math.abs(tilt) > 0.05 || Math.hypot(x - ox, y - oy) > 0.1 || Math.hypot(x + 6 - gx, y + 9 - gy) > 0.2) frame = requestAnimationFrame(draw);
    else last = 0;
  }
  function setMode(next) {
    if (next === mode) return;
    mode = next;
    root.classList.toggle("fg-card", next === "card");
    root.classList.toggle("fg-text", next === "text");
    orb.classList.toggle("on", next === "card");
    beam.classList.toggle("on", next === "text");
  }
  function cardLabel(card) {
    return card.getAttribute("data-cur") || (card.classList.contains("add-card") ? "New" : card.classList.contains("acard") ? "Select" : "Open");
  }
  function move(event) {
    if (event.pointerType === "touch" || !fine.matches || motion.matches) { hide(); return; }
    const target = event.target instanceof Element ? event.target : null;
    if (visible && event.type === "pointermove") vx += event.clientX - x;
    x = event.clientX; y = event.clientY;
    if (!visible) { ox = gx = x; oy = gy = y; }
    const open = !!document.querySelector("dialog[open], .user-menu:popover-open");
    if (open !== dialogOpen) { dialogOpen = open; raise(); }
    arrow.style.transform = beam.style.transform = `translate3d(${x}px,${y}px,0)`;
    const typing = target && target.closest(FG_TYPING);
    const control = !typing && target && target.closest(FG_LINKS);
    const marked = !typing && target && target.closest(FG_CARDS);
    // The nearest of the two wins: a button inside a card is still a button.
    let card = null, link = false;
    if (marked && control) { if (control === marked || control.contains(marked)) card = marked; else link = true; }
    else if (marked) card = marked;
    else if (control) link = true;
    setMode(typing ? "text" : card ? "card" : "arrow");
    arrow.classList.toggle("is-link", link);
    if (card) label.textContent = cardLabel(card);
    visible = true;
    root.classList.add("fg-active");
    if (!frame) frame = requestAnimationFrame(draw);
  }
  // Click: a short press on the shape (the "scale" property, so it never fights hover or tilt) and one ripple.
  const press = [{ scale: 1 }, { scale: 0.8, offset: 0.3 }, { scale: 1.07, offset: 0.7 }, { scale: 1 }];
  function down(event) {
    if (!visible || event.button !== 0) return;
    const shape = mode === "card" ? bubble : mode === "text" ? beam.firstChild : svg;
    for (const running of shape.getAnimations()) if (running.id === "fg-press") running.cancel();
    shape.animate(press, { duration: 360, easing: "ease-out", id: "fg-press" });
    const ripple = document.createElement("div");
    ripple.className = "fg-ripple";
    ripple.setAttribute("aria-hidden", "true");
    ripple.popover = "manual";
    ripple.style.left = event.clientX + "px";
    ripple.style.top = event.clientY + "px";
    document.body.append(ripple);
    try { ripple.showPopover(); } catch (e) { /* no popover support */ }
    ripple.animate([{ transform: "scale(.15)", opacity: 1 }, { transform: "scale(1.25)", opacity: 0 }],
      { duration: 520, easing: "cubic-bezier(.2,.7,.3,1)", fill: "forwards" }).onfinish = () => ripple.remove();
  }
  const watch = { passive: true, capture: true };
  window.addEventListener("pointermove", move, watch);
  window.addEventListener("pointerover", move, watch);
  window.addEventListener("pointerdown", down, watch);
  root.addEventListener("pointerleave", hide);
  window.addEventListener("blur", hide);
  window.addEventListener("pagehide", hide);
  document.addEventListener("visibilitychange", () => { if (document.hidden) hide(); });
  fine.addEventListener("change", hide);
  motion.addEventListener("change", hide);
  for (const piece of pieces) { try { piece.showPopover(); } catch (e) { /* no popover support */ } }
}

window.addEventListener("pageshow", event => { if (event.persisted) location.reload(); });
document.addEventListener("DOMContentLoaded", () => {
  createGlassCursor();
  applyTheme(local("theme"));
  restoreSession();
});
