"use strict";

const historyLabels = { DEPOSIT: "Deposit", WITHDRAWAL: "Withdrawal", TRANSFER_OUT: "Transfer sent", TRANSFER_IN: "Transfer received" };
const dhakaTime = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Dhaka", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
  timeZoneName: "short"
});

let accounts = [];
let accountsLoaded = false;
let accountLoading = false;
let accountsAt = null;
let accountsStale = true;
let accountRead = 0;
let historyRead = 0;
let historyPage = 0;
let historyDisplayedFor = "";
let preferredLedger = "";
let preferredSource = "";
let lastBackgroundRefresh = 0;
let detailsId = "";
let detailsRead = 0;
let creating = false;
let confirmationAction = null;
let confirming = false;

function moneyText(decimal) {
  const [whole, fraction = "00"] = String(decimal).split(".");
  return "৳" + BigInt(whole).toLocaleString("en-BD") + "." + fraction.padEnd(2, "0");
}

function timeText(value) {
  return dhakaTime.format(new Date(value));
}

function timeElement(value) {
  const time = document.createElement("time");
  time.dateTime = value;
  time.textContent = timeText(value);
  return time;
}

function digits(text) {
  return text.trim().replace(/[০-৯]/g, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
}

function referenceNumber(text) {
  const value = digits(text).replace(/^#\s*/, "");
  if (!/^\d{1,19}$/.test(value)) return "";
  const number = BigInt(value);
  return number > 0n && number <= 9223372036854775807n ? number.toString() : "";
}

function stored(key) {
  try {
    return JSON.parse(sessionStorage.getItem("finora." + key));
  } catch {
    return null;
  }
}

function saveStored(key, value) {
  try {
    if (value === null) sessionStorage.removeItem("finora." + key);
    else sessionStorage.setItem("finora." + key, JSON.stringify(value));
  } catch {
    // The workspace also runs when browser storage is unavailable.
  }
}

function showNotice(id, message, error = false, actionLabel, action) {
  const notice = byId(id);
  notice.classList.toggle("error", error);
  notice.textContent = message;
  if (actionLabel) {
    const link = document.createElement("button");
    link.type = "button";
    link.className = "text-button notice-action";
    link.textContent = actionLabel;
    link.addEventListener("click", action);
    notice.append(link);
  }
}

function fillDetails(id, pairs) {
  const list = byId(id);
  list.replaceChildren();
  for (const [label, value] of pairs) {
    const item = document.createElement("div");
    const name = document.createElement("dt");
    const text = document.createElement("dd");
    name.textContent = label;
    text.append(value);
    item.append(name, text);
    list.append(item);
  }
}

function focusPanel(id) {
  const section = byId(id);
  const heading = section.querySelector("h2");
  heading.focus({ preventScroll: true });
  section.scrollIntoView({ block: "start" });
}

function pageDescription(result, noun) {
  const first = result.page * result.size + 1;
  const last = first + result.items.length - 1;
  const range = first === last ? String(first) : `${first}–${last}`;
  return `Showing ${range} of ${result.total} ${noun}${result.total === 1 ? "" : "s"}.`;
}

function setPager(prefix, result) {
  byId(prefix + "-pager").hidden = result.pages < 2;
  byId(prefix + "-page").textContent = `Page ${result.page + 1} of ${result.pages}`;
  byId(prefix + "-prev").disabled = result.page === 0;
  byId(prefix + "-next").disabled = result.page + 1 >= result.pages;
}

function cell(row, label, value, className = "") {
  const td = row.insertCell();
  td.className = className;
  const mobileLabel = document.createElement("span");
  mobileLabel.className = "cell-label";
  mobileLabel.setAttribute("aria-hidden", "true");
  mobileLabel.textContent = label;
  const displayValue = document.createElement("span");
  displayValue.className = "cell-value";
  displayValue.append(value);
  td.append(mobileLabel, displayValue);
  return td;
}

function getAccount(id) {
  return accounts.find(account => String(account.id) === String(id));
}

function replaceAccount(updated) {
  const existing = getAccount(updated.id);
  if (existing) Object.assign(existing, updated);
  else accounts.push(updated);
}

function saveView() {
  if (!profile || !accountsLoaded) return;
  saveStored("view." + profile.username, {
    search: byId("search").value, balance: byId("balance-filter").value, owner: byId("owner-filter").value,
    moneySource: byId("account-select").value,
    historyAccount: byId("history-account").value, historyType: byId("history-filter").value,
    historyReference: byId("history-reference").value, historyFrom: byId("history-from").value,
    historyThrough: byId("history-through").value, requestSearch: byId("request-search").value,
    requestStatus: byId("request-status-filter").value, requestType: byId("request-type-filter").value,
    requestOrder: byId("request-order").value
  });
}

function renderDirectory() {
  const admin = profile?.role === "ADMIN";
  const query = byId("search").value.trim().toLowerCase();
  const number = referenceNumber(query);
  const balance = byId("balance-filter").value;
  const owner = byId("owner-filter").value;
  const matches = accounts.filter(account => {
    const nameMatch = account.holderName.toLowerCase().includes(query);
    const ownerMatch = admin && account.ownerUsername?.toLowerCase().includes(query);
    const idMatch = String(account.id) === number;
    const funded = BigInt(account.balance.replace(".", "")) > 0n;
    return (nameMatch || ownerMatch || idMatch) &&
      (balance === "all" || funded === (balance === "funded")) &&
      (owner !== "unassigned" || account.ownerUsername === null);
  });

  const rows = byId("accounts");
  const focusedAccount = rows.contains(document.activeElement) ? document.activeElement.dataset.accountId : null;
  rows.replaceChildren();
  for (const account of matches) {
    const row = rows.insertRow();
    const open = document.createElement("button");
    open.type = "button";
    open.className = "account-link";
    open.textContent = account.holderName;
    open.dataset.accountId = account.id;
    open.setAttribute("aria-label", `Details for ${account.holderName}, account ${account.id}`);
    open.addEventListener("click", () => openDetails(account.id));
    cell(row, "Account holder", open);
    cell(row, "Account ID", "#" + account.id);
    if (admin) cell(row, "Owner", account.ownerUsername || "Unassigned");
    cell(row, "Balance", moneyText(account.balance), "amount-value");
  }

  byId("account-table").hidden = !matches.length;
  byId("empty").hidden = Boolean(matches.length);
  byId("empty-title").textContent = accounts.length ? "No matching accounts" : "No accounts yet";
  byId("empty-detail").textContent = accounts.length ? "Try another search or clear the filters." :
    admin ? "Accounts appear when customers open them." : "Choose Create account to open your first account.";
  byId("clear-accounts").hidden = !(query || balance !== "all" || owner !== "all");
  byId("account-results").textContent = `Showing ${matches.length} of ${accounts.length} account${accounts.length === 1 ? "" : "s"}.`;
  if (focusedAccount) {
    const button = [...rows.querySelectorAll("button")].find(element => element.dataset.accountId === focusedAccount);
    (button || byId("search")).focus({ preventScroll: true });
  }
}

function renderAccounts({ source = byId("account-select").value, ledger = byId("history-account").value } = {}) {
  renderDirectory();
  const money = byId("account-select");
  const history = byId("history-account");
  money.replaceChildren(new Option("Select an account", ""));
  history.replaceChildren(new Option("Select an account", ""));
  let total = 0n;
  for (const account of accounts) {
    const label = `#${account.id} · ${account.holderName}`;
    money.add(new Option(label, account.id));
    history.add(new Option(label, account.id));
    total += BigInt(account.balance.replace(".", ""));
  }
  const wanted = getAccount(source) ? source : preferredSource;
  money.value = getAccount(wanted) ? wanted : accounts.length === 1 ? String(accounts[0].id) : "";
  history.value = getAccount(ledger) ? ledger : accounts.length ? String(accounts[0].id) : "";
  history.disabled = !accounts.length;
  const whole = total / 100n;
  byId("total").textContent = moneyText(whole + "." + (total % 100n).toString().padStart(2, "0"));
  byId("count").textContent = accounts.length;
  updateMoneyControls();
}

async function loadAccounts(ledger = preferredLedger || byId("history-account").value) {
  const read = ++accountRead;
  if (!profile) return;
  accountLoading = true;
  byId("retry-accounts").hidden = true;
  byId("refresh-label").textContent = "Refreshing accounts…";
  byId("account-freshness").textContent = "Checking account balances…";
  let refreshed = false;
  try {
    const next = await api("/api/accounts");
    if (read !== accountRead || !profile) return;
    accounts = next;
    accountsLoaded = true;
    accountsAt = new Date().toISOString();
    accountsStale = false;
    renderAccounts({ ledger });
    preferredLedger = "";
    preferredSource = "";
    byId("account-freshness").textContent = "Updated " + timeText(accountsAt);
    byId("account-freshness").classList.remove("stale");
    refreshed = true;
    saveView();
  } catch (error) {
    if (read !== accountRead || !profile) return;
    byId("retry-accounts").hidden = false;
    byId("account-freshness").classList.add("stale");
    byId("account-freshness").textContent = accountsAt ?
      "Could not refresh. Showing balances from " + timeText(accountsAt) : "Account balances unavailable.";
    accountsStale = true;
    if (!accountsLoaded) {
      byId("empty-title").textContent = "Accounts unavailable";
      byId("empty-detail").textContent = error.message;
    }
  } finally {
    if (read === accountRead) {
      accountLoading = false;
      byId("refresh-label").textContent = "Refresh dashboard";
      updateMoneyControls();
    }
  }
  if (refreshed) await loadHistory();
}

async function loadHistory() {
  const read = ++historyRead;
  if (!profile) return;
  const account = getAccount(byId("history-account").value);
  const context = byId("history-context");
  const status = byId("history-status");
  const table = byId("history-table");
  const refresh = byId("refresh-history");
  const entered = byId("history-reference").value.trim();
  const reference = referenceNumber(entered);
  const from = byId("history-from").value;
  const through = byId("history-through").value;
  context.textContent = account ? `For ${account.holderName} · Account #${account.id} · Dhaka time` : "Choose an account";
  status.classList.remove("stale");
  fieldError("history-reference", "");
  if (!account || String(account.id) !== historyDisplayedFor) {
    table.hidden = true;
    byId("history-pager").hidden = true;
  }
  if (!account) {
    status.textContent = "No account selected.";
    refresh.disabled = true;
    return;
  }
  refresh.disabled = false;
  if (entered && !reference) {
    fieldError("history-reference", "Enter a valid transaction number.", true);
    return;
  }
  if (from && through && from > through) {
    status.textContent = "Choose an end date on or after the start date.";
    status.classList.add("stale");
    return;
  }

  const query = new URLSearchParams({ page: historyPage });
  for (const [key, value] of Object.entries({ reference, from, through, type: byId("history-filter").value })) {
    if (value) query.set(key, value);
  }
  status.textContent = "Updating transaction history…";
  refresh.disabled = true;
  try {
    const result = await api(`/api/accounts/${account.id}/transactions/page?${query}`);
    if (read !== historyRead || !profile) return;
    if (!result.items.length && result.pages && historyPage >= result.pages) {
      historyPage = result.pages - 1;
      return loadHistory();
    }
    historyDisplayedFor = String(account.id);
    const rows = byId("history-rows");
    rows.replaceChildren();
    for (const entry of result.items) {
      const row = rows.insertRow();
      const kind = document.createElement("span");
      kind.textContent = historyLabels[entry.type];
      const detail = document.createElement("small");
      detail.textContent = "#" + entry.id;
      if (entry.otherAccountId !== null) {
        const direction = entry.type === "TRANSFER_OUT" ? "to" : "from";
        detail.textContent += ` · ${direction} account #${entry.otherAccountId}`;
      }
      kind.append(detail);
      cell(row, "Transaction", kind);
      cell(row, "Date and time", timeElement(entry.recordedAt));
      const credit = entry.type === "DEPOSIT" || entry.type === "TRANSFER_IN";
      cell(row, "Amount", (credit ? "+" : "−") + moneyText(entry.amount), credit ? "credit amount-value" : "amount-value");
      cell(row, "Balance before", moneyText(entry.balanceBefore), "amount-value");
      cell(row, "Balance after", moneyText(entry.balanceAfter), "amount-value");
    }
    table.hidden = !result.items.length;
    setPager("history", result);
    status.textContent = result.items.length ? pageDescription(result, "transaction") : "No transactions match this view.";
  } catch (error) {
    if (read === historyRead && profile) {
      status.textContent = "History could not refresh. " + error.message;
      status.classList.add("stale");
    }
  } finally {
    if (read === historyRead) refresh.disabled = false;
  }
}

function searchHistory() {
  historyPage = 0;
  byId("history-note").textContent = "";
  saveView();
  return loadHistory();
}

function clearHistoryFilters() {
  for (const id of ["history-filter", "history-reference", "history-from", "history-through"]) byId(id).value = "";
}

async function openHistory(accountId, transactionId) {
  if (!getAccount(accountId)) await loadAccounts(String(accountId));
  if (!getAccount(accountId) || !profile) {
    showNotice("notice", "Finora could not open the selected account history. Refresh the accounts and try again.", true);
    return;
  }
  byId("history-account").value = String(accountId);
  clearHistoryFilters();
  if (transactionId != null) byId("history-reference").value = "#" + transactionId;
  searchHistory();
  if (transactionId != null) byId("history-note").textContent = `Filters set to transaction #${transactionId}.`;
  focusPanel("history-panel");
}

function refreshWorkspace() {
  return Promise.all([loadAccounts(), loadRequests()]);
}

function setupDashboard() {
  const admin = profile.role === "ADMIN";
  const prefs = stored("view." + profile.username) || {};
  accounts = [];
  accountsLoaded = false;
  accountsAt = null;
  accountsStale = true;
  accountRead++;
  historyRead++;
  historyPage = 0;
  historyDisplayedFor = "";
  preferredLedger = prefs.historyAccount || "";
  preferredSource = prefs.moneySource || "";
  byId("accounts").replaceChildren();
  byId("account-table").hidden = true;
  byId("account-results").textContent = "";
  byId("empty").hidden = false;
  byId("empty-title").textContent = "Loading accounts…";
  byId("empty-detail").textContent = "";
  byId("clear-accounts").hidden = true;
  byId("history-rows").replaceChildren();
  byId("history-table").hidden = true;
  byId("history-pager").hidden = true;
  byId("history-account").replaceChildren(new Option("Select an account", ""));
  byId("history-context").textContent = "Choose an account";
  byId("history-status").textContent = "";
  byId("history-note").textContent = "";
  byId("total").textContent = byId("count").textContent = "—";
  byId("account-freshness").classList.remove("stale");
  byId("search").value = prefs.search || "";
  byId("balance-filter").value = prefs.balance || "all";
  byId("owner-filter").value = admin ? prefs.owner || "all" : "all";
  byId("history-filter").value = prefs.historyType || "";
  byId("history-reference").value = prefs.historyReference || "";
  byId("history-from").value = prefs.historyFrom || "";
  byId("history-through").value = prefs.historyThrough || "";
  const desk = byId("account-desk");
  if (admin) desk.before(byId("requests-panel"));
  else desk.append(byId("requests-panel"));
  desk.classList.toggle("monitoring", admin);
  byId("dashboard-title").textContent = admin ? "Admin overview" : "Account overview";
  byId("summary-scope").textContent = admin ? "Across all accounts" : "Across your accounts";
  byId("requests-title").textContent = admin ? "Request queue" : "My requests";
  for (const id of ["open-create", "movement-panel", "money-link", "use-account"]) byId(id).hidden = admin;
  for (const id of ["owner-column", "owner-filter-label"]) byId(id).hidden = !admin;
  showNotice("notice", "");
  setupMoney();
  setupRequests(prefs);
  loadAccounts(prefs.historyAccount);
  loadRequests();
}

function refreshOnReturn() {
  if (!profile || document.visibilityState !== "visible" || document.querySelector("dialog[open]")) return;
  if (Date.now() - lastBackgroundRefresh < 1500) return;
  lastBackgroundRefresh = Date.now();
  refreshWorkspace();
}

window.addEventListener("focus", refreshOnReturn);
document.addEventListener("visibilitychange", refreshOnReturn);
for (const link of document.querySelectorAll(".section-nav a")) {
  link.addEventListener("click", (event) => {
    event.preventDefault();
    focusPanel(link.hash.slice(1));
  });
}
byId("refresh").addEventListener("click", refreshWorkspace);
byId("retry-accounts").addEventListener("click", () => loadAccounts());
for (const id of ["search", "balance-filter", "owner-filter"]) {
  byId(id).addEventListener(id === "search" ? "input" : "change", () => {
    if (accountsLoaded) renderDirectory();
    saveView();
  });
}
byId("clear-accounts").addEventListener("click", () => {
  byId("search").value = "";
  byId("balance-filter").value = byId("owner-filter").value = "all";
  renderDirectory();
  saveView();
  byId("search").focus();
});
byId("history-filters").addEventListener("submit", (event) => {
  event.preventDefault();
  searchHistory();
});
for (const id of ["history-account", "history-filter"]) byId(id).addEventListener("change", searchHistory);
byId("history-reference").addEventListener("input", () => fieldError("history-reference", ""));
for (const id of ["history-reference", "history-from", "history-through"]) byId(id).addEventListener("change", saveView);
byId("clear-history").addEventListener("click", () => {
  clearHistoryFilters();
  searchHistory();
});
byId("refresh-history").addEventListener("click", loadHistory);
byId("history-prev").addEventListener("click", () => { historyPage--; loadHistory(); });
byId("history-next").addEventListener("click", () => { historyPage++; loadHistory(); });

const createDialog = byId("create-dialog");
byId("open-create").addEventListener("click", () => {
  byId("create-form").reset();
  byId("create-error").textContent = "";
  fieldError("holder-name", "");
  createDialog.showModal();
});
byId("close-create").addEventListener("click", () => createDialog.close());
byId("holder-name").addEventListener("input", () => fieldError("holder-name", ""));
byId("create-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (creating) return;
  const holderName = byId("holder-name").value.trim();
  if (!holderName) {
    fieldError("holder-name", "Enter an account holder name.", true);
    return;
  }
  creating = true;
  byId("create-submit").disabled = true;
  byId("create-error").textContent = "";
  try {
    const account = await postJson("/api/accounts", { holderName });
    createDialog.close();
    replaceAccount(account);
    renderAccounts({ source: String(account.id) });
    showNotice("notice", `Account #${account.id} created for ${account.holderName}.`,
      false, "View its history", () => openHistory(account.id));
  } catch (error) {
    byId("create-error").textContent = error.uncertain ? error.message + " Refresh accounts before trying again." : error.message;
  } finally {
    creating = false;
    byId("create-submit").disabled = false;
  }
});

const detailsDialog = byId("details-dialog");
async function openDetails(id, assignedOwner) {
  detailsId = String(id);
  const read = ++detailsRead;
  byId("detail-body").hidden = true;
  byId("retry-details").hidden = true;
  byId("owner-form").reset();
  fieldError("owner-name", "");
  byId("detail-status").className = "hint";
  byId("detail-status").textContent = "Loading account…";
  if (!detailsDialog.open) {
    detailsDialog.showModal();
    byId("details-title").focus();
  }
  try {
    const data = await api("/api/accounts/" + id);
    if (read !== detailsRead || !detailsDialog.open) return;
    fillDetails("detail-values", [
      ["Account holder", data.holderName], ["Account ID", "#" + data.id],
      ["Current balance", moneyText(data.balance)], ["Owner login", data.ownerUsername || "Unassigned"]
    ]);
    byId("owner-form").hidden = !data.canAssignOwner;
    byId("detail-body").hidden = false;
    byId("detail-status").textContent = "";
    if (assignedOwner) {
      byId("detail-status").className = "notice";
      showNotice("detail-status", "Owner assigned to " + assignedOwner + ".");
      byId("details-title").focus();
    }
  } catch (error) {
    if (read !== detailsRead || !detailsDialog.open) return;
    byId("detail-status").className = "notice";
    showNotice("detail-status", "Could not load account details. " + error.message, true);
    byId("retry-details").hidden = false;
  }
}

byId("close-details").addEventListener("click", () => detailsDialog.close());
byId("retry-details").addEventListener("click", () => openDetails(detailsId));
byId("copy-account").addEventListener("click", async () => {
  const reference = "#" + detailsId;
  try {
    await navigator.clipboard.writeText(reference);
    byId("detail-status").className = "notice";
    showNotice("detail-status", "Copied account ID " + reference + ".");
  } catch {
    const value = byId("detail-values").querySelector("div:nth-child(2) dd");
    const selection = window.getSelection();
    selection.selectAllChildren(value);
    byId("detail-status").className = "hint";
    showNotice("detail-status", "The account ID is selected. Use your browser’s copy action.");
  }
});
byId("view-account-history").addEventListener("click", () => {
  detailsDialog.close();
  openHistory(detailsId);
});
byId("use-account").addEventListener("click", () => {
  byId("account-select").value = detailsId;
  detailsDialog.close();
  updateMoneyControls();
  focusPanel("movement-panel");
});
byId("owner-name").addEventListener("input", () => fieldError("owner-name", ""));
byId("owner-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const id = detailsId;
  const username = byId("owner-name").value.trim();
  const previewButton = byId("preview-owner");
  previewButton.disabled = true;
  try {
    const preview = await postJson(`/api/accounts/${id}/owner-preview`, { username }, { readOnly: true });
    if (!detailsDialog.open || id !== detailsId) return;
    openConfirmation({
      title: "Confirm account owner",
      rows: [["Account", `${preview.accountHolder} · #${id}`], ["Customer login", preview.username]],
      description: "This customer will be able to access the account. A linked customer account cannot be reassigned here.",
      label: "Assign owner",
      action: async () => {
        const result = await postJson(`/api/accounts/${id}/owner`, { username: preview.username });
        confirmationDialog.close();
        await openDetails(id, result.ownerUsername);
        loadAccounts();
      }
    });
  } catch (error) {
    if (detailsDialog.open && id === detailsId) fieldError("owner-name", error.message, true);
  } finally {
    previewButton.disabled = false;
  }
});

