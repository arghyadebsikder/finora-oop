# Finora Java Walkthrough (5 presenters)

Watch our presentation video on YouTube: <https://youtu.be/noOB3shvKKA>

Plain-language guide to the simplified Java backend (about 1,050 lines, 30 files). Split into 5 parts of roughly equal size. This version matches the current code.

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

**`BankUser`** (entity): `username`, `passwordHash`, `role`, and an optional `photo` (the profile picture, saved as a small text string).
- **Encapsulation:** fields are `private`. Getters but **no setters**, except one for the optional `photo`. The constructor is package-private, so only the `user` package can create users. The password hash getter is package-private too, so other packages cannot read it.
- `isAdmin()` hides the check `role == Role.ADMIN`.
- The empty `protected` constructor exists only because the database library (Hibernate) needs it.

**`UserRepository`**: an `interface` that `extends JpaRepository<BankUser, Long>`. We write no SQL and no implementation; Spring generates `save`, `findById`, etc. `findByUsername` is generated from its name. **Abstraction + interface inheritance.**

**`AuthController`**: `/api/auth/register`, `/api/auth/me`, and the two picture addresses `POST /api/auth/photo` (save or remove my picture) and `GET /api/auth/photo/{studentId}` (anyone's picture, so the sign-in page can show it). Shows **constructor injection** (Spring hands in `UserService`) and small `record`s (`Registration`, `Profile`).

**Student IDs:** if asked why `252-15-001` appears as `252_15_001` in the database: the browser (`auth.js`) turns hyphens into underscores at sign-in, because Java only accepts letters, digits and underscores. The screen shows hyphens again.

**OOP to emphasize:** inheritance (`BaseEntity`), encapsulation (`BankUser`), enums, interface + abstraction (`UserRepository`), dependency injection.

---

## Part 2: UserService and security

**Classes:** `UserService`, `SecurityConfig`

**`UserService`** (user business rules):
- `register`: checks the username (3 to 32 letters/digits/underscore, "admin" is reserved) and the password length, **hashes** the password and saves a new `CUSTOMER`. We never store the real password. A duplicate username becomes a friendly "already in use" error.
- `current(principal)`: finds the logged-in user.
- `savePhoto`: refuses a picture longer than 20,000 characters, and an empty picture removes it. `photoOf` returns a student's picture, or an empty text when there is none. The browser shrinks the picture to 128 by 128 before sending it, so no Java image code is needed.
- `implements UserDetailsService` and overrides `loadUserByUsername`: **interface implementation / polymorphism**. Spring Security only knows the interface and calls our version at login.
- Private `normalize` (trim + lowercase): a small hidden helper (encapsulation).
- There is no Java code that creates the admin. The admin and the demo students come from `data.sql`, which is SQL, not Java.

**`SecurityConfig`** (`@Configuration`): methods marked `@Bean` create objects Spring manages.
- `PasswordEncoder` returns `BCryptPasswordEncoder`. The return type is the interface, the object is one implementation (**polymorphism**).
- The `SecurityFilterChain` bean is "a list of rules at the door": who may call which URL (`permitAll`, `hasRole("ADMIN")`, `hasRole("CUSTOMER")`), plus form login and logout. The picture address `GET /api/auth/photo/*` is open to everyone so the sign-in page can show the demo students' pictures. CSRF is switched off on purpose to keep the demo simple.

**OOP to emphasize:** interface implementation, polymorphism, `@Bean` / dependency injection, business rules in a service rather than a controller.

---

## Part 3: Account (the core model) and its data classes

**Classes:** `Account`, `AccountRepository`, `InsufficientFundsException`, `AccountResponse`, `CreateAccountRequest`, `AmountRequest`, `TransferRequest`, `TransferResponse`, `AccountHolder`

**`Account`** (the best OOP class in the project):
- **Encapsulation:** `balance` is `private`. There is **no `setBalance`**. The only ways to change it are `deposit(amount)` and `withdraw(amount)`, and both validate first.
- **Rules live inside the object:** amount must be positive, at most 2 decimals, within the balance limit, and you cannot withdraw more than you have (throws `InsufficientFundsException`). An `Account` can never be put into an invalid state.
- **Constructor validation:** name cannot be blank or over 100 characters; balance starts at 0.00.
- **Two constructors (overloading):** the public one we use, and an empty `protected` one that only Hibernate uses when it loads a row.
- `BigDecimal` is used for money, not `double`, to avoid rounding errors.
- `visibleTo(user)`: the object answers "may this user see me?" (admin, or the owner).
- **Association (has-a):** `@ManyToOne BankUser owner`. Every account belongs to the student who opened it.

**`InsufficientFundsException`**: our own exception, **inheritance** from `RuntimeException`. A meaningful name makes errors easy to handle.

**`AccountRepository`**: same idea as `UserRepository`. `findByOwnerIdOrderById` is generated from the method name.

**Records (DTOs):** `CreateAccountRequest`, `AmountRequest`, `TransferRequest` carry input. `AccountResponse`, `TransferResponse` and `AccountHolder` carry output. `AccountHolder` is the safe public view of an account: number, name and student ID, with no balance. A **record** is an immutable class where Java writes the constructor and getters. We never send raw entities to the browser, so internal fields stay hidden (**abstraction / information hiding**). `AccountResponse.from(account)` is a static factory method that turns an `Account` into the reply.

**OOP to emphasize:** encapsulation (the main example), constructor validation and overloading, has-a relationship, custom exception + inheritance, immutability (records).

---

## Part 4: Transactions, AccountService, AccountController, error handling

**Classes:** `BankTransaction`, `TransactionResponse`, `TransactionRepository`, `AccountService`, `AccountController`, `AccountErrorHandler`

**`BankTransaction`** (entity, one history row): amount, time, sender, recipient, balances after. No setters; everything is set once in the constructor, so history cannot be edited later (**immutability / encapsulation**). One class covers three cases using `null`: deposit = no sender, withdrawal = no recipient, transfer = both. Two `@ManyToOne Account` links show **association**.

**`TransactionRepository`**: one custom query, `historyFor`, "all transactions where this account is sender or recipient, newest first."

**`TransactionResponse`**: turns an entry into what *one account* sees. A nested `enum Type` (DEPOSIT, WITHDRAWAL, TRANSFER_OUT, TRANSFER_IN) is decided with simple if/else. "Same data, different viewpoint."

**`AccountService`** (business logic):
- `create`: new `Account` for a customer.
- `list` / `details`: admins see all accounts, customers only their own.
- `transfer`: the main method. Check it's a customer, check the two accounts differ, load both, check the sender is allowed, `sender.withdraw`, `recipient.deposit`, save a `BankTransaction`. The service **never changes the balance itself**; it asks the `Account` objects (**delegation / encapsulation**).
- `@Transactional`: everything succeeds or nothing is saved. "Money never disappears halfway."
- The "balance after" on the review screen is worked out in the browser. Java checks everything again when the money is actually sent.
- `history`: loads transactions and converts them to `TransactionResponse`.
- `holder` / `holdersOf`: give back an `AccountHolder` (account number, name and student ID, never the balance) so the Send screen can show who you are about to pay. They accept a student ID such as `252-15-613` and turn the hyphens into underscores.
- `requireCustomer` / `requireAdmin` / `checkAccess`: small role and ownership checks.

**`AccountController`**: maps URLs to service calls (`GET /api/accounts`, `POST /{id}/transfer`, `GET /{id}/transactions`, `GET /{id}/holder`, `GET /student/{studentId}`, deposit/withdraw). Almost no logic: just `@PathVariable`, `@RequestBody`, and a call to the service. This is **separation of concerns**. Note `deposit` and `withdraw` go to `MoneyRequestService` (Part 5), they do not change balances directly.

**`AccountErrorHandler`** (`@RestControllerAdvice`): one central place that turns exceptions into HTTP responses: `IllegalArgumentException` = 400, `NoSuchElementException` = 404, `InsufficientFundsException` = 409. Controllers stay clean (**exception handling, one handler per exception type**).

**OOP to emphasize:** immutability, association, delegation to objects, layered architecture, centralized exception handling.

---

## Part 5: Money requests (approval workflow) and tests

**Classes:** `MoneyRequest`, `MoneyRequestService`, `MoneyRequestController`, `MoneyRequestRepository`, `MoneyRequestResponse`, and the test classes

**`MoneyRequest`** (entity): a customer's request to deposit or withdraw, waiting for an admin. Has two nested enums, `Type` (DEPOSIT, WITHDRAWAL) and `Status` (PENDING, APPROVED, REJECTED, CANCELLED). A **state machine** in plain Java: it starts `PENDING`, and `approve`, `reject`, `cancel` move it on. There are no setters; there are behavior methods instead (**encapsulation by behavior**). `recordDecision` is a private helper shared by approve and reject; `cancel` sets the status to `CANCELLED` and has no reviewer, because the student cancels it. Relationships: account, requester, reviewer, resulting transaction.

**`MoneyRequestService`**:
- `submit`: validates the amount (a withdrawal must be covered by the balance) and saves a `PENDING` request.
- `approve` (admin only): checks the request is still pending, applies the deposit or withdrawal to the `Account`, records a `BankTransaction`, then marks the request approved.
- `reject`: needs a reason. `cancel`: the customer withdraws their own pending request.
- `list` / `detail`: admin sees everything, a customer sees only their own.
- It calls `AccountService.requireAdmin/requireCustomer`: **services collaborating** through constructor injection.

**`MoneyRequestController`**: `/api/requests`, `/{id}/approve`, `/{id}/reject`, `/{id}/cancel`. Thin: just calls the service.

**`MoneyRequestResponse`**: DTO for the request. The "balance if approved" shown to the admin is worked out in the browser; Java checks the real rules when the admin presses Approve. **`MoneyRequestRepository`**: two generated finders (all requests newest first, or one requester's).

**Tests (`src/test`)**: 12 tests. Each one starts the app with a throwaway database that holds only the admin, and calls the real API. Run them with `.\mvnw.cmd test` (needs `JAVA_HOME` set to JDK 21).

| Test class (count) | What it proves |
|---|---|
| `AccountApiTests` (3) | Deposits and cash-outs change the balance only after approval. Bad amounts such as 0, -1 or 0.001 are refused (400), overspending gives 409. A failed transfer changes neither account (rollback). Data survives a restart. |
| `AccessTests` (3) | Signing in is required (401). Registration cannot create an admin and the password is stored hashed. A customer cannot see or use another customer's account (404); the admin sees every account. A profile picture can be saved and removed. |
| `MoneyRequestTests` (2) | Only the admin approves or rejects (403 for others). Rejecting needs a reason. Funds are checked again at approval time (409 if already spent). |
| `AuditWorkflowTests` (3) | A transfer does not reveal the other customer's account. A cancelled request cannot be approved (409). A wrong role gets a "FORBIDDEN" reply. |
| `BankingApplicationTests` (1) | The application starts. |

`TestSession` is a helper, not a test: it signs in and keeps the session between calls.

**Good one to show:** `historyShowsBothSidesAndRollsBackFailedTransfers` in `AccountApiTests`. Say: "If the second half of a transfer fails, the first half is undone."

**OOP to emphasize:** state transitions inside an entity, enums, collaboration between services, why tests matter.

---

## Concept cheat sheet

| Concept | Best example | Part |
|---|---|---|
| Encapsulation | `Account.balance` private, only `deposit`/`withdraw` | 3 |
| Encapsulation | `BankUser` (no setters except `photo`), hashed password | 1 |
| Inheritance | `Account extends BaseEntity` (also `BankUser`, `BankTransaction`, `MoneyRequest`); `InsufficientFundsException extends RuntimeException` | 1, 3 |
| Interface / polymorphism | `UserService implements UserDetailsService`; `PasswordEncoder` returns BCrypt | 2 |
| Abstraction | Repository interfaces (no SQL written); DTO records hide entities | 1, 3 |
| Association (has-a) | `Account -> BankUser`, `BankTransaction -> Account` | 3, 4 |
| Overloading / constructors | `Account` has two constructors; the public one validates the name | 3 |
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
