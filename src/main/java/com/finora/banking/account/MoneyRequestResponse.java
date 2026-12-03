package com.finora.banking.account;

import java.time.Instant;
import java.math.BigDecimal;

public record MoneyRequestResponse(
        Long id, Long accountId, String accountHolder, String currentBalance,
        String requester, MoneyRequest.Type type, String amount, MoneyRequest.Status status,
        Instant createdAt, String reviewer, Instant decidedAt, String rejectionReason, Long transactionId,
        String balanceIfApproved, String approvalProblem
) {
    static MoneyRequestResponse from(MoneyRequest request) {
        Account account = request.getAccount();
        String projected = null;
        String problem = null;
        if (request.getStatus() == MoneyRequest.Status.PENDING) {
            try {
                BigDecimal balance = request.getType() == MoneyRequest.Type.DEPOSIT
                        ? account.balanceAfterDeposit(request.getAmount())
                        : account.getBalance().subtract(account.amountForWithdrawal(request.getAmount()));
                projected = balance.toPlainString();
            } catch (InsufficientFundsException | IllegalArgumentException error) {
                problem = error.getMessage();
            }
        }
        return new MoneyRequestResponse(
                request.getId(), account.getId(), account.getHolderName(), account.getBalance().toPlainString(),
                request.getRequester().getUsername(), request.getType(), request.getAmount().toPlainString(),
                request.getStatus(), request.getCreatedAt(),
                request.getReviewer() == null ? null : request.getReviewer().getUsername(),
                request.getDecidedAt(), request.getRejectionReason(),
                request.getTransaction() == null ? null : request.getTransaction().getId(), projected, problem);
    }
}
