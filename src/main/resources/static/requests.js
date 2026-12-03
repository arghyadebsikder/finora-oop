"use strict";

/* requests.js: the student's Requests screen, then the whole admin console
   (Overview, Review queue, Accounts, Students, Activity log, Transaction lookup). */

let requestsError = "";
let requestRead = 0;

const STATUS = {
  PENDING: ["Waiting for approval", "waiting", "waiting for approval"],
  APPROVED: ["Approved", "approved", "approved"],
  REJECTED: ["Rejected", "rejected", "rejected"],
  CANCELLED: ["Cancelled", "cancelled", "cancelled"]
};
const requestTitle = (r) => (r.type === "DEPOSIT" ? "Add money" : "Cash out");
const statusWord = (status) => STATUS[status][2];
const badge = (status, short = false) => el("span", { class: "badge " + STATUS[status][1], text: short && status === "PENDING" ? "Waiting" : STATUS[status][0] });
const sumCents = (list) => list.reduce((sum, r) => sum + cents(r.amount), 0n);

async function loadRequests() {
  const read = ++requestRead;
  try {
    const all = await api("/api/requests");
    if (read !== requestRead || !profile) return;
    requestsAll = all.sort((a, b) => b.id - a.id);
    requestsLoaded = true;
    requestsError = "";
  } catch (error) {
    if (read !== requestRead || !profile) return;
    requestsError = error.message;
  }
  redraw();
}

function requestRow(r) {
  return el("button", { type: "button", class: "tx", onclick: () => openRequestSheet(r) },
    el("span", { class: "tx-ic wait" }, icon(r.type === "DEPOSIT" ? "in" : "out")),
    el("span", { class: "tx-main" },
      el("strong", { text: `${requestTitle(r)} ${moneyText(r.amount)}` }),
      el("small", { text: isAdmin() ? `${studentName(r.requester)} · ${r.accountHolder} · ${acctNo(r.accountId)} · ${ago(r.createdAt)}` : `${r.accountHolder} · ${ago(r.createdAt)}` })),
    badge(r.status, true));
}

function timelineStep(state, title, detail) {
  return el("li", { class: state }, el("span", { class: "marker" }),
    el("div", {}, el("strong", { text: title }), detail ? el("small", { text: detail }) : null));
}

function openHistoryFor(accountId, transactionId) {
  closeSheet();
  if (isAdmin()) {
    look.selected = String(accountId);
    look.type = "";
    look.shown = PAGE;
    if (!txCache[accountId]) loadHistory(accountId);
    go("lookup");
    return;
  }
  switchAccount(accountId);
  Object.assign(hist, { type: "", range: "all", from: "", through: "", query: "#" + transactionId, shown: PAGE });
  byId("hist-search").value = "#" + transactionId;
  byId("hist-from").value = byId("hist-through").value = "";
  go("history");
}

function openRequestSheet(r) {
  const admin = isAdmin();
  const who = admin ? studentName(r.requester) : "you";
  const steps = [timelineStep("done", "Sent", `${admin ? who + " · " : ""}${timeText(r.createdAt)}`)];
  if (r.status === "PENDING") steps.push(timelineStep("current", "Waiting for approval", "Finora staff will check it soon."));
  else if (r.status === "APPROVED") steps.push(timelineStep("done good", "Approved", `by ${r.reviewer} · ${timeText(r.decidedAt)}`));
  else if (r.status === "REJECTED") steps.push(timelineStep("done bad", "Rejected", `by ${r.reviewer} · ${timeText(r.decidedAt)}`));
  else steps.push(timelineStep("done", "Cancelled", `by ${r.requester === profile.username ? "you" : studentName(r.requester)} · ${timeText(r.decidedAt)}`));

  const nodes = [
    el("p", { class: "big-amt amt", text: moneyText(r.amount) }),
    el("p", {}, badge(r.status)),
    el("ol", { class: "timeline" }, steps),
    r.rejectionReason ? el("p", { class: "reason" }, el("strong", { text: "Reason: " }), r.rejectionReason) : null,
    facts([["Account", `${r.accountHolder} · ${acctNo(r.accountId)}`], ["Request number", "#" + r.id]])
  ];
  if (r.transactionId != null) {
    nodes.push(el("button", { type: "button", class: "btn wide", onclick: () => openHistoryFor(r.accountId, r.transactionId) }, "View transaction #" + r.transactionId));
  }
  if (!admin && r.status === "PENDING") {
    let armed = false;
    const cancel = el("button", { type: "button", class: "btn danger wide", text: "Cancel this request" });
    const message = el("p", { class: "field-error", role: "alert" });
    cancel.addEventListener("click", async () => {
      if (!armed) {
        armed = true;
        cancel.textContent = "Tap again to cancel it";
        return;
      }
      cancel.disabled = true;
      try {
        await api(`/api/requests/${r.id}/cancel`, { method: "POST" });
        closeSheet();
        toast(`Request #${r.id} cancelled`);
        loadRequests();
      } catch (error) {
        message.textContent = error.message;
        armed = false;
        cancel.textContent = "Cancel this request";
        if (error.status === 409 || error.uncertain) loadRequests();
      } finally {
        cancel.disabled = false;
      }
    });
    nodes.push(cancel, message);
  }
  openSheet(`${requestTitle(r)} #${r.id}`, nodes);
}

