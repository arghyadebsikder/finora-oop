"use strict";

const statusLabels = { PENDING: "Pending", APPROVED: "Approved", REJECTED: "Rejected", CANCELLED: "Cancelled" };
const queueList = byId("request-list");
let queueRead = 0;
let queuePage = 0;

function setupRequests(prefs) {
  queueRead++;
  queuePage = 0;
  queueList.replaceChildren();
  byId("request-pager").hidden = true;
  byId("requests-state").textContent = "Loading requests…";
  byId("requests-state").classList.remove("stale");
  byId("request-search").value = prefs.requestSearch || "";
  byId("request-search").placeholder = profile.role === "ADMIN" ? "ID or requester username" : "Request or account ID";
  byId("request-status-filter").value = prefs.requestStatus ?? (profile.role === "ADMIN" ? "PENDING" : "");
  byId("request-type-filter").value = prefs.requestType || "";
  byId("request-order").value = prefs.requestOrder || "";
  showNotice("requests-notice", "");
}

async function loadRequests() {
  if (!profile) return;
  const read = ++queueRead;
  const state = byId("requests-state");
  const refresh = byId("refresh-requests");
  const focused = document.activeElement.dataset.requestAction;
  const query = new URLSearchParams({ page: queuePage });
  for (const [key, value] of Object.entries({
    status: byId("request-status-filter").value, type: byId("request-type-filter").value,
    oldestFirst: byId("request-order").value, q: byId("request-search").value.trim()
  })) {
    if (value) query.set(key, value);
  }
  refresh.disabled = true;
  byId("request-next").disabled = byId("request-prev").disabled = true;
  queueList.setAttribute("aria-busy", "true");
  for (const button of queueList.querySelectorAll("[data-field='review'], [data-field='cancel']")) button.disabled = true;
  state.classList.remove("stale");
  state.textContent = "Updating requests…";

  try {
    const result = await api("/api/requests/page?" + query);
    if (read !== queueRead || !profile) return;
    if (!result.items.length && result.pages && queuePage >= result.pages) {
      queuePage = result.pages - 1;
      return loadRequests();
    }
    queueList.replaceChildren(...result.items.map(requestCard));
    setPager("request", result);
    const empty = byId("request-status-filter").value === "PENDING" && !query.has("q") && !query.has("type") ?
      "No pending requests." : "No requests match this view.";
    state.textContent = (result.items.length ? pageDescription(result, "request") : empty) +
      " Updated " + timeText(new Date().toISOString()) + ".";
    if (focused && document.activeElement === document.body) {
      const replacement = [...queueList.querySelectorAll("button")].find(button => button.dataset.requestAction === focused);
      (replacement || byId("requests-title")).focus({ preventScroll: true });
    }
  } catch (error) {
    if (read !== queueRead || !profile) return;
    state.classList.add("stale");
    state.textContent = "Requests could not refresh. " + error.message;
  } finally {
    if (read === queueRead) {
      queueList.setAttribute("aria-busy", "false");
      refresh.disabled = false;
    }
  }
}

function requestCard(entry) {
  const fragment = byId("request-card").content.cloneNode(true);
  const field = (name) => fragment.querySelector(`[data-field="${name}"]`);
  const isAdmin = profile.role === "ADMIN";
  const pending = entry.status === "PENDING";
  const title = `${historyLabels[entry.type]} #${entry.id}`;
  field("title").textContent = title;
  const account = document.createElement("button");
  account.type = "button";
  account.className = "text-button";
  account.textContent = `${entry.accountHolder} · Account #${entry.accountId}`;
  account.dataset.requestAction = "account-" + entry.id;
  account.addEventListener("click", () => openDetails(entry.accountId));
  field("account").append(account);
  field("requester").hidden = !isAdmin;
  field("requester").textContent = "Requested by " + entry.requester;
  field("submitted").append("Submitted ", timeElement(entry.createdAt));
  field("amount").textContent = moneyText(entry.amount);
  field("balance-group").hidden = !isAdmin || !pending;
  field("balance").textContent = moneyText(entry.currentBalance);
  field("status").textContent = statusLabels[entry.status];
  field("status").classList.add(entry.status.toLowerCase());

  if (entry.decidedAt) {
    const decision = field("decision");
    const by = entry.status === "CANCELLED" ? "Cancelled by " + entry.requester : "Reviewed by " + entry.reviewer;
    decision.append(by, " · ", timeElement(entry.decidedAt));
    decision.hidden = false;
  }
  if (entry.rejectionReason) {
    field("reason").textContent = "Reason given · " + entry.rejectionReason;
    field("reason").hidden = false;
  }
  if (entry.transactionId !== null) {
    const transaction = field("transaction");
    transaction.hidden = false;
    transaction.textContent = "View transaction #" + entry.transactionId;
    transaction.dataset.requestAction = "transaction-" + entry.id;
    transaction.addEventListener("click", () => openHistory(entry.accountId, entry.transactionId));
  }
  if (pending) {
    const operation = isAdmin ? "review" : "cancel";
    const button = field(operation);
    button.hidden = false;
    button.dataset.requestAction = operation + "-" + entry.id;
    button.setAttribute("aria-label", (isAdmin ? "Review " : "Cancel ") + title.toLowerCase());
    button.addEventListener("click", () => isAdmin ? openReview(entry.id, button) : confirmCancellation(entry));
  }
  return fragment;
}

