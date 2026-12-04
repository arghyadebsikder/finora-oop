package com.finora.banking.account;

import com.finora.banking.user.BankUser;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import org.springframework.data.domain.Sort;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.math.BigDecimal;
import java.util.List;
import java.util.NoSuchElementException;

@Service
public class AccountService {
    private final AccountRepository accounts;
    private final TransactionRepository transactions;

    public AccountService(AccountRepository accounts, TransactionRepository transactions) {
        this.accounts = accounts;
        this.transactions = transactions;
    }

    @Transactional
    public Account create(BankUser user, String holderName) {
        requireCustomer(user);
        return accounts.save(new Account(holderName, user));
    }

    // Admins see every account, customers only their own.
    @Transactional(readOnly = true)
    public List<AccountResponse> list(BankUser user) {
        List<Account> found = user.isAdmin() ? accounts.findAll(Sort.by("id"))
                : accounts.findByOwnerIdOrderById(user.getId());
        return found.stream().map(AccountResponse::from).toList();
    }

    @Transactional
    public TransferResponse transfer(BankUser user, Long fromId, Long toId, BigDecimal amount) {
        requireCustomer(user);
        validateDestination(fromId, toId);

        Account sender = findAccount(fromId);
        Account recipient = findAccount(toId);

        checkAccess(user, sender);
        sender.withdraw(amount);
        recipient.deposit(amount);
        BankTransaction transaction = transactions.save(new BankTransaction(sender, recipient, amount));
        AccountResponse visibleRecipient = recipient.visibleTo(user) ? AccountResponse.from(recipient) : null;
        return new TransferResponse(AccountResponse.from(sender), recipient.getId(), visibleRecipient,
                transaction.getId(), transaction.getAmount().toPlainString(), transaction.getRecordedAt());
    }

    private void validateDestination(Long fromId, Long toId) {
        if (toId == null || toId <= 0) {
            throw new IllegalArgumentException("Choose a valid receiving account.");
        }
        if (fromId.equals(toId)) {
            throw new IllegalArgumentException("Choose two different accounts for a transfer.");
        }
    }

    @Transactional(readOnly = true)
    public List<TransactionResponse> history(BankUser user, Long id) {
        visibleAccount(user, id);
        return transactions.historyFor(id).stream()
                .map(entry -> TransactionResponse.forAccount(entry, id))
                .toList();
    }

    @Transactional(readOnly = true)
    public AccountResponse details(BankUser user, Long id) {
        return AccountResponse.from(visibleAccount(user, id));
    }

    @Transactional(readOnly = true)
    public AccountHolder holder(Long id) {
        return AccountHolder.from(findAccount(id));
    }

    // Student IDs are typed as 252-15-613 but saved as the username 252_15_613.
    @Transactional(readOnly = true)
    public List<AccountHolder> holdersOf(String studentId) {
        String username = studentId.strip().toLowerCase().replace("-", "_");
        return accounts.findByOwnerUsernameOrderById(username).stream().map(AccountHolder::from).toList();
    }

    private Account findAccount(Long id) {
        return accounts.findById(id)
                .orElseThrow(() -> new NoSuchElementException("Account " + id + " was not found."));
    }

    Account visibleAccount(BankUser user, Long id) {
        Account account = findAccount(id);
        checkAccess(user, account);
        return account;
    }

    private void checkAccess(BankUser user, Account account) {
        if (!account.visibleTo(user)) throw new NoSuchElementException("Account " + account.getId() + " was not found.");
    }

    void requireCustomer(BankUser user) {
        if (user.isAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Customer access required.");
        }
    }

    void requireAdmin(BankUser user) {
        if (!user.isAdmin()) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Administrator access required.");
        }
    }
}
