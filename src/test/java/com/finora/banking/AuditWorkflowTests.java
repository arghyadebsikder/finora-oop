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
@Sql(statements = {"delete from money_requests", "delete from bank_transactions",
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
    void transferPreviewRevealsOnlyPermittedData() throws Exception {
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

        JsonNode transferResult = submit(alice.write(transfer, body), 200);
        assertTrue(transferResult.get("recipient").isNull());
        assertEquals("300.00", read(bob, account(recipient)).get("balance").asString());
        assertEquals(2, read(alice, account(sender) + "/transactions").size());
        mvc.perform(bob.read(account(sender) + "/transactions")).andExpect(status().isNotFound());
    }

    @Test
    void filtersAndCancellationKeepTheQueueOrderedAndScoped() throws Exception {
        long first = request(sender, "25.00");
        for (int i = 0; i < 11; i++) request(sender, "1.00");
        var queue = read(admin, "/api/requests");
        assertEquals(12, queue.size());
        assertEquals(0, read(bob, "/api/requests").size());

        String entry = "/api/requests/" + first;
        assertEquals("25.00", read(admin, entry).get("balanceIfApproved").asString());
        mvc.perform(bob.read(entry)).andExpect(status().isNotFound());
        submit(bob.write(entry + "/cancel", "{}"), 404);
        submit(admin.write(entry + "/cancel", "{}"), 403);
        assertEquals("CANCELLED", submit(alice.write(entry + "/cancel", "{}"), 200).get("status").asString());
        submit(admin.write(entry + "/approve", "{}"), 409);
        assertEquals("CANCELLED", read(alice, entry).get("status").asString());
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
    void deniedRoleGetsForbiddenCode() throws Exception {
        var forbidden = submit(alice.write("/api/requests/1/approve", "{}"), 403);
        assertEquals("FORBIDDEN", forbidden.get("code").asString());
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

    private JsonNode read(TestSession client, String path) throws Exception {
        return submit(client.read(path), 200);
    }

    private JsonNode submit(MockHttpServletRequestBuilder request, int status) throws Exception {
        var response = mvc.perform(request).andReturn().getResponse();
        assertEquals(status, response.getStatus(), response.getContentAsString());
        return json.readTree(response.getContentAsByteArray());
    }
}
