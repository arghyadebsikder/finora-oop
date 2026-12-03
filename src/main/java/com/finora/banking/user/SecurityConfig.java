package com.finora.banking.user;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.boot.autoconfigure.condition.ConditionalOnNotWebApplication;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.csrf.CsrfException;

@Configuration
public class SecurityConfig {
    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    ApplicationRunner setupAdministrator(UserService users,
            @Value("${finora.admin-password:}") String password) {
        return args -> users.setupAdmin(password);
    }

    @Bean
    @ConditionalOnNotWebApplication
    ApplicationRunner recoverLocalPassword(UserService users,
            @Value("${FINORA_RECOVERY_USERNAME:}") String username,
            @Value("${FINORA_RECOVERY_PASSWORD:}") String password) {
        return args -> {
            if (!username.isEmpty() || !password.isEmpty()) {
                users.resetLocalPassword(username, password);
            }
        };
    }

    @Bean
    @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
    SecurityFilterChain security(HttpSecurity http) throws Exception {
        http.authorizeHttpRequests(access -> access
                .requestMatchers("/", "/index.html", "/styles.css", "/app.js", "/auth.js", "/money.js",
                        "/requests.js", "/hello", "/error").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/auth/csrf").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/register").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/accounts/*/owner", "/api/accounts/*/owner-preview").hasRole("ADMIN")
                .requestMatchers(HttpMethod.POST, "/api/requests/*/approve", "/api/requests/*/reject").hasRole("ADMIN")
                .requestMatchers(HttpMethod.POST, "/api/accounts", "/api/accounts/*/deposit",
                        "/api/accounts/*/withdraw", "/api/accounts/*/transfer", "/api/accounts/*/transfer-preview",
                        "/api/requests/*/cancel").hasRole("CUSTOMER")
                .anyRequest().authenticated())
            .formLogin(login -> login.loginProcessingUrl("/api/auth/login")
                .successHandler((req, res, auth) -> res.setStatus(204))
                .failureHandler((req, res, ex) -> res.setStatus(401)).permitAll())
            .logout(logout -> logout.logoutUrl("/api/auth/logout")
                .logoutSuccessHandler((req, res, auth) -> res.setStatus(204)))
            .exceptionHandling(errors -> errors
                    .authenticationEntryPoint((req, res, ex) -> res.setStatus(401))
                    .accessDeniedHandler((req, res, ex) -> {
                        res.setStatus(403);
                        res.setContentType("application/json");
                        if (ex instanceof CsrfException) {
                            res.getWriter().write("{\"code\":\"CSRF\",\"message\":\"The form token expired. Retry to get a fresh token.\"}");
                        } else {
                            res.getWriter().write("{\"code\":\"FORBIDDEN\",\"message\":\"Your role cannot perform this action.\"}");
                        }
                    }));
        return http.build();
    }
}
