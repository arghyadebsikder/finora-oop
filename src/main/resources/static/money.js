"use strict";

/* money.js: Send money (who, amount, review, receipt) and Add money / Cash out. */

const sendFlow = { step: "who", to: "", toLabel: "", amount: "", preview: null, busy: false };
const SEND_STEPS = {
  who: { id: "send-who", title: "Send money", text: "Step 1 of 3 · Who", bar: 33 },
  amount: { id: "send-amount-step", title: "How much?", text: "Step 2 of 3 · Amount", bar: 66 },
  review: { id: "send-review", title: "Review and send", text: "Step 3 of 3 · Review", bar: 100 },
  done: { id: "send-done", title: "Done", text: "", bar: 100 }
};
const QUICK_AMOUNTS = [100, 500, 1000, 2000];
const MONEY_AMOUNTS = [500, 1000, 2000, 5000];
let moneyMode = "add";
let moneyBusy = false;

const amountInput = (n) => moneyText(n + ".00").slice(1);

function amountChips(container, values, input, after) {
  container.replaceChildren(...values.map(value => el("button", { type: "button", class: "chip", text: moneyText(value + ".00").replace(".00", ""),
    onclick: () => { input.value = amountInput(value); input.dispatchEvent(new Event("input")); input.focus(); after?.(); } })));
}

/* ---------- Send money ---------- */

function setSendStep(step) {
  sendFlow.step = step;
  const info = SEND_STEPS[step];
  byId("send-title").textContent = info.title;
  byId("send-progress").textContent = info.text;
  byId("send-bar").style.width = info.bar + "%";
  byId("send-bar").parentElement.hidden = step === "done";
  byId("send-back").hidden = step === "who" || step === "done";
  byId("send-from").hidden = step === "review" || step === "done";
  syncSendVisibility();
  if (screenName === "send") {
    const focus = { who: "send-to", amount: "send-amount", review: "send-confirm", done: "send-done-title" }[step];
    byId(focus).focus({ preventScroll: true });
  }
}

function syncSendVisibility() {
  const noAccount = accountsLoaded && !accounts.length;
  byId("send-progress").hidden = noAccount;
  byId("send-bar").parentElement.hidden = noAccount || sendFlow.step === "done";
  for (const [name, info] of Object.entries(SEND_STEPS)) byId(info.id).hidden = noAccount || name !== sendFlow.step;
}

function resetSend() {
  Object.assign(sendFlow, { step: "who", to: "", toLabel: "", amount: "", preview: null, busy: false });
  byId("send-to").value = byId("send-amount").value = "";
  fieldError("send-to", "");
  fieldError("send-amount", "");
  showHolder("");
  byId("send-review-error").textContent = "";
  setSendStep("who");
}

function renderSend() {
  if (isAdmin()) return;
  const account = getAccount(currentAccountId);
  const from = byId("send-from");
  if (!account) {
    from.replaceChildren(accountsLoaded ? el("span", {}, "Open an account first, then you can send money. ",
      el("button", { type: "button", class: "link", text: "Open an account", onclick: openAccountSheet })) : "");
    syncSendVisibility();
    return;
  }
  from.textContent = `From ${holderText(ownHolder(account))} · Balance ${showMoney(account.balance)}`;
  syncSendVisibility();

  const others = accounts.filter(a => String(a.id) !== currentAccountId);
  byId("send-own-wrap").hidden = !others.length;
  byId("send-own").replaceChildren(...others.map(a => el("button", { type: "button", class: "chip big",
    onclick: () => chooseRecipient(ownHolder(a)) }, el("strong", { text: a.holderName }), el("small", { text: "Account " + acctNo(a.id) }))));

  const seen = new Set();
  const recents = [];
  for (const t of txCache[currentAccountId] || []) {
    const id = String(t.otherAccountId);
    if (t.type === "TRANSFER_OUT" && !seen.has(id) && !getAccount(id)) { seen.add(id); recents.push(id); }
  }
  byId("send-recent-wrap").hidden = !recents.length;
  byId("send-recent").replaceChildren(...recents.slice(0, 4).map(id => el("button", { type: "button", class: "chip big",
    onclick: () => { byId("send-to").value = acctNo(id); byId("send-to-form").requestSubmit(); } }, el("strong", { text: holderCache[id] ? holderCache[id].holderName : "Account " + acctNo(id) }),
    el("small", { text: `Account ${acctNo(id)} · Sent before` }))));

  byId("send-available").textContent = "Available " + moneyText(account.balance);
  amountChips(byId("send-chips"), QUICK_AMOUNTS, byId("send-amount"));
}

