package com.finora.banking.account;

import com.finora.banking.user.UserService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;

@RestController
@RequestMapping("/api/accounts")
public class AccountController {
    private final AccountService service;
    private final MoneyRequestService requests;
    private final UserService users;

    public AccountController(AccountService service, MoneyRequestService requests, UserService users) {
        this.service = service;
        this.requests = requests;
        this.users = users;
    }

    @PostMapping(consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    public AccountResponse create(Principal login, @RequestBody CreateAccountRequest request) {
        return AccountResponse.from(service.create(users.current(login), request.holderName()));
    }

    @GetMapping
    public List<AccountResponse> list(Principal login) {
        return service.list(users.current(login));
    }

    @GetMapping("/{id}")
    public AccountResponse details(Principal login, @PathVariable Long id) {
        return service.details(users.current(login), id);
    }

    // The student closes one of their own accounts. The balance must be zero.
    @DeleteMapping("/{id}")
    public AccountResponse close(Principal login, @PathVariable Long id) {
        return service.close(users.current(login), id);
    }

    @PostMapping(path = "/{id}/deposit", consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    public MoneyRequestResponse deposit(Principal login, @PathVariable Long id, @RequestBody AmountRequest request) {
        return requests.submit(users.current(login), id, MoneyRequest.Type.DEPOSIT, request.amount());
    }

    @PostMapping(path = "/{id}/withdraw", consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    public MoneyRequestResponse withdraw(Principal login, @PathVariable Long id, @RequestBody AmountRequest request) {
        return requests.submit(users.current(login), id, MoneyRequest.Type.WITHDRAWAL, request.amount());
    }

    @PostMapping(path = "/{id}/transfer", consumes = "application/json")
    public TransferResponse transfer(Principal login, @PathVariable Long id, @RequestBody TransferRequest request) {
        return service.transfer(users.current(login), id, request.toAccountId(), request.amount());
    }

    // Lets a student check who owns an account number before sending money.
    @GetMapping("/{id}/holder")
    public AccountHolder holder(@PathVariable Long id) {
        return service.holder(id);
    }

    // Lets a student send money by typing a student ID instead of an account number.
    @GetMapping("/student/{studentId}")
    public List<AccountHolder> holdersOf(@PathVariable String studentId) {
        return service.holdersOf(studentId);
    }

    @GetMapping("/{id}/transactions")
    public List<TransactionResponse> history(Principal login, @PathVariable Long id) {
        return service.history(users.current(login), id);
    }
}
