package com.finora.banking.user;

import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.userdetails.*;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.nio.charset.StandardCharsets;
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
        return create(name, password, Role.CUSTOMER);
    }

    void setupAdmin(String password) {
        if (!password.isEmpty() && users.findByUsername("admin").isEmpty()) {
            create("admin", password, Role.ADMIN);
        }
    }

    private BankUser create(String name, String password, Role role) {
        validatePassword(password);
        try {
            return users.saveAndFlush(new BankUser(name, passwords.encode(password), role));
        } catch (DataIntegrityViolationException duplicate) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "That username is already in use.");
        }
    }

    @Transactional
    public void resetLocalPassword(String username, String password) {
        validatePassword(password);
        BankUser user = users.findByUsername(normalize(username))
                .orElseThrow(() -> new IllegalArgumentException("The local recovery username was not found."));
        user.changePassword(passwords.encode(password));
    }

    private void validatePassword(String password) {
        if (password == null || password.length() < 10 || password.getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new IllegalArgumentException("Use a password of at least 10 characters and at most 72 UTF-8 bytes.");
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

    public BankUser customer(String username) {
        return users.findByUsername(normalize(username)).filter(user -> !user.isAdmin())
                .orElseThrow(() -> new IllegalArgumentException("Enter a registered customer username."));
    }

    private String normalize(String username) {
        return username == null ? "" : username.strip().toLowerCase(Locale.ROOT);
    }
}
