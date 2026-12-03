package com.finora.banking.account;

import com.finora.banking.user.UserService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;

import java.security.Principal;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@RestController
@RequestMapping("/api/accounts")
public class AccountController {
    private final AccountService service;
    private final PaymentService payments;
    private final UserService users;

    public AccountController(AccountService service, PaymentService payments, UserService users) {
        this.service = service;
        this.payments = payments;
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
    public MoneyRequestResponse deposit(Principal login, @PathVariable Long id, @RequestBody AmountRequest request,
                                       @RequestHeader(name = "Idempotency-Key", required = false) UUID key) {
        return payments.request(users.current(login), key, id, MoneyRequest.Type.DEPOSIT, request.amount());
    }

    @PostMapping(path = "/{id}/withdraw", consumes = "application/json")
    @ResponseStatus(HttpStatus.CREATED)
    public MoneyRequestResponse withdraw(Principal login, @PathVariable Long id, @RequestBody AmountRequest request,
                                        @RequestHeader(name = "Idempotency-Key", required = false) UUID key) {
        return payments.request(users.current(login), key, id, MoneyRequest.Type.WITHDRAWAL, request.amount());
    }

    @PostMapping(path = "/{id}/transfer-preview", consumes = "application/json")
    public TransferPreview previewTransfer(Principal login, @PathVariable Long id, @RequestBody TransferRequest request) {
        return service.previewTransfer(users.current(login), id, request.toAccountId(), request.amount());
    }

    @PostMapping(path = "/{id}/transfer", consumes = "application/json")
    public TransferResponse transfer(Principal login, @PathVariable Long id, @RequestBody TransferRequest request,
                                     @RequestHeader(name = "Idempotency-Key", required = false) UUID key) {
        return payments.transfer(users.current(login), key, id, request.toAccountId(), request.amount());
    }

    @GetMapping("/submissions/{key}")
    public JsonNode submission(Principal login, @PathVariable UUID key) {
        return payments.result(users.current(login), key);
    }

    @GetMapping("/{id}/transactions")
    public List<TransactionResponse> history(Principal login, @PathVariable Long id) {
        return service.history(users.current(login), id);
    }

    @GetMapping("/{id}/transactions/page")
    public PageResult<TransactionResponse> historyPage(Principal login, @PathVariable Long id,
            @RequestParam(required = false) Long reference, @RequestParam(required = false) TransactionResponse.Type type,
            @RequestParam(required = false) LocalDate from, @RequestParam(required = false) LocalDate through,
            @RequestParam(defaultValue = "0") int page) {
        return service.historyPage(users.current(login), id, reference, type, from, through, page);
    }
}