const confirmationDialog = byId("confirm-dialog");
function openConfirmation({ title, rows, description = "", label, action, back = "Back to edit" }) {
  confirmationAction = action;
  byId("confirm-title").textContent = title;
  byId("confirm-description").textContent = description;
  fillDetails("confirm-values", rows);
  byId("confirm-action").hidden = !action;
  byId("confirm-action").textContent = label || "";
  byId("back-confirm").textContent = action ? back : "Close";
  showNotice("confirm-notice", "");
  confirmationDialog.showModal();
  byId("confirm-title").focus();
}

for (const id of ["close-confirm", "back-confirm"]) byId(id).addEventListener("click", () => confirmationDialog.close());
confirmationDialog.addEventListener("cancel", (event) => { if (confirming) event.preventDefault(); });
byId("confirm-action").addEventListener("click", async () => {
  if (confirming || !confirmationAction) return;
  confirming = true;
  const controls = ["close-confirm", "back-confirm", "confirm-action"].map(byId);
  controls.forEach(control => { control.disabled = true; });
  showNotice("confirm-notice", "Saving…");
  try {
    if (await confirmationAction() !== false && confirmationDialog.open) confirmationDialog.close();
  } catch (error) {
    showNotice("confirm-notice", error.uncertain ? error.message + " Check the current status before trying again." : error.message, true);
  } finally {
    confirming = false;
    controls.forEach(control => { control.disabled = false; });
  }
});
