"use strict";

/* app.js: the app shell (navigation), accounts and the account switcher, Home, History and Profile. */

let accounts = [];           // students: open accounts only. Admin: every account.
let closedAccounts = [];     // students: their closed accounts
let accountsLoaded = false;
let accountsError = "";
let accountRead = 0;
let currentAccountId = "";
let txCache = {};            // account id -> transactions, newest first
let historyError = "";
let requestsAll = [];        // filled by requests.js
let requestsLoaded = false;
let balancesHidden = false;
let screenName = "";
let lastBackgroundRefresh = 0;
let promptFirstAccount = false;

const PAGE = 15;
const renderers = [];        // functions that redraw a screen from the data above
const currentListeners = []; // run when the student switches account
const onScreen = {};         // optional function per screen, run when that screen opens

const isAdmin = () => profile?.role === "ADMIN";
function redraw() { for (const render of renderers) render(); }
function getAccount(id) { return accounts.find(account => String(account.id) === String(id)); }
function showMoney(decimal) { return balancesHidden ? "৳ ••••" : moneyText(decimal); }
function shiftDay(key, days) {
  const date = new Date(key + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/* ---------- Small building blocks ---------- */

function facts(rows) {
  return el("dl", { class: "facts" }, rows.map(([label, value]) =>
    el("div", {}, el("dt", { text: label }), el("dd", {}, value))));
}

function skeleton(count = 3) {
  return Array.from({ length: count }, () => el("div", { class: "skel", "aria-hidden": "true" }));
}

function emptyCard(title, text, label, action) {
  return [el("strong", { text: title }), el("p", { text }),
    label ? el("button", { class: "btn primary", type: "button", text: label, onclick: action }) : null];
}

function chipGroup(container, options, current, onPick) {
  const hadFocus = container.contains(document.activeElement);
  container.replaceChildren(...options.map(([value, label]) =>
    el("button", { type: "button", class: "chip", text: label, "data-value": value, "aria-pressed": String(value === current), onclick: () => onPick(value) })));
  if (hadFocus) container.querySelector('[aria-pressed="true"]')?.focus();
}

async function copyText(text, message) {
  try {
    await navigator.clipboard.writeText(text);
    toast(message);
  } catch {
    toast("Select the number and copy it: " + text, true);
  }
}

/* ---------- The sheet: one dialog for forms and details ---------- */

const sheet = byId("sheet");
function openSheet(title, nodes, className = "") {
  byId("sheet-title").textContent = title;
  byId("sheet-body").replaceChildren(...[nodes].flat().filter(Boolean));
  sheet.className = "sheet " + className;
  if (!sheet.open) { sheet.showModal(); SmoothScroll.lock("sheet"); }
  byId("sheet-title").focus();
}
sheet.addEventListener("close", () => SmoothScroll.unlock("sheet"));
function closeSheet() { if (sheet.open) sheet.close(); }
byId("sheet-close").addEventListener("click", closeSheet);
sheet.addEventListener("click", (event) => { if (event.target === sheet) closeSheet(); });

/* ---------- Navigation ---------- */

const NAV = {
  CUSTOMER: [
    ["home", "Home", "Home", "home"], ["send", "Send", "Send", "send"], ["money", "Add & cash out", "Money", "plus"],
    ["requests", "Requests", "Requests", "list"], ["history", "History", "History", "clock"]],
  ADMIN: [
    ["overview", "Overview", "Overview", "grid"], ["queue", "Review queue", "Queue", "shield"],
    ["accounts", "Accounts", "Accounts", "bank"], ["students", "Students", "Students", "users"],
    ["activity", "Activity log", "Log", "file"], ["lookup", "Account history", "History", "search"]]
};

function renderNav() {
  byId("nav").replaceChildren(...NAV[profile.role].map(([name, long, short, glyph]) =>
    el("a", { href: "#" + name, "data-screen": name },
      icon(glyph), el("span", { class: "long", text: long }), el("span", { class: "short", text: short }),
      name === "queue" ? el("b", { class: "count", id: "queue-badge", hidden: true }) : null)));
}

function go(name) {
  if (location.hash === "#" + name) route();
  else location.hash = name;
}

function route() {
  if (!profile) return;
  if (location.hash.startsWith("#verify/")) {   // the QR code on a printed statement
    const code = location.hash.slice(8);
    history.replaceState(null, "", "#" + NAV[profile.role][0][0]);
    checkStatement(code);
  }
  const items = NAV[profile.role];
  let name = location.hash.slice(1);
  if (!items.some(item => item[0] === name) && name !== "profile") {
    name = items[0][0];
    history.replaceState(null, "", "#" + name);
  }
  showScreen(name);
}

function showScreen(name) {
  const first = !screenName;
  screenName = name;
  document.body.dataset.screen = name;
  for (const screen of document.querySelectorAll(".screen")) screen.hidden = screen.dataset.screen !== name;
  for (const link of byId("nav").querySelectorAll("a")) {
    if (link.dataset.screen === name) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  const label = NAV[profile.role].find(item => item[0] === name)?.[1] || "Profile";
  document.title = label + " · Finora";
  SmoothScroll.toTop();
  if (!first) document.querySelector(`#screen-${name} h1`)?.focus({ preventScroll: true });
  onScreen[name]?.();
  redraw();
}
window.addEventListener("hashchange", route);
// tapping the tab you are already on starts that screen fresh
byId("nav").addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (link && link.dataset.screen === screenName) { onScreen[screenName]?.(); SmoothScroll.toTop(); }
});
byId("brand").addEventListener("click", (event) => { event.preventDefault(); if (profile) go(NAV[profile.role][0][0]); });

/* ---------- Starting and refreshing ---------- */

function startApp(fromLogin, justRegistered) {
  accounts = [];
  closedAccounts = [];
  accountsLoaded = false;
  accountsError = "";
  accountRead++;
  currentAccountId = "";
  txCache = {};
  historyError = "";
  requestsAll = [];
  requestsLoaded = false;
  screenName = "";
  promptFirstAccount = justRegistered;
  balancesHidden = local("hide." + profile.username) === "1";
  const admin = isAdmin();
  document.body.dataset.role = admin ? "admin" : "customer";
  renderIdentity();
  byId("bell").hidden = admin;
  for (const node of document.querySelectorAll("[data-customer-only]")) node.hidden = admin;
  if (!local("seen." + profile.username)) saveLocal("seen." + profile.username, new Date().toISOString());
  renderNav();
  resetFlows();
  const verifyCode = location.hash.startsWith("#verify/") ? location.hash.slice(8) : "";
  if (fromLogin || !NAV[profile.role].some(item => item[0] === location.hash.slice(1))) {
    history.replaceState(null, "", "#" + NAV[profile.role][0][0]);
  }
  route();
  loadAll();
  if (verifyCode) setTimeout(() => checkStatement(verifyCode), 700);
}

function resetFlows() { for (const fn of flowResets) fn(); }
const flowResets = [];

function loadAll() { return Promise.all([loadAccounts(), loadRequests()]); }

function refreshOnReturn() {
  if (!profile || document.visibilityState !== "visible" || sheet.open) return;
  if (Date.now() - lastBackgroundRefresh < 5000) return;
  lastBackgroundRefresh = Date.now();
  loadAll();
}
window.addEventListener("focus", refreshOnReturn);
document.addEventListener("visibilitychange", refreshOnReturn);

/* ---------- Accounts ---------- */

async function loadAccounts() {
  const read = ++accountRead;
  try {
    const next = await api("/api/accounts");
    if (read !== accountRead || !profile) return;
    const before = accountsLoaded && !isAdmin() ? totalCents(accounts) : null;
    const old = accounts;
    closedAccounts = isAdmin() ? [] : next.filter(a => a.closed);
    accounts = isAdmin() ? next : next.filter(a => !a.closed);
    accountsLoaded = true;
    accountsError = "";
    if (!isAdmin() && !getAccount(currentAccountId)) {
      const saved = local("account." + profile.username);
      currentAccountId = getAccount(saved) ? saved : accounts.length ? String(accounts[0].id) : "";
    }
    redraw();
    if (before !== null && totalCents(accounts) !== before) {
      const change = totalCents(accounts) - before;
      showMoneyBurst(change);
      explainBurst(old, change);
    }
    if (!isAdmin() && currentAccountId) await loadHistory(currentAccountId);
    if (promptFirstAccount && !isAdmin() && !accounts.length) openAccountSheet();
    promptFirstAccount = false;
  } catch (error) {
    if (read !== accountRead || !profile) return;
    accountsError = error.message;
    redraw();
  }
}

async function loadHistory(id) {
  try {
    const list = await api(`/api/accounts/${id}/transactions`);
    if (!profile) return [];
    txCache[id] = list.sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt) || b.id - a.id);
    learnHolders(list);
    if (String(id) === currentAccountId) historyError = "";
    redraw();
    return txCache[id];
  } catch (error) {
    if (profile && String(id) === currentAccountId) {
      historyError = error.message;
      redraw();
    }
    return [];
  }
}

/* ---------- Money in / money out ---------- */
// When the total balance goes up, show a big +amount with confetti; when it goes down, a big red -amount
// with a crying face. Moving money between your own accounts keeps the total the same, so nothing shows.

const totalCents = (list) => list.reduce((sum, account) => sum + cents(account.balance), 0n);
let burstTimer = 0;

function showMoneyBurst(change) {
  const gain = change > 0n;
  const box = byId("burst");
  box.className = "burst " + (gain ? "gain" : "loss");
  const amount = centsText(gain ? change : -change);
  byId("burst-amount").textContent = (gain ? "+" : "−") + (balancesHidden ? "৳ ••••" : amount);
  byId("burst-note").textContent = gain ? "Money received" : "Money left from your account";
  byId("burst-from").hidden = true;
  byId("burst-confetti").replaceChildren(...(gain ? confettiPieces(70) : []));
  box.hidden = true;
  void box.offsetWidth;            // restarts the animations if a burst is already showing
  box.hidden = false;
  clearTimeout(burstTimer);
  burstTimer = setTimeout(closeBurst, 4200);   // the overlay fades out after about 4 seconds (styles.css)
}

