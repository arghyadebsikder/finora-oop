"use strict";

const byId = (id) => document.getElementById(id);
const moneyForm = byId("money-form");
const createForm = byId("create-form");
const dialog = byId("create-dialog");
const select = byId("account-select");
const recipient = byId("recipient");
const historyAccount = byId("history-account");
const amountInput = byId("amount");
const actionLabels = { deposit: "Deposit money", withdraw: "Withdraw money", transfer: "Transfer money" };
const historyLabels = { DEPOSIT: "Deposit", WITHDRAWAL: "Withdrawal", TRANSFER_OUT: "Transfer sent", TRANSFER_IN: "Transfer received" };
let historyRequest = 0;
let accounts = [];
let loaded = false;
let busy = "";

async function request(path, body) {
  const options = body === undefined ? {} : {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  };
  let response;
  try {
    response = await fetch("/api/accounts" + path, options);
  } catch {
    throw new Error("Connection interrupted. Refresh the accounts and check transaction history before retrying.");
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.message || `The server returned HTTP ${response.status}. Refresh and try again.`);
  }
  return response.json();
}

// The API sends two decimal places. Add integer poisha to keep totals exact.
function poisha(balance) {
  return BigInt(balance.replace(".", ""));
}

function taka(minorUnits) {
  const whole = (minorUnits / 100n).toLocaleString("en-BD");
  const fraction = (minorUnits % 100n).toString().padStart(2, "0");
  return `৳${whole}.${fraction}`;
}

function showNotice(message, isError = false, target = "notice") {
  const notice = byId(target);
  notice.classList.toggle("error", isError);
  notice.textContent = message;
}

function updateControls() {
  const disabled = Boolean(busy);
  const canMove = loaded && accounts.length > 0 && !disabled;
  const operation = moneyForm.elements.operation.value;
  const transferring = operation === "transfer";
  byId("refresh").disabled = disabled;
  byId("refresh").lastChild.textContent = busy === "load" ? " Loading…" : " Refresh";
  byId("open-create").disabled = disabled || !loaded;
  byId("create-submit").disabled = disabled;
  byId("create-submit").textContent = busy === "create" ? "Creating…" : "Create account";
  byId("close-create").disabled = disabled;
  select.disabled = !canMove;
  byId("account-label").textContent = transferring ? "From account" : "Account";
  byId("recipient-field").hidden = !transferring;
  byId("transfer-hint").hidden = accounts.length >= 2;
  recipient.disabled = !transferring || !canMove || !select.value || accounts.length < 2;
  amountInput.disabled = !canMove;
  moneyForm.querySelector("fieldset").disabled = disabled;
  byId("apply").disabled = !canMove || !select.value || (transferring && !recipient.value);
  byId("apply").textContent = busy === "money" ? "Saving…" : actionLabels[operation];
}

function updateRecipients() {
  const previous = recipient.value;
  recipient.replaceChildren(new Option("Select a recipient", ""));
  for (const account of accounts) {
    if (String(account.id) !== select.value) {
      recipient.add(new Option(`#${account.id} · ${account.holderName}`, account.id));
    }
  }
  if (previous && previous !== select.value) recipient.value = previous;
}

async function loadHistory() {
  // A slow response for a previously selected account must not replace the current one.
  const requestNumber = ++historyRequest;
  const rows = byId("history-rows");
  const status = byId("history-status");
  const table = rows.closest(".history-table");
  rows.replaceChildren();
  table.hidden = true;
  if (!historyAccount.value) {
    status.textContent = "Choose an account to see its transactions.";
    return;
  }
  status.textContent = "Loading transactions…";
  try {
    const entries = await request(`/${historyAccount.value}/transactions`);
    if (requestNumber !== historyRequest) return;
    for (const entry of entries) {
      const row = rows.insertRow();
      const kind = row.insertCell();
      kind.textContent = historyLabels[entry.type];
      const detail = document.createElement("small");
      detail.textContent = `#${entry.id}`;
      if (entry.otherAccountId != null) {
        const direction = entry.type === "TRANSFER_OUT" ? "to" : "from";
        detail.textContent += ` · ${direction} account #${entry.otherAccountId}`;
      }
      kind.append(detail);
      row.insertCell().textContent = new Date(entry.recordedAt).toLocaleString();
      const credit = entry.type === "DEPOSIT" || entry.type === "TRANSFER_IN";
      const amount = row.insertCell();
      amount.textContent = (credit ? "+" : "−") + taka(poisha(entry.amount));
      amount.classList.toggle("credit", credit);
      row.insertCell().textContent = taka(poisha(entry.balanceAfter));
    }
    status.textContent = entries.length ? "" : "No transactions recorded for this account yet.";
    table.hidden = !entries.length;
  } catch (error) {
    if (requestNumber === historyRequest) status.textContent = `History unavailable. ${error.message}`;
  }
}

