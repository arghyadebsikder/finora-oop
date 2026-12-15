<div align="center">

<img src="docs/finora-logo.png" alt="Finora logo, a glassy blue letter F" width="110">

# Finora

### Banking for The Daffodilian

**Live at [finorapay.site](https://finorapay.site)** · **[Watch the presentation video](https://youtu.be/noOB3shvKKA)**

A mini banking system for Daffodil International University students, made for our Object Oriented Programming course.

![Java 21](https://img.shields.io/badge/Java-21-18479B?style=flat-square)
![Spring Boot 4.1](https://img.shields.io/badge/Spring%20Boot-4.1-18479B?style=flat-square)
![PostgreSQL on Supabase](https://img.shields.io/badge/PostgreSQL-Supabase-18479B?style=flat-square)
![Hosted on Render](https://img.shields.io/badge/Hosted-Render-18479B?style=flat-square)
![Plain HTML, CSS and JS](https://img.shields.io/badge/UI-HTML%20%C2%B7%20CSS%20%C2%B7%20JS-18479B?style=flat-square)

<img src="docs/screenshots/sign-in.webp" alt="Finora sign-in page with the DIU campus photo and a glass sign-in card" width="900">

</div>

> **Try it:** open <https://finorapay.site>, press **Demo accounts** and pick a student. The site runs on a free plan, so the first visit after a quiet spell can take about two minutes while the server wakes up. A backup address is <https://finora-oop.onrender.com>.
>
> Finora is a student project. It is not an official DIU service, and the money is not real.

## Presentation video

Our five team members walk through every feature, and the OOP ideas behind it, in this video. Click the picture to watch it on YouTube.

<a href="https://youtu.be/noOB3shvKKA"><img src="docs/screenshots/video-thumbnail.webp" alt="Finora presentation video on YouTube" width="640"></a>

<https://youtu.be/noOB3shvKKA>

## What it does

Students open accounts, ask to add money or cash out, and send money to other students. Finora staff (the admin) approve or reject every deposit and cash out. The Java backend is kept deliberately simple so every team member can explain it; the effort went into the interface and the database instead.

### For students

- **Several accounts** (Savings, Current, Student), shown as cards you can swipe, drag with the mouse, or step through with the arrow buttons. The last tile opens a new account.
- **Send money by account number or student ID.** Type `5148` or `252-15-613` and Finora shows the person's picture, name, ID and account number before you send. A student with several accounts lets you pick one.
- **Add money and cash out** as requests that wait for staff approval, with the reason shown if one is rejected.
- **Money alerts.** While you are signed in, money that arrives fills the screen with a big green amount, confetti, and who sent it (picture, name, ID and account). Money that leaves shows a red amount and a crying face.
- **History and statements.** Filter by type and date range, search a transaction number, and print a statement or save it as a PDF. The statement is a clean layout with the logo, account details, the balance before and after, the total money in and out, a table of every line, and a QR code. Scan the QR code and sign in as the account owner or as staff, and Finora checks the statement against its records. It tells you whether every line and the closing balance match, or whether something was changed.
- **Profile picture.** Upload one in Profile. The browser shrinks it to 128 × 128 (about 10 KB), and it shows in the top bar, on the sign-in demo buttons, in Send money, in History and in the admin's student list.
- **Name menu.** On a laptop, click your name in the top bar (next to your picture) to open a small glass menu with Profile, Switch theme and Log out in red. Clicking the picture still opens Profile.
- **Light and dark mode**, on the sign-in page too.
- **Glassy blue "F" logo** on the sign-in page, top bar, browser tab and account cards, and "for DIU students" under the name. The old DIU crest is no longer used anywhere.
- **Loading animations over a blurred screen.** The first load shows the glass F with "finora" written under it. Sign in shows just the F. Send money, Add money and Cash out show blue bundles of notes flying from one account to the other. If the server is slow, only the F stays, breathing, until it answers.
- **Glass mouse pointer** (laptops only): a rounded glass arrow with a glowing edge that tilts as it moves, lifts over buttons, ripples on click, turns into a small glass bubble over cards and rows, and becomes a text beam over typing fields. Phones and the "reduce motion" setting keep the normal pointer.
- **Smooth scrolling** on laptops and phones (Lenis, loaded from a CDN; the page scrolls normally if the CDN cannot be reached).
- Text is not selectable unless it needs to be (fields and tables), so taps and drags on cards do not highlight words.

### For Finora staff (admin)

- **Review queue** with a split view and keyboard keys: J and K move, A approves (press twice), R rejects.
- **Accounts, Students, Activity log and Account history** screens. Search works with names, account numbers and student IDs.

<table>
  <tr>
    <td align="center"><img src="docs/screenshots/phone-home.webp" alt="Home on a phone with two account cards" width="240"><br><sub>Home</sub></td>
    <td align="center"><img src="docs/screenshots/phone-send.webp" alt="Send money finding a student by ID, with their picture" width="240"><br><sub>Send by student ID</sub></td>
    <td align="center"><img src="docs/screenshots/phone-alert.webp" alt="Money received alert showing who sent it" width="240"><br><sub>Money received</sub></td>
    <td align="center"><img src="docs/screenshots/phone-history.webp" alt="History with the other student's picture on each transfer" width="240"><br><sub>History</sub></td>
  </tr>
</table>

<img src="docs/screenshots/home.webp" alt="Student home on a laptop" width="49%"> <img src="docs/screenshots/admin.webp" alt="Admin review queue" width="49%">

## Demo accounts

The five demo students are our team. They come with balances, history and requests waiting for the admin.

| Student | Student ID | Accounts | Password |
| --- | --- | --- | --- |
| Md. Ashraful Islam Himel | `252-15-397` | Savings 4821, Student 7305 | `demo123456` |
| Rahim Khan Sagor | `252-15-504` | Current 2693 | `demo123456` |
| Arghya Deb Sikder | `252-15-613` | Savings 5148 | `demo123456` |
| Abhay Modak Abhi | `252-15-653` | Student 3967 | `demo123456` |
| Md. Labibul Hasan | `252-15-687` | Current 8412 | `demo123456` |

The admin signs in with username `admin` and password `admin1234567`. There is no one-click button for the admin; type it in.

New students register with their student ID (for example `252-15-123`) or a username of 3 to 32 letters, digits or underscores. A password needs at least 8 characters, with a letter and a number or symbol. After registering, Finora asks for your full name and an account type, and saves the account as `Name · Type`.

## A five-minute demonstration

Use two browser windows (or one private window) so a student and the admin can be signed in at the same time.

1. Sign in as **Md. Ashraful Islam Himel**. Drag the cards to switch between Savings and Student.
2. Choose **Add money**, enter ৳1,000 and send the request. The balance does not change while it waits.
3. In the other window, sign in as `admin`, open **Review queue** and press **Approve** twice. Back in the student window, within 10 seconds the money alert pops up and the balance goes up.
4. Choose **Send**, type `252-15-613`, check that the picture and name are right, enter ৳50 and send.
5. Sign in as **Arghya Deb Sikder** in the second window and wait a moment. Then send ৳20 back to `252-15-397`: Himel's screen shows "Received from Arghya Deb Sikder" with the ID and account number.
6. Ask to cash out, then **Reject** it as admin with a reason. The student sees the reason and the balance stays the same.
7. Open **History**, choose **Statement** and print it as a PDF. Scan the QR code with a phone, sign in, and see the green message "This statement matches Finora's records."

## Run it on your computer

These steps are for a first-time setup. You do not need to install Maven or a database: the project brings its own Maven wrapper (`mvnw`), and locally it uses an H2 database file.

### 1. Install Java (JDK 21)

On Windows, download **JDK 21** from [Adoptium (Temurin)](https://adoptium.net/temurin/releases/?version=21) and run the `.msi` installer. On its options screen, turn on both **Add to PATH** and **Set or override JAVA_HOME variable**.

Close any open terminal, open a new one and check:

```powershell
java -version
```

The first line should show version `21`.

### 2. Get the code

With [Git](https://git-scm.com/downloads):

```powershell
git clone https://github.com/arghyadebsikder/finora-oop
```

```powershell
cd finora-oop
```

Without Git: on the GitHub page press **Code → Download ZIP**, extract it, and open a terminal inside the extracted folder (the one that contains `pom.xml`).

A folder outside OneDrive, such as `C:\dev`, works best.

### 3. Start Finora

Windows (PowerShell):

```powershell
.\mvnw.cmd spring-boot:run
```

macOS or Linux:

```bash
./mvnw spring-boot:run
```

(If that says "permission denied", use `sh mvnw spring-boot:run`.)

The first start downloads Maven and the libraries, so it needs the internet and can take several minutes. It is ready when the terminal shows `Started BankingApplication`. Leave the terminal open and go to <http://localhost:8080>.

### 4. Sign in

| Who | Username | Password |
| --- | --- | --- |
| Admin (staff) | `admin` | `admin1234567` |
| Demo student | `252-15-613` (or any ID in [Demo accounts](#demo-accounts)) | `demo123456` |

### 5. Stop it

Click the terminal and press **Ctrl+C**. If Windows asks `Terminate batch job (Y/N)?`, type `Y`.

### Run the tests

```powershell
.\mvnw.cmd test
```

On macOS or Linux use `./mvnw test`. The tests use temporary in-memory databases, so your local data is not touched.

### Your local data

Everything you add is saved in `finora-db.mv.db` in the project folder. `data.sql` creates the admin and the demo students and accounts on the first start, and later starts keep your changes. To start over, stop Finora, delete `finora-db.mv.db` (and `finora-db.trace.db` if it exists), and start again. This deletes everything you added. Your local database is separate from the live site's.

### Common problems

- **Port 8080 is already in use.** Another copy of Finora, or another program, is using it. Stop it, or use another port and open <http://localhost:8081>:

  ```powershell
  $env:PORT = '8081'; .\mvnw.cmd spring-boot:run
  ```

- **`release version 21 not supported`, or `java -version` shows an older number.** An older Java is being used. Install JDK 21 and open a new terminal.
- **`JAVA_HOME` is missing or wrong.** Point it at your JDK 21 folder (the version numbers in the name may differ), then start again in the same terminal:

  ```powershell
  $env:JAVA_HOME = 'C:\Program Files\Eclipse Adoptium\jdk-21.0.13.9-hotspot'
  ```

- **The first build is very slow or stops while downloading.** Check the internet connection and run the same command again.
- **The database is locked, or files cannot be deleted during a build.** Stop every other copy of Finora. If the project is inside OneDrive, pause syncing or move it to a folder outside OneDrive.

### IntelliJ IDEA or VS Code

- **IntelliJ IDEA:** choose **Open**, pick `pom.xml` and open it as a project. Set the project SDK to 21, wait for Maven to finish loading, then run `BankingApplication`. Keep the working directory at the project root so it finds the database file.
- **VS Code:** install **Extension Pack for Java**, open the project folder, then open `BankingApplication.java` and press **Run** above `main`.

## How it is hosted

```
Browser ──HTTPS──> Render (Docker, Singapore) ──> Supabase Postgres (Singapore)
                   finorapay.site                 project "finora-oop"
```

| Piece | Details |
| --- | --- |
| Code | Public GitHub repository `arghyadebsikder/finora-oop`. Every push to `main` redeploys the site automatically. |
| Server | Render free web service built from the `Dockerfile`: a Maven build stage, then a small Java 21 runtime with `-Xmx300m`. Free services sleep when idle and wake on the next visit. |
| Database | Supabase Postgres, reached through the **Session pooler** on port 5432, because Render's free plan only has IPv4. Supabase may pause a free project after about a week without use. |
| Settings | The Dockerfile sets `SPRING_PROFILES_ACTIVE=postgres`, which loads `application-postgres.properties`. Render holds `DB_URL`, `DB_USER` and `DB_PASSWORD` as environment variables; they are never saved in git. |
| Demo data | `data-postgres.sql` is the Postgres version of `data.sql`. It only adds the demo data when it is missing, so redeploys keep everyone's changes. Hibernate (`ddl-auto=update`) adds new columns, such as the photo column, by itself. |
| Domain | `finorapay.site` points to the Render service (`finora-oop.onrender.com`), with HTTPS from Render. |

## Project at a glance

Counted from the Java source on 15 December 2026. The numbers change when the code does.

| Java types in `src/main/java` | Count | Which ones |
| --- | --- | --- |
| Java files | 30 | |
| All types (some files hold a small record or enum inside a class) | 38 | 16 classes, 4 interfaces, 4 enums, 14 records |
| Classes | 16 | |
| Abstract classes | 1 | `BaseEntity` |
| Interfaces | 4 | `AccountRepository`, `TransactionRepository`, `MoneyRequestRepository`, `UserRepository` |
| Enums | 4 | `Role`, `MoneyRequest.Type`, `MoneyRequest.Status`, `TransactionResponse.Type` |
| Records | 14 | |

| OOP ideas | Count | Which ones |
| --- | --- | --- |
| Classes using inheritance (`extends`) | 5 | `Account`, `BankUser`, `BankTransaction`, `MoneyRequest` extend `BaseEntity`; `InsufficientFundsException` extends `RuntimeException` |
| Interfaces using inheritance | 4 | All four repositories extend `JpaRepository` |
| Classes implementing an interface (`implements`) | 1 | `UserService` implements `UserDetailsService` |
| Custom exceptions | 1 | `InsufficientFundsException` |

| Spring parts | Count | Which ones |
| --- | --- | --- |
| Saved entities (`@Entity`) | 4 | `Account`, `BankUser`, `BankTransaction`, `MoneyRequest` |
| Controllers (`@RestController`) | 4 | `AccountController`, `MoneyRequestController`, `AuthController`, `HelloController` |
| Error handlers (`@RestControllerAdvice`) | 1 | `AccountErrorHandler` |
| Services (`@Service`) | 3 | `AccountService`, `MoneyRequestService`, `UserService` |
| Repositories | 4 | The four interfaces above |
| REST endpoints written in controllers | 20 | 10 `GET`, 9 `POST`, 1 `DELETE` |
| Endpoints provided by Spring Security | 2 | Login and logout |

| Size and tests | Main code | Test code |
| --- | --- | --- |
| Java files | 30 | 7 (6 test classes and 1 helper) |
| Lines, with blank lines | 1,107 | 848 |
| Lines, without blank lines (comments included) | 918 | 744 |
| Test methods (`@Test`) | | 15 |

## How the Java is organised

```
Browser (JavaScript) → Controller → Service → Repository → Database
```

| Package | What it holds |
| --- | --- |
| `com.finora.banking` | `BankingApplication` starts Spring. `BaseEntity` is the abstract parent of every saved class. `HelloController` is a small test page. |
| `user` | `BankUser` (with an optional `photo`), `Role`, `UserRepository`, `UserService`, `AuthController` and `SecurityConfig`, which lists who may call which address. |
| `account` | `Account`, `BankTransaction` and `MoneyRequest` are the saved business objects. Their services hold the rules, controllers receive requests, repositories read and write the database, and small records carry data in and out. `AccountHolder` is what other students may see about an account: number, name and student ID, never the balance. |

Where to look for the OOP ideas:

- **Inheritance:** `Account`, `BankUser`, `BankTransaction` and `MoneyRequest` all extend `BaseEntity` and inherit `id` and `getId()`.
- **Encapsulation:** `Account.balance` is private. Only `deposit` and `withdraw` change it, and both check the amount first.
- **Records:** `AccountResponse`, `AccountHolder`, `TransferRequest` and the other small records are fixed data carriers with no setters.
- **Transactions:** `@Transactional` on a service method means all of its database changes are saved together or not at all.

The frontend lives in `src/main/resources/static` as six plain files: `index.html`, `styles.css`, `auth.js`, `app.js`, `money.js` and `requests.js`. The logo is stored inside `styles.css` as a data URL (the security rules only let those six files load before sign-in), the loader is `withLoader()` in `auth.js`, and the glass pointer is `createGlassCursor()` at the end of `auth.js`. The statement and its QR code are made in `app.js` (`printStatement()`, with a small QR library at the end of the file), and the QR check reads the account history from the existing transactions address, so it needs no new Java. No Java was changed for the logo, the animations or the statement. Student IDs are typed as `252-15-613`, and the browser and services turn the hyphens into underscores, so the database stores `252_15_613`.

To keep the Java easy to explain, this version has no CSRF tokens, no database locking and no protection against repeated submissions. It is a classroom project, not a real bank.

## API map

| Method and path | Purpose |
| --- | --- |
| `POST /api/auth/register` | JSON `username` and `password`; creates a student |
| `POST /api/auth/login` | Form fields `username` and `password` |
| `GET /api/auth/me`, `POST /api/auth/logout` | The signed-in user (with `photo`), sign out |
| `POST /api/auth/photo` | `{"photo":"data:image/jpeg;base64,..."}` saves your picture; an empty photo removes it |
| `GET /api/auth/photo/{studentId}` | Anyone's picture as `{"photo":"..."}`, `""` when there is none. Open to everyone so the sign-in page can show it. |
| `GET /api/accounts`, `POST /api/accounts` | Your accounts (the admin sees all); open one with `{"holderName":"Name · Savings"}` |
| `GET /api/accounts/{id}` | Account details |
| `GET /api/accounts/{id}/holder` | `{id, holderName, ownerUsername}` of any account, for checking who you are sending to |
| `GET /api/accounts/student/{studentId}` | Every account of one student, in the same shape |
| `POST /api/accounts/{id}/deposit`, `/withdraw` | `{"amount":"100.00"}`; creates a waiting request |
| `POST /api/accounts/{id}/transfer` | `{"toAccountId":5148,"amount":"30.00"}` |
| `GET /api/accounts/{id}/transactions` | History, newest first |
| `GET /api/requests`, `GET /api/requests/{id}` | List requests, open one. The browser does the filtering. |
| `POST /api/requests/{id}/cancel` | A student cancels a waiting request |
| `POST /api/requests/{id}/approve`, `/reject` | The admin decides; reject needs `{"reason":"..."}` |

## Troubleshooting

- **The live site is slow to open.** The free server was asleep. Wait up to two minutes and it opens normally.
- **The build says release 21 is not supported.** `JAVA_HOME` points to an older JDK. See [Common problems](#common-problems).
- **Port 8080 is in use, or the database is locked.** Another copy of Finora is still running. Stop it.
- **Signed in but no accounts.** A login and a bank account are different things. Open an account.
- **The screen looks old after an update.** Reload with Ctrl+F5.
- **The statement QR code says it cannot check.** You must be signed in as the account owner or as staff, because the check reads the account history.

## More documents

- [Presentation video on YouTube](https://youtu.be/noOB3shvKKA): our recorded demo, with each of the five members presenting one part.
- [Project report (PDF)](docs/Finora-Project-Report.pdf) and [Word file](docs/Finora-Project-Report.docx): the CSE222 lab report.
- [Java walkthrough](docs/Finora-Java-Walkthrough.md): a class-by-class explanation, split into five parts for five presenters.
- [Java study guide (PDF)](docs/Finora-Java-Study-Guide.pdf)
- [Demo video script (PDF)](docs/Finora-Demo-Video-Script.pdf): a 10-minute screen recording plan for five presenters, with what to click and what to say, recorded on the live site.
- [Presentation speech](docs/Finora-Presentation-Speech.md): the spoken feature tour.
- [V1.0–V1.1 tutorial](docs/Finora-V1.1-guide.md), kept for history. It describes an earlier version.

<div align="center"><sub>Made by Md. Ashraful Islam Himel, Rahim Khan Sagor, Arghya Deb Sikder, Abhay Modak Abhi and Md. Labibul Hasan for the OOP course at Daffodil International University.</sub></div>
