"use strict";

const moneyForm = byId("money-form");
const moneyLabels = { deposit: "Request deposit", withdraw: "Request withdrawal", transfer: "Transfer money" };
let moneyBusy = false;
let pendingPayment = null;
let canRetryPayment = false;

function setupMoney() {
  moneyBusy = false;
  moneyForm.reset();
  byId("account-select").replaceChildren(new Option("Select an account", ""));
  for (const id of ["amount", "recipient", "account-select"]) fieldError(id, "");
  showNotice("money-notice", "");
  pendingPayment = stored("payment." + profile.username);
  canRetryPayment = false;
  showPaymentRecovery("Check whether your last submission went through.");
  updateMoneyControls();
}

function updateMoneyControls() {
  const selectable = Boolean(accounts.length) && !moneyBusy && !pendingPayment;
  const select = byId("account-select");
  const account = getAccount(select.value);
  const operation = moneyForm.elements.operation.value;
  const transfer = operation === "transfer";
  select.disabled = !selectable;
  byId("account-label").textContent = transfer ? "From account" : "Account";
  byId("source-balance").textContent = account ?
    (accountsStale ? "Last known posted balance " : "Posted balance ") + moneyText(account.balance) : "";
  byId("recipient-field").hidden = !transfer;
  byId("recipient").disabled = !transfer || !selectable;
  byId("amount").disabled = !selectable;
  moneyForm.querySelector("fieldset").disabled = moneyBusy || Boolean(pendingPayment);
  byId("apply").disabled = !selectable;
  byId("apply").textContent = moneyBusy ? "Working…" : moneyLabels[operation];
  byId("money-hint").textContent = transfer ? "Review the destination and amount. The transfer posts when confirmed." :
    operation === "withdraw" ? "Pending withdrawals do not reserve funds. The balance is checked again at approval." :
      "The balance changes after an administrator approves the deposit.";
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

function showPaymentRecovery(message) {
  byId("money-recovery").hidden = !pendingPayment;
  byId("money-recovery-status").textContent = pendingPayment ? message : "";
  byId("check-submission").disabled = moneyBusy;
  byId("retry-submission").hidden = !canRetryPayment;
  byId("retry-submission").disabled = moneyBusy;
}

moneyForm.addEventListener("change", (event) => {
  if (event.target.name === "operation") {
    for (const id of ["recipient", "amount"]) {
      byId(id).value = "";
      fieldError(id, "");
    }
    showNotice("money-notice", "");
  }
  updateMoneyControls();
});
byId("account-select").addEventListener("change", () => {
  fieldError("account-select", "");
  saveView();
});
for (const id of ["recipient", "amount"]) byId(id).addEventListener("input", () => fieldError(id, ""));

moneyForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (moneyBusy || pendingPayment || profile?.role !== "CUSTOMER") return;
  const account = byId("account-select").value;
  const operation = moneyForm.elements.operation.value;
  const transfer = operation === "transfer";
  const amount = normalizedAmount(byId("amount").value);
  const toAccountId = transfer ? referenceNumber(byId("recipient").value) : null;
  for (const id of ["amount", "recipient", "account-select"]) fieldError(id, "");
  showNotice("money-notice", "");

  if (!account) return fieldError("account-select", "Select an account.", true);
  if (transfer && !toAccountId) return fieldError("recipient", "Enter a valid receiving account ID.", true);
  if (transfer && account === toAccountId) return fieldError("recipient", "Choose a different receiving account.", true);
  if (!amount) return fieldError("amount", "Enter a positive decimal such as 1000.50 or 1,000.50.", true);
  byId("amount").value = amount;
  const source = getAccount(account);
  if (operation !== "deposit" && source && !accountsStale && cents(amount) > cents(source.balance)) {
    return fieldError("amount", "This is more than the posted balance of " + moneyText(source.balance) + ".", true);
  }

  const body = transfer ? { amount, toAccountId } : { amount };
  const intent = { key: crypto.randomUUID(), account, operation, body };
  if (!transfer && !accountsStale) {
    await sendPayment(intent);
    return;
  }

  moneyBusy = true;
  updateMoneyControls();
  showNotice("money-notice", transfer ? "Checking the destination and balance…" : "Checking the selected balance…");
  try {
    if (transfer) {
      const preview = await postJson(`/api/accounts/${account}/transfer-preview`, body, { readOnly: true });
      showNotice("money-notice", "");
      openConfirmation({
        title: "Review transfer",
        rows: [
          ["From", `${preview.senderName} · #${preview.senderId}`],
          ["To", preview.recipientLabel === "Finora account #" + preview.recipientId ?
            preview.recipientLabel : `${preview.recipientLabel} · #${preview.recipientId}`],
          ["Amount", moneyText(preview.amount)], ["Balance after transfer", moneyText(preview.balanceAfter)]
        ],
        description: "Compare the destination ID with the one the recipient shared. Confirm to post the transfer.",
        label: "Confirm transfer",
        action: () => sendPayment(intent)
      });
    } else {
      await api("/api/accounts/" + account);
      showNotice("money-notice", "");
    }
  } catch (error) {
    if (transfer && error.status === 404 && error.message.startsWith("Receiving account")) {
      moneyBusy = false;
      updateMoneyControls();
      showNotice("money-notice", "");
      fieldError("recipient", error.message, true);
    } else if (error.status === 409) {
      showNotice("money-notice", "");
      fieldError("amount", error.message, true);
    } else {
      showNotice("money-notice", error.message, true);
    }
    return;
  } finally {
    moneyBusy = false;
    updateMoneyControls();
  }

  if (!transfer && profile) await sendPayment(intent);
});