async function viewRequest(id) {
  try {
    const entry = await api("/api/requests/" + id);
    const rows = [
      ["Status", statusLabels[entry.status]], ["Account", `${entry.accountHolder} · #${entry.accountId}`],
      ["Amount", moneyText(entry.amount)], ["Submitted", timeElement(entry.createdAt)]
    ];
    if (entry.decidedAt) rows.push(["Decision date", timeElement(entry.decidedAt)]);
    if (entry.rejectionReason) rows.push(["Rejection reason", entry.rejectionReason]);
    const posted = entry.transactionId != null;
    openConfirmation({
      title: `${historyLabels[entry.type]} #${entry.id}`, rows, back: "Close",
      label: posted ? "View posted transaction" : null,
      action: posted ? () => {
        confirmationDialog.close();
        openHistory(entry.accountId, entry.transactionId);
      } : null
    });
  } catch (error) {
    showNotice("money-notice", "Could not open the request. " + error.message, true, "Try again", () => viewRequest(id));
  }
}

function confirmCancellation(entry) {
  openConfirmation({
    title: "Cancel request #" + entry.id,
    rows: [["Request", historyLabels[entry.type]], ["Account ID", "#" + entry.accountId], ["Amount", moneyText(entry.amount)]],
    description: "Cancelling a pending request stops it from being approved. Your posted balance stays the same.",
    label: "Confirm cancellation",
    back: "Keep request",
    action: async () => {
      try {
        await api(`/api/requests/${entry.id}/cancel`, { method: "POST" });
        confirmationDialog.close();
        showNotice("requests-notice", "Request #" + entry.id + " cancelled.");
        await loadRequests();
        byId("requests-title").focus();
      } catch (error) {
        if (error.status === 409 || error.uncertain) {
          await loadRequests();
        }
        throw error;
      }
    }
  });
}

function filterRequests() {
  queuePage = 0;
  saveView();
  loadRequests();
}

byId("request-filters").addEventListener("submit", (event) => {
  event.preventDefault();
  filterRequests();
});
for (const id of ["request-status-filter", "request-type-filter", "request-order"]) byId(id).addEventListener("change", filterRequests);
byId("request-search").addEventListener("change", saveView);
byId("refresh-requests").addEventListener("click", loadRequests);
byId("request-prev").addEventListener("click", () => { queuePage--; loadRequests(); });
byId("request-next").addEventListener("click", () => { queuePage++; loadRequests(); });

const reviewDialog = byId("review-dialog");
const reviewForm = byId("review-form");
const reasonInput = byId("rejection-reason");
let reviewId = null;
let reviewEntry = null;
let reviewIndex = 0;
let reviewRead = 0;
let reviewState = "loading";

function reviewButtons() {
  return [...queueList.querySelectorAll("[data-field='review']:not([hidden]):enabled")];
}

function openReview(id, button) {
  reviewId = id;
  reviewIndex = Math.max(0, reviewButtons().indexOf(button));
  reviewEntry = null;
  reviewForm.reset();
  fieldError("rejection-reason", "");
  byId("review-error").textContent = "";
  byId("review-title").textContent = "Review request #" + id;
  byId("review-details").replaceChildren();
  reviewDialog.showModal();
  byId("review-title").focus();
  refreshReview();
}