// After the alert opens, look at the newest entry of the account that changed and say what it was:
// "Received from Arghya Deb Sikder", with their ID, account number and picture, and which account it went into.
async function explainBurst(old, change) {
  const moved = accounts.find(a => {
    const was = old.find(o => o.id === a.id);
    return was && cents(was.balance) !== cents(a.balance);
  });
  if (!moved) return;
  try {
    const latest = (await loadHistory(moved.id) || [])[0];
    const size = change > 0n ? change : -change;
    if (!latest || cents(latest.amount) !== size || byId("burst").hidden) return;
    const kind = accountParts(moved.holderName).type;
    const mine = `${kind ? kind + " account" : "account"} ${acctNo(moved.id)}`;
    let lines;
    let who = null;
    if (latest.type === "TRANSFER_IN" || latest.type === "TRANSFER_OUT") {
      who = await lookupHolder(latest.otherAccountId);
      const theirs = accountParts(who.holderName);
      const them = `${theirs.name}\nID ${studentName(who.ownerUsername)} · ${theirs.type ? theirs.type + " account" : "Account"} ${acctNo(who.id)}`;
      lines = latest.type === "TRANSFER_IN" ? `Received from ${them}\nInto your ${mine}` : `Sent to ${them}\nFrom your ${mine}`;
    } else {
      lines = latest.type === "DEPOSIT" ? `Add money approved by Finora staff\nInto your ${mine}` : `Cash out approved by Finora staff\nFrom your ${mine}`;
    }
    if (byId("burst").hidden) return;
    byId("burst-note").textContent = lines;
    if (who) paintAvatar(byId("burst-from"), who.ownerUsername).hidden = false;
  } catch {
    // Keep the short note if the details can't be loaded.
  }
}

function confettiPieces(count) {
  const colours = ["#18479b", "#4db848", "#8ed4f5", "#f5b301", "#e4262c", "#ffffff"];
  return Array.from({ length: count }, (_, i) => {
    const angle = Math.random() * Math.PI * 2;
    const reach = 140 + Math.random() * 320;
    const piece = el("i");
    piece.style.setProperty("--x", Math.cos(angle) * reach + "px");
    piece.style.setProperty("--y", Math.sin(angle) * reach * 0.8 - 80 + "px");
    piece.style.setProperty("--spin", (Math.random() * 900 - 450) + "deg");
    piece.style.setProperty("--delay", (Math.random() * 0.15) + "s");
    piece.style.background = colours[i % colours.length];
    if (i % 3 === 0) piece.classList.add("round");
    return piece;
  });
}

function closeBurst() {
  clearTimeout(burstTimer);
  byId("burst").hidden = true;
}
byId("burst").addEventListener("click", closeBurst);
document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeBurst(); });

// Check balances every 10 seconds, so money that arrives while the user has Finora open is noticed.
setInterval(() => {
  if (profile && !isAdmin() && document.visibilityState === "visible" && !sheet.open) loadAccounts();
}, 10000);

function switchAccount(id) {
  id = String(id);
  if (!getAccount(id) || id === currentAccountId) return;
  currentAccountId = id;
  saveLocal("account." + profile.username, id);
  hist.shown = PAGE;
  for (const fn of currentListeners) fn();
  markActive(true);
  redraw();
  if (!txCache[id]) loadHistory(id);
}

/* ---------- Names and account types ---------- */

// An account is saved as "Full name · Type", so the name and type can be read back from it.
const ACCOUNT_TYPES = [["Savings", "Put money aside"], ["Current", "Everyday spending"], ["Student", "Tuition and campus life"]];

function accountParts(holderName) {
  const split = holderName.lastIndexOf(" · ");
  const type = split < 0 ? "" : holderName.slice(split + 3);
  return ACCOUNT_TYPES.some(([name]) => name === type) ? { name: holderName.slice(0, split), type } : { name: holderName, type: "" };
}

// The full name from a list of accounts, or "" when none of them carries one.
function nameFrom(list) {
  const found = list.map(account => accountParts(account.holderName)).find(parts => parts.type);
  return found ? found.name : "";
}

function accountLabel(account) {
  const { type } = accountParts(account.holderName);
  return type ? type + " account" : account.holderName;
}

function renderIdentity() {
  const id = studentName(profile.username);
  const name = isAdmin() ? "Admin" : nameFrom(accounts) || id;
  byId("top-name-text").textContent = name;
  byId("home-name").textContent = name;
  byId("profile-name").textContent = name;
  byId("profile-role").textContent = isAdmin() ? "Finora administrator" : name === id ? "DIU student" : "DIU student · " + id;
}

/* ---------- Account cards, pill and switcher ---------- */

let cardSignature = "";

const TYPE_ICONS = { Savings: "piggy", Current: "bank", Student: "user" };

function accountCard(account, index) {
  const input = el("input", { type: "radio", name: "current-account", value: account.id, class: "sr-only",
    "aria-label": `${account.holderName}, account ${acctNo(account.id)}` });
  input.addEventListener("change", () => switchAccount(account.id));
  const copy = el("button", { type: "button", class: "mini-btn", "aria-label": "Copy account number",
    onclick: () => copyText(acctNo(account.id), "Account number copied") }, icon("copy"));
  const parts = accountParts(account.holderName);
  return el("label", { class: `acard tone-${index % 3}`, "data-id": account.id },
    input,
    el("span", { class: "acard-ic" }, icon(TYPE_ICONS[parts.type] || "bank")),
    el("div", { class: "acard-text" },
      el("div", { class: "acard-top" }, el("span", { class: "acard-name", text: accountLabel(account) }), el("i", { class: "dot" })),
      el("div", { class: "acard-no" }, el("span", { text: (parts.type ? parts.name : "Account") + " · " + acctNo(account.id) }), copy),
      el("small", { class: "acard-id", text: "ID " + studentName(account.ownerUsername) })),
    el("div", { class: "acard-balance amt", text: showMoney(account.balance) }));
}

// The last tile in the row opens a new account.
function addAccountCard() {
  return el("button", { type: "button", class: "acard add-card", onclick: openAccountSheet },
    el("span", { class: "add-ic" }, icon("plus")), el("strong", { text: "Open new account" }),
    el("small", { text: "Savings, current or student" }));
}

function markActive(scroll = false) {
  for (const card of byId("cards").querySelectorAll(".acard[data-id]")) {
    const active = card.dataset.id === currentAccountId;
    card.classList.toggle("active", active);
    card.querySelector("input").checked = active;
    if (active && scroll && screenName === "home") {
      const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
      card.scrollIntoView({ inline: "center", block: "nearest", behavior: calm ? "auto" : "smooth" });
    }
  }
}

function renderCards() {
  if (isAdmin()) return;
  const wrap = byId("cards");
  const signature = accounts.map(a => `${a.id}:${a.balance}:${a.holderName}`).join("|") + balancesHidden;
  if (signature !== cardSignature) {
    const hadFocus = wrap.contains(document.activeElement);
    wrap.replaceChildren(...accounts.map(accountCard), addAccountCard());
    cardSignature = signature;
    markActive();
    if (hadFocus) wrap.querySelector("input:checked")?.focus();
  } else {
    markActive();
  }
  wrap.hidden = !accounts.length;
  requestAnimationFrame(renderCardArrows);
  byId("home-empty").hidden = !(accountsLoaded && !accounts.length);
  const total = accounts.reduce((sum, account) => sum + cents(account.balance), 0n);
  byId("total").textContent = !accountsLoaded ? "—" : balancesHidden ? "৳ ••••" : centsText(total);
  const button = byId("hide-balances");
  button.setAttribute("aria-pressed", String(balancesHidden));
  button.setAttribute("aria-label", balancesHidden ? "Show balances" : "Hide balances");
  button.replaceChildren(icon(balancesHidden ? "eye-off" : "eye"));
}

/* Dragging the account cards sideways with a mouse (fingers already swipe), plus arrow buttons on laptops. */
const cardRow = byId("cards");
let cardDrag = null;
let cardDragged = false;

