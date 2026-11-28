package com.finora.banking.account;

public record TransferResponse(AccountResponse sender, AccountResponse recipient) {
}
