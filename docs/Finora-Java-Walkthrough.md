# Finora Java Walkthrough (5 presenters)

Plain-language guide to the simplified Java backend (about 1,100 lines, 29 files). Split into 5 parts of roughly equal size. This version matches the current code.

## Honest note on OOP concepts in this project

Finora is a good example of **encapsulation, inheritance, abstraction, polymorphism (interfaces), association (has-a), enums, and custom exceptions**. Inheritance is simple and small:
- `Account`, `BankUser`, `BankTransaction` and `MoneyRequest` all `extends BaseEntity` (our own abstract parent class).
- `InsufficientFundsException extends RuntimeException` (our class inheriting from a Java class).
- Repositories `extends JpaRepository` (interface inheritance; Spring writes the code).
- `UserService implements UserDetailsService` (interface implementation / polymorphism).

Do not claim more than this in the presentation. For example, no class overrides a method of `BaseEntity`, so do not call it polymorphism.

## The big picture (everyone should know this, 2 minutes)

```
Browser (JS) -> Controller -> Service -> Repository -> Database (H2)
                  |             |            |
              receives      business     saves/loads
              the request   rules        Entities
```

- **Entity**: a class stored as a database row (`Account`, `BankUser`, `BankTransaction`, `MoneyRequest`).
- **Record / DTO**: a small read-only class carrying data in or out of the API (`AmountRequest`, `AccountResponse`, ...).
- **Spring** creates the objects and passes them into constructors (dependency injection).

Packages: `com.finora.banking` (app start), `.user` (login/roles), `.account` (money).

---

## Part 1: App start, Spring basics, users

**Classes:** `BankingApplication`, `HelloController`, `BaseEntity`, `Role`, `BankUser`, `UserRepository`, `AuthController`

**`BankingApplication`**: the `main` method. `@SpringBootApplication` makes Spring scan the packages, create objects and start the web server. "This one line starts the whole backend."

**`HelloController`**: the smallest controller. `@RestController` + `@GetMapping("/hello")` maps a URL to a method. Good first demo.

**`BaseEntity`** (abstract class): the parent of every class saved in the database. It holds the `id` and `getId()` once, so the four child classes do not repeat them.
- **Inheritance:** `class BankUser extends BaseEntity` gets `getId()` without writing it.
- **Abstract:** you cannot write `new BaseEntity()`. It only exists to be extended.
- **Encapsulation:** `id` is `private`, so even a child class reads it through `getId()`.
- `@MappedSuperclass` tells the database library to put the `id` column in each child's table. There is no `BaseEntity` table.

**`Role`** (enum): a fixed set of values, `CUSTOMER` and `ADMIN`. The compiler stops typos like "Admn".

**`BankUser`** (entity): `username`, `passwordHash`, `role`.
- **Encapsulation:** fields are `private`. Getters but **no setters**. The constructor is package-private, so only the `user` package can create users. The password hash getter is package-private too, so other packages cannot read it.
- `isAdmin()` hides the check `role == Role.ADMIN`.
- The empty `protected` constructor exists only because the database library (Hibernate) needs it.

**`UserRepository`**: an `interface` that `extends JpaRepository<BankUser, Long>`. We write no SQL and no implementation; Spring generates `save`, `findById`, etc. `findByUsername` is generated from its name. **Abstraction + interface inheritance.**

**`AuthController`**: `/api/auth/register` and `/api/auth/me`. Shows **constructor injection** (Spring hands in `UserService`) and small `record`s (`Registration`, `Profile`).

**Student IDs:** if asked why `221-15-5678` appears as `221_15_5678` in the database: the browser (`auth.js`) turns hyphens into underscores at sign-in, because Java only accepts letters, digits and underscores. The screen shows hyphens again.

**OOP to emphasize:** inheritance (`BaseEntity`), encapsulation (`BankUser`), enums, interface + abstraction (`UserRepository`), dependency injection.

---

## Part 2: UserService and security

**Classes:** `UserService`, `SecurityConfig`

**`UserService`** (user business rules):
- `register`: checks the username (3 to 32 letters/digits/underscore, "admin" is reserved), then creates a `CUSTOMER`.
- `create`: checks the password length and **hashes** it before saving. We never store the real password. A duplicate username becomes a friendly "already in use" error.
- `current(principal)`: finds the logged-in user.
- `implements UserDetailsService` and overrides `loadUserByUsername`: **interface implementation / polymorphism**. Spring Security only knows the interface and calls our version at login.
- Private `normalize` (trim + lowercase): a small hidden helper (encapsulation).
- `setupAdmin`: creates the `admin` user on the first start if a password was given. Mention in one sentence and move on.

