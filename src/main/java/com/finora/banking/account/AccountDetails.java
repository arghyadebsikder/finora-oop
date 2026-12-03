package com.finora.banking.account;

import com.finora.banking.user.BankUser;

public record AccountDetails(Long id, String holderName, String balance, String ownerUsername,
                             boolean canAssignOwner) {
    static AccountDetails from(Account account, BankUser viewer) {
        String owner = account.getOwner() == null ? null : account.getOwner().getUsername();
        boolean assignable = viewer.isAdmin() && account.canAssignToCustomer();
        return new AccountDetails(account.getId(), account.getHolderName(), account.getBalance().toPlainString(),
                owner, assignable);
    }
}
