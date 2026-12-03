package com.finora.banking.account;

import com.finora.banking.user.UserService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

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
        return service.directory(users.current(login));
    }

    @GetMapping("/{id}")
    public AccountDetails details(Principal login, @PathVariable Long id) {
        return service.details(users.current(login), id);
    }

    public record OwnerRequest(String username) {}
    public record OwnerPreview(Long accountId, String accountHolder, String username) {}

    @PostMapping(path = "/{id}/owner-preview", consumes = "application/json")
    public OwnerPreview ownerPreview(Principal login, @PathVariable Long id, @RequestBody OwnerRequest request) {
        var admin = users.current(login);
        service.requireAdmin(admin);
        var account = service.details(admin, id);
        if (!account.canAssignOwner()) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This account already belongs to a customer.");
        }
        return new OwnerPreview(id, account.holderName(), users.customer(request.username()).getUsername());
    }

    @PostMapping(path = "/{id}/owner", consumes = "application/json")
    public AccountDetails assign(Principal login, @PathVariable Long id, @RequestBody OwnerRequest request) {
        return service.assignOwner(users.current(login), id, users.customer(request.username()));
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

    @PostMapping(path = "/{id}/transfer-preview", consumes = "application/json")
    public TransferPreview previewTransfer(Principal login, @PathVariable Long id, @RequestBody TransferRequest request) {
        return service.previewTransfer(users.current(login), id, request.toAccountId(), request.amount());
    }

    @PostMapping(path = "/{id}/transfer", consumes = "application/json")
    public TransferResponse transfer(Principal login, @PathVariable Long id, @RequestBody TransferRequest request) {
        return service.transfer(users.current(login), id, request.toAccountId(), request.amount());
    }

    @GetMapping("/{id}/transactions")
    public List<TransactionResponse> history(Principal login, @PathVariable Long id) {
        return service.history(users.current(login), id);
    }
}