**`SecurityConfig`** (`@Configuration`): methods marked `@Bean` create objects Spring manages.
- `PasswordEncoder` returns `BCryptPasswordEncoder`. The return type is the interface, the object is one implementation (**polymorphism**).
- The `SecurityFilterChain` bean is "a list of rules at the door": who may call which URL (`permitAll`, `hasRole("ADMIN")`, `hasRole("CUSTOMER")`), plus form login and logout. CSRF is switched off on purpose to keep the demo simple.
- The `ApplicationRunner` bean is a startup helper that creates the admin. Skip the details.

**OOP to emphasize:** interface implementation, polymorphism, `@Bean` / dependency injection, business rules in a service rather than a controller.

---

## Part 3: Account (the core model) and its data classes

**Classes:** `Account`, `AccountRepository`, `InsufficientFundsException`, `AccountResponse`, `AccountDetails`, `CreateAccountRequest`, `AmountRequest`, `TransferRequest`, `TransferResponse`

**`Account`** (the best OOP class in the project):
- **Encapsulation:** `balance` is `private`. There is **no `setBalance`**. The only ways to change it are `deposit(amount)` and `withdraw(amount)`, and both validate first.
- **Rules live inside the object:** amount must be positive, at most 2 decimals, within the balance limit, and you cannot withdraw more than you have (throws `InsufficientFundsException`). An `Account` can never be put into an invalid state.
- **Constructor validation:** name cannot be blank or over 100 characters; balance starts at 0.00.
- `BigDecimal` is used for money, not `double`, to avoid rounding errors.
- `visibleTo(user)`: the object answers "may this user see me?" (admin, or the owner).
- **Association (has-a):** `@ManyToOne BankUser owner`.
- `assignOwner` / `canAssignToCustomer`: lets an admin link an older account without an owner to a customer. Brief mention only.

**`InsufficientFundsException`**: our own exception, **inheritance** from `RuntimeException`. A meaningful name makes errors easy to handle.

**`AccountRepository`**: same idea as `UserRepository`. `findByOwnerIdOrderById` is generated from the method name.

**Records (DTOs):** `CreateAccountRequest`, `AmountRequest`, `TransferRequest` carry input. `AccountResponse`, `TransferResponse`, `AccountDetails` carry output. A **record** is an immutable class where Java writes the constructor and getters. We never send raw entities to the browser, so internal fields stay hidden (**abstraction / information hiding**). `AccountResponse` has two constructors (**overloading**) and static factory methods `from(...)` and `forAdmin(...)`.

**OOP to emphasize:** encapsulation (the main example), constructor validation, has-a relationship, custom exception + inheritance, immutability (records), overloading.

---

## Part 4: Transactions, AccountService, AccountController, error handling

**Classes:** `BankTransaction`, `TransactionResponse`, `TransactionRepository`, `AccountService`, `AccountController`, `AccountErrorHandler`

**`BankTransaction`** (entity, one history row): amount, time, sender, recipient, balances after. No setters; everything is set once in the constructor, so history cannot be edited later (**immutability / encapsulation**). One class covers three cases using `null`: deposit = no sender, withdrawal = no recipient, transfer = both. Two `@ManyToOne Account` links show **association**.

**`TransactionRepository`**: one custom query, `historyFor`, "all transactions where this account is sender or recipient, newest first."

**`TransactionResponse`**: turns an entry into what *one account* sees. A nested `enum Type` (DEPOSIT, WITHDRAWAL, TRANSFER_OUT, TRANSFER_IN) is decided with simple if/else. "Same data, different viewpoint."

**`AccountService`** (business logic):
- `create`: new `Account` for a customer.
- `list` / `directory`: admins see all accounts, customers only their own.
- `transfer`: the main method. Check it's a customer, check the two accounts differ, load both, check the sender is allowed, `sender.withdraw`, `recipient.deposit`, save a `BankTransaction`. The service **never changes the balance itself**; it asks the `Account` objects (**delegation / encapsulation**).
- `@Transactional`: everything succeeds or nothing is saved. "Money never disappears halfway."
- The "balance after" on the review screen is worked out in the browser. Java checks everything again when the money is actually sent.
- `history`: loads transactions and converts them to `TransactionResponse`.
- `requireCustomer` / `requireAdmin` / `checkAccess`: small role and ownership checks.

**`AccountController`**: maps URLs to service calls (`GET /api/accounts`, `POST /{id}/transfer`, `GET /{id}/transactions`, deposit/withdraw, owner assignment). Almost no logic: just `@PathVariable`, `@RequestBody`, and a call to the service. This is **separation of concerns**. Note `deposit` and `withdraw` go to `MoneyRequestService` (Part 5), they do not change balances directly.

**`AccountErrorHandler`** (`@RestControllerAdvice`): one central place that turns exceptions into HTTP responses: `IllegalArgumentException` = 400, `NoSuchElementException` = 404, `InsufficientFundsException` = 409. Controllers stay clean (**exception handling, one handler per exception type**).

