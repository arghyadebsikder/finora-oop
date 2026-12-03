package com.finora.banking.account;

import com.finora.banking.BaseEntity;
import com.finora.banking.user.BankUser;
import jakarta.persistence.*;

import java.math.BigDecimal;
import java.time.Instant;

@Entity
@Table(name = "money_requests")
public class MoneyRequest extends BaseEntity {
    public enum Type { DEPOSIT, WITHDRAWAL }
    public enum Status { PENDING, APPROVED, REJECTED, CANCELLED }

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "account_id")
    private Account account;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "requester_id")
    private BankUser requester;

    @Enumerated(EnumType.STRING)
    @Column(name = "request_type", nullable = false)
    private Type type;

    @Column(nullable = false, precision = 15, scale = 2)
    private BigDecimal amount;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Status status;

    @Column(nullable = false)
    private Instant createdAt;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "reviewer_id")
    private BankUser reviewer;

    private Instant decidedAt;

    @Column(length = 250)
    private String rejectionReason;

    @OneToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "transaction_id")
    private BankTransaction transaction;

    protected MoneyRequest() {
        // Hibernate uses this constructor when loading a saved request.
    }

    MoneyRequest(Account account, BankUser requester, Type type, BigDecimal amount) {
        this.account = account;
        this.requester = requester;
        this.type = type;
        this.amount = amount;
        this.status = Status.PENDING;
        this.createdAt = Instant.now();
    }

    void approve(BankUser admin, BankTransaction transaction) {
        this.transaction = transaction;
        recordDecision(admin, Status.APPROVED);
    }

    void reject(BankUser admin, String reason) {
        this.rejectionReason = reason;
        recordDecision(admin, Status.REJECTED);
    }

    // The customer cancels their own request, so there is no reviewer.
    void cancel() {
        status = Status.CANCELLED;
        decidedAt = Instant.now();
    }

    private void recordDecision(BankUser admin, Status decision) {
        status = decision;
        reviewer = admin;
        decidedAt = Instant.now();
    }

    public Account getAccount() { return account; }
    public BankUser getRequester() { return requester; }
    public Type getType() { return type; }
    public BigDecimal getAmount() { return amount; }
    public Status getStatus() { return status; }
    public Instant getCreatedAt() { return createdAt; }
    public BankUser getReviewer() { return reviewer; }
    public Instant getDecidedAt() { return decidedAt; }
    public String getRejectionReason() { return rejectionReason; }
    public BankTransaction getTransaction() { return transaction; }
}