function chooseRecipient(holder) {
  sendFlow.to = String(holder.id);
  sendFlow.toLabel = holderText(holder);
  byId("send-to-line").replaceChildren(paintAvatar(el("span", { class: "avatar small", "aria-hidden": "true" }), holder.ownerUsername),
    el("span", { text: "To " + sendFlow.toLabel }));
  setSendStep("amount");
}

/* The student can type an account number (0003) or a student ID (252-15-613).
   We show the name, student ID and account number found, so they can check it is the right person. */
const STUDENT_ID = /^\d{3}[-_]\d{2}[-_]\d{3,6}$/;
let holderTimer = 0;
let holderCheck = 0;
let holderBusy = false;

async function findRecipients(typed) {
  if (STUDENT_ID.test(typed)) {
    const list = await api(`/api/accounts/student/${encodeURIComponent(typed)}`, { readOnly: true });
    for (const holder of list) holderCache[holder.id] = holder;
    return list.filter(holder => String(holder.id) !== currentAccountId);
  }
  const id = referenceNumber(typed);
  return id ? [await lookupHolder(id)] : [];
}

function holderProblem(error) {
  return error.status === 404 ? "No account has this number. Check it and try again." : error.message;
}

function nothingFound(typed) {
  return STUDENT_ID.test(typed) ? "No account to send to was found for this student ID." : "No account has this number. Check it and try again.";
}

// found is "" (clear), a short message, or a list of accounts.
function showHolder(found) {
  const box = byId("send-to-name");
  if (Array.isArray(found) && found.length === 1) {
    const holder = found[0];
    box.className = "holder-found";
    box.replaceChildren(paintAvatar(el("span", { class: "avatar", "aria-hidden": "true" }), holder.ownerUsername),
      el("span", {}, holder.holderName,
        el("small", { text: `ID ${studentName(holder.ownerUsername)} · Account ${acctNo(holder.id)}. Check this is who you mean.` })));
  } else if (Array.isArray(found)) {
    box.className = "holder-found";
    box.replaceChildren(el("span", {}, `This student has ${found.length} accounts. Choose one:`,
      el("span", { class: "chips holder-pick" }, found.map(holder => el("button", { type: "button", class: "chip big",
        onclick: () => chooseRecipient(holder) }, el("strong", { text: holder.holderName }), el("small", { text: "Account " + acctNo(holder.id) }))))));
  } else {
    box.className = "holder-wait";
    box.textContent = found;
  }
}

byId("send-to").addEventListener("input", () => {
  fieldError("send-to", "");
  showHolder("");
  clearTimeout(holderTimer);
  const check = ++holderCheck;
  const typed = byId("send-to").value.trim();
  const id = referenceNumber(typed);
  const student = STUDENT_ID.test(typed);
  if (!student && (/[-_]/.test(typed) || !id || id === currentAccountId)) return;
  holderTimer = setTimeout(async () => {
    showHolder(student ? "Finding this student's accounts…" : "Checking account…");
    try {
      const found = await findRecipients(typed);
      if (check !== holderCheck) return;
      if (found.length) showHolder(found);
      else { showHolder(""); fieldError("send-to", nothingFound(typed)); }
    } catch (error) {
      if (check !== holderCheck) return;
      showHolder("");
      fieldError("send-to", holderProblem(error));
    }
  }, 400);
});

byId("send-to-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (holderBusy) return;
  const typed = byId("send-to").value.trim();
  const id = referenceNumber(typed);
  const student = STUDENT_ID.test(typed);
  if (!student && (!id || /[-_]/.test(typed))) {
    return fieldError("send-to", "Enter an account number like 0003, or a student ID like 252-15-613.", true);
  }
  if (!student && id === currentAccountId) return fieldError("send-to", "Choose a different account from the one you're sending from.", true);
  fieldError("send-to", "");
  clearTimeout(holderTimer);
  holderCheck++;
  holderBusy = true;
  try {
    const found = await findRecipients(typed);
    if (found.length === 1) chooseRecipient(found[0]);
    else if (found.length) showHolder(found);
    else { showHolder(""); fieldError("send-to", nothingFound(typed), true); }
  } catch (error) {
    showHolder("");
    fieldError("send-to", holderProblem(error), true);
  } finally {
    holderBusy = false;
  }
});
byId("send-amount").addEventListener("input", () => fieldError("send-amount", ""));
byId("send-back").addEventListener("click", () => setSendStep(sendFlow.step === "review" ? "amount" : "who"));

