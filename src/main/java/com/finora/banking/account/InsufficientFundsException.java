package com.finora.banking.account;

public class InsufficientFundsException extends RuntimeException {
    public InsufficientFundsException() {
        super("Insufficient funds for this withdrawal.");
    }
}
