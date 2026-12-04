"use strict";

/* app.js: the app shell (navigation), accounts and the account switcher, Home, History and Profile. */

let accounts = [];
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
  if (!sheet.open) sheet.showModal();
  byId("sheet-title").focus();
}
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
  window.scrollTo(0, 0);
  if (!first) document.querySelector(`#screen-${name} h1`)?.focus({ preventScroll: true });
  onScreen[name]?.();
  redraw();
}
window.addEventListener("hashchange", route);
// tapping the tab you are already on starts that screen fresh
byId("nav").addEventListener("click", (event) => {
  const link = event.target.closest("a");
  if (link && link.dataset.screen === screenName) { onScreen[screenName]?.(); window.scrollTo(0, 0); }
});
byId("brand").addEventListener("click", (event) => { event.preventDefault(); if (profile) go(NAV[profile.role][0][0]); });

/* ---------- Starting and refreshing ---------- */

function startApp(fromLogin, justRegistered) {
  accounts = [];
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
  if (fromLogin || !NAV[profile.role].some(item => item[0] === location.hash.slice(1))) {
    history.replaceState(null, "", "#" + NAV[profile.role][0][0]);
  }
  route();
  loadAll();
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
    accounts = next;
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
  byId("top-name").textContent = name;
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
    el("button", { type: "button", class: "btn wide", onclick: openAccountSheet }, icon("plus"), "Open new account")]);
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

function printStatement(txs, periodLabel) {
  const account = getAccount(currentAccountId);
  if (!account) return;
  const oldestFirst = [...txs].reverse();
  const table = el("table", {},
    el("thead", {}, el("tr", {}, ["Date", "Description", "Money in", "Money out", "Balance"].map(text => el("th", { scope: "col", text })))),
    el("tbody", {}, oldestFirst.map(t => {
      const credit = t.type === "DEPOSIT" || t.type === "TRANSFER_IN";
      return el("tr", {}, el("td", { text: timeText(t.recordedAt) }), el("td", { text: txTitle(t) + " (#" + t.id + ")" }),
        el("td", { class: "num", text: credit ? moneyText(t.amount) : "" }), el("td", { class: "num", text: credit ? "" : moneyText(t.amount) }),
        el("td", { class: "num", text: moneyText(t.balanceAfter) }));
    })));
  byId("statement").replaceChildren(
    el("div", { class: "st-head" }, el("span", { class: "crest big" }),
      el("div", {}, el("h1", { text: "Finora account statement" }), el("p", { text: "Banking for Daffodil International University students" }))),
    facts([["Account name", account.holderName], ["Account number", acctNo(account.id)], ["Student ID", studentName(profile.username)],
      ["Period", periodLabel], ["Current balance", moneyText(account.balance)], ["Printed", timeText(new Date())]]),
    oldestFirst.length ? table : el("p", { text: "No transactions in this period." }),
    el("p", { class: "fine", text: "Finora is a student project and not an official DIU service. Times are in Dhaka time." }));
  window.print();
}

/* ---------- Profile and updates ---------- */

function renderProfile() {
  byId("profile-accounts").textContent = accounts.length;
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
