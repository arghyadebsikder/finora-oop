package com.finora.banking.account;

import java.math.BigDecimal;

public record TransferRequest(Long toAccountId, BigDecimal amount) {
}
