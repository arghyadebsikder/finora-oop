package com.finora.banking.account;

public record AccountResponse(Long id, String holderName, String balance, String ownerUsername) {
    public AccountResponse(Long id, String holderName, String balance) {
        this(id, holderName, balance, null);
    }

    public static AccountResponse from(Account account) {
        return new AccountResponse(account.getId(), account.getHolderName(), account.getBalance().toPlainString());
    }

    static AccountResponse forAdmin(Account account) {
        String owner = account.getOwner() == null ? null : account.getOwner().getUsername();
        return new AccountResponse(account.getId(), account.getHolderName(), account.getBalance().toPlainString(), owner);
    }
}
