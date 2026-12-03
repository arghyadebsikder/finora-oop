package com.finora.banking;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {"spring.datasource.url=jdbc:h2:mem:finora-audit-tests",
        "finora.admin-password=test-admin-1234"})
@AutoConfigureMockMvc
@Sql(statements = {"delete from payment_receipts", "delete from money_requests", "delete from bank_transactions",
        "delete from accounts", "delete from bank_users where role = 'CUSTOMER'"})
class AuditWorkflowTests {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;
    private TestSession alice;
    private TestSession bob;
    private TestSession admin;
    private long sender;
    private long recipient;

    @BeforeEach
    void openAccounts() throws Exception {
        alice = register("alice");
        bob = register("bob");
        admin = signIn("admin", "test-admin-1234");
        sender = submit(alice.write("/api/accounts", "{\"holderName\":\"Alice account\"}"), 201).get("id").asLong();
        recipient = submit(bob.write("/api/accounts", "{\"holderName\":\"Private holder\"}"), 201).get("id").asLong();
    }

    @Test
    void concurrentRetryKeepsOneReceiptAndRequiresTheSameAction() throws Exception {
        UUID key = UUID.randomUUID();
        TestSession other = signIn("alice", "test-pass-1234");
        String deposit = account(sender) + "/deposit";
        Callable<Long> submit = () -> keyed(alice, deposit, "{\"amount\":\"22.14\"}", key, 201).get("id").asLong();
        try (var workers = Executors.newFixedThreadPool(2)) {
            var first = workers.submit(submit);
            var second = workers.submit(() -> keyed(other, deposit, "{\"amount\":22.14}", key, 201).get("id").asLong());
            assertEquals(first.get(15, TimeUnit.SECONDS), second.get(15, TimeUnit.SECONDS));
        }

        assertEquals(1, read(alice, "/api/requests").size());
        String lookup = "/api/accounts/submissions/" + key;
        assertEquals(read(alice, "/api/requests").get(0).get("id").asLong(), read(alice, lookup).get("id").asLong());
        mvc.perform(bob.read(lookup)).andExpect(status().isNotFound());
        keyed(alice, deposit, "{\"amount\":23}", key, 409);
        keyed(alice, account(sender) + "/withdraw", "{\"amount\":22.14}", key, 409);
    }

    @Test
    void transferPreviewRevealsOnlyPermittedDataAndRetryDoesNotRepeatIt() throws Exception {
        long funding = request(sender, "1000.00");
        submit(admin.write("/api/requests/" + funding + "/approve", "{}"), 200);
        String transfer = account(sender) + "/transfer";
        String body = "{\"toAccountId\":" + recipient + ",\"amount\":300}";
        JsonNode preview = submit(alice.write(transfer + "-preview", body), 200);
        assertEquals("Finora account #" + recipient, preview.get("recipientLabel").asString());
        assertEquals("700.00", preview.get("balanceAfter").asString());
        assertEquals("1000.00", read(alice, account(sender)).get("balance").asString());
        assertEquals(1, read(alice, account(sender) + "/transactions").size());
        submit(bob.write(transfer + "-preview", body.replace(String.valueOf(recipient), "999999")), 404);
        submit(alice.write(transfer + "-preview", "{\"toAccountId\":999999,\"amount\":1}"), 404);

        UUID key = UUID.randomUUID();
        JsonNode transferResult = keyed(alice, transfer, body, key, 200);
        assertEquals(transferResult, keyed(alice, transfer, body, key, 200));
        assertEquals(transferResult, read(alice, "/api/accounts/submissions/" + key));
        assertTrue(transferResult.get("recipient").isNull());
        assertEquals("300.00", read(bob, account(recipient)).get("balance").asString());
        long transaction = transferResult.get("transactionId").asLong();
        LocalDate dhakaToday = LocalDate.now(ZoneId.of("Asia/Dhaka"));
        var search = read(alice, account(sender) + "/transactions/page?reference=" + transaction
                + "&type=TRANSFER_OUT&from=" + dhakaToday + "&through=" + dhakaToday);
        assertEquals(1, search.get("total").asLong());
        assertEquals("700.00", search.get("items").get(0).get("balanceAfter").asString());
        assertEquals(0, read(alice, account(sender) + "/transactions/page?type=WITHDRAWAL").get("total").asLong());
        mvc.perform(bob.read(account(sender) + "/transactions/page")).andExpect(status().isNotFound());
    }

