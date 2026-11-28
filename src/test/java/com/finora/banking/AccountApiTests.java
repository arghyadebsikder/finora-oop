package com.finora.banking;

import com.finora.banking.account.AccountResponse;
import com.finora.banking.account.AccountService;
import com.finora.banking.account.TransactionResponse;
import com.finora.banking.account.TransferResponse;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.WebApplicationType;
import org.springframework.boot.builder.SpringApplicationBuilder;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.ConfigurableApplicationContext;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:finora-api-test")
@AutoConfigureMockMvc
@Sql(statements = {"delete from bank_transactions", "delete from accounts"})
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
    void historyShowsBothSidesAndRollsBackFailedTransfers() throws Exception {
        long sender = account(send("", "{\"holderName\":\"Arghya\"}"), 201).id();
        long recipient = account(send("", "{\"holderName\":\"Mira\"}"), 201).id();
        assertEquals(0, history(sender).length);
        account(send("/" + sender + "/deposit", "{\"amount\":1000}"), 200);
        account(send("/" + sender + "/withdraw", "{\"amount\":50}"), 200);

        var response = transfer(sender, recipient, "300.25");
        assertEquals(200, response.getStatus(), response.getContentAsString());
        var updated = json.readValue(response.getContentAsByteArray(), TransferResponse.class);
        assertEquals("649.75", updated.sender().balance());
        assertEquals("300.25", updated.recipient().balance());
        var outgoing = history(sender);
        var incoming = history(recipient);
        assertEquals(3, outgoing.length);
        assertEquals(1, incoming.length);
        assertEquals(TransactionResponse.Type.TRANSFER_OUT, outgoing[0].type());
        assertEquals(TransactionResponse.Type.TRANSFER_IN, incoming[0].type());
        assertEquals(outgoing[0].id(), incoming[0].id());
        assertEquals(outgoing[0].recordedAt(), incoming[0].recordedAt());
        assertNotNull(outgoing[0].recordedAt());
        assertEquals("300.25", outgoing[0].amount());
        assertEquals("300.25", incoming[0].amount());
        assertEquals(recipient, outgoing[0].otherAccountId());
        assertEquals(sender, incoming[0].otherAccountId());
        assertEquals("649.75", outgoing[0].balanceAfter());
        assertEquals("300.25", incoming[0].balanceAfter());
        assertEquals(TransactionResponse.Type.WITHDRAWAL, outgoing[1].type());
        assertEquals("950.00", outgoing[1].balanceAfter());
        assertEquals(TransactionResponse.Type.DEPOSIT, outgoing[2].type());
        assertEquals("1000.00", outgoing[2].balanceAfter());
        assertNull(outgoing[2].otherAccountId());

        assertError(transfer(sender, sender, "1"), 400);
        assertError(transfer(sender, recipient, "650"), 409);
        assertError(transfer(sender, 999999L, "1"), 404);
        assertError(transfer(999999L, sender, "1"), 404);
        for (String amount : List.of("0", "-1", "0.001", "null", "\"abc\"")) {
            assertError(transfer(sender, recipient, amount), 400);
        }
        assertError(send("/" + sender + "/transfer", "{\"amount\":1}"), 400);
        assertError(send("/" + sender + "/transfer", "{\"toAccountId\":" + recipient + ".5,\"amount\":1}"), 400);
        assertError(mvc.perform(get("/api/accounts/999999/transactions")).andReturn().getResponse(), 404);
        assertArrayEquals(outgoing, history(sender));
        assertArrayEquals(incoming, history(recipient));
        assertEquals("649.75", list()[0].balance());
        assertEquals("300.25", list()[1].balance());

        // The sender has already been debited in memory when the recipient rejects the credit.
        account(send("/" + recipient + "/deposit", "{\"amount\":9999999999699.74}"), 200);
        assertError(transfer(sender, recipient, "0.01"), 400);
        assertEquals("649.75", list()[0].balance());
        assertEquals("9999999999999.99", list()[1].balance());
        assertArrayEquals(outgoing, history(sender));
        assertEquals(2, history(recipient).length);
    }

    @Test
    void oppositeDirectionTransfersCanBothComplete() throws Exception {
        long a = account(send("", "{\"holderName\":\"A\"}"), 201).id();
        long b = account(send("", "{\"holderName\":\"B\"}"), 201).id();
        account(send("/" + a + "/deposit", "{\"amount\":100}"), 200);
        account(send("/" + b + "/deposit", "{\"amount\":100}"), 200);
        var start = new java.util.concurrent.CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var one = pool.submit(() -> { start.await(); return transfer(a, b, "40").getStatus(); });
            var two = pool.submit(() -> { start.await(); return transfer(b, a, "25").getStatus(); });
            start.countDown();
            assertEquals(200, one.get(15, java.util.concurrent.TimeUnit.SECONDS));
            assertEquals(200, two.get(15, java.util.concurrent.TimeUnit.SECONDS));
        }
        assertEquals("85.00", list()[0].balance());
        assertEquals("115.00", list()[1].balance());
        assertEquals(3, history(a).length);
        assertEquals(3, history(b).length);
    }

    @Test
    void legacyBalanceAndNewTransferHistorySurviveRestart(@TempDir Path directory) throws Exception {
        String url = "jdbc:h2:file:" + directory.resolve("legacy").toAbsolutePath();
        // The V1 schema stored only balances. Start with one existing funded account.
        try (var connection = DriverManager.getConnection(url, "finora", "");
             var sql = connection.createStatement()) {
            sql.execute("create table accounts (id bigint generated by default as identity primary key, "
                    + "holder_name varchar(100) not null, balance numeric(15,2) not null)");
            sql.execute("insert into accounts (holder_name, balance) values ('Existing holder', 750.00)");
        }
        Long sender;
        Long recipient;
        try (var app = startWithFile(url)) {
            var service = app.getBean(AccountService.class);
            sender = service.list().getFirst().getId();
            assertTrue(service.history(sender).isEmpty());
            recipient = service.create("New holder").getId();
            service.transfer(sender, recipient, new BigDecimal("250.00"));
        }
        try (var app = startWithFile(url)) {
            var service = app.getBean(AccountService.class);
            assertEquals("500.00", service.list().getFirst().getBalance().toPlainString());
            assertEquals("250.00", service.list().getLast().getBalance().toPlainString());
            assertEquals(1, service.history(sender).size());
            assertEquals(1, service.history(recipient).size());
            assertEquals(service.history(sender).getFirst().id(), service.history(recipient).getFirst().id());
            assertEquals("250.00", service.history(recipient).getFirst().balanceAfter());
        }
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
                .run("--spring.datasource.url=" + url, "--spring.datasource.username=finora", "--spring.datasource.password=");
    }

    private MockHttpServletResponse send(String path, String body) throws Exception {
        return mvc.perform(post("/api/accounts" + path).contentType("application/json").content(body))
                .andReturn().getResponse();
    }

    private MockHttpServletResponse transfer(long from, long to, String amountJson) throws Exception {
        return send("/" + from + "/transfer", "{\"toAccountId\":" + to + ",\"amount\":" + amountJson + "}");
    }

    private TransactionResponse[] history(long id) throws Exception {
        var response = mvc.perform(get("/api/accounts/" + id + "/transactions")).andReturn().getResponse();
        assertEquals(200, response.getStatus(), response.getContentAsString());
        return json.readValue(response.getContentAsByteArray(), TransactionResponse[].class);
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
