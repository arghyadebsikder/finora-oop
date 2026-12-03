package com.finora.banking.account;

import jakarta.persistence.*;

@Entity
@Table(name = "payment_receipts", uniqueConstraints = @UniqueConstraint(columnNames = {"customer_id", "operation_key"}))
public class PaymentReceipt {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "customer_id", nullable = false)
    private Long customerId;

    @Column(name = "operation_key", nullable = false, length = 36)
    private String operationKey;

    @Column(nullable = false, length = 140)
    private String details;

    @Lob
    @Column(nullable = false)
    private String response;

    protected PaymentReceipt() {}

    PaymentReceipt(Long customerId, String operationKey, String details, String response) {
        this.customerId = customerId;
        this.operationKey = operationKey;
        this.details = details;
        this.response = response;
    }

    String getDetails() { return details; }
    String getResponse() { return response; }
}
