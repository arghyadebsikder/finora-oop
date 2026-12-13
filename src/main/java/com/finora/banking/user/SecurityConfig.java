package com.finora.banking.user;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.boot.autoconfigure.condition.ConditionalOnWebApplication;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;

// The admin user is not created here: data.sql adds it when the app starts.
@Configuration
public class SecurityConfig {
    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }

    @Bean
    @ConditionalOnWebApplication(type = ConditionalOnWebApplication.Type.SERVLET)
    SecurityFilterChain security(HttpSecurity http) throws Exception {
        http.csrf(csrf -> csrf.disable())  // simple demo: no CSRF tokens
            .authorizeHttpRequests(access -> access
                .requestMatchers("/", "/index.html", "/styles.css", "/app.js", "/auth.js", "/money.js",
                        "/requests.js", "/hello", "/error").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/register").permitAll()
                .requestMatchers(HttpMethod.GET, "/api/auth/photo/*").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/requests/*/approve", "/api/requests/*/reject").hasRole("ADMIN")
                .requestMatchers(HttpMethod.DELETE, "/api/accounts/*").hasRole("CUSTOMER")
                .requestMatchers(HttpMethod.POST, "/api/accounts", "/api/accounts/*/deposit",
                        "/api/accounts/*/withdraw", "/api/accounts/*/transfer",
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
                        res.getWriter().write("{\"code\":\"FORBIDDEN\",\"message\":\"Your role cannot perform this action.\"}");
                    }));
        return http.build();
    }
}
