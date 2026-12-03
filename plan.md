# Finora V1.3 implementation plan

## What changes for the two roles

A customer will request a deposit or withdrawal and see its progress. An administrator will monitor accounts, review requests and approve or reject them. I’m treating transfers as immediate customer actions, consistent with the existing transfer feature.

| Action | Customer | Administrator | When money moves |
| --- | --- | --- | --- |
| Deposit or withdraw | Submit a positive amount for an owned account | Review the amount, account, current balance and requester | Once, on approval |
| Transfer | Send from an owned account to a different account by ID | Monitor the posted transaction | On successful submission |
| Review activity | See own accounts, requests and history | See all accounts, requests and history | Reading has no effect |

Keep registration, login, logout, ownership checks, search, filters, account details and the local H2 database. Reuse the existing `CUSTOMER` and `ADMIN` roles. The admin interface will focus on monitoring and decisions. The server will enforce this division even if someone calls the API directly.

## 1. Add a request record

Add a JPA entity named `MoneyRequest` and two small enums. Its type is `DEPOSIT` or `WITHDRAWAL`. Its status starts as `PENDING` and can change once to `APPROVED` or `REJECTED`.

Store the request ID, account, requesting user, amount as `BigDecimal`, creation time, status, reviewing administrator and decision time. A rejected request also stores a short reason. An approved request links to its posted `BankTransaction`. This lets a student trace one decision from the review queue into transaction history.

Use a new H2 table. Existing balances and posted transactions remain valid. Older deposits and withdrawals have no corresponding request because they were posted under the previous rules.

## 2. Implement submission and review

- **Submit.** Check the customer owns the account and reuse the existing positive-amount, precision and range rules. Check a withdrawal against the current balance. Save a pending request and return its ID. Submission leaves the balance and posted history unchanged.
- **Approve.** In one Spring `@Transactional` service method, lock the request row, check that it is pending, then lock the account. Recheck the balance or deposit limit, call the existing account method, save one history entry and mark the request approved. If any step fails, roll back the whole operation.
- **Reject.** Lock the pending request, require a reason, and record the administrator and decision time. A rejection creates no ledger entry. A second decision returns HTTP 409. This rule also handles two administrators clicking at the same time.
- **Transfer.** Keep the current two-account transaction and ordered locks. Pending withdrawals do not reserve funds. If a transfer spends the money before approval, the withdrawal approval returns 409, leaves the request pending and shows the admin why. The admin can then reject it with an explanation.

Keep the Java structure familiar: controller for HTTP, service for workflow, repository for persistence and entity methods for balance arithmetic. Use request and response records. A generic workflow engine would add complexity to these three statuses.

## 3. Update the API and both dashboards together

| Endpoint | Intended behavior |
| --- | --- |
| `POST /api/accounts/{id}/deposit` and `/withdraw` | Change these existing routes to create a pending request and return HTTP 201 with request details. Replace their immediate-posting behavior so there is no approval bypass. |
| `POST /api/accounts/{id}/transfer` | Customer transfers from an owned account. Return the existing transfer receipt. |
| `GET /api/requests` | Customers receive their own requests. Admins receive all requests. Support filtering by status and type. |
| `POST /api/requests/{id}/approve` and `/reject` | Admin-only decisions. Return the updated request. Rejection accepts a reason. |

**Customer dashboard.** Label the actions **Request deposit**, **Request withdrawal** and **Transfer money**. After submission show the request ID and **Pending**. Add a **My requests** panel with amount, date, status and rejection reason. Keep posted history separate, with **Balance before** and **Balance after**. Refresh reloads both requests and balances.

**Admin dashboard.** Open on pending requests. Each review shows who submitted it, the account, operation, amount and current balance. Confirm the decision and refresh the queue, account balance and posted history afterward. Include approved and rejected filters, plus the existing account search and details for monitoring.

## 4. Apply the sky-blue liquid and frosted glass theme

Keep plain HTML, CSS and JavaScript. Use a pale sky-blue background, softly layered gradients and a translucent navigation bar. Use frosted panels with a light border for the balance summary and review queue. Keep forms and table rows nearly opaque so names, amounts and before/after balances stay readable. Give **Pending**, **Approved** and **Rejected** text labels as well as distinct colors.

On small screens, stack review actions and retain the labeled mobile transaction rows. Provide a solid background fallback when backdrop blur is unavailable, preserve keyboard focus indicators and respect reduced-motion preferences.

## 5. Verify and document

1. Start an isolated H2 database with an account holding ৳1,000. Submit a ৳300 withdrawal. Expect ৳1,000 and no new history row while pending. Approve it. Expect ৳700 and exactly one row showing ৳1,000 before and ৳700 after.
2. Submit and approve a deposit. Reject another request and verify its reason, unchanged balance and empty ledger impact. Test invalid amounts and a receiving balance at its limit.
3. Submit competing withdrawals, spend funds by transfer before approval, and send two decisions for the same request. Verify rollback, final balances and the number of posted entries.
4. Test customer isolation, anonymous access, admin-only decisions and direct calls to the old deposit and withdrawal URLs. Verify both login roles in a browser.
5. Reopen a copy of a V1.2 database and restart after creating pending and reviewed requests. Verify old history, new statuses, reviewer details and balances persist.
6. Check desktop and mobile layouts, keyboard operation, loading states and readable error messages. Update the README with the role table, API examples and the ৳300 walkthrough for the viva.