    @Test
    void filtersAndCancellationKeepTheQueueOrderedAndScoped() throws Exception {
        long first = request(sender, "25.00");
        for (int i = 0; i < 11; i++) request(sender, "1.00");
        String filtered = "/api/requests/page?status=PENDING&q=alice";
        var page = read(admin, filtered);
        assertEquals(12, page.get("total").asLong());
        assertEquals(10, page.get("items").size());
        assertEquals(first, page.get("items").get(0).get("id").asLong());
        assertEquals(2, read(admin, filtered + "&page=1").get("items").size());
        assertEquals(0, read(bob, "/api/requests/page?q=alice").get("total").asLong());

        String entry = "/api/requests/" + first;
        assertEquals("25.00", read(admin, entry).get("balanceIfApproved").asString());
        mvc.perform(bob.read(entry)).andExpect(status().isNotFound());
        submit(bob.write(entry + "/cancel", "{}"), 404);
        submit(admin.write(entry + "/cancel", "{}"), 403);
        assertEquals("CANCELLED", submit(alice.write(entry + "/cancel", "{}"), 200).get("status").asString());
        submit(admin.write(entry + "/approve", "{}"), 409);
        assertEquals(11, read(admin, filtered).get("total").asLong());
        assertEquals(1, read(alice, "/api/requests/page?status=CANCELLED").get("total").asLong());
        assertEquals(0, read(alice, account(sender) + "/transactions").size());
    }

    @Test
    void ownerPreviewAndDirectoryHaveRoleSpecificVisibility() throws Exception {
        db.update("insert into accounts(holder_name,balance) values ('Legacy',0.00)");
        long legacy = db.queryForObject("select id from accounts where holder_name='Legacy'", Long.class);
        String path = account(legacy);
        var preview = submit(admin.write(path + "/owner-preview", "{\"username\":\" ALICE \"}"), 200);
        assertEquals("alice", preview.get("username").asString());
        assertTrue(read(admin, path).get("ownerUsername").isNull());
        var listing = read(admin, "/api/accounts");
        assertEquals("alice", listing.get(0).get("ownerUsername").asString());
        assertTrue(read(alice, "/api/accounts").get(0).get("ownerUsername").isNull());
        submit(alice.write(path + "/owner-preview", "{\"username\":\"alice\"}"), 403);
        submit(admin.write(path + "/owner", "{\"username\":\"alice\"}"), 200);
        submit(admin.write(path + "/owner-preview", "{\"username\":\"bob\"}"), 409);
    }

    @Test
    void deniedRoleAndMissingCsrfHaveDifferentRecoveryCodes() throws Exception {
        var forbidden = submit(alice.write("/api/requests/1/approve", "{}"), 403);
        var token = submit(post("/api/requests/1/approve").session(admin.session), 403);
        assertEquals(List.of("FORBIDDEN", "CSRF"), List.of(forbidden.get("code").asString(), token.get("code").asString()));
    }

    private TestSession register(String name) throws Exception {
        var client = new TestSession(mvc, json);
        submit(client.write("/api/auth/register", "{\"username\":\"" + name + "\",\"password\":\"test-pass-1234\"}"), 201);
        client.login(name, "test-pass-1234");
        return client;
    }

    private TestSession signIn(String username, String password) throws Exception {
        var client = new TestSession(mvc, json);
        client.login(username, password);
        return client;
    }

    private long request(long account, String amount) throws Exception {
        return submit(alice.write(account(account) + "/deposit", "{\"amount\":" + amount + "}"), 201).get("id").asLong();
    }

    private String account(long id) {
        return "/api/accounts/" + id;
    }

    private JsonNode keyed(TestSession client, String path, String body, UUID key, int status) throws Exception {
        return submit(client.write(path, body).header("Idempotency-Key", key.toString()), status);
    }

    private JsonNode read(TestSession client, String path) throws Exception {
        return submit(client.read(path), 200);
    }

    private JsonNode submit(MockHttpServletRequestBuilder request, int status) throws Exception {
        var response = mvc.perform(request).andReturn().getResponse();
        assertEquals(status, response.getStatus(), response.getContentAsString());
        return json.readTree(response.getContentAsByteArray());
    }
}
