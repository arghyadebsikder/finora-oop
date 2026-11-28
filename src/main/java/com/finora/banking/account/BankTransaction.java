package com.finora.banking.account;

import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "bank_transactions", indexes = {
        @Index(name = "idx_transaction_sender", columnList = "sender_id"),
        @Index(name = "idx_transaction_recipient", columnList = "recipient_id")
})
public class BankTransaction {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false)
    private Instant recordedAt;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal amount;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "sender_id")
    private Account sender;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "recipient_id")
    private Account recipient;

    @Column(precision = 15, scale = 2)
    private BigDecimal senderBalanceAfter;

    @Column(precision = 15, scale = 2)
    private BigDecimal recipientBalanceAfter;

    protected BankTransaction() {
        // Used by Hibernate when reading history.
    }

    // Call after the accounts have applied and validated the movement.
    BankTransaction(Account sender, Account recipient, BigDecimal amount) {
        this.recordedAt = Instant.now();
        this.amount = amount.setScale(2);
        this.sender = sender;
        this.recipient = recipient;
        if (sender != null) {
            this.senderBalanceAfter = sender.getBalance();
        }
        if (recipient != null) {
            this.recipientBalanceAfter = recipient.getBalance();
        }
    }

    public Long getId() { return id; }
    public Instant getRecordedAt() { return recordedAt; }
    public BigDecimal getAmount() { return amount; }
    public Long getSenderId() { return sender == null ? null : sender.getId(); }
    public Long getRecipientId() { return recipient == null ? null : recipient.getId(); }
    public BigDecimal getSenderBalanceAfter() { return senderBalanceAfter; }
    public BigDecimal getRecipientBalanceAfter() { return recipientBalanceAfter; }
}