// Turns "1500.5" into 150050 so two amounts can be compared exactly.
function cents(decimal) {
  const [whole, fraction = ""] = String(decimal).split(".");
  return BigInt(whole + fraction.padEnd(2, "0"));
}

function paymentStorage(value, username = profile.username) {
  pendingPayment = value;
  saveStored("payment." + username, value);
}

async function sendPayment(intent) {
  if (moneyBusy || !profile) return false;
  const username = profile.username;
  const wasPending = pendingPayment?.key === intent.key;
  canRetryPayment = false;
  paymentStorage(intent);
  moneyBusy = true;
  updateMoneyControls();
  showPaymentRecovery("Sending submission…");
  try {
    const receipt = await postJson(`/api/accounts/${intent.account}/${intent.operation}`, intent.body, {
      headers: { "Idempotency-Key": intent.key }
    });
    paymentComplete(intent, receipt);
    return true;
  } catch (error) {
    const unknown = error.uncertain || (wasPending && (error.status === 0 || error.status === 401 || error.status === 403));
    if (profile?.username !== username) {
      // Signed out mid-send. A plain 401 means the server never ran it, so forget the draft.
      if (!unknown) saveStored("payment." + username, null);
      return true;
    }
    if (unknown) {
      showNotice("money-notice", "");
      showPaymentRecovery(error.message + " Check whether this submission went through.");
      return true;
    }
    paymentStorage(null);
    showPaymentRecovery("");
    showNotice(confirmationDialog.open ? "confirm-notice" : "money-notice", error.message, true);
    return false;
  } finally {
    if (profile?.username === username) {
      moneyBusy = false;
      byId("check-submission").disabled = false;
      byId("retry-submission").disabled = false;
      updateMoneyControls();
    }
  }
}

function paymentComplete(intent, receipt) {
  paymentStorage(null);
  showPaymentRecovery("");
  byId("amount").value = byId("recipient").value = "";
  if (intent.operation === "transfer") {
    showNotice("money-notice",
      `Transferred ${moneyText(receipt.amount)} to account #${receipt.recipientId}. Source balance after transfer ${moneyText(receipt.sender.balance)}.`,
      false, `View transaction #${receipt.transactionId}`, () => openHistory(intent.account, receipt.transactionId));
    loadAccounts();
  } else {
    showNotice("money-notice", `Request #${receipt.id} recorded. The current filters may hide it.`,
      false, "View new request", () => viewRequest(receipt.id));
    loadRequests();
  }
}

byId("check-submission").addEventListener("click", async () => {
  if (moneyBusy || !pendingPayment) return;
  const intent = pendingPayment;
  const username = profile.username;
  moneyBusy = true;
  canRetryPayment = false;
  showPaymentRecovery("Checking whether this went through…");
  updateMoneyControls();
  try {
    const receipt = await api("/api/accounts/submissions/" + intent.key);
    paymentComplete(intent, receipt);
  } catch (error) {
    if (profile?.username !== username) return;
    canRetryPayment = error.status === 404;
    showPaymentRecovery(canRetryPayment ?
      "No result has been saved yet. You can retry the same submission with its original reference." : error.message);
  } finally {
    if (profile?.username === username) {
      moneyBusy = false;
      byId("check-submission").disabled = false;
      byId("retry-submission").disabled = false;
      updateMoneyControls();
    }
  }
});

byId("retry-submission").addEventListener("click", () => {
  if (moneyBusy || !pendingPayment || !canRetryPayment) return;
  const intent = pendingPayment;
  const rows = [["Source account", "#" + intent.account], ["Amount", moneyText(intent.body.amount)]];
  if (intent.body.toAccountId) rows.push(["Recipient account", "#" + intent.body.toAccountId]);
  openConfirmation({
    title: "Retry " + moneyLabels[intent.operation].toLowerCase(),
    rows,
    description: "Finora will use the original submission reference and return the saved result if it already went through.",
    label: "Confirm retry",
    action: () => sendPayment(intent)
  });
});

confirmationDialog.addEventListener("close", () => {
  if (pendingPayment && profile?.role === "CUSTOMER") byId("check-submission").focus();
});
