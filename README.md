# Finora Banking System V1.1

A local OOP lab project built with Java 21, Spring Boot 4.1.2, Maven and an embedded H2 database. Create accounts, deposit or withdraw taka, transfer between accounts, and view each account's transaction history. The browser and the API share one local address.

Upgrading from V1.0? Start with the [transfer and history walkthrough](#12-transfers-and-transaction-history). Existing balances carry forward. Finora starts recording history with the first successful money operation after the upgrade.

## Run Finora in IntelliJ on Windows 11

1. Open IntelliJ IDEA. Choose **File → Open**, select `C:\Users\Labib\OneDrive\Documents\GitHub\finora-oop\pom.xml` and open it as a project. If you already have this project open, use that window.
2. In **File → Project Structure → Project**, select a **JDK 21** installation for the SDK. If it is missing, use **Download JDK**, choose version 21 and a vendor such as Eclipse Temurin. Select the SDK default language level.
3. Open **View → Tool Windows → Maven**. Choose **Reload All Maven Projects** (called **Sync/Reload All Maven Projects** in some versions). Let IntelliJ finish indexing and downloading dependencies. The first download needs access to Maven Central.
4. Open `src/main/java/com/finora/banking/BankingApplication.java`. Click the green triangle beside `main` and choose **Run 'BankingApplication.main()'**. If you edit its run configuration, set the working directory to the project root, `$PROJECT_DIR$`.
5. Look for `Tomcat started on port 8080` and `Started BankingApplication` in the Run window. Open [the dashboard](http://127.0.0.1:8080/) in a browser. [The greeting](http://127.0.0.1:8080/hello) still runs your original controller.
6. Choose **Create account**, enter a name, and submit. The new account is selected in **Manage balance**. Deposit `1000`, switch to **Withdraw**, and enter `300`. The row and total should both show ৳700.00 if this is the only account.
7. Stop the app with IntelliJ's red square. Start it again from the same directory and refresh the browser. The same ID, holder name and balance should appear.

**PowerShell alternative** — From the repository root, the Maven Wrapper uses the Maven version pinned by the project. Use one launch method at a time.

```powershell
Set-Location 'C:\Users\Labib\OneDrive\Documents\GitHub\finora-oop'
java -version
.\mvnw.cmd --version
.\mvnw.cmd test
.\mvnw.cmd spring-boot:run
```

The wrapper's version output should report Java 21. To build an executable JAR, run `.\mvnw.cmd package` and then `java -jar .\target\banking-1.1.0.jar`. Stop a terminal launch with **Ctrl+C**.

## Follow the code in IntelliJ

```text
finora-oop/
  .gitattributes
  .gitignore
  .mvn/wrapper/maven-wrapper.properties
  mvnw
  mvnw.cmd
  pom.xml
  README.md
  src/main/java/com/finora/banking/
    BankingApplication.java
    HelloController.java
    account/
      Account.java
      AccountRepository.java
      AccountService.java
      AccountController.java
      CreateAccountRequest.java
      AmountRequest.java
      AccountResponse.java
      InsufficientFundsException.java
      AccountErrorHandler.java
      BankTransaction.java
      TransactionRepository.java
      TransactionResponse.java
      TransferRequest.java
      TransferResponse.java
  src/main/resources/
    application.properties
    static/
      index.html
      styles.css
      app.js
    templates/                     (empty starter directory)
  src/test/java/com/finora/banking/
    BankingApplicationTests.java
    AccountApiTests.java
```

IntelliJ keeps local settings in `.idea/`. The starter also supplied a local `HELP.md`. Maven writes build output to `target/`. Running the default application creates `finora-db.mv.db` in its working directory. Git ignores the database and build output.

## 1. From main to a running web application

Start with `BankingApplication.java`. Its `public static void main(String[] args)` is the same entry point you already know from Java. There are no instance fields or custom constructors in this class. The main method has one job.

```java
SpringApplication.run(BankingApplication.class, args);
```

Spring Boot starts Spring, reads the settings, creates the application's managed objects and starts embedded Tomcat. Tomcat listens for HTTP requests. You can think of it as the piece that spends its time waiting for the browser while your controller supplies the response.

`@SpringBootApplication` marks this class as configuration, enables automatic configuration, and tells Spring to scan this package and its children for components. The package placement matters. `com.finora.banking.account` is under `com.finora.banking`, so Spring discovers the service and controllers there. Boot also configures the JPA repository and entity scanning from the application package.

A Spring-managed object is called a **bean**. For example, Spring provides an implementation of `AccountRepository`, passes it to the `AccountService` constructor, and passes the service to the `AccountController` constructor. This is **constructor-based dependency injection**. In ordinary Java, a caller might build that chain with `new`. Here the constructors make the same requirements explicit, and Spring supplies the objects. With one constructor, these production classes do not need `@Autowired`. Their `private final` fields keep those references fixed.

`HelloController` is the small original example. It has no fields or custom constructor. `@RestController` registers it as a web controller, and `@GetMapping("/hello")` maps a GET request to `hello()`. Its return value is plain text. The account controller uses the same mechanism with structured data.

## 2. What Maven supplies

`pom.xml` is the recipe Maven reads to resolve libraries, compile, run tests and package the program. Its coordinates are `com.finora:banking:1.1.0`. The Boot parent pins compatible library versions. The `java.version` property is `21`.

| Entry in the POM | Job in Finora |
| --- | --- |
| `spring-boot-starter-webmvc` | Spring MVC routes requests, Jackson converts JSON, and embedded Tomcat serves the site. |
| `spring-boot-starter-data-jpa` | Supplies `JpaRepository` and the infrastructure for Hibernate, database connections and transactions. This was the missing dependency behind the unresolved import. |
| `h2` with runtime scope | Provides the database engine and JDBC driver when the application runs. The Java source uses standard persistence types. |
| `spring-boot-devtools` | Supports development-time restart in the IDE. |
| `spring-boot-starter-webmvc-test` and `junit-platform-launcher` | Supply the MVC test tools, JUnit assertions and a compatible launcher for the test engine. |
| `spring-boot-maven-plugin` | Runs the application through Maven and packages an executable JAR. |

The wrappers `mvnw.cmd` and `mvnw` start Maven on Windows and Unix respectively. They read `.mvn/wrapper/maven-wrapper.properties`, which pins Maven 3.10.0. Maven normally caches downloaded libraries under `%USERPROFILE%\.m2\repository`. Adding an import to a Java file relies on that library being present on the project's classpath.

## 3. How Finora remembers a balance

Spring Boot reads `src/main/resources/application.properties` when it starts.

| Setting | Meaning |
| --- | --- |
| `spring.application.name=banking` | The application name used in the logs. |
| `server.address=127.0.0.1` and `server.port=8080` | Tomcat accepts connections on this computer's IPv4 loopback address. |
| `spring.datasource.url=jdbc:h2:file:./finora-db;DB_CLOSE_ON_EXIT=FALSE` | JDBC opens a file-backed H2 database relative to the working directory. The option lets the application manage shutdown. The persisted file is `finora-db.mv.db`. |
| `spring.datasource.driver-class-name=org.h2.Driver` | Selects H2's JDBC driver. JDBC is Java's database connection API. |
| `spring.datasource.username` and `spring.datasource.password` | The local database user is `finora`. A new lab database uses an empty password by default. Set `FINORA_DB_PASSWORD` in the IntelliJ run configuration or terminal to use an existing database's password. |
| `spring.jpa.hibernate.ddl-auto=update` | Hibernate creates missing mapped tables or updates their structure at startup. This lets the lab keep rows across runs. |
| `spring.jpa.open-in-view=false` | The web layer does not keep a persistence session open for the rest of the request after the service transaction finishes. |

**JPA** defines how Java objects map to persistent data. **Hibernate** implements that specification. **H2** stores the resulting rows. When the application stops, ordinary Java objects disappear from memory. The records already committed to the H2 file remain.

## 4. Account.java — one object, one row

Read the fields first. `@Entity` makes `Account` a persistent class. `@Table(name = "accounts")` chooses its table. Hibernate accesses its private fields directly because the mapping annotations are placed on the fields.

| Java field | Database role | Example |
| --- | --- | --- |
| `Long id` | `@Id` declares the primary key. `@GeneratedValue(strategy = GenerationType.IDENTITY)` lets H2 generate a unique ID when inserting. A new unsaved object can have a null ID. | `1` |
| `String holderName` | A required name, up to 100 characters. Hibernate maps it to `holder_name`. Multiple people can share a name because identity comes from the ID. | `Arghya` |
| `BigDecimal balance` | A required fixed-point decimal with 15 total digits, including two after the decimal point. | `700.00` |

The **protected no-argument constructor** gives Hibernate a way to create an object and populate it from a row. The **public `Account(String holderName)` constructor** is used when opening a new account. It rejects missing or blank names, strips surrounding whitespace, checks the length and sets the balance to `BigDecimal.ZERO.setScale(2)`.

`getId()`, `getHolderName()` and `getBalance()` let other classes read state. The meaningful ways to change a balance are `deposit(amount)` and `withdraw(amount)`. Keeping the fields private prevents another class from assigning an arbitrary balance.

`validAmount` is a private helper used by both operations. It checks for a non-null, positive amount, allows at most two decimal places, and checks the range before normalizing to scale two. A stored balance can be at most ৳9,999,999,999,999.99. A deposit also checks the **resulting** balance. An account already at that limit cannot receive another poisha.

Java `BigDecimal` represents a decimal amount exactly when created from decimal text. For example, `new BigDecimal("0.10")` stores ten poisha exactly. Decimal arithmetic returns a **new** object, so withdrawal uses `balance = balance.subtract(withdrawal)`. The comparison `balance.compareTo(withdrawal) < 0` asks whether the available balance is smaller. Equality is allowed, so withdrawing the full balance leaves exactly `0.00`.

## 5. Repository and service — finding a row and changing it safely

`AccountRepository` is an interface extending `JpaRepository<Account, Long>`. Read the generic arguments as “manage Account entities whose IDs are Long.” An interface has no constructor here. Spring Data supplies an implementation at runtime. The service calls inherited methods such as `save` and `findAll`. Hibernate translates persistence operations into SQL and sends them through JDBC to H2.

There is one extra method, `findLockedById(Long id)`. Spring Data reads `ById` as a lookup on the ID field. Its result is `Optional<Account>`, which can hold either the account or an empty result. `@Lock(PESSIMISTIC_WRITE)` requests a database write lock for that row during the transaction. Think of two windows both trying to withdraw the last ৳700. Once one request holds the lock, the next must wait and read the updated balance before making its decision.

`AccountService` receives two repositories through its constructor. `accounts` loads the accounts being changed and `transactions` saves and reads their history. `@Service` makes this class discoverable by Spring. It defines the work that must succeed or fail together.

| Service method | What it does |
| --- | --- |
| `create(name)` | Constructs a validated `Account` and calls `accounts.save(...)` in a transaction. |
| `list()` | Uses `findAll(Sort.by("id"))` in a read-only transaction. This returns accounts in ascending ID order. |
| `deposit(id, amount)` | Locks the account, calls its `deposit` method, saves a history entry and returns the updated account. |
| `withdraw(id, amount)` | Locks the account, calls `withdraw` and records a successful withdrawal. |
| `transfer(fromId, toId, amount)` | Locks both accounts, debits one, credits the other and saves one shared history entry. |
| `history(id)` | Checks the account exists and reads its recorded movements in a read-only transaction. |
| `accountForUpdate(id)` | Shares the locked lookup across the three money operations. An empty `Optional` becomes a `NoSuchElementException`. |

A **transaction** is a unit of database work. Spring wraps calls to the public `@Transactional` service methods. When a method returns successfully, Spring commits. If an unchecked exception escapes it, Spring rolls back. An account loaded inside this transaction is a **managed entity**. Hibernate detects a changed balance and writes an `UPDATE` when it flushes. This **dirty checking** is why the service does not call `save` a second time after a deposit or withdrawal.

This split answers a common viva question. The entity knows what a valid balance change is. The service knows which account to load and how long the transaction must last. Both are independent of whether the caller used a browser or a command-line client.

## 6. Controller, JSON and DTOs

An HTTP request has a **method**, a **path**, headers and sometimes a body. In Finora, `GET` reads data and `POST` requests a change. The header `Content-Type: application/json` tells Spring how to read the body. JSON is text that represents objects, arrays, strings and numbers. A REST API gives a client a predictable way to work with resources over HTTP. Our resource collection is `/api/accounts`.

`AccountController` has one field, `private final AccountService service`, assigned in its constructor. `@RestController` tells MVC to write method results into the HTTP response body. `@RequestMapping("/api/accounts")` supplies the common path. Each method adds the remaining path and the HTTP verb.

| Controller method | Request | Successful result |
| --- | --- | --- |
| `create` | `POST /api/accounts` with `{"holderName":"Arghya"}` | `201 Created` and one account. `@ResponseStatus` sets 201. |
| `list` | `GET /api/accounts` | `200 OK` and an array of accounts. An empty database returns `[]`. |
| `deposit` | `POST /api/accounts/1/deposit` with `{"amount":"1000.00"}` | `200 OK` and the updated account. |
| `withdraw` | `POST /api/accounts/1/withdraw` with `{"amount":"300.00"}` | `200 OK` and the updated account. |
| `transfer` | `POST /api/accounts/1/transfer` with `{"toAccountId":2,"amount":"300.00"}` | `200 OK` with the updated `sender` and `recipient` accounts. |
| `history` | `GET /api/accounts/1/transactions` | `200 OK` and an array of history entries, newest first. An account without recorded movements returns `[]`. |

In `withdraw(@PathVariable Long id, @RequestBody AmountRequest request)`, MVC takes `id` from the URL. Jackson, the JSON converter, reads the body into an `AmountRequest`. The controller calls `service.withdraw(id, request.amount())`. For a list, `stream().map(AccountResponse::from).toList()` converts each entity to a response object. You could express that same mapping with a loop.

**DTO** means *data transfer object*. Each of these Java `record` types has a generated constructor and an accessor named after each component. For example, `new AmountRequest(new BigDecimal("300.00")).amount()` reads the stored amount.

| Type | Components and methods |
| --- | --- |
| `CreateAccountRequest` | Has one component, `String holderName`. The caller supplies the name. The entity constructor and database decide the opening balance and ID. |
| `AmountRequest` | Has one component, `BigDecimal amount`. Deposit and withdrawal accept this shape. A decimal JSON number also works. The form sends decimal text to preserve the input exactly. |
| `AccountResponse` | Has `Long id`, `String holderName` and `String balance`. The static factory `from(account)` reads the entity and uses `toPlainString()` on its decimal balance. A response therefore contains `"700.00"` with both decimal places. |
| `AccountErrorHandler.ErrorMessage` | Has one component, `String message`. Its constructor and accessor are generated like the other records. A rejected debit can return `{"message":"Insufficient funds in this account."}`. |

### What happens when something goes wrong

There are two chances to catch bad input. The HTML form checks required fields and the decimal pattern for immediate feedback. On the server, Jackson checks whether the body can be read. The `Account` constructor and money methods perform the business checks with ordinary Java `if` statements. Someone calling the API directly goes through the same business checks.

`InsufficientFundsException` extends `RuntimeException`. It has no fields of its own. Its constructor passes a readable message to `super(...)`. An exception interrupts the normal call, which gives the transactional service a chance to roll back.

`AccountErrorHandler` has no instance fields or custom constructor. `@RestControllerAdvice(assignableTypes = AccountController.class)` lets it handle exceptions for the account API. Each `@ExceptionHandler` method chooses the error message, and `@ResponseStatus` sets the HTTP status.

| Handler method | Trigger | HTTP status |
| --- | --- | --- |
| `invalidInput` | Blank or oversized name, missing/nonpositive amount, excessive scale or balance limit exceeded | `400 Bad Request` |
| `unreadableBody` | Broken JSON or an amount such as `"abc"` that cannot become a decimal | `400 Bad Request` |
| `invalidId` | A path value such as `abc` cannot become a `Long` | `400 Bad Request` |
| `missingAccount` | A numeric ID has no corresponding row | `404 Not Found` |
| `insufficientFunds` | A valid withdrawal amount exceeds the current balance | `409 Conflict` |

Try withdrawing ৳701 when the account contains ৳700. The JSON is valid and the account exists, but its current balance prevents the operation. The response is 409 and the stored balance stays at ৳700.

## 7. Three trips from the browser to H2 and back

These examples assume H2 assigned ID 1. The dashboard always uses the ID returned by the server.

### Open an account for Arghya

1. The **Create account** form in `index.html` triggers the submit listener in `app.js`. The listener reads the name and calls `request("", { holderName: ... })`. That helper uses `fetch` with `POST` and `JSON.stringify` to send `{"holderName":"Arghya"}` to `/api/accounts`.
2. MVC selects `AccountController.create`. Jackson builds the request record, and `request.holderName()` returns `"Arghya"`. The controller passes that string to `AccountService.create`.
3. The service starts its work in a transaction. `new Account("Arghya")` validates the name and sets `0.00`. `accounts.save(...)` asks Hibernate to insert the row. H2 assigns the ID. Spring commits.
4. `AccountResponse.from` copies the saved values. MVC sends `201` and `{"id":1,"holderName":"Arghya","balance":"0.00"}`. JavaScript reads the response, adds it to the directory, selects account 1, and displays the success message.

### Deposit ৳1,000

1. Select account 1 and **Deposit**, then enter `1000.00`. The money form calls `request("/1/deposit", { amount: "1000.00" })`. The URL identifies the account and the body gives the amount.
2. `AccountController.deposit` receives `id = 1` and an `AmountRequest`. `AccountService.deposit` opens a transaction and calls `accountForUpdate(1L)`. The repository retrieves and locks the row with balance `0.00`.
3. `Account.deposit` validates the amount, adds the two `BigDecimal` values and checks the new balance against the storage limit. The managed object's balance becomes `1000.00`. Hibernate writes the change and the transaction commits.
4. The controller returns `200` and `{"id":1,"holderName":"Arghya","balance":"1000.00"}`. JavaScript replaces the matching row's data with that response. The row and summary display ৳1,000.00.

### Withdraw ৳300

1. Switch to **Withdraw** and enter `300.00`. JavaScript sends `POST /api/accounts/1/withdraw` with `{"amount":"300.00"}`.
2. `AccountController.withdraw` passes the ID and decimal to `AccountService.withdraw`. Its locked lookup reads the committed `1000.00` balance.
3. `Account.withdraw` checks the amount and compares it with the available balance. Since `1000.00 >= 300.00`, it assigns `1000.00 − 300.00 = 700.00`. The service transaction commits the update in H2.
4. The controller returns `200` and `{"id":1,"holderName":"Arghya","balance":"700.00"}`. The browser shows the new balance. On a page reload, the old JavaScript array is gone. `loadAccounts()` sends `GET /api/accounts`, the service calls the repository's sorted `findAll`, and H2 supplies the same ৳700.00 again.

**Reading the frontend.** Spring serves `index.html`, `styles.css` and `app.js` from `src/main/resources/static`. `request` uses a relative URL, so the page and backend share an origin. `await fetch(...)` waits for the response and `await response.json()` reads the JSON. HTTP 400 and 409 produce normal fetch responses, which is why the helper explicitly checks `response.ok`. `render` fills table cells using `textContent`. It sums integer poisha with `BigInt` for the dashboard total. The page disables submit buttons while a request is pending and displays the server's message on failure. Other open windows can use **Refresh** to load the latest committed values.


## 8. Test the API from PowerShell

Start Finora first. Open another PowerShell window and run this block. Each run opens a real account in the local lab database. The commands capture the generated ID, so they also work if you already have accounts.

```powershell
$base = 'http://127.0.0.1:8080/api/accounts'
$account = Invoke-RestMethod -Uri $base -Method Post -ContentType 'application/json' -Body '{"holderName":"Arghya"}'
$account
$id = $account.id

Invoke-RestMethod -Uri "$base/$id/deposit" -Method Post -ContentType 'application/json' -Body '{"amount":"1000.00"}'
Invoke-RestMethod -Uri "$base/$id/withdraw" -Method Post -ContentType 'application/json' -Body '{"amount":"300.00"}'
Invoke-RestMethod -Uri $base -Method Get | ConvertTo-Json
```

Your account should show `0.00`, then `1000.00`, then `700.00`. To inspect a rejection, `curl.exe -i` prints the response headers and body. Piping JSON to standard input avoids Windows command-line quoting differences.

```powershell
'{"amount":"0"}' | curl.exe -sS -i -H "Content-Type: application/json" --data-binary "@-" "$base/$id/deposit"
'{"amount":"700.01"}' | curl.exe -sS -i -H "Content-Type: application/json" --data-binary "@-" "$base/$id/withdraw"
'{"amount":"1"}' | curl.exe -sS -i -H "Content-Type: application/json" --data-binary "@-" "$base/9223372036854775807/deposit"
```

Expect 400, 409 and 404 respectively on a normal lab database. List the accounts again and check that the failed requests left the balance at `700.00`. For a persistence check, stop Finora, restart it in the same working directory, and run just the GET command again.

**Using IntelliJ's debugger.** Put a breakpoint on the first line of `AccountController.withdraw`, then one on `account.withdraw(amount)` in the service and one on the comparison inside the entity. Start `BankingApplication` with **Debug** and submit a withdrawal. Inspect `id`, `amount` and `balance` at each stop. Resume the request, then open the browser's **Developer Tools → Network**, select `withdraw` and read its **Payload** and **Response**. This connects the Java objects you inspected with the JSON you can see on the wire.

## 9. OOP concepts you can show in a viva

| Concept | Where to point in the code | How to explain it |
| --- | --- | --- |
| Encapsulation | `Account.balance`, `deposit` and `withdraw` | My balance is private. The account's public methods check an operation before changing that balance. |
| Abstraction | `AccountRepository` | The service asks an interface to save or find an account. It does not need the SQL or the H2 file format. |
| Inheritance | `AccountRepository extends JpaRepository<Account, Long>` and `InsufficientFundsException extends RuntimeException` | The repository inherits persistence operations. The exception inherits Java's exception behavior and gives one business failure a name. |
| Runtime polymorphism | The service's `AccountRepository` field | The declared type is the interface. At runtime Spring supplies an implementing object, and Java dispatches the call to it. This is similar to calling a virtual function through a C++ base-class reference. |
| Object collaboration | The controller holds a service, and the service holds a repository | Each class receives the object it needs through its constructor. No controller needs a database connection of its own. |

**A short viva answer.** “When I withdraw money, the controller reads the account ID and request body. My service opens a transaction and locks the account row. The account object checks the amount and changes its private balance. Hibernate writes that change to H2 when the transaction commits. I return the saved balance as JSON, and the dashboard displays it.”

## 10. What the tests cover

Run `.\mvnw.cmd test` or right-click `src/test/java` in IntelliJ and choose **Run 'All Tests'**. All automated tests use isolated databases.

| Test method | What it proves |
| --- | --- |
| `BankingApplicationTests.contextLoads` | Boot can create the application context with its actual components and a separate in-memory H2 database. |
| `AccountApiTests.accountOperationsAndErrors` | Spring MVC handles all four routes. The test checks generated IDs, zero opening balances, name trimming, the 1000 → 700 example, poisha arithmetic, exact-balance withdrawal, invalid names/amounts/JSON/IDs, missing accounts, unchanged balances after rejection and competing withdrawals. |
| `AccountApiTests.fileDatabaseSurvivesRestart` | One Spring application context creates and updates an account in a temporary H2 file and closes. A second context reopens the file and reads the original ID, name and ৳700.00. |

In `AccountApiTests`, `@SpringBootTest` loads the application and `@AutoConfigureMockMvc` supplies `MockMvc`. The test's `mvc` and `json` fields receive the MVC test client and JSON converter. The class uses its default constructor. `send` submits a POST to MVC's dispatcher, `list` reads the collection, and `account` and `assertError` check the actual response. The HTTP layer runs in-process while the service, transactions, repository and H2 execute normally. `startWithFile` starts each independent persistence context. JUnit supplies the test directory via `@TempDir`.

## 11. Troubleshooting

| Symptom | What to check |
| --- | --- |
| IntelliJ shows `Cannot resolve symbol JpaRepository` | Open the root POM as Maven, confirm `spring-boot-starter-data-jpa` is present, use **Reload All Maven Projects**, and read the first dependency error in the Maven window. |
| `Non-resolvable parent POM`, `Could not transfer artifact` or a Maven plugin dependency is missing | The first build needs network access even if IntelliJ can already compile. Check Maven's **Work offline** setting, internet connection and configured proxy, then retry `.\mvnw.cmd -U test`. |
| `release version 21 not supported` or `UnsupportedClassVersionError` | Compare `java -version` and `.\mvnw.cmd --version`. Set the project SDK, Maven runner JRE and `JAVA_HOME` to the JDK 21 installation, then reopen the terminal. |
| `Port 8080 was already in use` | Stop an earlier Finora run if it is yours. Alternatively supply `--server.port=8081` in **Run → Edit Configurations → Program arguments** and use `http://127.0.0.1:8081/`. |
| Dashboard shows “Accounts unavailable” or browser cannot connect | Check the Run console for a successful Tomcat startup. Open the HTTP address from the same PC. Opening `index.html` as a local file skips the web server. |
| `Unable to establish loopback connection` or `Permission denied: connect` at startup | The local environment must permit Tomcat to open its loopback socket. Run the normal Windows IntelliJ configuration and keep `server.address=127.0.0.1`. |
| `Database may be already in use` | Stop another Finora instance or database viewer that has the same H2 file open, then restart one instance. |
| Old accounts seem to have disappeared | Check the IntelliJ working directory and datasource URL. Two different working directories can each contain a valid `finora-db.mv.db`. Point the run configuration back to the directory holding the original file. |
| H2 reports “Wrong user name or password” | For a file created with the earlier settings, keep its username and set `FINORA_DB_PASSWORD` to its original password in the run configuration. Restart. |
| The API returns 400, 404, 409 or 415 | Read the response body. Use the ID returned by account creation, a positive decimal with up to two places, and `Content-Type: application/json` for POST. A 409 withdrawal needs a smaller amount or a deposit first. |

## 12. Transfers and transaction history

### Try a transfer in the dashboard

Create accounts for Arghya and Mira, then deposit ৳1,000 into Arghya's account. In **Manage balance**, choose **Transfer**, select Arghya under **From account**, select Mira under **To account**, enter `300`, and choose **Transfer money**. Both account rows update together. If these are the only accounts, the dashboard total stays at ৳1,000.00.

In **Transaction history**, select each name in turn. The most recent row for Arghya shows **Transfer sent**, −৳300.00, and a balance after of ৳700.00. Mira sees **Transfer received**, +৳300.00, and ৳300.00. Both views show the same transaction ID and timestamp. Arghya's earlier deposit row still shows ৳1,000.00 as its balance after.

### Follow the transfer through Java

1. **Read the request.** Suppose Arghya has account 1 and Mira has account 2. The form sends `POST /api/accounts/1/transfer` with `{"toAccountId":2,"amount":"300.00"}`. In `AccountController.transfer`, `@PathVariable` reads 1 from the URL. `@RequestBody` turns the JSON into a `TransferRequest` record. Its two components are the recipient's `Long` ID and the `BigDecimal` amount.
2. **Find and lock the accounts.** The controller calls `AccountService.transfer(1L, 2L, amount)`. The service rejects a missing recipient ID or an attempt to send money to the same account. It uses the existing `accountForUpdate` method to load both rows. Every transfer locks the smaller ID first. A transfer from 2 to 1 also locks 1 first, so opposite-direction requests cannot each hold one of these two rows while waiting for the other.
3. **Apply the existing account rules.** `sender.withdraw(amount)` checks that the amount is positive, has at most two decimal places and fits the available balance. `recipient.deposit(amount)` checks the receiving balance limit. Both use the same decimal arithmetic you learned in V1.
4. **Save the history.** `transactions.save(new BankTransaction(sender, recipient, amount))` records both account references, the amount, the time, and both resulting balances in one row. The public service method has `@Transactional`. When it returns successfully, Spring commits the changes to both account balances and the history row together. If the receiving account rejects the credit, the exception rolls back the sender's debit too.
5. **Update the screen.** `TransferResponse` is a record containing two `AccountResponse` objects named `sender` and `recipient`. The controller returns it with HTTP 200. The browser replaces both displayed balances from that response and reloads the currently selected history. A failed transfer displays the server's error message.

### How one database row can tell two stories

`BankTransaction` is a JPA entity mapped to `bank_transactions`. Its protected empty constructor lets Hibernate rebuild an object when reading the database. Its other constructor captures the movement **after** the account methods succeed. The amount and balance fields use the same two-decimal precision as `Account`.

| Operation | Sender field | Recipient field | What the constructor captures |
| --- | --- | --- | --- |
| Deposit | Empty | Account receiving money | Recipient's balance after the deposit |
| Withdrawal | Account supplying money | Empty | Sender's balance after the withdrawal |
| Transfer | Sending account | Receiving account | Both balances after the transfer |

Each account reference uses `@ManyToOne`. Many historical transactions can refer to the same account. `@JoinColumn` tells Hibernate which foreign-key column holds each account ID. The historical balances are separate decimal values stored on the transaction. If Mira receives another deposit tomorrow, today's transfer still shows the balance she had immediately afterward.

When you select Mira in the history picker, JavaScript calls `GET /api/accounts/2/transactions`. The controller asks `AccountService.history` for account 2. `TransactionRepository.historyFor` selects rows where 2 is either the sender or the recipient, ordered by descending transaction ID. The query uses JPQL, which names Java entities and their fields. Hibernate translates it to database SQL.

`TransactionResponse.forAccount` turns each row into the selected account's view. Its `Type` enum has four values, `DEPOSIT`, `WITHDRAWAL`, `TRANSFER_OUT` and `TRANSFER_IN`. For a transfer, the method chooses the matching balance snapshot and sends the other account's ID. The browser adds the direction sign to the positive amount and displays the timestamp in the browser's local time. If you switch accounts quickly, it discards an older response that arrives late.

For example, Mira's response entry for the transfer could look like this. IDs and timestamps depend on your database.

```json
{
  "id": 2,
  "recordedAt": "2026-11-28T07:00:00Z",
  "type": "TRANSFER_IN",
  "amount": "300.00",
  "balanceAfter": "300.00",
  "otherAccountId": 1
}
```

### Test both endpoints in PowerShell

Run Finora first. This example creates two new lab accounts and uses their generated IDs.

```powershell
$base = 'http://127.0.0.1:8080/api/accounts'
$json = 'application/json'
$a = Invoke-RestMethod $base -Method Post -ContentType $json -Body '{"holderName":"Arghya"}'
$b = Invoke-RestMethod $base -Method Post -ContentType $json -Body '{"holderName":"Mira"}'
Invoke-RestMethod "$base/$($a.id)/deposit" -Method Post -ContentType $json -Body '{"amount":"1000.00"}'

$body = @{ toAccountId = $b.id; amount = '300.00' } | ConvertTo-Json
Invoke-RestMethod "$base/$($a.id)/transfer" -Method Post -ContentType $json -Body $body | ConvertTo-Json -Depth 3
Invoke-RestMethod "$base/$($a.id)/transactions" | ConvertTo-Json
Invoke-RestMethod "$base/$($b.id)/transactions" | ConvertTo-Json
```

Try sending another ৳701 after that example. HTTP 409 means the sender lacks sufficient funds. A self-transfer, fractional recipient ID or invalid amount gives 400. A missing account gives 404. After a connection interruption, refresh and check the history before resubmitting a transfer.

### What happens to V1 account data

Restart the application with the same H2 file and working directory. Hibernate's existing `ddl-auto=update` setting adds the history table. V1 saved only the current account balance, so there is no reliable way to reconstruct its old deposits and withdrawals. Existing accounts retain their balances and begin with an empty history. Opening a zero-balance account creates no money movement.

### Tests added for this release

- `historyShowsBothSidesAndRollsBackFailedTransfers` checks the two views of one transfer, exact poisha amounts, newest-first ordering, frozen balance snapshots, invalid requests and rollback after the sender has been debited in memory.
- `oppositeDirectionTransfersCanBothComplete` starts A-to-B and B-to-A transfers together. It checks that both finish and that the final balances and history counts agree.
- `legacyBalanceAndNewTransferHistorySurviveRestart` creates a temporary file with the original V1 account schema, opens it with V1.1, transfers from the existing balance, closes the application and reads both histories after restarting.

**Viva distinction.** A `BankTransaction` is a business record you can read tomorrow. Spring's `@Transactional` controls which database writes commit or roll back together today. Finora uses both so the history agrees with the balances.

### Further reading

- Startup and automatic configuration. [Spring Boot application annotation](https://docs.spring.io/spring-boot/reference/using/using-the-springbootapplication-annotation.html)
- How repository methods request a lock. [Spring Data JPA locking](https://docs.spring.io/spring-data/jpa/reference/jpa/locking.html)
- Synchronizing an imported POM. [IntelliJ IDEA Maven projects](https://www.jetbrains.com/help/idea/delegate-build-and-run-actions-to-maven.html)
