package com.finora.banking.account;

import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.server.ResponseStatusException;
import com.finora.banking.user.AuthController;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;

import java.util.NoSuchElementException;

@RestControllerAdvice(assignableTypes = {AccountController.class, MoneyRequestController.class, AuthController.class})
public class AccountErrorHandler {
    public record ErrorMessage(String message) {
    }

    @ExceptionHandler(ResponseStatusException.class)
    public ResponseEntity<ErrorMessage> statusError(ResponseStatusException error) {
        return ResponseEntity.status(error.getStatusCode()).body(new ErrorMessage(error.getReason()));
    }

    @ExceptionHandler(IllegalArgumentException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ErrorMessage invalidInput(IllegalArgumentException error) {
        return new ErrorMessage(error.getMessage());
    }

    @ExceptionHandler(HttpMessageNotReadableException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ErrorMessage unreadableBody() {
        return new ErrorMessage("Send a valid JSON request with the required fields.");
    }

    @ExceptionHandler(MethodArgumentTypeMismatchException.class)
    @ResponseStatus(HttpStatus.BAD_REQUEST)
    public ErrorMessage invalidParameter(MethodArgumentTypeMismatchException error) {
        if ("id".equals(error.getName()) || "reference".equals(error.getName())) {
            return new ErrorMessage("Use a whole number for the ID.");
        }
        return new ErrorMessage("Check the format of " + error.getName() + ".");
    }

    @ExceptionHandler(NoSuchElementException.class)
    @ResponseStatus(HttpStatus.NOT_FOUND)
    public ErrorMessage missingAccount(NoSuchElementException error) {
        return new ErrorMessage(error.getMessage());
    }

    @ExceptionHandler(InsufficientFundsException.class)
    @ResponseStatus(HttpStatus.CONFLICT)
    public ErrorMessage insufficientFunds(InsufficientFundsException error) {
        return new ErrorMessage(error.getMessage());
    }
}
