package com.finora.banking.account;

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
    public Account create(String holderName) {
        return accounts.save(new Account(holderName));
    }

    @Transactional(readOnly = true)
    public List<Account> list() {
        return accounts.findAll(Sort.by("id"));
    }

    @Transactional
    public Account deposit(Long id, BigDecimal amount) {
        Account account = accountForUpdate(id);
        account.deposit(amount);
        transactions.save(new BankTransaction(null, account, amount));
        return account;
    }

    @Transactional
    public Account withdraw(Long id, BigDecimal amount) {
        Account account = accountForUpdate(id);
        account.withdraw(amount);
        transactions.save(new BankTransaction(account, null, amount));
        return account;
    }

    @Transactional
    public TransferResponse transfer(Long fromId, Long toId, BigDecimal amount) {
        if (toId == null || toId <= 0) {
            throw new IllegalArgumentException("Choose a valid receiving account.");
        }
        if (fromId.equals(toId)) {
            throw new IllegalArgumentException("Choose two different accounts for a transfer.");
        }

        // Even opposite-direction transfers must take the two locks in the same order.
        Account sender;
        Account recipient;
        if (fromId < toId) {
            sender = accountForUpdate(fromId);
            recipient = accountForUpdate(toId);
        } else {
            recipient = accountForUpdate(toId);
            sender = accountForUpdate(fromId);
        }

        sender.withdraw(amount);
        recipient.deposit(amount);
        transactions.save(new BankTransaction(sender, recipient, amount));
        return new TransferResponse(AccountResponse.from(sender), AccountResponse.from(recipient));
    }

    @Transactional(readOnly = true)
    public List<TransactionResponse> history(Long id) {
        if (!accounts.existsById(id)) {
            throw new NoSuchElementException("Account " + id + " was not found.");
        }
        return transactions.historyFor(id).stream()
                .map(entry -> TransactionResponse.forAccount(entry, id))
                .toList();
    }

    private Account accountForUpdate(Long id) {
        return accounts.findLockedById(id)
                .orElseThrow(() -> new NoSuchElementException("Account " + id + " was not found."));
    }
}
