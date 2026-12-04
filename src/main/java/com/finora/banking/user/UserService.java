package com.finora.banking.user;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.server.ResponseStatusException;

import java.security.Principal;
import java.util.Locale;

@Service
public class UserService implements UserDetailsService {
    private final UserRepository users;
    private final PasswordEncoder passwords;

    public UserService(UserRepository users, PasswordEncoder passwords) {
        this.users = users;
        this.passwords = passwords;
    }

    public BankUser register(String username, String password) {
        String name = normalize(username);
        if (!name.matches("[a-z0-9_]{3,32}") || name.equals("admin")) {
            throw new IllegalArgumentException("Choose an available username of 3–32 letters, digits or underscores.");
        }
        validatePassword(password);
        try {
            return users.saveAndFlush(new BankUser(name, passwords.encode(password), Role.CUSTOMER));
        } catch (DataIntegrityViolationException duplicate) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That username is already in use.");
        }
    }

    // At least 8 characters, with a letter and a number or symbol.
    private void validatePassword(String password) {
        if (password == null || password.length() < 8 || !password.matches(".*[A-Za-z].*")
                || !password.matches(".*[^A-Za-z].*")) {
            throw new IllegalArgumentException("Use at least 8 characters, with letters and at least one number or symbol.");
        }
    }

    @Override
    public UserDetails loadUserByUsername(String username) {
        BankUser user = users.findByUsername(normalize(username))
                .orElseThrow(() -> new UsernameNotFoundException("Unknown user"));
        return User.withUsername(user.getUsername()).password(user.getPasswordHash())
                .roles(user.getRole().name()).build();
    }

    public BankUser current(Principal principal) {
        return users.findByUsername(principal.getName())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Sign in again."));
    }

    public BankUser savePhoto(Principal principal, String photo) {
        if (photo != null && photo.length() > 20000) {
            throw new IllegalArgumentException("Choose a smaller picture.");
        }
        BankUser user = current(principal);
        user.setPhoto(photo == null || photo.isBlank() ? null : photo);
        return users.save(user);
    }

    // Student IDs are typed as 252-15-613 but saved as the username 252_15_613.
    public String photoOf(String username) {
        return users.findByUsername(normalize(username).replace("-", "_"))
                .map(BankUser::getPhoto)
                .orElse("");
    }

    private String normalize(String username) {
        return username == null ? "" : username.strip().toLowerCase(Locale.ROOT);
    }
}
