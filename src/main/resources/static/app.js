"use strict";

const byId = (id) => document.getElementById(id);
const moneyForm = byId("money-form");
const createForm = byId("create-form");
const dialog = byId("create-dialog");
const select = byId("account-select");
const amountInput = byId("amount");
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
    throw new Error("Connection interrupted. Refresh the accounts to check the balance before retrying.");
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
  byId("refresh").disabled = disabled;
  byId("refresh").lastChild.textContent = busy === "load" ? " Loading…" : " Refresh";
  byId("open-create").disabled = disabled || !loaded;
  byId("create-submit").disabled = disabled;
  byId("create-submit").textContent = busy === "create" ? "Creating…" : "Create account";
  byId("close-create").disabled = disabled;
  select.disabled = !canMove;
  amountInput.disabled = !canMove;
  moneyForm.querySelector("fieldset").disabled = disabled;
  byId("apply").disabled = !canMove || !select.value;
  const deposit = moneyForm.elements.operation.value === "deposit";
  byId("apply").textContent = busy === "money" ? "Saving…" : (deposit ? "Deposit money" : "Withdraw money");
}

function render(selectedId = select.value) {
  const rows = byId("accounts");
  rows.replaceChildren();
  select.replaceChildren(new Option("Select an account", ""));
  let total = 0n;
  for (const account of accounts) {
    const row = rows.insertRow();
    const balance = poisha(account.balance);
    row.insertCell().textContent = account.holderName;
    row.insertCell().textContent = "#" + account.id;
    row.insertCell().textContent = taka(balance);
    select.add(new Option(`#${account.id} · ${account.holderName}`, account.id));
    total += balance;
  }
  select.value = String(selectedId);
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
    const account = await request(`/${select.value}/${operation}`, { amount });
    accounts = accounts.map((item) => item.id === account.id ? account : item);
    render(account.id);
    amountInput.value = "";
    const label = operation === "deposit" ? "Deposit" : "Withdrawal";
    showNotice(`${label} saved. Account #${account.id} now holds ${taka(poisha(account.balance))}.`, false, "money-notice");
  } catch (error) {
    showNotice(error.message, true, "money-notice");
  } finally {
    busy = "";
    updateControls();
  }
});

loadAccounts();
