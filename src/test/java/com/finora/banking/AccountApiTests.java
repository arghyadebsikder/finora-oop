package com.finora.banking;

import com.finora.banking.account.AccountResponse;
import com.finora.banking.account.AccountService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:finora-api-test")
@AutoConfigureMockMvc
class AccountApiTests {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;

    @Test
    void accountOperationsAndErrors() throws Exception {
        assertEquals(0, list().length);
        var first = account(send("", "{\"holderName\":\"  Arghya  \"}"), 201);
        var second = account(send("", "{\"holderName\":\"Mira\"}"), 201);
        assertNotEquals(first.id(), second.id());
        assertEquals("Arghya", first.holderName());
        assertEquals("0.00", first.balance());
        assertEquals("0.00", second.balance());

        String path = "/" + first.id();
        assertEquals("1000.00", account(send(path + "/deposit", "{\"amount\":\"1000.00\"}"), 200).balance());
        assertEquals("700.00", account(send(path + "/withdraw", "{\"amount\":300}"), 200).balance());
        assertEquals("700.10", account(send(path + "/deposit", "{\"amount\":0.10}"), 200).balance());
        assertEquals("700.00", account(send(path + "/withdraw", "{\"amount\":0.10}"), 200).balance());
        assertError(send(path + "/withdraw", "{\"amount\":700.01}"), 409);

        for (String invalid : new String[]{"0", "-1", "0.001", "10000000000000", "null", "\"abc\""}) {
            for (String operation : new String[]{"/deposit", "/withdraw"}) {
                assertError(send(path + operation, "{\"amount\":" + invalid + "}"), 400);
            }
        }
        assertError(send(path + "/deposit", "{\"amount\":9999999999999.99}"), 400);
        assertError(send(path + "/deposit", "{}"), 400);
        assertError(send("", "{\"holderName\":\"   \"}"), 400);
        assertError(send("", "{\"holderName\":\"" + "a".repeat(101) + "\"}"), 400);
        assertError(send("", "{"), 400);
        assertError(send("/abc/deposit", "{\"amount\":1}"), 400);
        assertError(send("/999999/deposit", "{\"amount\":1}"), 404);
        assertError(send("/999999/withdraw", "{\"amount\":1}"), 404);

        var saved = list();
        assertEquals(2, saved.length);
        assertEquals(new AccountResponse(first.id(), "Arghya", "700.00"), saved[0]);
        assertEquals(second, saved[1]);

        // Only one competing withdrawal can take the last 700 taka.
        Callable<Integer> withdrawAll = () -> send(path + "/withdraw", "{\"amount\":700}").getStatus();
        try (var pool = Executors.newFixedThreadPool(2)) {
            var results = pool.invokeAll(List.of(withdrawAll, withdrawAll));
            var statuses = List.of(results.get(0).get(), results.get(1).get());
            assertTrue(statuses.containsAll(List.of(200, 409)), statuses.toString());
        }
        assertEquals("0.00", list()[0].balance());
    }

    @Test
    void fileDatabaseSurvivesRestart(@TempDir Path directory) {
        String url = "jdbc:h2:file:" + directory.resolve("accounts").toAbsolutePath();
        Long id;
        try (var app = startWithFile(url)) {
            var service = app.getBean(AccountService.class);
            id = service.create("Arghya").getId();
            service.deposit(id, new BigDecimal("1000.00"));
            service.withdraw(id, new BigDecimal("300.00"));
        }
        assertTrue(Files.exists(directory.resolve("accounts.mv.db")));
        try (var restarted = startWithFile(url)) {
            var accounts = restarted.getBean(AccountService.class).list();
            assertEquals(1, accounts.size());
            assertEquals(new AccountResponse(id, "Arghya", "700.00"), AccountResponse.from(accounts.getFirst()));
        }
    }

    private ConfigurableApplicationContext startWithFile(String url) {
        return new SpringApplicationBuilder(BankingApplication.class).web(WebApplicationType.NONE)
                .run("--spring.datasource.url=" + url);
    }

    private MockHttpServletResponse send(String path, String body) throws Exception {
        return mvc.perform(post("/api/accounts" + path).contentType("application/json").content(body))
                .andReturn().getResponse();
    }

    private AccountResponse[] list() throws Exception {
        var response = mvc.perform(get("/api/accounts")).andReturn().getResponse();
        assertEquals(200, response.getStatus());
        return json.readValue(response.getContentAsByteArray(), AccountResponse[].class);
    }

    private AccountResponse account(MockHttpServletResponse response, int status) throws Exception {
        assertEquals(status, response.getStatus(), response.getContentAsString());
        return json.readValue(response.getContentAsByteArray(), AccountResponse.class);
    }

    private void assertError(MockHttpServletResponse response, int status) throws Exception {
        assertEquals(status, response.getStatus(), response.getContentAsString());
        assertFalse(json.readTree(response.getContentAsByteArray()).get("message").asString().isBlank());
    }
}