function centreNearestCard() {
  const row = cardRow.getBoundingClientRect();
  let best = null;
  for (const card of cardRow.children) {
    const box = card.getBoundingClientRect();
    const off = box.left + box.width / 2 - (row.left + row.width / 2);
    if (!best || Math.abs(off) < Math.abs(best)) best = off;
  }
  if (best) cardRow.scrollBy({ left: best, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

cardRow.addEventListener("pointerdown", (event) => {
  if (event.pointerType !== "mouse" || event.button !== 0 || event.target.closest(".mini-btn")) return;
  cardDrag = { x: event.clientX, left: cardRow.scrollLeft, pointer: event.pointerId };
  cardDragged = false;
});
cardRow.addEventListener("pointermove", (event) => {
  if (!cardDrag) return;
  const moved = event.clientX - cardDrag.x;
  if (!cardDragged && Math.abs(moved) < 6) return;      // a small wobble is still a click
  if (!cardDragged) {
    cardDragged = true;
    cardRow.classList.add("dragging");
    cardRow.setPointerCapture(cardDrag.pointer);
  }
  cardRow.scrollLeft = cardDrag.left - moved;
});
function endCardDrag() {
  if (!cardDrag) return;
  cardDrag = null;
  if (!cardDragged) return;
  cardRow.classList.remove("dragging");
  centreNearestCard();
}
cardRow.addEventListener("pointerup", endCardDrag);
cardRow.addEventListener("pointercancel", endCardDrag);
// A drag that ends on top of a card must not also choose that card.
cardRow.addEventListener("click", (event) => {
  if (!cardDragged) return;
  cardDragged = false;
  event.preventDefault();
  event.stopPropagation();
}, true);
cardRow.addEventListener("dragstart", (event) => event.preventDefault());

function cardStep(direction) {
  const card = cardRow.querySelector(".acard");
  const step = card ? card.getBoundingClientRect().width + 12 : cardRow.clientWidth * 0.8;
  cardRow.scrollBy({ left: direction * step, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

// Arrows only show when there are more cards than fit, and hide at each end.
function renderCardArrows() {
  const room = cardRow.scrollWidth - cardRow.clientWidth;
  byId("cards-prev").hidden = cardRow.hidden || room < 4 || cardRow.scrollLeft < 4;
  byId("cards-next").hidden = cardRow.hidden || room < 4 || cardRow.scrollLeft > room - 4;
}
byId("cards-prev").addEventListener("click", () => cardStep(-1));
byId("cards-next").addEventListener("click", () => cardStep(1));
cardRow.addEventListener("scroll", renderCardArrows, { passive: true });
addEventListener("resize", renderCardArrows);

function renderPill() {
  const account = getAccount(currentAccountId);
  byId("pill").hidden = isAdmin() || !account;
  if (account) {
    byId("pill-name").textContent = `${accountLabel(account)} · ${acctNo(account.id)}`;
    byId("pill-balance").textContent = showMoney(account.balance);
  }
}

function renderAppError() {
  const box = byId("app-error");
  box.hidden = !accountsError;
  if (accountsError) {
    box.replaceChildren("Couldn't load your accounts. " + accountsError + " ",
      el("button", { type: "button", class: "link", text: "Try again", onclick: loadAll }));
  }
}

function openSwitcher() {
  const list = el("div", { class: "acct-list", role: "radiogroup", "aria-label": "Choose an account" },
    accounts.map(account => {
      const active = String(account.id) === currentAccountId;
      return el("button", { type: "button", class: "acct-row", role: "radio", "aria-checked": String(active),
        onclick: () => { switchAccount(account.id); closeSheet(); } },
      el("span", { class: "acct-row-main" }, el("strong", { text: account.holderName }), el("small", { text: `Account ${acctNo(account.id)} · ID ${studentName(account.ownerUsername)}` })),
      el("span", { class: "amt", text: showMoney(account.balance) }),
      active ? icon("check") : el("span", { class: "tick-space" }));
    }));
  openSheet("Switch account", [list,
    el("button", { type: "button", class: "btn wide", onclick: openAccountSheet }, icon("plus"), "Open new account"),
    el("button", { type: "button", class: "btn wide danger", onclick: () => openCloseSheet() }, icon("lock"), "Close an account")]);
}
byId("pill").addEventListener("click", openSwitcher);

function openAccountSheet() {
  const first = !accounts.length;
  const input = el("input", { id: "holder-name", maxlength: "60", autocomplete: "name", required: true,
    placeholder: "For example, Rahim Uddin", "aria-describedby": "holder-name-error" });
  input.value = nameFrom(accounts);
  const error = el("p", { id: "holder-name-error", class: "field-error", role: "alert" });
  const types = el("fieldset", { class: "type-list" }, el("legend", { text: "Account type" }),
    ACCOUNT_TYPES.map(([type, about], index) => el("label", { class: "type-option" },
      el("input", { type: "radio", name: "account-type", value: type, checked: index === 0 }),
      el("span", {}, el("strong", { text: type }), el("small", { text: about })))));
  const submit = el("button", { class: "btn primary wide", type: "submit", text: "Open account" });
  const form = el("form", { novalidate: true },
    first ? el("p", { class: "muted", text: "Welcome to Finora. Tell us your name and choose an account type." }) : null,
    el("label", { for: "holder-name", text: "Your full name" }), input, error, types,
    el("p", { class: "hint", text: "Your new account opens with ৳0.00." }), submit);
  let busy = false;
  input.addEventListener("input", () => fieldError("holder-name", ""));
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (busy) return;
    const name = input.value.trim();
    if (!name) return fieldError("holder-name", "Enter your full name.", true);
    const type = form.querySelector('input[name="account-type"]:checked').value;
    busy = true;
    submit.disabled = true;
    try {
      const account = await postJson("/api/accounts", { holderName: `${name} · ${type}` });
      accounts.push(account);
      currentAccountId = String(account.id);
      saveLocal("account." + profile.username, currentAccountId);
      closeSheet();
      redraw();
      toast(`Your ${type.toLowerCase()} account is open`);
      go("home");
      loadAccounts();
    } catch (failure) {
      fieldError("holder-name", failure.uncertain ? failure.message + " Check your accounts before trying again." : failure.message, true);
    } finally {
      busy = false;
      submit.disabled = false;
    }
  });
  openSheet(first ? "Set up your account" : "Open new account", form);
  input.focus();
}
byId("open-first").addEventListener("click", openAccountSheet);

/* ---------- Close an account ---------- */
// The server only closes an account whose balance is 0.00 and that has no waiting request.
// This sheet explains what is missing, then asks the student to hold a button to confirm.

function openCloseSheet(accountId = currentAccountId) {
  const account = getAccount(accountId);
  if (!account) { toast("You have no open account to close."); return; }
  const waiting = requestsAll.filter(r => r.status === "PENDING" && String(r.accountId) === String(account.id));
  const hasMoney = cents(account.balance) !== 0n;
  const nodes = [];

  if (accounts.length > 1) {
    nodes.push(el("div", { class: "chip-list", role: "group", "aria-label": "Account to close" }, accounts.map(a =>
      el("button", { type: "button", class: "chip", "aria-pressed": String(a.id === account.id),
        onclick: () => openCloseSheet(a.id) }, `${accountLabel(a)} · ${acctNo(a.id)}`))));
  }
  nodes.push(facts([["Account", accountLabel(account)], ["Number", acctNo(account.id)],
    ["Balance", el("strong", { class: "amt", text: showMoney(account.balance) })]]));

  if (hasMoney) {
    nodes.push(el("div", { class: "close-card" },
      el("strong", { text: "Move the money out first" }),
      el("p", { class: "muted", text: "An account can only be closed when its balance is ৳0.00." }),
      el("div", { class: "close-actions" },
        accounts.length > 1 ? el("button", { type: "button", class: "btn", onclick: () => { closeSheet(); switchAccount(account.id); go("send"); } }, icon("send"), "Send to my other account") : null,
        el("button", { type: "button", class: "btn", onclick: () => { closeSheet(); switchAccount(account.id); setMoneyMode("cash"); go("money"); } }, icon("out"), "Cash out"))));
  }
  if (waiting.length) {
    nodes.push(el("div", { class: "close-card" },
      el("strong", { text: "Cancel the waiting requests first" }),
      waiting.map(r => el("div", { class: "close-req" },
        el("span", { text: `${requestTitle(r)} ${moneyText(r.amount)}` }),
        el("button", { type: "button", class: "btn danger", text: "Cancel", onclick: async (event) => {
          event.target.disabled = true;
          try { await api(`/api/requests/${r.id}/cancel`, { method: "POST" }); toast(`Request #${r.id} cancelled`); }
          catch (error) { toast(error.message, true); }
          await loadRequests();
          openCloseSheet(account.id);
        } })))));
  }
  if (!hasMoney && !waiting.length) {
    const message = el("p", { class: "field-error", role: "alert" });
    nodes.push(el("p", { class: "muted", text: "Your history and statements stay available. Nobody can send money to this account any more. This cannot be undone." }),
      holdToConfirm(`Hold to close account ${acctNo(account.id)}`, message, () => closeAccount(account, message)), message);
  }
  openSheet("Close an account", nodes);
}

// A red button that fills while it is held. Keyboard: press Enter twice.
function holdToConfirm(label, message, onConfirm) {
  const button = el("button", { type: "button", class: "hold-btn" }, el("span", { class: "hold-label", text: label }));
  let timer = 0;
  let armed = false;
  const stop = () => { clearTimeout(timer); button.classList.remove("holding"); };
  button.addEventListener("pointerdown", () => {
    if (button.disabled) return;
    button.classList.add("holding");
    timer = setTimeout(() => { stop(); onConfirm(button); }, 1200);
  });
  for (const name of ["pointerup", "pointerleave", "pointercancel"]) button.addEventListener(name, stop);
  button.addEventListener("click", (event) => {
    if (event.detail !== 0 || button.disabled) return;   // a mouse or touch press is handled by the hold above
    if (!armed) { armed = true; button.querySelector(".hold-label").textContent = "Press Enter again to close"; return; }
    onConfirm(button);
  });
  return button;
}

async function closeAccount(account, message) {
  const button = sheet.querySelector(".hold-btn");
  if (button) button.disabled = true;
  try {
    await withLoader(api(`/api/accounts/${account.id}`, { method: "DELETE" }));
    closeSheet();
    toast(`Account ${acctNo(account.id)} is closed`);
    if (String(currentAccountId) === String(account.id)) currentAccountId = "";
    await loadAccounts();
    go("home");
  } catch (error) {
    message.textContent = error.message;
    if (button) button.disabled = false;
    loadAccounts();
    loadRequests();
  }
}

// A closed account is read only: its details and latest activity.
async function openClosedSheet(account) {
  const body = el("div", {}, ...skeleton(3));
  openSheet("Account " + acctNo(account.id), body);
  try {
    const txs = await api(`/api/accounts/${account.id}/transactions`);
    txs.sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt) || b.id - a.id);
    body.replaceChildren(
      el("p", { class: "ribbon", text: `Closed on ${new Date(account.closedAt).toLocaleDateString()}` }),
      facts([["Account name", account.holderName], ["Number", acctNo(account.id)]]),
      el("h3", { class: "mini", text: "Activity" }),
      txs.length ? el("div", { class: "tx-list compact" }, txs.map(txRow)) : el("p", { class: "muted", text: "No transactions." }));
  } catch (error) {
    body.replaceChildren(el("p", { class: "notice error", text: "Couldn't load this account. " + error.message }));
  }
}
byId("close-open").addEventListener("click", () => openCloseSheet());

/* ---------- Transactions ---------- */

/* ---------- Who owns an account ---------- */
// The name and student ID behind an account number, asked from the server once and then kept.
const holderCache = {};

function ownHolder(account) {
  return { id: account.id, holderName: account.holderName, ownerUsername: account.ownerUsername };
}

async function lookupHolder(id) {
  const own = getAccount(id);
  if (own) return ownHolder(own);
  if (!holderCache[id]) holderCache[id] = await api(`/api/accounts/${id}/holder`, { readOnly: true });
  return holderCache[id];
}

// For example "Arghya Deb Sikder · Savings · ID 252-15-613 · Account 0003".
function holderText(holder) {
  return `${holder.holderName} · ID ${studentName(holder.ownerUsername)} · Account ${acctNo(holder.id)}`;
}

function otherName(id) {
  const holder = getAccount(id) || holderCache[id];
  return holder ? holder.holderName : "account " + acctNo(id);
}

function otherText(id) {
  const holder = getAccount(id) ? ownHolder(getAccount(id)) : holderCache[id];
  return holder ? holderText(holder) : "Account " + acctNo(id);
}

// Fetch the names behind account numbers in a history list, then draw again.
function learnHolders(list) {
  const unknown = [...new Set(list.map(t => t.otherAccountId))].filter(id => id !== null && !getAccount(id) && !holderCache[id]);
  if (!unknown.length) return;
  Promise.all(unknown.map(id => lookupHolder(id).catch(() => null))).then(() => { if (profile) redraw(); });
}

function txTitle(t) {
  switch (t.type) {
    case "DEPOSIT": return "Money added";
    case "WITHDRAWAL": return "Cash out";
    case "TRANSFER_OUT": return "Sent to " + otherName(t.otherAccountId);
    default: return "Received from " + otherName(t.otherAccountId);
  }
}

function txRow(t) {
  const credit = t.type === "DEPOSIT" || t.type === "TRANSFER_IN";
  const badge = el("span", { class: "tx-ic " + (credit ? "in" : "out") }, icon(credit ? "in" : "out"));
  const other = t.otherAccountId !== null ? getAccount(t.otherAccountId) || holderCache[t.otherAccountId] : null;
  if (other) paintAvatar(badge, other.ownerUsername);   // a transfer shows the other student's picture
  return el("button", { type: "button", class: "tx", onclick: () => openTxSheet(t) },
    badge,
    el("span", { class: "tx-main" }, el("strong", { text: txTitle(t) }), el("small", { text: clockText(t.recordedAt) + (t.otherAccountId !== null ? " · Account " + acctNo(t.otherAccountId) : "") + " · #" + t.id })),
    el("span", { class: "tx-amt amt" + (credit ? " credit" : ""), text: (credit ? "+" : "−") + moneyText(t.amount) }));
}

function txGroups(txs) {
  const nodes = [];
  let day = "";
  for (const t of txs) {
    const label = dayLabel(t.recordedAt);
    if (label !== day) {
      nodes.push(el("h3", { class: "day", text: label }));
      day = label;
    }
    nodes.push(txRow(t));
  }
  return nodes;
}

function openTxSheet(t) {
  const credit = t.type === "DEPOSIT" || t.type === "TRANSFER_IN";
  const rows = [["Type", { DEPOSIT: "Money added", WITHDRAWAL: "Cash out", TRANSFER_OUT: "Sent", TRANSFER_IN: "Received" }[t.type]]];
  if (t.otherAccountId !== null) rows.push([t.type === "TRANSFER_OUT" ? "To" : "From", otherText(t.otherAccountId)]);
  rows.push(["Balance before", moneyText(t.balanceBefore)], ["Balance after", moneyText(t.balanceAfter)],
    ["Date and time", timeText(t.recordedAt)], ["Transaction number", "#" + t.id]);
  openSheet(txTitle(t), [
    el("p", { class: "big-amt amt" + (credit ? " credit" : ""), text: (credit ? "+" : "−") + moneyText(t.amount) }),
    facts(rows),
    el("button", { type: "button", class: "btn wide", onclick: () => copyText("#" + t.id, "Transaction number copied") }, icon("copy"), "Copy transaction number")]);
}

/* ---------- Home ---------- */

function renderHome() {
  if (isAdmin()) return;
  const waiting = requestsAll.filter(r => r.status === "PENDING" && String(r.accountId) === currentAccountId);
  const strip = byId("pending-strip");
  strip.hidden = !waiting.length;
  if (waiting.length) {
    strip.replaceChildren(icon("clock"),
      el("span", { text: waiting.length === 1 ?
        `Waiting for approval: ${requestTitle(waiting[0])} ${moneyText(waiting[0].amount)}` : `${waiting.length} requests waiting for approval` }),
      icon("back", "flip"));
  }
  const all = requestsAll.filter(r => r.status === "PENDING");
  byId("rail-pending").replaceChildren(...(all.length ? all.slice(0, 5).map(requestRow) :
    [el("p", { class: "muted small", text: "Nothing is waiting. New requests show up here." })]));

  const recent = byId("recent");
  const txs = txCache[currentAccountId];
  if (!accountsLoaded) recent.replaceChildren(...skeleton());
  else if (!accounts.length) recent.replaceChildren(el("p", { class: "muted", text: "Open an account to see activity here." }));
  else if (historyError && !txs) recent.replaceChildren(el("p", { class: "muted", text: "Couldn't load activity. " + historyError + " " }),
    el("button", { type: "button", class: "link", text: "Try again", onclick: () => loadHistory(currentAccountId) }));
  else if (!txs) recent.replaceChildren(...skeleton());
  else if (!txs.length) recent.replaceChildren(el("p", { class: "muted", text: "No activity yet. Add money to get started." }));
  else recent.replaceChildren(...txGroups(txs.slice(0, 5)));
  renderTrend(txs);
}

const SVG = "http://www.w3.org/2000/svg";
function svgEl(tag, attrs = {}, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
  if (text !== undefined) node.textContent = text;
  return node;
}

function renderTrend(txs) {
  const box = byId("trend-chart");
  const range = byId("trend-range");
  range.textContent = "";
  if (isAdmin()) return;
  if (!txs && accountsLoaded && !accounts.length) txs = [];
  if (!txs) { box.replaceChildren(...skeleton(1)); return; }
  if (!txs.length) {
    box.replaceChildren(el("p", { class: "muted", text: "Your balance line appears after your first transaction." }));
    return;
  }
  const today = dayKey(new Date());
  const keys = Array.from({ length: 30 }, (_, i) => shiftDay(today, i - 29));
  const oldestFirst = [...txs].reverse();
  const values = [];
  let next = 0;
  let last = 0n;
  for (const key of keys) {
    while (next < oldestFirst.length && dayKey(oldestFirst[next].recordedAt) <= key) last = cents(oldestFirst[next++].balanceAfter);
    values.push(last);
  }
  const lo = values.reduce((a, b) => (b < a ? b : a));
  const hi = values.reduce((a, b) => (b > a ? b : a));
  const W = Math.max(260, Math.round(box.clientWidth || 640)), H = 150, top = 14, bottom = 26, left = 8, right = 8;
  const x = (i) => left + (i * (W - left - right)) / 29;
  const y = (v) => hi === lo ? top + (H - top - bottom) / 2 : top + (H - top - bottom) * (1 - Number(v - lo) / Number(hi - lo));
  const points = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`);
  const base = H - bottom;
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img",
    "aria-label": `Balance over the last 30 days, from ${balancesHidden ? "hidden" : centsText(values[0])} to ${balancesHidden ? "hidden" : centsText(last)}` });
  svg.append(
    svgEl("line", { x1: left, x2: W - right, y1: base, y2: base, class: "chart-base" }),
    svgEl("path", { d: `M${points.join("L")}L${x(29)},${base}L${x(0)},${base}Z`, class: "chart-area" }),
    svgEl("polyline", { points: points.join(" "), class: "chart-line" }),
    svgEl("circle", { cx: x(29), cy: y(last), r: 4.5, class: "chart-dot" }),
    svgEl("text", { x: left, y: H - 6, class: "chart-label" }, dhakaDay.format(new Date(keys[0] + "T12:00:00Z")).slice(0, -5)),
    svgEl("text", { x: W - right, y: H - 6, class: "chart-label", "text-anchor": "end" }, "Today"));
  box.replaceChildren(svg);
  range.textContent = balancesHidden ? "Balances hidden" : `${centsText(values[0])} to ${centsText(last)}`;
}

/* ---------- History ---------- */

const hist = { type: "", range: "all", from: "", through: "", query: "", shown: PAGE };
const HIST_TYPES = [["", "All"], ["DEPOSIT", "Added"], ["WITHDRAWAL", "Cash out"], ["TRANSFER_OUT", "Sent"], ["TRANSFER_IN", "Received"]];
const HIST_RANGES = [["all", "All time"], ["month", "This month"], ["last", "Last month"], ["custom", "Custom"]];

function historyWindow() {
  const today = dayKey(new Date());
  if (hist.range === "month") return [today.slice(0, 8) + "01", ""];
  if (hist.range === "last") {
    const lastDay = shiftDay(today.slice(0, 8) + "01", -1);
    return [lastDay.slice(0, 8) + "01", lastDay];
  }
  return hist.range === "custom" ? [hist.from, hist.through] : ["", ""];
}

function filteredHistory(txs) {
  const [from, through] = historyWindow();
  const wanted = referenceNumber(hist.query);
  const searching = hist.query.trim() !== "";
  return txs.filter(t =>
    (!hist.type || t.type === hist.type) && (!from || dayKey(t.recordedAt) >= from) &&
    (!through || dayKey(t.recordedAt) <= through) && (!searching || String(t.id) === wanted));
}

function renderHistory() {
  if (isAdmin()) return;
  const account = getAccount(currentAccountId);
  byId("hist-sub").textContent = account ? `${account.holderName} · Account ${acctNo(account.id)}` : "";
  chipGroup(byId("hist-chips"), HIST_TYPES, hist.type, (value) => { hist.type = value; hist.shown = PAGE; renderHistory(); });
  chipGroup(byId("hist-range"), HIST_RANGES, hist.range, (value) => { hist.range = value; hist.shown = PAGE; renderHistory(); });
  byId("hist-custom").hidden = hist.range !== "custom";
  const list = byId("hist-list");
  const empty = byId("hist-empty");
  const more = byId("hist-more");
  const status = byId("hist-status");
  const txs = txCache[currentAccountId];
  empty.hidden = more.hidden = true;
  status.textContent = "";
  byId("hist-print").disabled = !txs;
  if (!accountsLoaded || (account && !txs && !historyError)) { list.replaceChildren(...skeleton(5)); return; }
  if (!account) {
    list.replaceChildren();
    empty.replaceChildren(...emptyCard("No account yet", "Open an account to see its history.", "Open an account", openAccountSheet));
    empty.hidden = false;
    return;
  }
  if (!txs) {
    list.replaceChildren();
    empty.replaceChildren(...emptyCard("Couldn't load history", historyError, "Try again", () => loadHistory(currentAccountId)));
    empty.hidden = false;
    return;
  }
  const [from, through] = historyWindow();
  if (from && through && from > through) {
    list.replaceChildren();
    status.textContent = "Choose an end date on or after the start date.";
    return;
  }
  const matches = filteredHistory(txs);
  const shown = matches.slice(0, hist.shown);
  list.replaceChildren(...txGroups(shown));
  if (!matches.length) {
    const filtered = hist.type || hist.range !== "all" || hist.query.trim();
    empty.replaceChildren(...(filtered ?
      emptyCard("Nothing here", "No transactions match these filters.", "Clear filters", clearHistoryFilters) :
      emptyCard("No transactions yet", "Add money or send some to see activity here.", "Add money", () => go("money"))));
    empty.hidden = false;
  } else {
    status.textContent = `Showing ${shown.length} of ${matches.length} transaction${matches.length === 1 ? "" : "s"}.`;
  }
  more.hidden = matches.length <= shown.length;
  more.textContent = `Show more (${matches.length - shown.length} left)`;
}

function clearHistoryFilters() {
  Object.assign(hist, { type: "", range: "all", from: "", through: "", query: "", shown: PAGE });
  byId("hist-search").value = byId("hist-from").value = byId("hist-through").value = "";
  renderHistory();
}

byId("hist-more").addEventListener("click", () => { hist.shown += PAGE; renderHistory(); });
byId("hist-search").addEventListener("input", (event) => { hist.query = event.target.value; hist.shown = PAGE; renderHistory(); });
byId("hist-from").addEventListener("change", (event) => { hist.from = event.target.value; renderHistory(); });
byId("hist-through").addEventListener("change", (event) => { hist.through = event.target.value; renderHistory(); });
byId("hist-print").addEventListener("click", () => {
  const rangeLabel = HIST_RANGES.find(item => item[0] === hist.range)[1];
  printStatement(filteredHistory(txCache[currentAccountId] || []), rangeLabel);
});
byId("home-statement").addEventListener("click", () => {
  const txs = txCache[currentAccountId];
  if (!txs) return toast(getAccount(currentAccountId) ? "Your history is still loading. Try again in a moment." : "Open an account first.", true);
  const monthStart = dayKey(new Date()).slice(0, 8) + "01";
  printStatement(txs.filter(t => dayKey(t.recordedAt) >= monthStart), "This month");
});

// Money as BigInt cents (see cents() in auth.js), shown as ৳ with a minus sign when negative.
function centsText(value) {
  const abs = value < 0n ? -value : value;
  return (value < 0n ? "−" : "") + moneyText((abs / 100n) + "." + String(abs % 100n).padStart(2, "0"));
}

async function printStatement(txs, periodLabel) {
  const account = getAccount(currentAccountId);
  if (!account) return;
  const oldestFirst = [...txs].reverse();
  let totalIn = 0n, totalOut = 0n;
  for (const t of oldestFirst) {
    if (t.type === "DEPOSIT" || t.type === "TRANSFER_IN") totalIn += cents(t.amount); else totalOut += cents(t.amount);
  }
  // The balance before the first line is that line's balance with its own amount taken back out.
  const first = oldestFirst[0];
  const closing = oldestFirst.length ? cents(oldestFirst[oldestFirst.length - 1].balanceAfter) : cents(account.balance);
  const firstIn = first && (first.type === "DEPOSIT" || first.type === "TRANSFER_IN");
  const opening = first ? cents(first.balanceAfter) + (firstIn ? -cents(first.amount) : cents(first.amount)) : closing;
  const table = el("table", {},
    el("thead", {}, el("tr", {}, ["Date", "Description", "Money in", "Money out", "Balance"].map((text, i) => el("th", { scope: "col", class: i > 1 ? "num" : "", text })))),
    el("tbody", {}, oldestFirst.map(t => {
      const credit = t.type === "DEPOSIT" || t.type === "TRANSFER_IN";
      return el("tr", {}, el("td", { text: timeText(t.recordedAt) }), el("td", { text: txTitle(t) + " (#" + t.id + ")" }),
        el("td", { class: "num in", text: credit ? moneyText(t.amount) : "" }), el("td", { class: "num out", text: credit ? "" : moneyText(t.amount) }),
        el("td", { class: "num", text: moneyText(t.balanceAfter) }));
    })));
  // The QR code opens Finora with #verify/..., and checkStatement() compares it with the records.
  const lastLine = oldestFirst[oldestFirst.length - 1];
  const stamp = oldestFirst.length ? await statementStamp(oldestFirst) : "";
  const verifyLink = oldestFirst.length && window.qrcode
    ? location.origin + "/#verify/" + [account.id, minId(oldestFirst), lastLine.id, oldestFirst.length, closing, stamp].join("/") : "";
  const info = (label, value) => el("div", {}, el("dt", { text: label }), el("dd", { text: value }));
  const box = (label, value, kind = "") => el("div", { class: kind }, el("small", { text: label }), el("b", { text: value }));
  byId("statement").replaceChildren(
    el("div", { class: "st-head" }, el("span", { class: "st-logo" }),
      el("div", { class: "st-brand" }, el("strong", { text: "Finora" }), el("span", { text: "Banking for The Daffodilian" })),
      el("div", { class: "st-title" }, el("h1", { text: "Account statement" }), el("p", { text: periodLabel }))),
    el("dl", { class: "st-info" },
      info("Account holder", account.holderName), info("Account number", acctNo(account.id)),
      info("Student ID", studentName(profile.username)), info("Current balance", moneyText(account.balance)),
      info("Period", periodLabel), info("Printed", timeText(new Date()))),
    el("div", { class: "st-sum" },
      box("Balance before", centsText(opening)), box("Money in", centsText(totalIn), "in"),
      box("Money out", centsText(totalOut), "out"), box("Balance after", centsText(closing))),
    oldestFirst.length ? table : el("p", { class: "st-empty", text: "No transactions in this period." }),
    verifyLink ? el("div", { class: "st-verify" }, qrSvg(verifyLink),
      el("div", {}, el("strong", { text: "Check this statement" }),
        el("p", { text: "Scan the code with a phone camera, then sign in to Finora as the account owner or as staff. Finora compares the lines with its records and tells you if they match." }),
        el("p", { class: "st-code", text: "Check code " + stamp }))) : null,
    el("p", { class: "fine", text: "Finora is a student project and not an official DIU service. Times are in Dhaka time. Balances are in taka (৳)." }));
  window.print();
}

// A short fingerprint of the statement lines (SHA-256, first 12 characters). The same lines always give the same code.
async function statementStamp(lines) {
  if (!(window.crypto && crypto.subtle)) return "";
  const text = [...lines].sort((a, b) => a.id - b.id).map(t => [t.id, t.type, t.amount, t.balanceAfter].join("|")).join(";");
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes.slice(0, 6), b => b.toString(16).padStart(2, "0")).join("");
}
const minId = (lines) => Math.min(...lines.map(t => t.id));

function qrSvg(text) {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  let path = "";
  for (let row = 0; row < size; row++) for (let col = 0; col < size; col++) if (qr.isDark(row, col)) path += `M${col + 2} ${row + 2}h1v1h-1z`;
  const wrap = document.createElement("div");
  wrap.className = "st-qr";
  wrap.innerHTML = `<svg viewBox="0 0 ${size + 4} ${size + 4}" shape-rendering="crispEdges" role="img" aria-label="QR code to check this statement"><rect width="100%" height="100%" fill="#fff"/><path d="${path}" fill="#0b1f4d"/></svg>`;
  return wrap;
}

// Opened from the QR code: #verify/accountId/firstId/lastId/count/closingCents/stamp
async function checkStatement(code) {
  const [accountId, firstId, lastId, count, closing, stamp] = code.split("/");
  const result = (kind, headline, detail, rows = []) => openSheet("Statement check",
    [el("p", { class: "verify " + kind, text: headline }), el("p", { text: detail }), rows.length ? facts(rows) : null]);
  if (!/^\d+$/.test(accountId || "") || !/^\d+$/.test(lastId || "")) {
    result("bad", "This code is not a Finora statement code.", "Print the statement again and scan the new code.");
    return;
  }
  try {
    const list = await api(`/api/accounts/${accountId}/transactions`);
    const last = list.find(t => String(t.id) === lastId);
    const inRange = list.filter(t => t.id >= Number(firstId) && t.id <= Number(lastId));
    const rows = [["Account", acctNo(accountId)], ["Last line", "#" + lastId], ["Lines on the statement", count]];
    if (!last || String(cents(last.balanceAfter)) !== closing) {
      result("bad", "This statement does not match Finora's records.",
        last ? "Transaction #" + lastId + " is on this account, but the balance after it is different from the one printed." : "Transaction #" + lastId + " is not on this account.", rows);
    } else if (String(inRange.length) === count && stamp && await statementStamp(inRange) === stamp) {
      result("ok", "This statement matches Finora's records.", "All " + count + " lines and the closing balance are the same as the records.",
        [...rows, ["Balance after the last line", moneyText(last.balanceAfter)]]);
    } else {
      result("warn", "The last line matches, but not every line could be compared.",
        "The closing balance is right. The statement may show only some types of transactions, or a line may have been changed.",
        [...rows, ["Balance after the last line", moneyText(last.balanceAfter)]]);
    }
  } catch (error) {
    result("bad", "Finora could not check this statement.",
      error.status === 403 || error.status === 404 ? "You can only check your own accounts. Staff can check any account." : error.message);
  }
}

/* ---------- Profile and updates ---------- */

function renderProfile() {
  byId("profile-accounts").textContent = accounts.length;
  byId("close-open").disabled = !accounts.length;
  const closedBox = byId("closed-list");
  closedBox.hidden = !closedAccounts.length;
  closedBox.replaceChildren(...(closedAccounts.length ? [el("h3", { class: "mini", text: "Closed accounts" })] : []),
    ...closedAccounts.map(a => el("button", { type: "button", class: "acct-row", onclick: () => openClosedSheet(a) },
      el("span", { class: "acct-row-main" }, el("strong", { text: a.holderName }),
        el("small", { text: `Account ${acctNo(a.id)} · closed ${new Date(a.closedAt).toLocaleDateString()}` })),
      el("span", { class: "badge cancelled", text: "Closed" }))));
  const hidden = byId("switch-hide");
  hidden.setAttribute("aria-checked", String(balancesHidden));
}

/* ---------- Profile picture ---------- */
// The browser shrinks the photo to 128 x 128 before sending it, so only about 10 KB is saved in the database.

function renderPhoto() {
  photoCache[profile.username] = Promise.resolve(profile.photo || "");   // so the sign-in page and lists show the new one
  const look = profile.photo ? `center / cover no-repeat url("${profile.photo}")` : "";
  for (const id of ["avatar", "profile-avatar"]) byId(id).style.background = look;
  byId("photo-remove").hidden = !profile.photo;
}

function shrinkPhoto(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => {
      const size = 128;
      const side = Math.min(image.width, image.height);
      const canvas = el("canvas", { width: size, height: size });
      canvas.getContext("2d").drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(image.src);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    image.onerror = () => reject(new Error("Choose a JPG, PNG or WebP picture."));
    image.src = URL.createObjectURL(file);
  });
}

async function savePhoto(photo, message) {
  const buttons = [byId("photo-pick"), byId("photo-remove")];
  for (const button of buttons) button.disabled = true;
  try {
    const saved = await postJson("/api/auth/photo", { photo });
    profile.photo = saved.photo;
    renderPhoto();
    toast(message);
  } catch (error) {
    toast(error.message, true);
  } finally {
    for (const button of buttons) button.disabled = false;
  }
}

byId("photo-pick").addEventListener("click", () => byId("photo-input").click());
byId("photo-input").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    await savePhoto(await shrinkPhoto(file), "Profile picture saved.");
  } catch (error) {
    toast(error.message, true);
  }
});
byId("photo-remove").addEventListener("click", () => savePhoto("", "Profile picture removed."));

function setHidden(value) {
  balancesHidden = value;
  saveLocal("hide." + profile.username, value ? "1" : "0");
  redraw();
}
byId("hide-balances").addEventListener("click", () => setHidden(!balancesHidden));
byId("switch-hide").addEventListener("click", () => setHidden(!balancesHidden));
for (const name of ["light", "dark", "system"]) byId("theme-" + name).addEventListener("click", () => applyTheme(name));

// The menu under the name in the top bar: Profile, Switch theme and Log out.
const userMenu = byId("user-menu");
function labelThemeItem() {
  const dark = isDarkNow();
  byId("um-theme-text").textContent = dark ? "Switch to light mode" : "Switch to dark mode";
  byId("um-theme-ic").firstElementChild.setAttribute("href", dark ? "#i-sun" : "#i-moon");
}
userMenu.addEventListener("beforetoggle", (event) => {
  if (event.newState !== "open") return;
  const box = byId("top-name").getBoundingClientRect();   // sit just under the name, lined up with its right edge
  userMenu.style.top = Math.round(box.bottom + 8) + "px";
  userMenu.style.right = Math.max(8, Math.round(innerWidth - box.right)) + "px";
  labelThemeItem();
});
userMenu.addEventListener("toggle", (event) => {
  const open = event.newState === "open";
  byId("top-name").setAttribute("aria-expanded", String(open));
  if (open) userMenu.querySelector("button").focus();
});
userMenu.addEventListener("keydown", (event) => {
  if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
  event.preventDefault();
  const items = [...userMenu.querySelectorAll("button")];
  const now = items.indexOf(document.activeElement);
  items[(now + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length].focus();
});
byId("um-profile").addEventListener("click", () => { userMenu.hidePopover(); location.hash = "#profile"; });
byId("um-theme").addEventListener("click", () => {
  applyTheme(isDarkNow() ? "light" : "dark");
  labelThemeItem();
  userMenu.hidePopover();
});
byId("um-logout").addEventListener("click", () => { userMenu.hidePopover(); byId("logout").click(); });

function decidedRequests() {
  return requestsAll.filter(r => r.status !== "PENDING" && r.decidedAt)
    .sort((a, b) => new Date(b.decidedAt) - new Date(a.decidedAt));
}

function unreadUpdates() {
  const seen = new Date(local("seen." + profile.username) || 0);
  return decidedRequests().filter(r => new Date(r.decidedAt) > seen);
}

function renderBell() {
  if (isAdmin()) return;
  byId("bell-dot").hidden = !unreadUpdates().length;
}

byId("bell").addEventListener("click", () => {
  const unread = new Set(unreadUpdates().map(r => r.id));
  const items = decidedRequests().slice(0, 10);
  saveLocal("seen." + profile.username, new Date().toISOString());
  renderBell();
  openSheet("Updates", items.length ? el("div", { class: "tx-list" }, items.map(r =>
    el("button", { type: "button", class: "tx" + (unread.has(r.id) ? " unread" : ""), onclick: () => openRequestSheet(r) },
      el("span", { class: "tx-ic " + r.status.toLowerCase() }, icon(r.status === "APPROVED" ? "check" : "x")),
      el("span", { class: "tx-main" },
        el("strong", { text: `${requestTitle(r)} ${moneyText(r.amount)} ${statusWord(r.status)}` }),
        el("small", { text: ago(r.decidedAt) })))))
    : el("p", { class: "muted", text: "No updates yet. When Finora staff decide on a request, you'll see it here." }));
});

let resizeTimer = 0;
window.addEventListener("resize", () => { clearTimeout(resizeTimer); resizeTimer = setTimeout(() => { if (profile) redraw(); }, 150); });

/* ---------- Draw order ---------- */

renderers.push(renderIdentity, renderAppError, renderCards, renderPill, renderHome, renderHistory, renderProfile, renderPhoto, renderBell);

/* QR Code Generator for JavaScript, Copyright (c) 2009 Kazuhiko Arase, MIT license (http://www.opensource.org/licenses/mit-license.php).
   "QR Code" is a registered trademark of DENSO WAVE INCORPORATED. Minified copy of qrcode-generator 1.4.4. */
// Copyright (c) 2009 Kazuhiko Arase
// Licensed under the MIT license:
var qrcode=function(){var t=function(t,r){var e=t,n=g[r],o=null,i=0,a=null,u=[],f={},c=function(t,r){o=function(t){for(var r=new Array(t),e=0;e<t;e+=1){r[e]=new Array(t);for(var n=0;n<t;n+=1)r[e][n]=null}return r}(i=4*e+17),l(0,0),l(i-7,0),l(0,i-7),s(),h(),d(t,r),e>=7&&v(t),null==a&&(a=p(e,n,u)),w(a,r)},l=function(t,r){for(var e=-1;e<=7;e+=1)if(!(t+e<=-1||i<=t+e))for(var n=-1;n<=7;n+=1)r+n<=-1||i<=r+n||(o[t+e][r+n]=0<=e&&e<=6&&(0==n||6==n)||0<=n&&n<=6&&(0==e||6==e)||2<=e&&e<=4&&2<=n&&n<=4)},h=function(){for(var t=8;t<i-8;t+=1)null==o[t][6]&&(o[t][6]=t%2==0);for(var r=8;r<i-8;r+=1)null==o[6][r]&&(o[6][r]=r%2==0)},s=function(){for(var t=B.getPatternPosition(e),r=0;r<t.length;r+=1)for(var n=0;n<t.length;n+=1){var i=t[r],a=t[n];if(null==o[i][a])for(var u=-2;u<=2;u+=1)for(var f=-2;f<=2;f+=1)o[i+u][a+f]=-2==u||2==u||-2==f||2==f||0==u&&0==f}},v=function(t){for(var r=B.getBCHTypeNumber(e),n=0;n<18;n+=1){var a=!t&&1==(r>>n&1);o[Math.floor(n/3)][n%3+i-8-3]=a}for(n=0;n<18;n+=1){a=!t&&1==(r>>n&1);o[n%3+i-8-3][Math.floor(n/3)]=a}},d=function(t,r){for(var e=n<<3|r,a=B.getBCHTypeInfo(e),u=0;u<15;u+=1){var f=!t&&1==(a>>u&1);u<6?o[u][8]=f:u<8?o[u+1][8]=f:o[i-15+u][8]=f}for(u=0;u<15;u+=1){f=!t&&1==(a>>u&1);u<8?o[8][i-u-1]=f:u<9?o[8][15-u-1+1]=f:o[8][15-u-1]=f}o[i-8][8]=!t},w=function(t,r){for(var e=-1,n=i-1,a=7,u=0,f=B.getMaskFunction(r),c=i-1;c>0;c-=2)for(6==c&&(c-=1);;){for(var g=0;g<2;g+=1)if(null==o[n][c-g]){var l=!1;u<t.length&&(l=1==(t[u]>>>a&1)),f(n,c-g)&&(l=!l),o[n][c-g]=l,-1==(a-=1)&&(u+=1,a=7)}if((n+=e)<0||i<=n){n-=e,e=-e;break}}},p=function(t,r,e){for(var n=A.getRSBlocks(t,r),o=b(),i=0;i<e.length;i+=1){var a=e[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var u=0;for(i=0;i<n.length;i+=1)u+=n[i].dataCount;if(o.getLengthInBits()>8*u)throw"code length overflow. ("+o.getLengthInBits()+">"+8*u+")";for(o.getLengthInBits()+4<=8*u&&o.put(0,4);o.getLengthInBits()%8!=0;)o.putBit(!1);for(;!(o.getLengthInBits()>=8*u||(o.put(236,8),o.getLengthInBits()>=8*u));)o.put(17,8);return function(t,r){for(var e=0,n=0,o=0,i=new Array(r.length),a=new Array(r.length),u=0;u<r.length;u+=1){var f=r[u].dataCount,c=r[u].totalCount-f;n=Math.max(n,f),o=Math.max(o,c),i[u]=new Array(f);for(var g=0;g<i[u].length;g+=1)i[u][g]=255&t.getBuffer()[g+e];e+=f;var l=B.getErrorCorrectPolynomial(c),h=k(i[u],l.getLength()-1).mod(l);for(a[u]=new Array(l.getLength()-1),g=0;g<a[u].length;g+=1){var s=g+h.getLength()-a[u].length;a[u][g]=s>=0?h.getAt(s):0}}var v=0;for(g=0;g<r.length;g+=1)v+=r[g].totalCount;var d=new Array(v),w=0;for(g=0;g<n;g+=1)for(u=0;u<r.length;u+=1)g<i[u].length&&(d[w]=i[u][g],w+=1);for(g=0;g<o;g+=1)for(u=0;u<r.length;u+=1)g<a[u].length&&(d[w]=a[u][g],w+=1);return d}(o,n)};f.addData=function(t,r){var e=null;switch(r=r||"Byte"){case"Numeric":e=M(t);break;case"Alphanumeric":e=x(t);break;case"Byte":e=m(t);break;case"Kanji":e=L(t);break;default:throw"mode:"+r}u.push(e),a=null},f.isDark=function(t,r){if(t<0||i<=t||r<0||i<=r)throw t+","+r;return o[t][r]},f.getModuleCount=function(){return i},f.make=function(){if(e<1){for(var t=1;t<40;t++){for(var r=A.getRSBlocks(t,n),o=b(),i=0;i<u.length;i++){var a=u[i];o.put(a.getMode(),4),o.put(a.getLength(),B.getLengthInBits(a.getMode(),t)),a.write(o)}var g=0;for(i=0;i<r.length;i++)g+=r[i].dataCount;if(o.getLengthInBits()<=8*g)break}e=t}c(!1,function(){for(var t=0,r=0,e=0;e<8;e+=1){c(!0,e);var n=B.getLostPoint(f);(0==e||t>n)&&(t=n,r=e)}return r}())},f.createTableTag=function(t,r){t=t||2;var e="";e+='<table style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: "+(r=void 0===r?4*t:r)+"px;",e+='">',e+="<tbody>";for(var n=0;n<f.getModuleCount();n+=1){e+="<tr>";for(var o=0;o<f.getModuleCount();o+=1)e+='<td style="',e+=" border-width: 0px; border-style: none;",e+=" border-collapse: collapse;",e+=" padding: 0px; margin: 0px;",e+=" width: "+t+"px;",e+=" height: "+t+"px;",e+=" background-color: ",e+=f.isDark(n,o)?"#000000":"#ffffff",e+=";",e+='"/>';e+="</tr>"}return e+="</tbody>",e+="</table>"},f.createSvgTag=function(t,r,e,n){var o={};"object"==typeof arguments[0]&&(t=(o=arguments[0]).cellSize,r=o.margin,e=o.alt,n=o.title),t=t||2,r=void 0===r?4*t:r,(e="string"==typeof e?{text:e}:e||{}).text=e.text||null,e.id=e.text?e.id||"qrcode-description":null,(n="string"==typeof n?{text:n}:n||{}).text=n.text||null,n.id=n.text?n.id||"qrcode-title":null;var i,a,u,c,g=f.getModuleCount()*t+2*r,l="";for(c="l"+t+",0 0,"+t+" -"+t+",0 0,-"+t+"z ",l+='<svg version="1.1" xmlns="http://www.w3.org/2000/svg"',l+=o.scalable?"":' width="'+g+'px" height="'+g+'px"',l+=' viewBox="0 0 '+g+" "+g+'" ',l+=' preserveAspectRatio="xMinYMin meet"',l+=n.text||e.text?' role="img" aria-labelledby="'+y([n.id,e.id].join(" ").trim())+'"':"",l+=">",l+=n.text?'<title id="'+y(n.id)+'">'+y(n.text)+"</title>":"",l+=e.text?'<description id="'+y(e.id)+'">'+y(e.text)+"</description>":"",l+='<rect width="100%" height="100%" fill="white" cx="0" cy="0"/>',l+='<path d="',a=0;a<f.getModuleCount();a+=1)for(u=a*t+r,i=0;i<f.getModuleCount();i+=1)f.isDark(a,i)&&(l+="M"+(i*t+r)+","+u+c);return l+='" stroke="transparent" fill="black"/>',l+="</svg>"},f.createDataURL=function(t,r){t=t||2,r=void 0===r?4*t:r;var e=f.getModuleCount()*t+2*r,n=r,o=e-r;return I(e,e,function(r,e){if(n<=r&&r<o&&n<=e&&e<o){var i=Math.floor((r-n)/t),a=Math.floor((e-n)/t);return f.isDark(a,i)?0:1}return 1})},f.createImgTag=function(t,r,e){t=t||2,r=void 0===r?4*t:r;var n=f.getModuleCount()*t+2*r,o="";return o+="<img",o+=' src="',o+=f.createDataURL(t,r),o+='"',o+=' width="',o+=n,o+='"',o+=' height="',o+=n,o+='"',e&&(o+=' alt="',o+=y(e),o+='"'),o+="/>"};var y=function(t){for(var r="",e=0;e<t.length;e+=1){var n=t.charAt(e);switch(n){case"<":r+="&lt;";break;case">":r+="&gt;";break;case"&":r+="&amp;";break;case'"':r+="&quot;";break;default:r+=n}}return r};return f.createASCII=function(t,r){if((t=t||1)<2)return function(t){t=void 0===t?2:t;var r,e,n,o,i,a=1*f.getModuleCount()+2*t,u=t,c=a-t,g={"██":"█","█ ":"▀"," █":"▄","  ":" "},l={"██":"▀","█ ":"▀"," █":" ","  ":" "},h="";for(r=0;r<a;r+=2){for(n=Math.floor((r-u)/1),o=Math.floor((r+1-u)/1),e=0;e<a;e+=1)i="█",u<=e&&e<c&&u<=r&&r<c&&f.isDark(n,Math.floor((e-u)/1))&&(i=" "),u<=e&&e<c&&u<=r+1&&r+1<c&&f.isDark(o,Math.floor((e-u)/1))?i+=" ":i+="█",h+=t<1&&r+1>=c?l[i]:g[i];h+="\n"}return a%2&&t>0?h.substring(0,h.length-a-1)+Array(a+1).join("▀"):h.substring(0,h.length-1)}(r);t-=1,r=void 0===r?2*t:r;var e,n,o,i,a=f.getModuleCount()*t+2*r,u=r,c=a-r,g=Array(t+1).join("██"),l=Array(t+1).join("  "),h="",s="";for(e=0;e<a;e+=1){for(o=Math.floor((e-u)/t),s="",n=0;n<a;n+=1)i=1,u<=n&&n<c&&u<=e&&e<c&&f.isDark(o,Math.floor((n-u)/t))&&(i=0),s+=i?g:l;for(o=0;o<t;o+=1)h+=s+"\n"}return h.substring(0,h.length-1)},f.renderTo2dContext=function(t,r){r=r||2;for(var e=f.getModuleCount(),n=0;n<e;n++)for(var o=0;o<e;o++)t.fillStyle=f.isDark(n,o)?"black":"white",t.fillRect(n*r,o*r,r,r)},f};t.stringToBytes=(t.stringToBytesFuncs={default:function(t){for(var r=[],e=0;e<t.length;e+=1){var n=t.charCodeAt(e);r.push(255&n)}return r}}).default,t.createStringToBytes=function(t,r){var e=function(){for(var e=S(t),n=function(){var t=e.read();if(-1==t)throw"eof";return t},o=0,i={};;){var a=e.read();if(-1==a)break;var u=n(),f=n()<<8|n();i[String.fromCharCode(a<<8|u)]=f,o+=1}if(o!=r)throw o+" != "+r;return i}(),n="?".charCodeAt(0);return function(t){for(var r=[],o=0;o<t.length;o+=1){var i=t.charCodeAt(o);if(i<128)r.push(i);else{var a=e[t.charAt(o)];"number"==typeof a?(255&a)==a?r.push(a):(r.push(a>>>8),r.push(255&a)):r.push(n)}}return r}};var r,e,n,o,i,a=1,u=2,f=4,c=8,g={L:1,M:0,Q:3,H:2},l=0,h=1,s=2,v=3,d=4,w=5,p=6,y=7,B=(r=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],e=1335,n=7973,i=function(t){for(var r=0;0!=t;)r+=1,t>>>=1;return r},(o={}).getBCHTypeInfo=function(t){for(var r=t<<10;i(r)-i(e)>=0;)r^=e<<i(r)-i(e);return 21522^(t<<10|r)},o.getBCHTypeNumber=function(t){for(var r=t<<12;i(r)-i(n)>=0;)r^=n<<i(r)-i(n);return t<<12|r},o.getPatternPosition=function(t){return r[t-1]},o.getMaskFunction=function(t){switch(t){case l:return function(t,r){return(t+r)%2==0};case h:return function(t,r){return t%2==0};case s:return function(t,r){return r%3==0};case v:return function(t,r){return(t+r)%3==0};case d:return function(t,r){return(Math.floor(t/2)+Math.floor(r/3))%2==0};case w:return function(t,r){return t*r%2+t*r%3==0};case p:return function(t,r){return(t*r%2+t*r%3)%2==0};case y:return function(t,r){return(t*r%3+(t+r)%2)%2==0};default:throw"bad maskPattern:"+t}},o.getErrorCorrectPolynomial=function(t){for(var r=k([1],0),e=0;e<t;e+=1)r=r.multiply(k([1,C.gexp(e)],0));return r},o.getLengthInBits=function(t,r){if(1<=r&&r<10)switch(t){case a:return 10;case u:return 9;case f:case c:return 8;default:throw"mode:"+t}else if(r<27)switch(t){case a:return 12;case u:return 11;case f:return 16;case c:return 10;default:throw"mode:"+t}else{if(!(r<41))throw"type:"+r;switch(t){case a:return 14;case u:return 13;case f:return 16;case c:return 12;default:throw"mode:"+t}}},o.getLostPoint=function(t){for(var r=t.getModuleCount(),e=0,n=0;n<r;n+=1)for(var o=0;o<r;o+=1){for(var i=0,a=t.isDark(n,o),u=-1;u<=1;u+=1)if(!(n+u<0||r<=n+u))for(var f=-1;f<=1;f+=1)o+f<0||r<=o+f||0==u&&0==f||a==t.isDark(n+u,o+f)&&(i+=1);i>5&&(e+=3+i-5)}for(n=0;n<r-1;n+=1)for(o=0;o<r-1;o+=1){var c=0;t.isDark(n,o)&&(c+=1),t.isDark(n+1,o)&&(c+=1),t.isDark(n,o+1)&&(c+=1),t.isDark(n+1,o+1)&&(c+=1),0!=c&&4!=c||(e+=3)}for(n=0;n<r;n+=1)for(o=0;o<r-6;o+=1)t.isDark(n,o)&&!t.isDark(n,o+1)&&t.isDark(n,o+2)&&t.isDark(n,o+3)&&t.isDark(n,o+4)&&!t.isDark(n,o+5)&&t.isDark(n,o+6)&&(e+=40);for(o=0;o<r;o+=1)for(n=0;n<r-6;n+=1)t.isDark(n,o)&&!t.isDark(n+1,o)&&t.isDark(n+2,o)&&t.isDark(n+3,o)&&t.isDark(n+4,o)&&!t.isDark(n+5,o)&&t.isDark(n+6,o)&&(e+=40);var g=0;for(o=0;o<r;o+=1)for(n=0;n<r;n+=1)t.isDark(n,o)&&(g+=1);return e+=Math.abs(100*g/r/r-50)/5*10},o),C=function(){for(var t=new Array(256),r=new Array(256),e=0;e<8;e+=1)t[e]=1<<e;for(e=8;e<256;e+=1)t[e]=t[e-4]^t[e-5]^t[e-6]^t[e-8];for(e=0;e<255;e+=1)r[t[e]]=e;var n={glog:function(t){if(t<1)throw"glog("+t+")";return r[t]},gexp:function(r){for(;r<0;)r+=255;for(;r>=256;)r-=255;return t[r]}};return n}();function k(t,r){if(void 0===t.length)throw t.length+"/"+r;var e=function(){for(var e=0;e<t.length&&0==t[e];)e+=1;for(var n=new Array(t.length-e+r),o=0;o<t.length-e;o+=1)n[o]=t[o+e];return n}(),n={getAt:function(t){return e[t]},getLength:function(){return e.length},multiply:function(t){for(var r=new Array(n.getLength()+t.getLength()-1),e=0;e<n.getLength();e+=1)for(var o=0;o<t.getLength();o+=1)r[e+o]^=C.gexp(C.glog(n.getAt(e))+C.glog(t.getAt(o)));return k(r,0)},mod:function(t){if(n.getLength()-t.getLength()<0)return n;for(var r=C.glog(n.getAt(0))-C.glog(t.getAt(0)),e=new Array(n.getLength()),o=0;o<n.getLength();o+=1)e[o]=n.getAt(o);for(o=0;o<t.getLength();o+=1)e[o]^=C.gexp(C.glog(t.getAt(o))+r);return k(e,0).mod(t)}};return n}var A=function(){var t=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],r=function(t,r){var e={};return e.totalCount=t,e.dataCount=r,e},e={};return e.getRSBlocks=function(e,n){var o=function(r,e){switch(e){case g.L:return t[4*(r-1)+0];case g.M:return t[4*(r-1)+1];case g.Q:return t[4*(r-1)+2];case g.H:return t[4*(r-1)+3];default:return}}(e,n);if(void 0===o)throw"bad rs block @ typeNumber:"+e+"/errorCorrectionLevel:"+n;for(var i=o.length/3,a=[],u=0;u<i;u+=1)for(var f=o[3*u+0],c=o[3*u+1],l=o[3*u+2],h=0;h<f;h+=1)a.push(r(c,l));return a},e}(),b=function(){var t=[],r=0,e={getBuffer:function(){return t},getAt:function(r){var e=Math.floor(r/8);return 1==(t[e]>>>7-r%8&1)},put:function(t,r){for(var n=0;n<r;n+=1)e.putBit(1==(t>>>r-n-1&1))},getLengthInBits:function(){return r},putBit:function(e){var n=Math.floor(r/8);t.length<=n&&t.push(0),e&&(t[n]|=128>>>r%8),r+=1}};return e},M=function(t){var r=a,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+2<r.length;)t.put(o(r.substring(n,n+3)),10),n+=3;n<r.length&&(r.length-n==1?t.put(o(r.substring(n,n+1)),4):r.length-n==2&&t.put(o(r.substring(n,n+2)),7))}},o=function(t){for(var r=0,e=0;e<t.length;e+=1)r=10*r+i(t.charAt(e));return r},i=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);throw"illegal char :"+t};return n},x=function(t){var r=u,e=t,n={getMode:function(){return r},getLength:function(t){return e.length},write:function(t){for(var r=e,n=0;n+1<r.length;)t.put(45*o(r.charAt(n))+o(r.charAt(n+1)),11),n+=2;n<r.length&&t.put(o(r.charAt(n)),6)}},o=function(t){if("0"<=t&&t<="9")return t.charCodeAt(0)-"0".charCodeAt(0);if("A"<=t&&t<="Z")return t.charCodeAt(0)-"A".charCodeAt(0)+10;switch(t){case" ":return 36;case"$":return 37;case"%":return 38;case"*":return 39;case"+":return 40;case"-":return 41;case".":return 42;case"/":return 43;case":":return 44;default:throw"illegal char :"+t}};return n},m=function(r){var e=f,n=t.stringToBytes(r),o={getMode:function(){return e},getLength:function(t){return n.length},write:function(t){for(var r=0;r<n.length;r+=1)t.put(n[r],8)}};return o},L=function(r){var e=c,n=t.stringToBytesFuncs.SJIS;if(!n)throw"sjis not supported.";!function(){var t=n("友");if(2!=t.length||38726!=(t[0]<<8|t[1]))throw"sjis not supported."}();var o=n(r),i={getMode:function(){return e},getLength:function(t){return~~(o.length/2)},write:function(t){for(var r=o,e=0;e+1<r.length;){var n=(255&r[e])<<8|255&r[e+1];if(33088<=n&&n<=40956)n-=33088;else{if(!(57408<=n&&n<=60351))throw"illegal char at "+(e+1)+"/"+n;n-=49472}n=192*(n>>>8&255)+(255&n),t.put(n,13),e+=2}if(e<r.length)throw"illegal char at "+(e+1)}};return i},D=function(){var t=[],r={writeByte:function(r){t.push(255&r)},writeShort:function(t){r.writeByte(t),r.writeByte(t>>>8)},writeBytes:function(t,e,n){e=e||0,n=n||t.length;for(var o=0;o<n;o+=1)r.writeByte(t[o+e])},writeString:function(t){for(var e=0;e<t.length;e+=1)r.writeByte(t.charCodeAt(e))},toByteArray:function(){return t},toString:function(){var r="";r+="[";for(var e=0;e<t.length;e+=1)e>0&&(r+=","),r+=t[e];return r+="]"}};return r},S=function(t){var r=t,e=0,n=0,o=0,i={read:function(){for(;o<8;){if(e>=r.length){if(0==o)return-1;throw"unexpected end of file./"+o}var t=r.charAt(e);if(e+=1,"="==t)return o=0,-1;t.match(/^\s$/)||(n=n<<6|a(t.charCodeAt(0)),o+=6)}var i=n>>>o-8&255;return o-=8,i}},a=function(t){if(65<=t&&t<=90)return t-65;if(97<=t&&t<=122)return t-97+26;if(48<=t&&t<=57)return t-48+52;if(43==t)return 62;if(47==t)return 63;throw"c:"+t};return i},I=function(t,r,e){for(var n=function(t,r){var e=t,n=r,o=new Array(t*r),i={setPixel:function(t,r,n){o[r*e+t]=n},write:function(t){t.writeString("GIF87a"),t.writeShort(e),t.writeShort(n),t.writeByte(128),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(0),t.writeByte(255),t.writeByte(255),t.writeByte(255),t.writeString(","),t.writeShort(0),t.writeShort(0),t.writeShort(e),t.writeShort(n),t.writeByte(0);var r=a(2);t.writeByte(2);for(var o=0;r.length-o>255;)t.writeByte(255),t.writeBytes(r,o,255),o+=255;t.writeByte(r.length-o),t.writeBytes(r,o,r.length-o),t.writeByte(0),t.writeString(";")}},a=function(t){for(var r=1<<t,e=1+(1<<t),n=t+1,i=u(),a=0;a<r;a+=1)i.add(String.fromCharCode(a));i.add(String.fromCharCode(r)),i.add(String.fromCharCode(e));var f,c,g,l=D(),h=(f=l,c=0,g=0,{write:function(t,r){if(t>>>r!=0)throw"length over";for(;c+r>=8;)f.writeByte(255&(t<<c|g)),r-=8-c,t>>>=8-c,g=0,c=0;g|=t<<c,c+=r},flush:function(){c>0&&f.writeByte(g)}});h.write(r,n);var s=0,v=String.fromCharCode(o[s]);for(s+=1;s<o.length;){var d=String.fromCharCode(o[s]);s+=1,i.contains(v+d)?v+=d:(h.write(i.indexOf(v),n),i.size()<4095&&(i.size()==1<<n&&(n+=1),i.add(v+d)),v=d)}return h.write(i.indexOf(v),n),h.write(e,n),h.flush(),l.toByteArray()},u=function(){var t={},r=0,e={add:function(n){if(e.contains(n))throw"dup key:"+n;t[n]=r,r+=1},size:function(){return r},indexOf:function(r){return t[r]},contains:function(r){return void 0!==t[r]}};return e};return i}(t,r),o=0;o<r;o+=1)for(var i=0;i<t;i+=1)n.setPixel(i,o,e(i,o));var a=D();n.write(a);for(var u=function(){var t=0,r=0,e=0,n="",o={},i=function(t){n+=String.fromCharCode(a(63&t))},a=function(t){if(t<0);else{if(t<26)return 65+t;if(t<52)return t-26+97;if(t<62)return t-52+48;if(62==t)return 43;if(63==t)return 47}throw"n:"+t};return o.writeByte=function(n){for(t=t<<8|255&n,r+=8,e+=1;r>=6;)i(t>>>r-6),r-=6},o.flush=function(){if(r>0&&(i(t<<6-r),t=0,r=0),e%3!=0)for(var o=3-e%3,a=0;a<o;a+=1)n+="="},o.toString=function(){return n},o}(),f=a.toByteArray(),c=0;c<f.length;c+=1)u.writeByte(f[c]);return u.flush(),"data:image/gif;base64,"+u};return t}();qrcode.stringToBytesFuncs["UTF-8"]=function(t){return function(t){for(var r=[],e=0;e<t.length;e++){var n=t.charCodeAt(e);n<128?r.push(n):n<2048?r.push(192|n>>6,128|63&n):n<55296||n>=57344?r.push(224|n>>12,128|n>>6&63,128|63&n):(e++,n=65536+((1023&n)<<10|1023&t.charCodeAt(e)),r.push(240|n>>18,128|n>>12&63,128|n>>6&63,128|63&n))}return r}(t)},function(t){"function"==typeof define&&define.amd?define([],t):"object"==typeof exports&&(module.exports=t())}(function(){return qrcode});
