package com.finora.banking;

import com.finora.banking.user.UserService;
import com.finora.banking.user.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import com.finora.banking.account.AccountResponse;
import com.finora.banking.account.AccountService;
import com.finora.banking.account.MoneyRequest;
import com.finora.banking.account.MoneyRequestResponse;
import com.finora.banking.account.MoneyRequestService;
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
import java.util.concurrent.Executors;

import static org.junit.jupiter.api.Assertions.*;
@SpringBootTest(properties = {"spring.datasource.url=jdbc:h2:mem:finora-api-test",
        "finora.admin-password=test-admin-1234"})
@AutoConfigureMockMvc
@Sql(statements = {"delete from money_requests", "delete from bank_transactions",
        "delete from accounts", "delete from bank_users where role = 'CUSTOMER'"})
class AccountApiTests {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserService users;
    private TestSession client;
    private TestSession adminClient;

    @BeforeEach
    void signIn() throws Exception {
        users.register("lab_user", "test-pass-1234");
        client = new TestSession(mvc, json);
        client.login("lab_user", "test-pass-1234");
        adminClient = new TestSession(mvc, json);
        adminClient.login("admin", "test-admin-1234");
    }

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
        assertEquals("1000.00", submitAndApprove(path + "/deposit", "1000.00").currentBalance());
        assertEquals("700.00", submitAndApprove(path + "/withdraw", "300").currentBalance());
        assertEquals("700.10", submitAndApprove(path + "/deposit", "0.10").currentBalance());
        assertEquals("700.00", submitAndApprove(path + "/withdraw", "0.10").currentBalance());
        assertError(send(path + "/withdraw", "{\"amount\":700.01}"), 409);

