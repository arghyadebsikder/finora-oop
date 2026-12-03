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

    @Transactional(readOnly = true)
    public List<Account> list(BankUser user) {
        if (user.isAdmin()) return accounts.findAll(Sort.by("id"));
        return accounts.findByOwnerIdOrderById(user.getId());
    }

    @Transactional(readOnly = true)
    public List<AccountResponse> directory(BankUser user) {
        if (user.isAdmin()) {
            return accounts.findAll(Sort.by("id")).stream().map(AccountResponse::forAdmin).toList();
        }
        return accounts.findByOwnerIdOrderById(user.getId()).stream().map(AccountResponse::from).toList();
    }

    @Transactional(readOnly = true)
    public TransferPreview previewTransfer(BankUser user, Long fromId, Long toId, BigDecimal amount) {
        requireCustomer(user);
        validateDestination(fromId, toId);
        Account sender = visibleAccount(user, fromId);
        Account recipient = accounts.findById(toId)
                .orElseThrow(() -> new NoSuchElementException("Receiving account #" + toId + " was not found."));
        BigDecimal value = sender.amountForWithdrawal(amount);
        recipient.balanceAfterDeposit(value);
        String label = recipient.visibleTo(user) ? recipient.getHolderName() : "Finora account #" + toId;
        return new TransferPreview(fromId, sender.getHolderName(), toId, label, value.toPlainString(),
                sender.getBalance().toPlainString(), sender.getBalance().subtract(value).toPlainString());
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
    public AccountDetails details(BankUser user, Long id) {
        return AccountDetails.from(visibleAccount(user, id), user);
    }

    @Transactional
    public AccountDetails assignOwner(BankUser admin, Long id, BankUser customer) {
        requireAdmin(admin);
        requireCustomer(customer);
        Account account = findAccount(id);
        account.assignOwner(customer);
        return AccountDetails.from(account, admin);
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