**OOP to emphasize:** immutability, association, delegation to objects, layered architecture, centralized exception handling.

---

## Part 5: Money requests (approval workflow) and tests

**Classes:** `MoneyRequest`, `MoneyRequestService`, `MoneyRequestController`, `MoneyRequestRepository`, `MoneyRequestResponse`, and the test classes

**`MoneyRequest`** (entity): a customer's request to deposit or withdraw, waiting for an admin. Has two nested enums, `Type` (DEPOSIT, WITHDRAWAL) and `Status` (PENDING, APPROVED, REJECTED, CANCELLED). A **state machine** in plain Java: it starts `PENDING`, and `approve`, `reject`, `cancel` move it on. There are no setters; there are behavior methods instead (**encapsulation by behavior**). `recordDecision` is a private helper shared by approve and reject. Relationships: account, requester, reviewer, resulting transaction. (`cancelledAt` is a small workaround so old database rows still work; do not dwell on it.)

**`MoneyRequestService`**:
- `submit`: validates the amount (a withdrawal must be covered by the balance) and saves a `PENDING` request. Uses a `switch` on the enum.
- `approve` (admin only): checks the request is still pending, applies the deposit or withdrawal to the `Account`, records a `BankTransaction`, then marks the request approved.
- `reject`: needs a reason. `cancel`: the customer withdraws their own pending request.
- `list` / `detail`: admin sees everything, a customer sees only their own.
- It calls `AccountService.requireAdmin/requireCustomer`: **services collaborating** through constructor injection.

**`MoneyRequestController`**: `/api/requests`, `/{id}/approve`, `/{id}/reject`, `/{id}/cancel`. Thin: just calls the service.

**`MoneyRequestResponse`**: DTO for the request. **`MoneyRequestRepository`**: two generated finders (all requests newest first, or one requester's).

**Tests (`src/test`)**: 13 tests. Each one starts the app with a throwaway database and calls the real API. Run them with `.\mvnw.cmd test` (needs `JAVA_HOME` set to JDK 21).

| Test class (count) | What it proves |
|---|---|
| `AccountApiTests` (4) | Deposits and cash-outs change the balance only after approval. Bad amounts such as 0, -1 or 0.001 are refused (400), overspending gives 409. A failed transfer changes neither account (rollback). Data survives a restart, including an old database. |
| `AccessTests` (2) | Signing in is required (401). Registration cannot create an admin and the password is stored hashed. A customer cannot see or use another customer's account (404). Only the admin links an unowned account. |
| `MoneyRequestTests` (2) | Only the admin approves or rejects (403 for others). Rejecting needs a reason. Funds are checked again at approval time (409 if already spent). |
| `AuditWorkflowTests` (4) | A transfer does not reveal the other customer's account. A cancelled request cannot be approved (409). Account owner names are shown to the admin only. A wrong role gets a "FORBIDDEN" reply. |
| `BankingApplicationTests` (1) | The application starts. |

`TestSession` is a helper, not a test: it signs in and keeps the session between calls.

**Good one to show:** `historyShowsBothSidesAndRollsBackFailedTransfers` in `AccountApiTests`. Say: "If the second half of a transfer fails, the first half is undone."

**OOP to emphasize:** state transitions inside an entity, enums, collaboration between services, why tests matter.

---

## Concept cheat sheet

| Concept | Best example | Part |
|---|---|---|
| Encapsulation | `Account.balance` private, only `deposit`/`withdraw` | 3 |
| Encapsulation | `BankUser` no setters, hashed password | 1 |
| Inheritance | `Account extends BaseEntity` (also `BankUser`, `BankTransaction`, `MoneyRequest`); `InsufficientFundsException extends RuntimeException` | 1, 3 |
| Interface / polymorphism | `UserService implements UserDetailsService`; `PasswordEncoder` returns BCrypt | 2 |
| Abstraction | Repository interfaces (no SQL written); DTO records hide entities | 1, 3 |
| Association (has-a) | `Account -> BankUser`, `BankTransaction -> Account` | 3, 4 |
| Overloading / constructors | `AccountResponse` two constructors; validated `Account` constructor | 3 |
| Enums | `Role`, `MoneyRequest.Status` / `Type`, `TransactionResponse.Type` | 1, 4, 5 |
| Exceptions | custom exception + `AccountErrorHandler` | 3, 4 |
| Dependency injection | every controller/service constructor | 1, 2 |
| Layered design | Controller -> Service -> Repository -> Entity | all |

## Suggested split and timing (about 4 to 5 minutes each)

1. Part 1: Foundation (Spring start, users, repositories)
2. Part 2: Login and roles
3. Part 3: Account model (the star OOP part)
4. Part 4: Transfers and history
5. Part 5: Approval workflow and tests

Tip: whoever has Part 3 should go through `Account.java` slowly. It is the clearest OOP example for the teacher.
