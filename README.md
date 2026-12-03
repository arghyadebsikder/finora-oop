# Finora Banking System V1.4

Finora is a local Java OOP lab project. Customers open accounts, request deposits and withdrawals, and transfer money. Administrators monitor accounts and review requests. V1.4 adds transfer confirmation, safe retry, pending-request cancellation, paged search and an accessible sky-blue workspace. The dashboard uses plain HTML, CSS and JavaScript.

## Run it in IntelliJ on Windows

1. Open `C:\Users\Labib\OneDrive\Documents\GitHub\finora-oop\pom.xml` as a Maven project. Use **JDK 21** as the project SDK.
2. Choose **Maven → Reload All Maven Projects** to fetch Spring Security and the existing dependencies. The first Maven build needs access to Maven Central.
3. Open `BankingApplication.java` and run `main`. Set the working directory to the project root, especially if you already have a `finora-db.mv.db` file. Finora listens on `127.0.0.1:8080`.
4. Open [Finora](http://127.0.0.1:8080/). Choose **Register**, set a username and password and choose **Create login**. The dashboard signs you in after registration. Choose **Create account** to open your first bank account at ৳0.00.
5. For the next visit, choose **Sign in** with the same credentials. Use **Sign out** when finished. Accounts, credentials and recorded transactions are stored in H2. An inactive session expires after 30 minutes.

The terminal equivalents from the project root are `.\mvnw.cmd test` and `.\mvnw.cmd spring-boot:run`. To package the app, run `.\mvnw.cmd package` and then `java -jar .\target\banking-1.4.0.jar`. You can also run the test package from IntelliJ.

### Set up the local administrator

Under **Run → Edit Configurations → BankingApplication → Environment variables**, add `FINORA_ADMIN_PASSWORD` and set its value to a private password of at least 10 characters and at most 72 UTF-8 bytes. Restart Finora against the intended database. On its first configured startup, Finora creates the reserved username `admin`. Sign in with `admin` and that password. Once created, its stored password continues to work when the variable is removed. Changing the variable does not reset an existing administrator's password.

Public registration always creates a **CUSTOMER**. The application creates an **ADMIN** only through the local setup above. There is no built-in administrator password.

| Action | Customer | Administrator |
| --- | --- | --- |
| List, search, inspect accounts or read history | Own accounts | All accounts |
| Open an account | Owned by that customer | — |
| Request a deposit or withdrawal | Own accounts | — |
| Send a transfer | Verify the destination ID, review the amount and confirm | Monitor in account history |
| View requests | Own requests | All requests |
| Approve or reject requests | — | Decide pending requests |
| Cancel pending requests | Cancel your own pending request | See the recorded cancellation |
| Link an older account to a customer | — | Assign unowned or formerly admin-owned accounts in **Account details** |

**Upgrading an existing file.** Start Finora with the same H2 file and working directory. Hibernate adds missing tables for requests and payment receipts. It also adds a nullable cancellation timestamp to older request rows. The existing accounts, balances, owners, requests and transaction history carry forward. An administrator can link legacy accounts that are unassigned or were opened by the administrator in V1.2. If your original database used a password, supply that same `FINORA_DB_PASSWORD`.

### Recover a password locally

The lab operator can reset a customer or administrator password by running Finora once in non-web mode against the same H2 file. Stop the normal app before the recovery run. From the project root, build the JAR, then use the following PowerShell commands. Enter the existing username and the new password when prompted.

```powershell
$recovery = Get-Credential -Message 'Finora username and new lab password'
$env:FINORA_RECOVERY_USERNAME = $recovery.UserName
$env:FINORA_RECOVERY_PASSWORD = $recovery.GetNetworkCredential().Password
try {
    java -jar .\target\banking-1.4.0.jar --spring.main.web-application-type=none
} finally {
    Remove-Item Env:FINORA_RECOVERY_USERNAME, Env:FINORA_RECOVERY_PASSWORD
}
```

Start the normal app again and sign in with the new password. The recovery runner updates the BCrypt hash for that username and leaves its roles and account links intact. The recovery controls are available from the computer running the project.

## A five-minute demonstration

1. Register Arghya and create an account. Select **Deposit**, enter **৳1,000** and choose **Request deposit**. Check **My requests** for **Pending** and the overview for ৳0.00.
2. In a separate browser profile, sign in as `admin`. A first visit to **Request queue** shows the oldest pending requests first. Open the deposit row, read the checked balance, select **Approve**, and choose **Confirm approval**. Return to Arghya's dashboard or refresh it to see ৳1,000 and one posted deposit.
3. As Arghya, request a **৳300 withdrawal**. His balance stays at ৳1,000 while it is pending. Approve the withdrawal as admin. Arghya's refreshed dashboard shows ৳700 and the history records ৳1,000 before and ৳700 after.
4. Submit another deposit. In the admin review dialog, choose **Reject**, enter a reason and confirm. Use the **Rejected** filter to read the reason. That decision adds no transaction.
5. Create a second customer account in another browser profile. From Arghya's account, enter its ID and **৳50**. Review the destination and select **Confirm transfer**. Both accounts show the transfer in history, and Arghya's balance moves from ৳700 to ৳650. Open the posted ledger entry from the receipt.

| Selected account | Movement | Amount | Balance before | Balance after |
| --- | --- | ---: | ---: | ---: |
| Arghya | Deposit | +৳1,000.00 | ৳0.00 | ৳1,000.00 |
| Arghya | Withdrawal | −৳300.00 | ৳1,000.00 | ৳700.00 |
| Arghya | Transfer sent | −৳50.00 | ৳700.00 | ৳650.00 |
| Second customer | Transfer received | +৳50.00 | ৳0.00 | ৳50.00 |

## How the Java code works

### 1. A user login and a bank account are different objects

`BankUser` represents the person who signs in. It has a generated ID, a unique normalized username, a password hash and a `Role`. The enum has two possible values, `CUSTOMER` and `ADMIN`. `@Enumerated(EnumType.STRING)` stores the role name in H2.

`Account` represents a place where money is held. It still owns the validation and arithmetic in `deposit` and `withdraw`. Its new private `owner` field uses `@ManyToOne` because one login can own several accounts. The display name on the account is separate from this relationship. `UserRepository.findByUsername` looks up a login and `AccountRepository.findByOwnerIdOrderById` loads the accounts belonging to that login.

### 2. Registration saves a password hash

`AuthController.register` reads the JSON into a small Java record. `UserService.register` normalizes the username, reserves `admin`, validates the password and chooses the customer role on the server. `PasswordEncoder.encode` creates a salted BCrypt hash. A unique database constraint handles two attempts to register the same username. The response contains the normalized username and role. The password and hash stay out of the response.

### 3. Login creates a server session

The browser submits the username and password to `POST /api/auth/login`. Spring Security supplies this endpoint. You will find its configuration in `SecurityConfig`. Spring calls `UserService.loadUserByUsername` to obtain the user's stored hash and role. A successful check establishes a server-side session. The browser sends its HTTP-only session cookie on later requests.

Before each POST, `auth.js` reads a token from `GET /api/auth/csrf` and sends it in the `X-CSRF-TOKEN` header. Spring Security checks the token for operations such as registration, login, logout and moving money. `GET /api/auth/me` returns the signed-in username and role, which lets the dashboard restore the session after refreshing. Logout invalidates the session.

### 4. Authorization follows the money

The `Principal` parameter in `AccountController` represents the authenticated login supplied by Spring. `UserService.current` finds the corresponding user in H2. The browser supplies an account ID and an amount. The server supplies the identity used to authorize them.

For a withdrawal request, `MoneyRequestService.submit` checks the customer role and looks up an account the customer can access. `Account.amountForWithdrawal` checks the amount and available funds without changing the balance. The role and ownership checks also protect deposits and the sending side of a transfer. A customer who tries to open a private account owned by someone else receives 404. `SecurityConfig` restricts review to administrators.

Transfers still lock both rows in ID order and commit both balance changes and one history entry together. The receipt includes the sending balance and the recipient ID. It includes the receiving account's balance only when the signed-in user can view that account. The directory and its totals also include only the accounts returned for that login.

### 5. A request becomes a transaction when the admin approves

1. **Submit.** `AccountController` reads the account ID and amount. It calls `MoneyRequestService.submit` with the chosen type. A `MoneyRequest` starts with a `PENDING` enum value. Its account and requester fields use `@ManyToOne` because one account or login can have many requests. `MoneyRequestResponse` sends back the request ID and status.
2. **Review.** `MoneyRequestController` reads the decision. `MoneyRequestRepository.findLockedById` asks H2 for a write lock on that request. If it has already been reviewed, the service returns HTTP 409. A valid rejection stores the reason, reviewer and decision time.
3. **Post the approved movement.** `MoneyRequestService.approve` locks the account row and calls `deposit` or `withdraw`. The entity applies its existing decimal arithmetic and balance rules. The service saves a `BankTransaction`, links it to the request, and records the decision.
4. **Commit.** `@Transactional` keeps these database writes together. If the approval fails, the balance, history and request status are restored by rollback. While a withdrawal is pending, money can still be transferred. Approval checks the current balance, so a prior transfer can make approval fail with HTTP 409. The request stays pending for later approval or rejection.

`MoneyRequestRepository.findForQueue` returns newest-first results. It limits customers to their own requests and accepts status and type filters for both roles. `requests.js` refreshes this list after submission, a review or a filter change.

### 6. A historical balance comes from that transaction

`BankTransaction` already records a positive amount and each participating account's balance immediately after the movement. `TransactionResponse.forAccount` identifies which side the selected account was on. It uses `BigDecimal` to reverse just that movement.

- For a **debit**, `before = after + amount`. Sending ৳300 and ending at ৳700 means starting at ৳1,000.
- For a **credit**, `before = after − amount`. Receiving ৳300 and ending at ৳300 means starting at ৳0.

Because these are values from the historical row, later movements cannot change an earlier before/after pair. This works for saved V1.1 transactions without rewriting them. V1.0 stored only balances, so money movements made before history was introduced cannot be reconstructed.

### 7. Search, filters and details

`app.js` receives a list that the server has already restricted by ownership. For this small lab, the browser filters that list by name, ID and balance, and filters the selected account's history by movement type. Filtering changes which rows are displayed. It leaves both the data and the overview total intact.

Selecting a holder calls `GET /api/accounts/{id}`. `AccountDetails` returns the account ID, holder name, current balance and owner username. Its `canAssignOwner` flag tells the admin screen whether the account can be linked to a customer. On narrow screens history rows show the amount and the two labeled balances together. All financial values and history entries on the dashboard come from Spring.

### 8. How a retry returns the original result

Before sending a money action, `money.js` generates a UUID and sends it as `Idempotency-Key`. `PaymentService` locks the customer row, then looks for an earlier receipt with that customer and key. If the account IDs, operation and amount match, it returns the original response. A changed payload with the same key returns 409. On a first submission, the service saves the receipt in the same transaction as the transfer or request. That is what prevents duplicate money actions after a lost response.

The browser shows **Check status** if the outcome is uncertain and keeps the submitted reference in session storage for that login. If a result is already saved, Finora displays it. If the lookup finds no saved result, the user can explicitly retry the same payload and key. The original JSON action routes also accept callers that omit the optional key.

### 9. How an administrator verifies a decision

Opening **Review request** fetches the latest request and balance. The service reuses the account's amount rules to calculate **Balance if approved**. The actual approval still obtains the database locks and checks the latest state before posting. After an insufficient-funds conflict, Finora reloads the details. After a timed-out response, **Check status** shows whether a decision reached the server. A customer cancellation uses the same request lock, so approval and cancellation cannot both take effect.

## API map

| Method and path | Purpose |
| --- | --- |
| `GET /api/auth/csrf` | Obtain a token and session cookie for POST requests |
| `POST /api/auth/register` | JSON with `username` and `password`; creates a customer |
| `POST /api/auth/login` | Form-encoded `username` and `password`; establishes the session |
| `GET /api/auth/me` / `POST /api/auth/logout` | Read the current profile / end the session |
| `GET /api/accounts` / `POST /api/accounts` | List accessible accounts / open one with `{"holderName":"Arghya"}` |
| `GET /api/accounts/{id}` | Open protected account details |
| `POST /api/accounts/{id}/deposit` or `/withdraw` | Customer submits `{"amount":"100.00"}` and receives a pending request with HTTP 201 |
| `POST /api/accounts/{id}/transfer` | Transfer using `{"toAccountId":2,"amount":"30.00"}` |
| `POST /api/accounts/{id}/transfer-preview` | Check the destination and resulting source balance before posting |
| `GET /api/accounts/submissions/{key}` | Look up the authenticated customer's saved payment result |
| `GET /api/accounts/{id}/transactions` | Return newest-first history with `balanceBefore` and `balanceAfter` |
| `GET /api/accounts/{id}/transactions/page` | Search one bounded page by `reference`, `type`, `from` or `through`. Date filters use Dhaka time. |
| `GET /api/requests` | List accessible requests. Optional filters include `?status=PENDING&type=WITHDRAWAL` |
| `GET /api/requests/page` | Return 10 requests per page. Supports `status`, `type`, `q`, `oldestFirst` and zero-based `page`. |
| `GET /api/requests/{id}` | Open a visible request and calculate its projected balance |
| `POST /api/requests/{id}/cancel` | Customer cancels a pending request they submitted |
| `POST /api/requests/{id}/approve` | Administrator posts the movement and records approval |
| `POST /api/requests/{id}/reject` | Administrator records a rejection using `{"reason":"Amount could not be verified."}` |
| `POST /api/accounts/{id}/owner` | Administrator links an eligible account using `{"username":"arghya"}` |
| `POST /api/accounts/{id}/owner-preview` | Validate and show the matched customer before the assignment |

### Try the authenticated API in Windows PowerShell

Start Finora with the administrator set up. This example uses two sessions in the same PowerShell window. Use a new username on your first run. On later runs you can skip the registration line and sign in as the existing customer.

```powershell
$base = 'http://127.0.0.1:8080'
$session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$adminSession = New-Object Microsoft.PowerShell.Commands.WebRequestSession
function Get-FinoraHeaders($webSession) {
    $csrf = Invoke-RestMethod "$base/api/auth/csrf" -WebSession $webSession
    return @{ 'X-CSRF-TOKEN' = $csrf.token }
}
$user = Read-Host 'Username'
$secret = Get-Credential -UserName $user -Message 'Enter your Finora lab password'
$pass = $secret.GetNetworkCredential().Password
$registration = @{ username = $user; password = $pass } | ConvertTo-Json
Invoke-RestMethod "$base/api/auth/register" -Method Post -WebSession $session -Headers (Get-FinoraHeaders $session) -ContentType 'application/json' -Body $registration
Invoke-RestMethod "$base/api/auth/login" -Method Post -WebSession $session -Headers (Get-FinoraHeaders $session) -Body @{ username = $user; password = $pass }
$account = Invoke-RestMethod "$base/api/accounts" -Method Post -WebSession $session -Headers (Get-FinoraHeaders $session) -ContentType 'application/json' -Body '{"holderName":"Lab account"}'
$accountUrl = "$base/api/accounts/$($account.id)"
$deposit = Invoke-RestMethod "$accountUrl/deposit" -Method Post -WebSession $session -Headers (Get-FinoraHeaders $session) -ContentType 'application/json' -Body '{"amount":"1000.00"}'
$deposit | Select-Object id,status,currentBalance

$adminSecret = Get-Credential -UserName 'admin' -Message 'Finora administrator password'
$adminLogin = @{ username = 'admin'; password = $adminSecret.GetNetworkCredential().Password }
Invoke-RestMethod "$base/api/auth/login" -Method Post -WebSession $adminSession -Headers (Get-FinoraHeaders $adminSession) -Body $adminLogin
Invoke-RestMethod "$base/api/requests/$($deposit.id)/approve" -Method Post -WebSession $adminSession -Headers (Get-FinoraHeaders $adminSession)

$withdrawal = Invoke-RestMethod "$accountUrl/withdraw" -Method Post -WebSession $session -Headers (Get-FinoraHeaders $session) -ContentType 'application/json' -Body '{"amount":"300.00"}'
Invoke-RestMethod "$base/api/requests/$($withdrawal.id)/approve" -Method Post -WebSession $adminSession -Headers (Get-FinoraHeaders $adminSession)
Invoke-RestMethod "$base/api/accounts/$($account.id)/transactions" -WebSession $session | ConvertTo-Json
Invoke-RestMethod "$base/api/requests?status=APPROVED" -WebSession $session | ConvertTo-Json
Invoke-RestMethod "$base/api/auth/logout" -Method Post -WebSession $session -Headers (Get-FinoraHeaders $session)
Invoke-RestMethod "$base/api/auth/logout" -Method Post -WebSession $adminSession -Headers (Get-FinoraHeaders $adminSession)
```

## Files to open for the viva

| Package or directory | Files and responsibilities |
| --- | --- |
| `com.finora.banking` | `BankingApplication` starts Spring. `HelloController` retains the original greeting. |
| `user` | `BankUser` and `Role` model identities. `UserRepository` loads them. `UserService` registers and looks them up. `SecurityConfig` configures access, sessions and admin setup. `AuthController` exposes registration, profile and CSRF. |
| `account` | `Account` and `BankTransaction` are the persistent business objects. `AccountService` applies permissions and money rules within transactions. `AccountController` maps requests. `AccountRepository` and `TransactionRepository` read and write H2. |
| Account API types | `CreateAccountRequest`, `AmountRequest` and `TransferRequest` read input. `AccountResponse`, `AccountDetails`, `TransactionResponse` and `TransferResponse` describe output. `AccountErrorHandler` and `InsufficientFundsException` handle errors. |
| Request workflow | `MoneyRequest` stores pending and reviewed requests. `MoneyRequestService` handles submission, approval and rejection. `MoneyRequestRepository` loads and locks requests. `MoneyRequestController` maps list and decision routes. `MoneyRequestResponse` supplies the fields the browser displays. |
| Payment retry | `PaymentService` applies an action once per customer and key. `PaymentReceipt` stores the action details and the original response. |
| `src/main/resources/static` | `index.html` defines forms, tables and dialogs. `styles.css` draws the sky-blue glass theme. `auth.js` handles sessions, `app.js` handles account and history views, `money.js` handles transfer review and safe retry, and `requests.js` handles the queue and decisions. |
| `src/test/java/com/finora/banking` | `AuditWorkflowTests` covers keyed retries, transfer preview, paged search, cancellation and ownership. `MoneyRequestTests` covers approval, filters and concurrent decisions. `AccountApiTests` checks money, transfers, history and persistence. `AccessTests` covers role isolation. |

**A viva example.** “I submitted a ৳300 withdrawal from an account with ৳1,000. Finora stored a pending request. When the admin approved it, the service locked the request and the account so the withdrawal could post once. It saved the new ৳700 balance, the transaction and the approval together. The customer can trace the approval to the withdrawal in history.”

## Troubleshooting

- **Sign-in works but the directory is empty.** A user login and a bank account are separate. Create an account, or have the administrator link an older account to that login.
- **A POST returns 403.** Keep the same session cookie and obtain a current CSRF token. Use a customer login for money operations and an administrator login for decisions and owner assignment.
- **The API returns 401, 404 or 409.** Sign in again for 401. For 404, check the ID and ownership. On approval, a 409 can mean that another decision was recorded first, that cash was already spent, or that the resulting deposit would exceed the balance limit. The response message gives the reason.
- **IntelliJ cannot resolve Spring Security or JPA.** Open the root POM as a Maven project, select JDK 21 and reload Maven dependencies. Check the first download error if Maven Central is unreachable.
- **A database is locked or appears empty after restarting.** Stop the other instance using that H2 file. Use the same working directory and datasource settings as your earlier run.

The [earlier V1.0–V1.1 tutorial](docs/Finora-V1.1-guide.md) retains the original class-by-class OOP walkthrough, account examples and transfer implementation from before login was added.
