package com.finora.banking.account;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.util.List;

@RestController
@RequestMapping("/api/accounts")
public class AccountController {
    private final AccountService service;

    public AccountController(AccountService service) {
        this.service = service;
    }

    @PostMapping(consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    public AccountResponse create(@RequestBody CreateAccountRequest request) {
        return AccountResponse.from(service.create(request.holderName()));
    }

    @GetMapping
    public List<AccountResponse> list() {
        return service.list().stream().map(AccountResponse::from).toList();
    }

    @PostMapping(path = "/{id}/deposit", consumes = "application/json")
    public AccountResponse deposit(@PathVariable Long id, @RequestBody AmountRequest request) {
        return AccountResponse.from(service.deposit(id, request.amount()));
    }

    @PostMapping(path = "/{id}/withdraw", consumes = "application/json")
    public AccountResponse withdraw(@PathVariable Long id, @RequestBody AmountRequest request) {
        return AccountResponse.from(service.withdraw(id, request.amount()));
    }

    @PostMapping(path = "/{id}/transfer", consumes = "application/json")
    public TransferResponse transfer(@PathVariable Long id, @RequestBody TransferRequest request) {
        return service.transfer(id, request.toAccountId(), request.amount());
    }

    @GetMapping("/{id}/transactions")
    public List<TransactionResponse> history(@PathVariable Long id) {
        return service.history(id);
    }
}
