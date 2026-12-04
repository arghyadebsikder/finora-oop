package com.finora.banking.user;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.*;

import java.security.Principal;
import java.util.Map;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
    public record Registration(String username, String password) {}
    public record Profile(String username, Role role, String photo) {}
    public record PhotoRequest(String photo) {}

    private final UserService users;

    public AuthController(UserService users) {
        this.users = users;
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    public Profile register(@RequestBody Registration request) {
        BankUser user = users.register(request.username(), request.password());
        return new Profile(user.getUsername(), user.getRole(), user.getPhoto());
    }

    @GetMapping("/me")
    public Profile me(Principal principal) {
        BankUser user = users.current(principal);
        return new Profile(user.getUsername(), user.getRole(), user.getPhoto());
    }

    // Saves the signed-in user's profile picture. Send an empty photo to remove it.
    @PostMapping("/photo")
    public Profile savePhoto(@RequestBody PhotoRequest request, Principal principal) {
        BankUser user = users.savePhoto(principal, request.photo());
        return new Profile(user.getUsername(), user.getRole(), user.getPhoto());
    }

    // Anyone may see a student's profile picture, so it can also show on the sign-in page.
    // The answer is {"photo": ""} when the student has none.
    @GetMapping("/photo/{username}")
    public Map<String, String> photoOf(@PathVariable String username) {
        return Map.of("photo", users.photoOf(username));
    }
}
