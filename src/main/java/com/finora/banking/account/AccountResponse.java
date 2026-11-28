package com.finora.banking.account;

public record AccountResponse(Long id, String holderName, String balance) {
    public static AccountResponse from(Account account) {
        return new AccountResponse(account.getId(), account.getHolderName(), account.getBalance().toPlainString());
    }
}
