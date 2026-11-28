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

    public AccountService(AccountRepository accounts) {
        this.accounts = accounts;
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
        return account;
    }

    @Transactional
    public Account withdraw(Long id, BigDecimal amount) {
        Account account = accountForUpdate(id);
        account.withdraw(amount);
        return account;
    }

    private Account accountForUpdate(Long id) {
        return accounts.findLockedById(id)
                .orElseThrow(() -> new NoSuchElementException("Account " + id + " was not found."));
    }
}
