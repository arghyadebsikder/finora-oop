package com.finora.banking.account;

import java.math.BigDecimal;
import java.time.Instant;

public record TransactionResponse(Long id, Instant recordedAt, Type type, String amount,
                                  String balanceBefore, String balanceAfter, Long otherAccountId) {
    public enum Type { DEPOSIT, WITHDRAWAL, TRANSFER_OUT, TRANSFER_IN }

    static TransactionResponse forAccount(BankTransaction entry, Long accountId) {
        Long sender = entry.getSenderId();
        Long recipient = entry.getRecipientId();
        boolean outgoing = accountId.equals(sender);

        Type type;
        if (sender == null) {
            type = Type.DEPOSIT;
        } else if (recipient == null) {
            type = Type.WITHDRAWAL;
        } else {
            type = outgoing ? Type.TRANSFER_OUT : Type.TRANSFER_IN;
        }

        BigDecimal balanceAfter = outgoing ? entry.getSenderBalanceAfter() : entry.getRecipientBalanceAfter();
        BigDecimal balanceBefore = outgoing ? balanceAfter.add(entry.getAmount()) : balanceAfter.subtract(entry.getAmount());
        return new TransactionResponse(entry.getId(), entry.getRecordedAt(), type,
                entry.getAmount().toPlainString(), balanceBefore.toPlainString(), balanceAfter.toPlainString(),
                outgoing ? recipient : sender);
    }
}
