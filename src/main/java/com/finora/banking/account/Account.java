package com.finora.banking.account;

import com.finora.banking.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Table;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.FetchType;
import com.finora.banking.user.BankUser;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "accounts")
public class Account extends BaseEntity {
    private static final BigDecimal MAX_BALANCE = new BigDecimal("9999999999999.99");

    @Column(nullable = false, length = 100)
    private String holderName;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal balance;

    // Many accounts can belong to one customer.
    @ManyToOne(fetch = FetchType.LAZY)
    private BankUser owner;

    // Empty while the account is open. Set once, when the student closes it.
    private Instant closedAt;

    protected Account() {
        // Hibernate uses this constructor when loading a saved row.
    }

    public Account(String holderName, BankUser owner) {
        if (holderName == null || holderName.isBlank()) {
            throw new IllegalArgumentException("Enter the account holder's name.");
        }
        String name = holderName.strip();
        if (name.length() > 100) {
            throw new IllegalArgumentException("Use 100 characters or fewer for the name.");
        }
        this.holderName = name;
        this.owner = owner;
        this.balance = BigDecimal.ZERO.setScale(2);
    }

    public void deposit(BigDecimal amount) {
        checkOpen();
        BigDecimal money = validAmount(amount);
        if (balance.add(money).compareTo(MAX_BALANCE) > 0) {
            throw new IllegalArgumentException("This deposit exceeds the account balance limit.");
        }
        balance = balance.add(money);
    }

    public void withdraw(BigDecimal amount) {
        checkOpen();
        BigDecimal money = validAmount(amount);
        if (balance.compareTo(money) < 0) {
            throw new InsufficientFundsException();
        }
        balance = balance.subtract(money);
    }

    // A closed account keeps its history but can no longer move money.
    public void close() {
        checkOpen();
        if (balance.signum() != 0) {
            throw new IllegalArgumentException("Move the money out first. The balance must be ৳0.00.");
        }
        closedAt = Instant.now();
    }

    public void checkOpen() {
        if (closedAt != null) {
            throw new IllegalArgumentException("This account is closed.");
        }
    }

    public boolean isClosed() {
        return closedAt != null;
    }

    public Instant getClosedAt() {
        return closedAt;
    }

    static BigDecimal validAmount(BigDecimal amount) {
        if (amount == null || amount.signum() <= 0) {
            throw new IllegalArgumentException("Enter an amount greater than zero.");
        }
        if (amount.scale() > 2 || amount.compareTo(MAX_BALANCE) > 0) {
            throw new IllegalArgumentException("Use at most 13 whole digits and 2 decimal places.");
        }
        return amount.setScale(2);
    }

    // An admin may see every account, a customer only their own.
    public boolean visibleTo(BankUser user) {
        return user.isAdmin() || owner.getId().equals(user.getId());
    }

    public BankUser getOwner() {
        return owner;
    }

    public String getHolderName() {
        return holderName;
    }

    public BigDecimal getBalance() {
        return balance;
    }
}