byId("send-amount-form").addEventListener("submit", (event) => {
  event.preventDefault();
  if (sendFlow.busy) return;
  const account = getAccount(currentAccountId);
  const amount = normalizedAmount(byId("send-amount").value);
  if (!amount) return fieldError("send-amount", "Enter an amount such as 1000 or 1,000.50.", true);
  if (cents(amount) > cents(account.balance)) {
    return fieldError("send-amount", `That's more than your balance of ${moneyText(account.balance)}.`, true);
  }
  byId("send-amount").value = amount;
  sendFlow.amount = amount;
  const recipientId = Number(sendFlow.to);
  const left = cents(account.balance) - cents(amount);
  sendFlow.preview = {
    senderId: account.id, senderName: holderText(ownHolder(account)), recipientId, amount,
    recipientLabel: sendFlow.toLabel,
    balanceAfter: `${left / 100n}.${String(left % 100n).padStart(2, "0")}`
  };
  renderReview();
  setSendStep("review");
});

function renderReview() {
  const p = sendFlow.preview;
  byId("send-review-rows").replaceChildren(
    ...facts([["From", p.senderName], ["To", p.recipientLabel], ["Amount", moneyText(p.amount)],
      ["Your balance after", moneyText(p.balanceAfter)]]).children);
  byId("send-review-error").textContent = "";
  byId("send-confirm").textContent = "Send " + moneyText(p.amount);
}

byId("send-confirm").addEventListener("click", async () => {
  if (sendFlow.busy) return;
  const p = sendFlow.preview;
  const button = byId("send-confirm");
  sendFlow.busy = true;
  button.disabled = true;
  byId("send-review-error").textContent = "";
  try {
    const receipt = await withLoader(postJson(`/api/accounts/${p.senderId}/transfer`, { amount: p.amount, toAccountId: p.recipientId }), "money", ["You", "Receiver"]);
    showSendReceipt(receipt, p);
    loadAccounts();
  } catch (error) {
    if (error.status === 404) {
      setSendStep("who");
      fieldError("send-to", error.message, true);
      return;
    }
    byId("send-review-error").textContent = error.uncertain ?
      error.message + " Check your History before trying again, so you don't send twice." : error.message;
  } finally {
    sendFlow.busy = false;
    button.disabled = false;
  }
});

let lastReceiptText = "";
function showSendReceipt(receipt, p) {
  byId("send-done-title").textContent = "Sent " + moneyText(receipt.amount);
  byId("send-receipt").replaceChildren(
    ...facts([["To", p.recipientLabel], ["From", p.senderName],
      ["Transaction number", "#" + receipt.transactionId], ["Time", timeText(receipt.recordedAt)],
      ["Your balance now", moneyText(receipt.sender.balance)]]).children);
  lastReceiptText = `Sent ${moneyText(receipt.amount)} to ${p.recipientLabel} on ${timeText(receipt.recordedAt)}. Finora transaction #${receipt.transactionId}.`;
  const tick = byId("send-done").querySelector(".tick");
  tick.classList.remove("play");
  void tick.getBoundingClientRect();
  tick.classList.add("play");
  setSendStep("done");
  txCache = {};
}

byId("send-share").addEventListener("click", async () => {
  if (navigator.share) {
    try { await navigator.share({ title: "Finora receipt", text: lastReceiptText }); } catch { /* the student closed the share menu */ }
  } else {
    copyText(lastReceiptText, "Receipt copied");
  }
});
byId("send-done-btn").addEventListener("click", () => { resetSend(); go("home"); });

/* ---------- Add money and cash out ---------- */

function setMoneyMode(mode) {
  moneyMode = mode;
  if (!byId("money-done").hidden) resetMoney();
  renderMoney();
}
for (const link of document.querySelectorAll(".qa[data-mode]")) link.addEventListener("click", () => setMoneyMode(link.dataset.mode));
byId("mode-add").addEventListener("click", () => { setMoneyMode("add"); byId("money-amount").focus(); });
byId("mode-cash").addEventListener("click", () => { setMoneyMode("cash"); byId("money-amount").focus(); });

