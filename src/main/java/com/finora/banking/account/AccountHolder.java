package com.finora.banking.account;

// What any signed-in student may see about an account before sending money: number, name and student ID.
// The balance is not included.
public record AccountHolder(Long id, String holderName, String ownerUsername) {
    static AccountHolder from(Account account) {
        return new AccountHolder(account.getId(), account.getHolderName(), account.getOwner().getUsername());
    }
}
