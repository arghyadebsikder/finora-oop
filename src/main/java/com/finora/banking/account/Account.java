package com.finora.banking.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.FetchType;
import com.finora.banking.user.BankUser;

import java.math.BigDecimal;

@Entity
@Table(name = "accounts")
public class Account {
    private static final BigDecimal MAX_BALANCE = new BigDecimal("9999999999999.99");

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, length = 100)
    private String holderName;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal balance;

    // Older accounts have no owner until an administrator links them.
    @ManyToOne(fetch = FetchType.LAZY)
    private BankUser owner;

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
        balance = balanceAfterDeposit(amount);
    }

    BigDecimal balanceAfterDeposit(BigDecimal amount) {
        BigDecimal updated = balance.add(validAmount(amount));
        if (updated.compareTo(MAX_BALANCE) > 0) {
            throw new IllegalArgumentException("This deposit exceeds the account balance limit.");
        }
        return updated;
    }

    public void withdraw(BigDecimal amount) {
        balance = balance.subtract(amountForWithdrawal(amount));
    }

    BigDecimal amountForWithdrawal(BigDecimal amount) {
        BigDecimal withdrawal = validAmount(amount);
        if (balance.compareTo(withdrawal) < 0) {
            throw new InsufficientFundsException();
        }
        return withdrawal;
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

    public Long getId() {
        return id;
    }

    public BankUser getOwner() { return owner; }

    public boolean visibleTo(BankUser user) {
        return user.isAdmin() || (owner != null && owner.getId().equals(user.getId()));
    }

    void assignOwner(BankUser customer) {
        if (!canAssignToCustomer()) {
            throw new IllegalArgumentException("This account already belongs to a customer.");
        }
        owner = customer;
    }

    boolean canAssignToCustomer() {
        return owner == null || owner.isAdmin();
    }

    public String getHolderName() {
        return holderName;
    }

    public BigDecimal getBalance() {
        return balance;
    }
}