function resetMoney() {
  byId("money-amount").value = "";
  fieldError("money-amount", "");
  byId("money-error").textContent = "";
  byId("money-step").hidden = false;
  byId("money-done").hidden = true;
  moneyBusy = false;
  renderMoney();
}

function moneyLabel() {
  const typed = normalizedAmount(byId("money-amount").value);
  const verb = moneyMode === "add" ? "Add money" : "Cash out";
  return typed ? `${verb} ${moneyText(typed)}` : verb;
}

function renderMoney() {
  if (isAdmin()) return;
  const account = getAccount(currentAccountId);
  byId("mode-add").setAttribute("aria-pressed", String(moneyMode === "add"));
  byId("mode-cash").setAttribute("aria-pressed", String(moneyMode === "cash"));
  const from = byId("money-from");
  if (!account) {
    from.replaceChildren(accountsLoaded ? el("span", {}, "Open an account first. ",
      el("button", { type: "button", class: "link", text: "Open an account", onclick: openAccountSheet })) : "");
  } else {
    from.textContent = `${moneyMode === "add" ? "Into" : "From"} ${holderText(ownHolder(account))} · Balance ${showMoney(account.balance)}`;
  }
  byId("money-form").hidden = !account;
  byId("money-note").textContent = moneyMode === "add" ?
    "Finora staff approve this before your balance changes." :
    "Finora staff approve this before your balance changes. Waiting cash-outs don't hold your money, so the balance is checked again when staff approve.";
  byId("money-submit").textContent = moneyBusy ? "Sending…" : moneyLabel();
  amountChips(byId("money-chips"), MONEY_AMOUNTS, byId("money-amount"));
}

byId("money-amount").addEventListener("input", () => {
  fieldError("money-amount", "");
  byId("money-error").textContent = "";
  byId("money-submit").textContent = moneyBusy ? "Sending…" : moneyLabel();
});

byId("money-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (moneyBusy) return;
  const account = getAccount(currentAccountId);
  const amount = normalizedAmount(byId("money-amount").value);
  if (!amount) return fieldError("money-amount", "Enter an amount such as 1000 or 1,000.50.", true);
  if (moneyMode === "cash" && cents(amount) > cents(account.balance)) {
    return fieldError("money-amount", `That's more than your balance of ${moneyText(account.balance)}.`, true);
  }
  byId("money-amount").value = amount;
  moneyBusy = true;
  byId("money-submit").disabled = true;
  byId("money-submit").textContent = "Sending…";
  byId("money-error").textContent = "";
  try {
    const request = await withLoader(postJson(`/api/accounts/${account.id}/${moneyMode === "add" ? "deposit" : "withdraw"}`, { amount }), "money", moneyMode === "add" ? ["You", "Finora"] : ["Finora", "You"]);
    byId("money-done-text").textContent = "Finora staff will check it soon. Your balance changes only after they approve.";
    byId("money-receipt").replaceChildren(
      ...facts([["Request number", "#" + request.id], ["What", requestTitle(request)], ["Amount", moneyText(request.amount)],
        ["Account", holderText(ownHolder(account))], ["Status", "Waiting for approval"]]).children);
    byId("money-step").hidden = true;
    byId("money-done").hidden = false;
    const tick = byId("money-done").querySelector(".tick");
    tick.classList.remove("play");
    void tick.getBoundingClientRect();
    tick.classList.add("play");
    byId("money-done-title").focus();
    loadRequests();
  } catch (error) {
    byId("money-error").textContent = error.uncertain ?
      error.message + " Check Requests before trying again, so you don't ask twice." : error.message;
  } finally {
    moneyBusy = false;
    byId("money-submit").disabled = false;
    byId("money-submit").textContent = moneyLabel();
  }
});
byId("money-done-btn").addEventListener("click", () => { resetMoney(); go("home"); });

currentListeners.push(() => { if (sendFlow.step !== "done") resetSend(); });
onScreen.send = resetSend;
onScreen.money = resetMoney;
flowResets.push(resetSend, resetMoney);
renderers.push(renderSend, renderMoney);
