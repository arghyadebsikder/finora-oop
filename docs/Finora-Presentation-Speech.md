# Finora: presentation speech (5 presenters)

Watch our presentation video on YouTube: <https://youtu.be/noOB3shvKKA>

About one minute each, five to six minutes in total. Show each feature on screen while you talk. Swap in your own names if you like.

---

## Presenter 1: What Finora is, and signing in

Good morning, everyone. We are presenting Finora, a mini banking system we built for DIU students with Java and Spring Boot.

The idea is simple. A student can keep separate accounts, for example one for savings and one for tuition, add or cash out money, and send money to another account. A bank staff member, the admin, checks every deposit and cash out before the balance changes.

Let's start at the sign-in page. You can see our new logo, a glassy blue letter F, and when the page opens it appears over a blurred screen with the name "finora" written under it. A student signs in with their DIU student ID, like 252-15-613. A new student can register in a few seconds. Then they type their name and choose an account type: Savings, Current or Student.

The first OOP idea shows up here: **abstraction**. The student only sees a username and a password box. Behind it, the system checks the password, hashes it, and decides whether the person is a student or an admin. The user never has to know how that works.

Each user also has a **role**, either customer or admin. The role decides which screens they see and what they are allowed to do. Now my teammate will show what a student sees after signing in.

---

## Presenter 2: Accounts and the home screen

Thank you. This is the home screen for Himel, one of our demo students.

At the top he sees the total of all his accounts. Each account is a card with its type, its number and its balance. He can swipe between cards on a phone or drag them with the mouse, hide his balances with the eye button, and copy an account number to share it.

Below the cards there are quick buttons: Send, Add money, Cash out and Statement. There is also a 30-day balance chart, her recent activity, and anything still waiting for approval.

The OOP idea here is **association**. One student has many accounts, and every account belongs to exactly one student. That link is what makes sure Himel only ever sees his own accounts, never someone else's.

We also used **inheritance**. Users, accounts, transactions and requests are all saved in the database, and they all inherit their ID number from one common parent class. So we wrote that part once, not four times.

Next, my teammate will show how money comes in and goes out.

---

## Presenter 3: Add money, cash out, and requests

Thanks. In a real bank you can't just type a number and get money. So in Finora, adding money or cashing out sends a **request** to the admin.

Watch: I choose Add money, enter 2,000 taka and send it. The balance doesn't change yet. The request appears with the status "Waiting for approval". Cash out works the same way, and Finora won't even let you ask for more than you have. While the request is being sent, you see the blue notes fly from you to Finora over the F logo.

On the Requests screen the student sees every request and its status: waiting, approved, rejected or cancelled. If it was rejected, they can read the admin's reason. They can also cancel a request while it is still waiting.

This is our best example of **encapsulation**. The balance of an account is private. Nothing in the system can just set a new balance. The only ways to change it are deposit and withdraw, and both check the amount first. So the balance can never become negative or invalid.

A request also follows a clear set of steps: it starts as waiting, then becomes approved, rejected or cancelled. Those states are fixed values, called an **enum**, so a request can never end up in some strange state.

Now my teammate will show sending money.

---

## Presenter 4: Sending money, history and statements

Thank you. Sending money takes three short steps. First, who: one of my own accounts, someone I sent to before, or any account number. Second, how much. Third, review. Finora shows my balance after sending, and then I confirm.

Unlike deposits, a transfer happens instantly. Blue bundles of notes fly from my account to the receiver's, and then I get a receipt with a transaction number that I can share.

The important part is that a transfer is all or nothing. Money leaves one account and arrives in the other together. If anything fails halfway, nothing changes, so money never disappears.

Every movement is saved as a transaction, and the **History** screen shows them grouped by day. I can filter by type or by month, or search for a transaction number. With one click I can print a clean **statement** for any period, or save it as a PDF. It has the logo, my account details, the balance before and after, the money in and out, and every line.

At the bottom of the statement there is a **QR code**. If someone scans it and signs in as the account owner or as the admin, Finora compares the printed lines and the closing balance with its own records. A green message means they match. A red or amber message means something was changed. Nothing new was needed in the Java code for this, because the check reads the history that the backend already gives.

The OOP idea here is again **association**. A transaction is linked to the account that sent the money and the account that received it. A deposit has no sender and a cash out has no receiver, so one simple class covers all four kinds of history.

Now the last part: the admin's side.

---

## Presenter 5: The admin console, and wrapping up

Thanks. When the admin signs in, they see a different app. That's because of the **role** we mentioned at the start.

The **Overview** shows what is waiting, what was approved or rejected today, how much money the bank holds, and a 14-day chart of requests.

The **Review queue** is where the real work happens. The admin picks a request and sees the student, the account, the current balance and what the balance would be after approval. Approve needs a second press so nobody approves by mistake. Reject needs a reason, which the student then sees. If a cash out is no longer covered by the balance, Finora blocks the approval.

The admin can also browse all **Accounts** and **Students**, read the **Activity log** of every decision, and open the full **Account history** of any account.

The OOP idea here is **polymorphism through interfaces**. The login system doesn't know our code directly. It only knows a standard interface, "find a user by username", and our user service provides that. The same goes for the password checker: we plug in one kind of password encoder, and the rest of the program just uses it through the interface.

To sum up, Finora puts the main OOP ideas into real features:
- **encapsulation** keeps every balance safe,
- **inheritance** gives every saved record its ID,
- **abstraction** hides the hard parts behind simple screens,
- **association** links students, accounts, transactions and requests,
- and **interfaces and polymorphism** let us plug our own login into Spring.

Thank you for listening. We're happy to answer your questions.