        for (String invalid : new String[]{"0", "-1", "0.001", "10000000000000", "null", "\"abc\""}) {
            for (String operation : new String[]{"/deposit", "/withdraw"}) {
                assertError(send(path + operation, "{\"amount\":" + invalid + "}"), 400);
            }
        }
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

    }

    @Test
    void historyShowsBothSidesAndRollsBackFailedTransfers() throws Exception {
        long sender = account(send("", "{\"holderName\":\"Arghya\"}"), 201).id();
        long recipient = account(send("", "{\"holderName\":\"Mira\"}"), 201).id();
        assertEquals(0, history(sender).length);
        submitAndApprove("/" + sender + "/deposit", "1000");
        submitAndApprove("/" + sender + "/withdraw", "50");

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
        assertEquals("950.00", outgoing[0].balanceBefore());
        assertEquals("0.00", incoming[0].balanceBefore());
        assertEquals("1000.00", outgoing[1].balanceBefore());
        assertEquals("0.00", outgoing[2].balanceBefore());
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
        assertError(mvc.perform(client.read("/api/accounts/999999/transactions")).andReturn().getResponse(), 404);
        assertArrayEquals(outgoing, history(sender));
        assertArrayEquals(incoming, history(recipient));
        assertEquals("649.75", list()[0].balance());
        assertEquals("300.25", list()[1].balance());

        // The sender has already been debited in memory when the recipient rejects the credit.
        submitAndApprove("/" + recipient + "/deposit", "9999999999699.74");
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
        submitAndApprove("/" + a + "/deposit", "100");
        submitAndApprove("/" + b + "/deposit", "100");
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
            var admin = app.getBean(UserRepository.class).findByUsername("admin").orElseThrow();
            var customer = app.getBean(UserService.class).register("legacy_customer", "test-pass-1234");
            sender = service.list(admin).getFirst().getId();
            assertTrue(service.history(admin, sender).isEmpty());
            service.assignOwner(admin, sender, customer);
            recipient = service.create(customer, "New holder").getId();
            service.transfer(customer, sender, recipient, new BigDecimal("250.00"));
        }
        try (var app = startWithFile(url)) {
            var service = app.getBean(AccountService.class);
            var admin = app.getBean(UserRepository.class).findByUsername("admin").orElseThrow();
            assertEquals("500.00", service.list(admin).getFirst().getBalance().toPlainString());
            assertEquals("250.00", service.list(admin).getLast().getBalance().toPlainString());
            assertEquals(1, service.history(admin, sender).size());
            assertEquals(1, service.history(admin, recipient).size());
            assertEquals(service.history(admin, sender).getFirst().id(), service.history(admin, recipient).getFirst().id());
            assertEquals("250.00", service.history(admin, recipient).getFirst().balanceAfter());
        }
    }

    @Test
    void fileDatabaseSurvivesRestart(@TempDir Path directory) {
        String url = "jdbc:h2:file:" + directory.resolve("accounts").toAbsolutePath();
        Long id;
        Long approvedId;
        Long rejectedId;
        Long pendingId;
        try (var app = startWithFile(url)) {
            var service = app.getBean(AccountService.class);
            var requests = app.getBean(MoneyRequestService.class);
            var admin = app.getBean(UserRepository.class).findByUsername("admin").orElseThrow();
            var customer = app.getBean(UserService.class).register("customer", "test-pass-1234");
            id = service.create(customer, "Arghya").getId();
            var deposit = requests.submit(customer, id, MoneyRequest.Type.DEPOSIT, new BigDecimal("1000.00"));
            requests.approve(admin, deposit.id());
            approvedId = requests.submit(customer, id, MoneyRequest.Type.WITHDRAWAL, new BigDecimal("300.00")).id();
            requests.approve(admin, approvedId);
            rejectedId = requests.submit(customer, id, MoneyRequest.Type.DEPOSIT, new BigDecimal("500.00")).id();
            requests.reject(admin, rejectedId, "Deposit details could not be verified.");
            pendingId = requests.submit(customer, id, MoneyRequest.Type.WITHDRAWAL, new BigDecimal("25.00")).id();
        }
        assertTrue(Files.exists(directory.resolve("accounts.mv.db")));
        try (var restarted = startWithFile(url)) {
            var admin = restarted.getBean(UserRepository.class).findByUsername("admin").orElseThrow();
            var accounts = restarted.getBean(AccountService.class).list(admin);
            assertEquals(1, accounts.size());
            assertEquals(new AccountResponse(id, "Arghya", "700.00"), AccountResponse.from(accounts.getFirst()));
            var requests = restarted.getBean(MoneyRequestService.class);
            var pending = requests.list(admin, MoneyRequest.Status.PENDING, null).getFirst();
            assertEquals(pendingId, pending.id());
            assertNull(pending.reviewer());
            var rejected = requests.list(admin, MoneyRequest.Status.REJECTED, null).getFirst();
            assertEquals(rejectedId, rejected.id());
            assertEquals("admin", rejected.reviewer());
            assertEquals("Deposit details could not be verified.", rejected.rejectionReason());
            var approved = requests.list(admin, MoneyRequest.Status.APPROVED, MoneyRequest.Type.WITHDRAWAL).getFirst();
            assertEquals(approvedId, approved.id());
            assertNotNull(approved.decidedAt());
            var history = restarted.getBean(AccountService.class).history(admin, id);
            assertEquals(2, history.size());
            assertEquals(history.getFirst().id(), approved.transactionId());
        }
    }

    private ConfigurableApplicationContext startWithFile(String url) {
        return new SpringApplicationBuilder(BankingApplication.class).web(WebApplicationType.NONE)
                .run("--finora.admin-password=test-admin-1234", "--spring.datasource.url=" + url, "--spring.datasource.username=finora", "--spring.datasource.password=");
    }

    private MockHttpServletResponse send(String path, String body) throws Exception {
        return mvc.perform(client.write("/api/accounts" + path, body))
                .andReturn().getResponse();
    }

    private MoneyRequestResponse submitAndApprove(String path, String amount) throws Exception {
        var submission = send(path, "{\"amount\":" + amount + "}");
        assertEquals(201, submission.getStatus(), submission.getContentAsString());
        var pending = json.readValue(submission.getContentAsByteArray(), MoneyRequestResponse.class);
        var decision = mvc.perform(adminClient.write("/api/requests/" + pending.id() + "/approve", "{}"))
                .andReturn().getResponse();
        assertEquals(200, decision.getStatus(), decision.getContentAsString());
        return json.readValue(decision.getContentAsByteArray(), MoneyRequestResponse.class);
    }

    private MockHttpServletResponse transfer(long from, long to, String amountJson) throws Exception {
        return send("/" + from + "/transfer", "{\"toAccountId\":" + to + ",\"amount\":" + amountJson + "}");
    }

    private TransactionResponse[] history(long id) throws Exception {
        var response = mvc.perform(client.read("/api/accounts/" + id + "/transactions")).andReturn().getResponse();
        assertEquals(200, response.getStatus(), response.getContentAsString());
        return json.readValue(response.getContentAsByteArray(), TransactionResponse[].class);
    }

    private AccountResponse[] list() throws Exception {
        var response = mvc.perform(client.read("/api/accounts")).andReturn().getResponse();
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
