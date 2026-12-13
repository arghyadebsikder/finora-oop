package com.finora.banking.account;

public record AccountResponse(Long id, String holderName, String balance, String ownerUsername, boolean closed,
                              String closedAt) {
    public static AccountResponse from(Account account) {
        return new AccountResponse(account.getId(), account.getHolderName(), account.getBalance().toPlainString(),
                account.getOwner().getUsername(), account.isClosed(),
                account.getClosedAt() == null ? null : account.getClosedAt().toString());
    }
}
