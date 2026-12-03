package com.finora.banking.account;

import java.time.Instant;

public record TransferResponse(AccountResponse sender, Long recipientId, AccountResponse recipient,
                               Long transactionId, String amount, Instant recordedAt) {
}