async function refreshReview() {
  const read = ++reviewRead;
  reviewState = "loading";
  byId("review-freshness").textContent = "Checking the request and current balance…";
  updateReviewControls();
  try {
    const entry = await api("/api/requests/" + reviewId);
    if (read !== reviewRead || !reviewDialog.open) return;
    reviewEntry = entry;
    reviewState = "ready";
    byId("review-title").textContent = `Review ${historyLabels[entry.type].toLowerCase()} #${entry.id}`;
    byId("review-freshness").textContent = "Checked " + timeText(new Date().toISOString());
    const rows = [
      ["Account", `${entry.accountHolder} · #${entry.accountId}`], ["Requested by", entry.requester],
      ["Submitted", timeElement(entry.createdAt)], ["Amount", moneyText(entry.amount)],
      ["Current balance", moneyText(entry.currentBalance)], ["Status", statusLabels[entry.status]]
    ];
    if (entry.balanceIfApproved != null) rows.push(["Balance if approved", moneyText(entry.balanceIfApproved)]);
    if (entry.decidedAt) rows.push(["Decision date", timeElement(entry.decidedAt)]);
    if (entry.reviewer) rows.push(["Reviewed by", entry.reviewer]);
    fillDetails("review-details", rows);
    if (entry.status !== "PENDING") {
      byId("review-error").textContent = "";
      showDecision(entry);
      loadRequests();
      loadAccounts();
    }
  } catch (error) {
    if (read !== reviewRead || !reviewDialog.open) return;
    reviewState = "unavailable";
    byId("review-freshness").textContent = "";
    byId("review-error").textContent = "Could not check the request. " + error.message;
  } finally {
    if (read === reviewRead) updateReviewControls();
  }
}

function updateReviewControls() {
  const decision = reviewForm.elements.decision.value;
  const ready = reviewState === "ready" && reviewEntry?.status === "PENDING";
  const reject = decision === "reject";
  byId("decision-options").hidden = !ready;
  byId("reason-field").hidden = !ready || !reject;
  reasonInput.disabled = !ready || !reject;
  byId("reason-help").textContent = `${reasonInput.value.trim().length} of 250 characters. The customer sees this reason.`;
  byId("close-review").disabled = reviewState === "saving";
  byId("check-review").hidden = !["uncertain", "unavailable"].includes(reviewState);
  const hint = byId("review-hint");
  hint.textContent = !ready ? "" : reviewEntry.approvalProblem && !reject ? reviewEntry.approvalProblem :
    !decision ? "Choose Approve or Reject to continue." :
      reject ? "" : "Confirm approval to post one transaction and update the balance.";
  const confirm = byId("confirm-review");
  confirm.hidden = !ready;
  confirm.disabled = !ready || !decision || (decision === "approve" && Boolean(reviewEntry.approvalProblem));
  confirm.textContent = decision === "approve" ? "Confirm approval" : reject ? "Confirm rejection" : "Confirm decision";
}

function showDecision(entry) {
  const posted = entry.transactionId != null;
  showNotice("requests-notice", `Request #${entry.id} is ${statusLabels[entry.status].toLowerCase()}.`,
    false, posted ? "View posted transaction" : null, () => openHistory(entry.accountId, entry.transactionId));
}

byId("close-review").addEventListener("click", () => reviewDialog.close());
reviewDialog.addEventListener("cancel", (event) => { if (reviewState === "saving") event.preventDefault(); });
reviewDialog.addEventListener("close", () => { reviewRead++; });
byId("check-review").addEventListener("click", () => {
  byId("review-error").textContent = "";
  refreshReview();
});
reviewForm.addEventListener("change", updateReviewControls);
reasonInput.addEventListener("input", () => {
  fieldError("rejection-reason", "");
  updateReviewControls();
});

reviewForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (byId("confirm-review").disabled || reviewState !== "ready") return;
  const decision = reviewForm.elements.decision.value;
  const reason = reasonInput.value.trim();
  const index = reviewIndex;
  if (decision === "reject" && (!reason || reason.length > 250)) {
    fieldError("rejection-reason", "Enter a rejection reason of 1 to 250 characters.", true);
    return;
  }
  const path = `/api/requests/${reviewId}/${decision}`;
  reviewState = "saving";
  byId("review-error").textContent = "";
  byId("review-freshness").textContent = "Saving decision…";
  updateReviewControls();
  try {
    const result = decision === "approve" ? await api(path, { method: "POST" }) : await postJson(path, { reason });
    reviewDialog.close();
    showDecision(result);
    loadAccounts();
    await loadRequests();
    const buttons = reviewButtons();
    (buttons[Math.min(index, buttons.length - 1)] || byId("requests-title")).focus();
  } catch (error) {
    if (!reviewDialog.open) return;
    byId("review-error").textContent = error.message;
    if (error.status === 409) {
      for (const radio of reviewForm.elements.decision) radio.checked = false;
      await refreshReview();
    } else if (error.uncertain) {
      reviewState = "uncertain";
      byId("review-freshness").textContent = "Check the outcome before recording another decision.";
      updateReviewControls();
      byId("check-review").focus();
    } else {
      reviewState = "ready";
      byId("review-freshness").textContent = "The decision is ready to retry.";
      updateReviewControls();
      byId("confirm-review").focus();
    }
  }
});
