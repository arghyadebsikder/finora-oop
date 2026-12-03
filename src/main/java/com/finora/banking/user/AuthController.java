package com.finora.banking.user;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    public record Registration(String username, String password) {}
    public record Profile(String username, Role role) {}

    private final UserService users;

    public AuthController(UserService users) {
        this.users = users;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public Profile register(@RequestBody Registration request) {
        BankUser user = users.register(request.username(), request.password());
        return new Profile(user.getUsername(), user.getRole());
    }

    @GetMapping("/me")
    public Profile me(Principal principal) {
        BankUser user = users.current(principal);
        return new Profile(user.getUsername(), user.getRole());
    }
}
