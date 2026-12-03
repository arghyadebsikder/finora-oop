# Finora Banking System V1.4

Finora is a mini banking system for an Object Oriented Programming course, made for Daffodil International University students. It is a student project, not an official DIU service.

Students open accounts, ask to add or cash out money, and send money to other accounts. An administrator approves or rejects the requests. The backend is Java with Spring Boot and is kept deliberately simple so the team can explain it. The frontend is plain HTML, CSS and JavaScript, and the data is stored in an H2 database file.

For a class-by-class explanation of the Java code, split into five parts for five presenters, see [docs/Finora-Java-Walkthrough.md](docs/Finora-Java-Walkthrough.md). For the spoken feature tour, see [docs/Finora-Presentation-Speech.md](docs/Finora-Presentation-Speech.md).

## Run it

You need **JDK 21**. The first build needs the internet to download libraries.

### In IntelliJ

1. Open `pom.xml` as a Maven project and set the project SDK to JDK 21.
2. Run the `main` method in `BankingApplication`. Keep the working directory at the project root so it finds the `finora-db.mv.db` file.
3. Open <http://127.0.0.1:8080/>.

### In PowerShell, from the project folder

`mvnw.cmd` uses `JAVA_HOME`. If that points to an older JDK, the build fails. Point it at your JDK 21 folder first, for example:

```powershell
$env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-21.0.13.9-hotspot'
```

```powershell
.\mvnw.cmd spring-boot:run
```

Run the tests with:

```powershell
.\mvnw.cmd test
```

### Administrator and demo accounts

Nothing to set up. `data.sql` creates these on startup, and the sign-in page has a one-click button for each.

| Who | Username | Password |
| --- | --- | --- |
| Admin | `admin` | `admin1234567` |
| Nusrat Jahan (2 accounts) | `252-15-001` | `demo123456` |
| Rakib Hasan | `252-15-002` | `demo123456` |
| Tanvir Ahmed | `252-15-003` | `demo123456` |

The demo students come with balances, history and three requests waiting for the admin. The demo data is added once, dated relative to that first start; restarting does not add it again. To start over, stop the app and delete `finora-db.mv.db` and `finora-db.trace.db` (this also removes accounts you created).

**On the morning of the demo,** delete those two files and start the app once, so the "today" numbers and charts are fresh and the accounts are numbered 0001 to 0004. Stop the app normally rather than killing it, or the database may skip ahead in its numbers (for example from #12 to #43).

After registering, a new student is asked for their full name and an account type (Savings, Current or Student). The account is saved as `Name · Type`.

## Notes for presenters

- **Student ID sign-in.** You can type a DIU student ID such as `252-15-001`. The browser turns the hyphens into underscores before sending it, so the database and the API store `252_15_001`. The screen shows it with hyphens again. This happens in `auth.js`, not in Java.
- **Other usernames** need 3 to 32 letters, digits or underscores. Passwords need at least 10 characters.
- **No internet in the room?** The app runs locally. Only the Anek Bangla font comes from Google Fonts; without internet the browser uses a system font instead.
- **Before the demo.** Use the demo buttons on the sign-in page, and use a second browser profile (or a private window) so a student and the admin can be signed in at the same time.
- Close any running copy of Finora before starting another. Only one program can open the database file.

## A five-minute demonstration

1. Register a student, enter a name and choose **Savings**. Open a second account of type **Current**.
2. Choose **Add money**, enter ৳1,000 and send the request. The balance stays ৳0.00 while it waits.
3. In the other browser window, sign in as `admin`, open **Review queue**, press **Approve** and then **Confirm approval**.
4. Back as the student, refresh. The balance is ৳1,000. Choose **Cash out** ৳300 and approve it as admin. The balance is ৳700.
5. Choose **Send**, pick **Savings**, enter ৳50, review and send. History shows the transfer, and the balances are ৳650 and ৳50.
6. Send another request and **Reject** it with a reason. The student sees the reason and the balance does not change.

## What each role can do

| Action | Student (customer) | Administrator |
| --- | --- | --- |
| See accounts and history | Own accounts | All accounts |
| Open an account | Yes | No |
| Ask to add or cash out money | Own accounts | No |
| Send money | From own accounts | No |
| Approve or reject requests | No | Yes |
| Cancel a waiting request | Own requests | No |

## How the Java is organised

```
Browser (JavaScript) -> Controller -> Service -> Repository -> H2 database
```

| Where | What it holds |
| --- | --- |
| `com.finora.banking` | `BankingApplication` starts Spring. `BaseEntity` is the abstract parent of every saved class. `HelloController` is a small test page. |
| `user` | `BankUser`, `Role`, `UserRepository`, `UserService`, `AuthController` and `SecurityConfig` (who may call which address). |
| `account` | `Account`, `BankTransaction` and `MoneyRequest` are the saved business objects. Their services hold the rules, their controllers receive requests, their repositories read and write the database, and small records carry data in and out. |

Where to look for the OOP ideas:

- **Inheritance:** `Account`, `BankUser`, `BankTransaction` and `MoneyRequest` all extend `BaseEntity` and inherit `id` and `getId()`.
- **Encapsulation:** `Account.balance` is private. Only `deposit` and `withdraw` change it, and both check the amount first.
- **Transactions:** `@Transactional` on a service method means all of its database changes are saved together or not at all.

This version has no protection against repeated submissions, no database locking and no CSRF tokens. Those were removed to keep the code easy to explain, so it is for local classroom use only.

## API map

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/register` | JSON `username` and `password`; creates a customer |
| `POST /api/auth/login` | Form fields `username` and `password` |
| `GET /api/auth/me`, `POST /api/auth/logout` | Current user, sign out |
| `GET /api/accounts`, `POST /api/accounts` | List accounts; open one with `{"holderName":"Personal"}` |
| `GET /api/accounts/{id}` | Account details |
| `POST /api/accounts/{id}/deposit`, `/withdraw` | `{"amount":"100.00"}`; creates a waiting request |
| `POST /api/accounts/{id}/transfer` | `{"toAccountId":2,"amount":"30.00"}` |
| `GET /api/accounts/{id}/transactions` | History, newest first |
| `GET /api/requests`, `GET /api/requests/{id}` | List requests, open one. The browser does the filtering. |
| `POST /api/requests/{id}/cancel` | Student cancels a waiting request |
| `POST /api/requests/{id}/approve`, `/reject` | Admin decides; reject needs `{"reason":"..."}` |

## Troubleshooting

- **The build says release 21 is not supported.** `JAVA_HOME` points to an older JDK. See the PowerShell steps above.
- **Port 8080 is in use, or the database is locked.** Another copy of Finora is still running. Stop it.
- **Signed in but no accounts.** A login and a bank account are different things. Open an account.
- **The screen looks old after an update.** Reload with Ctrl+F5.

The [V1.0–V1.1 tutorial](docs/Finora-V1.1-guide.md) is kept for history. It describes an earlier version.
