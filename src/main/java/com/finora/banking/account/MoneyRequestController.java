package com.finora.banking.account;

import com.finora.banking.user.UserService;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.List;

@RestController
@RequestMapping("/api/requests")
public class MoneyRequestController {
    public record Rejection(String reason) {}

    private final MoneyRequestService requests;
    private final UserService users;

    public MoneyRequestController(MoneyRequestService requests, UserService users) {
        this.requests = requests;
        this.users = users;
    }

    @GetMapping
    public List<MoneyRequestResponse> list(Principal login) {
        return requests.list(users.current(login));
    }

    @GetMapping("/{id}")
    public MoneyRequestResponse detail(Principal login, @PathVariable Long id) {
        return requests.detail(users.current(login), id);
    }

    @PostMapping("/{id}/cancel")
    public MoneyRequestResponse cancel(Principal login, @PathVariable Long id) {
        return requests.cancel(users.current(login), id);
    }

    @PostMapping("/{id}/approve")
    public MoneyRequestResponse approve(Principal login, @PathVariable Long id) {
        return requests.approve(users.current(login), id);
    }

    @PostMapping(path = "/{id}/reject", consumes = "application/json")
    public MoneyRequestResponse reject(Principal login, @PathVariable Long id, @RequestBody Rejection rejection) {
        return requests.reject(users.current(login), id, rejection.reason());
    }
}