/* ---------- Student: Requests screen ---------- */

const req = { scope: "this", status: "", query: "", shown: PAGE };
const REQ_STATUS = [["", "All"], ["PENDING", "Waiting"], ["APPROVED", "Approved"], ["REJECTED", "Rejected"], ["CANCELLED", "Cancelled"]];

function renderRequests() {
  if (isAdmin() || screenName !== "requests") return;
  const scope = byId("req-scope");
  scope.hidden = accounts.length < 2;
  chipGroup(scope, [["this", "This account"], ["all", "All accounts"]], req.scope, (v) => { req.scope = v; req.shown = PAGE; renderRequests(); });
  chipGroup(byId("req-chips"), REQ_STATUS, req.status, (v) => { req.status = v; req.shown = PAGE; renderRequests(); });
  const list = byId("req-list");
  const empty = byId("req-empty");
  const more = byId("req-more");
  empty.hidden = more.hidden = true;
  byId("req-status").textContent = "";
  if (!requestsLoaded && !requestsError) { list.replaceChildren(...skeleton(4)); return; }
  if (requestsError && !requestsLoaded) {
    list.replaceChildren();
    empty.replaceChildren(...emptyCard("Couldn't load your requests", requestsError + " Check your connection, then try again.", "Try again", loadRequests));
    empty.hidden = false;
    return;
  }
  const query = req.query.trim().toLowerCase().replace(/^#/, "");
  const matches = requestsAll.filter(r =>
    (req.scope === "all" || accounts.length < 2 || String(r.accountId) === currentAccountId) &&
    (!req.status || r.status === req.status) &&
    (!query || String(r.id) === query || r.amount.startsWith(query) || moneyText(r.amount).toLowerCase().includes(query)));
  const shown = matches.slice(0, req.shown);
  list.replaceChildren(...shown.map(requestRow));
  if (!matches.length) {
    const filtered = req.status || query;
    empty.replaceChildren(...(filtered ?
      emptyCard("Nothing here", "No requests match these filters.", "Clear filters", () => { req.status = req.query = ""; byId("req-search").value = ""; renderRequests(); }) :
      emptyCard("No requests yet", "When you add money or cash out, your request shows up here.", "Add money", () => go("money"))));
    empty.hidden = false;
  } else {
    byId("req-status").textContent = `Showing ${shown.length} of ${matches.length} request${matches.length === 1 ? "" : "s"}.`;
  }
  more.hidden = matches.length <= shown.length;
  more.textContent = `Show more (${matches.length - shown.length} left)`;
}
byId("req-search").addEventListener("input", (event) => { req.query = event.target.value; req.shown = PAGE; renderRequests(); });
byId("req-more").addEventListener("click", () => { req.shown += PAGE; renderRequests(); });

/* ---------- Admin: Overview ---------- */

function renderOverview() {
  if (!isAdmin() || screenName !== "overview") return;
  const today = dayKey(new Date());
  const decidedToday = (status) => requestsAll.filter(r => r.status === status && r.decidedAt && dayKey(r.decidedAt) === today);
  const waiting = requestsAll.filter(r => r.status === "PENDING");
  const approved = decidedToday("APPROVED");
  const rejected = decidedToday("REJECTED");
  const held = accounts.reduce((sum, a) => sum + cents(a.balance), 0n);
  const owners = new Set(accounts.map(a => a.ownerUsername).filter(o => o && o !== "admin"));
  const unowned = accounts.filter(a => !a.ownerUsername || a.ownerUsername === "admin").length;
  const loading = !accountsLoaded || !requestsLoaded;
  const tile = (label, value, note, href, attention) => el(href ? "a" : "div", { class: "tile" + (attention ? " attention" : ""), href },
    el("span", { class: "tile-label", text: label }), el("strong", { class: "tile-value amt", text: loading ? "—" : value }), el("small", { text: loading ? "" : note }));
  byId("tiles").replaceChildren(
    tile("Waiting for approval", String(waiting.length), centsText(sumCents(waiting)) + " in total", "#queue", waiting.length > 0),
    tile("Approved today", String(approved.length), centsText(sumCents(approved)) + " moved"),
    tile("Rejected today", String(rejected.length), rejected.length ? "See the Activity log for reasons" : "None so far"),
    tile("Money held", centsText(held), `across ${accounts.length} account${accounts.length === 1 ? "" : "s"}`),
    tile("Students", String(owners.size), "with an account", "#students"),
    tile("Accounts without an owner", String(unowned), unowned ? "Link them to a student" : "All accounts have an owner", "#accounts", unowned > 0));
  renderChart();
}

const CHART_SERIES = [["APPROVED", "Approved"], ["REJECTED", "Rejected"], ["PENDING", "Waiting"], ["CANCELLED", "Cancelled"]];
function renderChart() {
  const box = byId("chart");
  byId("chart-legend").replaceChildren(...CHART_SERIES.map(([status, label]) =>
    el("span", { class: "legend-item" }, el("i", { class: "swatch seg-" + status.toLowerCase() }), label)));
  if (!requestsAll.length) {
    box.replaceChildren(el("p", { class: "muted", text: requestsLoaded ? "No requests yet. The chart fills in as students send them." : "Loading…" }));
    return;
  }
  const today = dayKey(new Date());
  const days = Array.from({ length: 14 }, (_, i) => shiftDay(today, i - 13));
  const counts = days.map(day => Object.fromEntries(CHART_SERIES.map(([status]) =>
    [status, requestsAll.filter(r => r.status === status && dayKey(r.createdAt) === day).length])));
  const total = (c) => Object.values(c).reduce((a, b) => a + b, 0);
  const max = Math.max(4, ...counts.map(total));
  const W = Math.max(300, Math.round(box.clientWidth || 720)), H = 230, left = 30, right = 8, top = 10, bottom = 28;
  const step = (W - left - right) / 14;
  const barW = Math.min(30, step - 8);
  const y = (n) => top + (H - top - bottom) * (1 - n / max);
  const svg = svgEl("svg", { viewBox: `0 0 ${W} ${H}`, width: W, height: H, role: "img",
    "aria-label": `Requests per day for the last 14 days. ${requestsAll.length} requests in total.` });
  for (const tick of [0, Math.ceil(max / 2), max]) {
    svg.append(svgEl("line", { x1: left, x2: W - right, y1: y(tick), y2: y(tick), class: tick === 0 ? "chart-base" : "chart-grid" }),
      svgEl("text", { x: left - 6, y: y(tick) + 4, class: "chart-label", "text-anchor": "end" }, String(tick)));
  }
  days.forEach((day, i) => {
    const cx = left + step * i + step / 2;
    let used = 0;
    const group = svgEl("g");
    const summary = CHART_SERIES.filter(([s]) => counts[i][s]).map(([s, label]) => `${counts[i][s]} ${label.toLowerCase()}`).join(", ");
    group.append(svgEl("title", {}, `${dhakaDay.format(new Date(day + "T12:00:00Z")).slice(0, -5)}: ${summary || "no requests"}`));
    for (const [status] of CHART_SERIES) {
      const n = counts[i][status];
      if (!n) continue;
      group.append(svgEl("rect", { x: cx - barW / 2, y: y(used + n), width: barW, height: y(used) - y(used + n) - 1, rx: 2, class: "seg-" + status.toLowerCase() }));
      used += n;
    }
    svg.append(group);
    if (i % 2 === 1 || i === 13) svg.append(svgEl("text", { x: cx, y: H - 8, class: "chart-label", "text-anchor": "middle" },
      dhakaDay.format(new Date(day + "T12:00:00Z")).slice(0, -5)));
  });
  box.replaceChildren(svg);
}

/* ---------- Admin: Review queue ---------- */

const queue = { filter: "ALL", selected: 0, armed: false, rejecting: false, reason: "", busy: false, error: "", fresh: null };
let armTimer = 0;
const QUICK_REASONS = ["Amount doesn't match the receipt", "Duplicate request", "Not enough balance"];

const waitingList = () => requestsAll.filter(r => r.status === "PENDING" && (queue.filter === "ALL" || r.type === queue.filter)).sort((a, b) => a.id - b.id);

function selectRequest(id, openOnPhone = false) {
  clearTimeout(armTimer);
  Object.assign(queue, { selected: id, armed: false, rejecting: false, reason: "", error: "", fresh: null });
  if (openOnPhone) byId("queue").classList.add("detail-open");
  renderQueueList();
  renderQueueDetail();
  if (id) refreshSelected(id);
}

async function refreshSelected(id) {
  try {
    const fresh = await api("/api/requests/" + id);
    if (queue.selected === id) {
      queue.fresh = fresh;
      renderQueueDetail();
    }
  } catch { /* the list data stays on screen */ }
}

function renderQueueBadge() {
  const badgeEl = byId("queue-badge");
  if (!badgeEl || !isAdmin()) return;
  const count = requestsAll.filter(r => r.status === "PENDING").length;
  badgeEl.hidden = !count;
  badgeEl.textContent = count;
  badgeEl.setAttribute("aria-label", count + " waiting");
}

function renderQueueList() {
  const list = waitingList();
  chipGroup(byId("queue-chips"), [["ALL", "All"], ["DEPOSIT", "Add money"], ["WITHDRAWAL", "Cash out"]], queue.filter, (v) => {
    queue.filter = v;
    renderQueue();
  });
  byId("queue-count").textContent = requestsLoaded ? list.length + " waiting" : "";
  const box = byId("queue-list");
  if (!requestsLoaded) { box.replaceChildren(...skeleton(4)); return; }
  box.replaceChildren(...(list.length ? list.map(r => el("button", { type: "button", class: "qrow" + (r.id === queue.selected ? " selected" : ""),
    "aria-pressed": String(r.id === queue.selected), onclick: () => selectRequest(r.id, true) },
  el("strong", { text: `${requestTitle(r)} ${moneyText(r.amount)}` }),
  el("small", { text: `${studentName(r.requester)} · account ${acctNo(r.accountId)} · ${ago(r.createdAt)}` }))) :
    [el("p", { class: "muted", text: "Nothing is waiting." })]));
}

function currentRequest() {
  return queue.fresh && queue.fresh.id === queue.selected ? queue.fresh : requestsAll.find(r => r.id === queue.selected);
}

function renderQueue() {
  if (!isAdmin()) return;
  renderQueueBadge();
  if (screenName !== "queue") return;
  const list = waitingList();
  if (requestsLoaded && !list.some(r => r.id === queue.selected) && !queue.busy) {
    if (queue.selected !== (list[0]?.id || 0)) { selectRequest(list[0]?.id || 0); return; }
  }
  renderQueueList();
  const typing = queue.rejecting && document.activeElement?.tagName === "TEXTAREA" && byId("queue-detail").contains(document.activeElement);
  if (!typing) renderQueueDetail();
}

function renderQueueDetail() {
  const box = byId("queue-detail");
  const r = currentRequest();
  if (!requestsLoaded) { box.replaceChildren(...skeleton(3)); return; }
  if (!r) {
    box.replaceChildren(el("div", { class: "empty-card" }, ...emptyCard("All caught up", "No requests are waiting. New ones appear here as students send them.")));
    return;
  }
  const back = el("button", { type: "button", class: "icon-btn back-btn", "aria-label": "Back to the list",
    onclick: () => byId("queue").classList.remove("detail-open") }, icon("back"));
  const head = el("div", { class: "detail-head" }, back, el("h2", { text: `Request #${r.id} · ${requestTitle(r)}` }), badge(r.status));
  const rows = [["Student", studentName(r.requester)], ["Account", `${r.accountHolder} · ${acctNo(r.accountId)}`],
    ["Amount", el("strong", { class: "amt", text: moneyText(r.amount) })], ["Sent", `${timeText(r.createdAt)} (${ago(r.createdAt)})`]];
  if (r.status === "PENDING") rows.push(["Balance now", moneyText(r.currentBalance)]);
  const nodes = [head, facts(rows)];
  if (r.status === "PENDING") {
    nodes.push(r.balanceIfApproved != null ?
      el("div", { class: "projection" }, el("span", { text: "Balance if approved" }), el("strong", { class: "amt", text: moneyText(r.balanceIfApproved) })) : null,
    r.approvalProblem ? el("p", { class: "notice error", role: "alert", text: "Can't approve this one: " + r.approvalProblem + " Reject it with a reason." }) : null);
  } else {
    nodes.push(el("p", { class: "notice", text: `Already ${statusWord(r.status)}${r.reviewer ? " by " + r.reviewer : ""}. Choose another request.` }));
  }
  const recent = requestsAll.filter(x => x.requester === r.requester && x.id !== r.id).slice(0, 4);
  if (recent.length) {
    nodes.push(el("h3", { class: "mini", text: "Recent from " + studentName(r.requester) }),
      el("div", { class: "tx-list compact" }, recent.map(requestRow)));
  }
  if (r.status === "PENDING") nodes.push(queueActions(r));
  nodes.push(el("p", { class: "field-error", role: "alert", text: queue.error }));
  box.replaceChildren(...nodes.filter(Boolean));
  if (queue.armed) byId("approve-btn")?.focus({ preventScroll: true });
}

function queueActions(r) {
  if (queue.rejecting) {
    const reason = el("textarea", { id: "reject-reason", rows: "3", maxlength: "250", "aria-label": "Reason for rejecting", placeholder: "Tell the student why" });
    reason.value = queue.reason;
    reason.addEventListener("input", () => { queue.reason = reason.value; queue.error = ""; });
    reason.addEventListener("keydown", (event) => { if (event.key === "Escape") { queue.rejecting = false; renderQueueDetail(); } });
    const confirm = el("button", { type: "button", class: "btn danger-solid", text: "Confirm rejection", disabled: queue.busy,
      onclick: () => {
        const text = queue.reason.trim();
        if (!text || text.length > 250) { queue.error = "Enter a reason of 1 to 250 characters."; renderQueueDetail(); byId("reject-reason").focus(); return; }
        decide("reject", text);
      } });
    return el("div", { class: "reject-box" },
      el("div", { class: "chip-list" }, QUICK_REASONS.map(text => el("button", { type: "button", class: "chip", text,
        onclick: () => { queue.reason = text; reason.value = text; reason.focus(); } }))),
      reason,
      el("div", { class: "btn-row" }, el("button", { type: "button", class: "btn", text: "Back", onclick: () => { queue.rejecting = false; queue.error = ""; renderQueueDetail(); } }), confirm));
  }
  const blocked = Boolean(r.approvalProblem);
  return el("div", { class: "btn-row sticky-actions" },
    el("button", { type: "button", class: "btn", id: "reject-btn", text: "Reject", disabled: queue.busy, onclick: startReject }),
    el("button", { type: "button", class: "btn primary" + (queue.armed ? " armed" : ""), id: "approve-btn", disabled: queue.busy || blocked,
      text: queue.busy ? "Working…" : queue.armed ? `Confirm approval of ${moneyText(r.amount)}` : "Approve", onclick: pressApprove }));
}

function startReject() {
  const r = currentRequest();
  if (!r || r.status !== "PENDING" || queue.busy) return;
  clearTimeout(armTimer);
  Object.assign(queue, { rejecting: true, armed: false, error: "" });
  renderQueueDetail();
  byId("reject-reason")?.focus();
}

function pressApprove() {
  const r = currentRequest();
  if (!r || r.status !== "PENDING" || queue.busy || r.approvalProblem) return;
  if (!queue.armed) {
    queue.armed = true;
    queue.error = "";
    armTimer = setTimeout(() => { queue.armed = false; renderQueueDetail(); }, 5000);
    renderQueueDetail();
    return;
  }
  clearTimeout(armTimer);
  decide("approve");
}

async function decide(kind, reason) {
  const id = queue.selected;
  const order = waitingList().map(r => r.id);
  const at = order.indexOf(id);
  const nextId = order[at + 1] ?? order[at - 1] ?? 0;
  queue.busy = true;
  queue.armed = false;
  queue.error = "";
  renderQueueDetail();
  try {
    if (kind === "approve") await api(`/api/requests/${id}/approve`, { method: "POST" });
    else await postJson(`/api/requests/${id}/reject`, { reason });
    toast(`Request #${id} ${kind === "approve" ? "approved" : "rejected"}`);
    queue.busy = false;
    await Promise.all([loadRequests(), loadAccounts()]);
    selectRequest(waitingList().some(r => r.id === nextId) ? nextId : waitingList()[0]?.id || 0, byId("queue").classList.contains("detail-open"));
  } catch (error) {
    queue.busy = false;
    queue.error = error.uncertain ? error.message + " Refresh to check the outcome before deciding again." : error.message;
    if (error.status === 409 || error.uncertain) { loadRequests(); refreshSelected(id); }
    renderQueueDetail();
  }
}

document.addEventListener("keydown", (event) => {
  if (!profile || !isAdmin() || screenName !== "queue" || sheet.open || event.ctrlKey || event.metaKey || event.altKey) return;
  if (["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
  const key = event.key.toLowerCase();
  const list = waitingList();
  const at = list.findIndex(r => r.id === queue.selected);
  if (key === "j" || key === "k") {
    const target = list[Math.max(0, Math.min(list.length - 1, at + (key === "j" ? 1 : -1)))];
    if (target) selectRequest(target.id);
    event.preventDefault();
  } else if (key === "a") {
    pressApprove();
    event.preventDefault();
  } else if (key === "r") {
    startReject();
    event.preventDefault();
  }
});

/* ---------- Admin: Accounts ---------- */

const adm = { query: "", filter: "ALL", sort: "id", dir: 1 };
const ADM_COLUMNS = [["holderName", "Account"], ["id", "Number"], ["ownerUsername", "Owner"], ["balance", "Balance", "num"]];

function renderAdminAccounts() {
  if (!isAdmin() || screenName !== "accounts") return;
  chipGroup(byId("adm-chips"), [["ALL", "All"], ["NOOWNER", "No owner"], ["ZERO", "Zero balance"]], adm.filter, (v) => { adm.filter = v; renderAdminAccounts(); });
  byId("adm-head").replaceChildren(...ADM_COLUMNS.map(([key, label, cls]) => el("th", { scope: "col", class: cls,
    "aria-sort": adm.sort === key ? (adm.dir === 1 ? "ascending" : "descending") : "none" },
  el("button", { type: "button", class: "sort", onclick: () => { adm.dir = adm.sort === key ? -adm.dir : 1; adm.sort = key; renderAdminAccounts(); } },
    label, adm.sort === key ? icon("chevron", adm.dir === 1 ? "flip-up" : "") : null))));
  const query = adm.query.trim().toLowerCase();
  const number = referenceNumber(query);
  const rows = accounts.filter(a =>
    (!query || a.holderName.toLowerCase().includes(query) || (a.ownerUsername || "").toLowerCase().includes(query.replaceAll("-", "_")) || String(a.id) === number) &&
    (adm.filter === "ALL" || (adm.filter === "NOOWNER" ? !a.ownerUsername || a.ownerUsername === "admin" : cents(a.balance) === 0n)));
  const compare = (a, b) => adm.sort === "balance" ? Number(cents(a.balance) - cents(b.balance)) :
    adm.sort === "id" ? a.id - b.id : String(a[adm.sort] || "").localeCompare(String(b[adm.sort] || ""));
  rows.sort((a, b) => compare(a, b) * adm.dir);
  byId("adm-rows").replaceChildren(...rows.map(a => el("tr", { class: "click", onclick: () => openAccountDrawer(a.id) },
    el("td", {}, el("button", { type: "button", class: "link", text: a.holderName, onclick: (e) => { e.stopPropagation(); openAccountDrawer(a.id); } })),
    el("td", { text: acctNo(a.id) }),
    el("td", {}, a.ownerUsername && a.ownerUsername !== "admin" ? studentName(a.ownerUsername) : el("span", { class: "badge cancelled", text: "No owner" })),
    el("td", { class: "num amt", text: moneyText(a.balance) }))));
  const empty = byId("adm-empty");
  empty.hidden = !accountsLoaded || rows.length > 0;
  if (!empty.hidden) empty.replaceChildren(...emptyCard(accounts.length ? "No matching accounts" : "No accounts yet",
    accounts.length ? "Try another search or filter." : "Accounts appear when students open them."));
  byId("adm-status").textContent = accountsLoaded ? `Showing ${rows.length} of ${accounts.length} account${accounts.length === 1 ? "" : "s"}.` : "Loading accounts…";
}
byId("adm-search").addEventListener("input", (event) => { adm.query = event.target.value; renderAdminAccounts(); });

async function openAccountDrawer(id) {
  const body = el("div", {}, ...skeleton(3));
  openSheet("Account " + acctNo(id), body, "drawer");
  try {
    const [details, txs] = await Promise.all([api("/api/accounts/" + id), api(`/api/accounts/${id}/transactions`)]);
    txs.sort((a, b) => new Date(b.recordedAt) - new Date(a.recordedAt) || b.id - a.id);
    txCache[id] = txs;
    if (!sheet.open) return;
    const nodes = [facts([["Account name", details.holderName], ["Number", acctNo(details.id)],
      ["Owner", details.ownerUsername && details.ownerUsername !== "admin" ? studentName(details.ownerUsername) : "No owner"],
      ["Balance", el("strong", { class: "amt", text: moneyText(details.balance) })]])];
    if (details.canAssignOwner) nodes.push(ownerForm(details));
    nodes.push(el("h3", { class: "mini", text: "Recent activity" }),
      txs.length ? el("div", { class: "tx-list compact" }, txs.slice(0, 6).map(txRow)) : el("p", { class: "muted", text: "No transactions yet." }),
      el("button", { type: "button", class: "btn wide", onclick: () => openHistoryFor(id) }, "Open full history"));
    body.replaceChildren(...nodes);
  } catch (error) {
    body.replaceChildren(el("p", { class: "notice error", text: "Couldn't load this account. " + error.message }),
      el("button", { type: "button", class: "btn", text: "Try again", onclick: () => openAccountDrawer(id) }));
  }
}

function ownerForm(details) {
  const input = el("input", { id: "owner-name", maxlength: "40", autocomplete: "off", autocapitalize: "none", "aria-describedby": "owner-name-error", placeholder: "221-15-5678" });
  const error = el("p", { id: "owner-name-error", class: "field-error", role: "alert" });
  const submit = el("button", { class: "btn", type: "submit", text: "Check student" });
  const confirmBox = el("div", { class: "confirm-box", hidden: true });
  const form = el("form", { novalidate: true, class: "owner-form" },
    el("label", { for: "owner-name", text: "Link this account to a student" }), input, error, submit, confirmBox);
  input.addEventListener("input", () => { fieldError("owner-name", ""); confirmBox.hidden = true; });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const username = input.value.trim().toLowerCase().replaceAll("-", "_");
    submit.disabled = true;
    try {
      const preview = await postJson(`/api/accounts/${details.id}/owner-preview`, { username }, { readOnly: true });
      confirmBox.hidden = false;
      confirmBox.replaceChildren(
        el("p", {}, `Link ${preview.accountHolder} (${acctNo(details.id)}) to `, el("strong", { text: studentName(preview.username) }), "? They'll be able to use the account. This can't be changed later."),
        el("button", { type: "button", class: "btn primary", text: "Link account", onclick: async (e) => {
          e.target.disabled = true;
          try {
            await postJson(`/api/accounts/${details.id}/owner`, { username: preview.username });
            toast(`Linked to ${studentName(preview.username)}`);
            loadAccounts();
            openAccountDrawer(details.id);
          } catch (failure) {
            e.target.disabled = false;
            fieldError("owner-name", failure.message, true);
          }
        } }));
    } catch (failure) {
      confirmBox.hidden = true;
      fieldError("owner-name", failure.message, true);
    } finally {
      submit.disabled = false;
    }
  });
  return form;
}

/* ---------- Admin: Students ---------- */

function renderStudents() {
  if (!isAdmin() || screenName !== "students") return;
  const byOwner = new Map();
  for (const a of accounts) {
    if (!a.ownerUsername || a.ownerUsername === "admin") continue;
    const entry = byOwner.get(a.ownerUsername) || { count: 0, total: 0n };
    entry.count++;
    entry.total += cents(a.balance);
    byOwner.set(a.ownerUsername, entry);
  }
  const rows = [...byOwner.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  byId("stu-rows").replaceChildren(...rows.map(([name, entry]) => el("tr", { class: "click", onclick: () => showStudentAccounts(name) },
    el("td", {}, el("button", { type: "button", class: "link", text: studentName(name), onclick: (e) => { e.stopPropagation(); showStudentAccounts(name); } })),
    el("td", { class: "num", text: entry.count }), el("td", { class: "num amt", text: centsText(entry.total) }),
    el("td", { class: "num", text: requestsAll.filter(r => r.status === "PENDING" && r.requester === name).length }))));
  byId("stu-empty").hidden = !accountsLoaded || rows.length > 0;
}

function showStudentAccounts(username) {
  adm.query = studentName(username);
  adm.filter = "ALL";
  byId("adm-search").value = adm.query;
  go("accounts");
}

/* ---------- Admin: Activity log ---------- */

const act = { shown: PAGE };
function renderActivity() {
  if (!isAdmin() || screenName !== "activity") return;
  const done = decidedRequests();
  const shown = done.slice(0, act.shown);
  byId("act-list").replaceChildren(...(requestsLoaded ? shown.map(r => el("button", { type: "button", class: "tx", onclick: () => openRequestSheet(r) },
    el("span", { class: "tx-ic " + STATUS[r.status][1] }, icon(r.status === "APPROVED" ? "check" : "x")),
    el("span", { class: "tx-main" },
      el("strong", { text: `${requestTitle(r)} ${moneyText(r.amount)} · ${studentName(r.requester)}` }),
      el("small", { text: `${r.status === "CANCELLED" ? "Cancelled by the student" : STATUS[r.status][0] + " by " + r.reviewer} · ${timeText(r.decidedAt)}${r.rejectionReason ? " · " + r.rejectionReason : ""}` })),
    badge(r.status, true))) : skeleton(4)));
  byId("act-empty").hidden = !requestsLoaded || done.length > 0;
  byId("act-more").hidden = done.length <= shown.length;
  byId("act-more").textContent = `Show more (${done.length - shown.length} left)`;
}
byId("act-more").addEventListener("click", () => { act.shown += PAGE; renderActivity(); });

/* ---------- Admin: Transaction lookup ---------- */

const look = { query: "", selected: "", type: "", shown: PAGE };
function renderLookup() {
  if (!isAdmin() || screenName !== "lookup") return;
  const query = look.query.trim().toLowerCase();
  const number = referenceNumber(query);
  const list = accounts.filter(a => !query || a.holderName.toLowerCase().includes(query) ||
    (a.ownerUsername || "").toLowerCase().includes(query.replaceAll("-", "_")) || String(a.id) === number);
  byId("look-list").replaceChildren(...(accountsLoaded ? list.map(a => el("button", { type: "button", class: "qrow" + (String(a.id) === look.selected ? " selected" : ""),
    "aria-pressed": String(String(a.id) === look.selected),
    onclick: () => { look.selected = String(a.id); look.type = ""; look.shown = PAGE; if (!txCache[a.id]) loadHistory(a.id); renderLookup(); } },
  el("strong", { text: a.holderName }),
  el("small", { text: `${acctNo(a.id)} · ${a.ownerUsername && a.ownerUsername !== "admin" ? studentName(a.ownerUsername) : "No owner"}` }))) : skeleton(4)));
  const account = getAccount(look.selected);
  byId("look-empty").hidden = Boolean(account);
  byId("look-sub").textContent = account ? `${account.holderName} · Account ${acctNo(account.id)} · Balance ${moneyText(account.balance)}` : "";
  byId("look-chips").hidden = !account;
  chipGroup(byId("look-chips"), HIST_TYPES, look.type, (v) => { look.type = v; look.shown = PAGE; renderLookup(); });
  const box = byId("look-tx");
  const more = byId("look-more");
  more.hidden = true;
  if (!account) { box.replaceChildren(); return; }
  const txs = txCache[account.id];
  if (!txs) { box.replaceChildren(...skeleton(4)); return; }
  const matches = txs.filter(t => !look.type || t.type === look.type);
  const shown = matches.slice(0, look.shown);
  box.replaceChildren(...(matches.length ? txGroups(shown) : [el("p", { class: "muted", text: "No transactions to show." })]));
  more.hidden = matches.length <= shown.length;
  more.textContent = `Show more (${matches.length - shown.length} left)`;
}
byId("look-search").addEventListener("input", (event) => { look.query = event.target.value; renderLookup(); });
byId("look-more").addEventListener("click", () => { look.shown += PAGE; renderLookup(); });
byId("refresh-admin").addEventListener("click", () => { txCache = {}; loadAll(); });

flowResets.push(() => {
  Object.assign(req, { scope: "this", status: "", query: "", shown: PAGE });
  Object.assign(queue, { filter: "ALL", selected: 0, armed: false, rejecting: false, reason: "", busy: false, error: "", fresh: null });
  Object.assign(adm, { query: "", filter: "ALL", sort: "id", dir: 1 });
  Object.assign(look, { query: "", selected: "", type: "", shown: PAGE });
  Object.assign(act, { shown: PAGE });
  Object.assign(hist, { type: "", range: "all", from: "", through: "", query: "", shown: PAGE });
  for (const id of ["req-search", "adm-search", "look-search", "hist-search", "hist-from", "hist-through"]) byId(id).value = "";
  byId("queue").classList.remove("detail-open");
});
renderers.push(renderRequests, renderOverview, renderQueue, renderAdminAccounts, renderStudents, renderActivity, renderLookup);
