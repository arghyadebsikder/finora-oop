package com.finora.banking.account;

public record TransferPreview(Long senderId, String senderName, Long recipientId, String recipientLabel,
                              String amount, String currentBalance, String balanceAfter) {
}