function render(selectedId = select.value) {
  const previousHistoryId = historyAccount.value;
  const rows = byId("accounts");
  rows.replaceChildren();
  select.replaceChildren(new Option("Select an account", ""));
  historyAccount.replaceChildren();
  let total = 0n;
  for (const account of accounts) {
    const row = rows.insertRow();
    const balance = poisha(account.balance);
    row.insertCell().textContent = account.holderName;
    row.insertCell().textContent = "#" + account.id;
    row.insertCell().textContent = taka(balance);
    select.add(new Option(`#${account.id} · ${account.holderName}`, account.id));
    historyAccount.add(new Option(`#${account.id} · ${account.holderName}`, account.id));
    total += balance;
  }
  select.value = String(selectedId);
  if (accounts.some((account) => String(account.id) === previousHistoryId)) {
    historyAccount.value = previousHistoryId;
  }
  historyAccount.disabled = accounts.length === 0;
  updateRecipients();
  loadHistory();
  byId("total").textContent = taka(total);
  byId("count").textContent = accounts.length;
  byId("empty").hidden = accounts.length > 0;
  byId("empty-title").textContent = "No accounts yet";
  byId("empty-detail").textContent = "Choose Create account to add the first account holder.";
  updateControls();
}

async function loadAccounts() {
  busy = "load";
  updateControls();
  try {
    accounts = await request("");
    loaded = true;
    render();
    showNotice("");
    showNotice("", false, "money-notice");
  } catch (error) {
    if (!loaded) {
      byId("empty-title").textContent = "Accounts unavailable";
      byId("history-status").textContent = "Refresh the accounts to load transaction history.";
      byId("empty-detail").textContent = "Start Finora and choose Refresh.";
    }
    showNotice(error.message, true);
  } finally {
    busy = "";
    updateControls();
  }
}

byId("refresh").addEventListener("click", loadAccounts);
byId("open-create").addEventListener("click", () => {
  byId("create-error").textContent = "";
  createForm.reset();
  dialog.showModal();
});
byId("close-create").addEventListener("click", () => dialog.close());
dialog.addEventListener("cancel", (event) => {
  if (busy === "create") event.preventDefault();
});

createForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy) return;
  busy = "create";
  updateControls();
  byId("create-error").textContent = "";
  try {
    const account = await request("", { holderName: byId("holder-name").value.trim() });
    accounts.push(account);
    render(account.id);
    dialog.close();
    showNotice("", false, "money-notice");
    showNotice(`Account #${account.id} created for ${account.holderName}.`);
  } catch (error) {
    byId("create-error").textContent = error.message;
  } finally {
    busy = "";
    updateControls();
  }
});

select.addEventListener("change", updateRecipients);
historyAccount.addEventListener("change", loadHistory);
moneyForm.addEventListener("change", updateControls);
moneyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (busy || !select.value) return;
  const operation = moneyForm.elements.operation.value;
  const amount = amountInput.value.trim();
  showNotice("");
  if (Number(amount) <= 0) {
    showNotice("Enter an amount greater than zero.", true, "money-notice");
    amountInput.focus();
    return;
  }
  busy = "money";
  updateControls();
  try {
    const body = { amount };
    if (operation === "transfer") body.toAccountId = Number(recipient.value);
    const result = await request(`/${select.value}/${operation}`, body);
    let message;
    if (operation === "transfer") {
      accounts = accounts.map((item) => {
        if (item.id === result.sender.id) return result.sender;
        if (item.id === result.recipient.id) return result.recipient;
        return item;
      });
      message = `Transfer saved from account #${result.sender.id} to #${result.recipient.id}.`;
    } else {
      accounts = accounts.map((item) => item.id === result.id ? result : item);
      const label = operation === "deposit" ? "Deposit" : "Withdrawal";
      message = `${label} saved. Account #${result.id} now holds ${taka(poisha(result.balance))}.`;
    }
    render();
    amountInput.value = "";
    showNotice(message, false, "money-notice");
  } catch (error) {
    showNotice(error.message, true, "money-notice");
  } finally {
    busy = "";
    updateControls();
  }
});

loadAccounts();
