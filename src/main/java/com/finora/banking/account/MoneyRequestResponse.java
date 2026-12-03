package com.finora.banking.account;

import java.time.Instant;

public record MoneyRequestResponse(
        Long id, Long accountId, String accountHolder, String currentBalance,
        String requester, MoneyRequest.Type type, String amount, MoneyRequest.Status status,
        Instant createdAt, String reviewer, Instant decidedAt, String rejectionReason, Long transactionId
) {
    static MoneyRequestResponse from(MoneyRequest request) {
        Account account = request.getAccount();
        return new MoneyRequestResponse(
                request.getId(), account.getId(), account.getHolderName(), account.getBalance().toPlainString(),
                request.getRequester().getUsername(), request.getType(), request.getAmount().toPlainString(),
                request.getStatus(), request.getCreatedAt(),
                request.getReviewer() == null ? null : request.getReviewer().getUsername(),
                request.getDecidedAt(), request.getRejectionReason(),
                request.getTransaction() == null ? null : request.getTransaction().getId());
    }
}
