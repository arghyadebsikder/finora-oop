package com.finora.banking;

import com.finora.banking.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:finora-close-test")
@AutoConfigureMockMvc
@Sql(statements = {"delete from money_requests", "delete from bank_transactions",
        "delete from accounts", "delete from bank_users where role = 'CUSTOMER'"})
class CloseAccountTests {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserService users;
    private TestSession alice;
    private TestSession bob;
    private TestSession admin;
    private long aliceAccount;
    private long bobAccount;

    @BeforeEach
    void openTwoAccounts() throws Exception {
        users.register("alice", "test-pass-1234");
        users.register("bob", "test-pass-1234");
        alice = new TestSession(mvc, json);
        alice.login("alice", "test-pass-1234");
        bob = new TestSession(mvc, json);
        bob.login("bob", "test-pass-1234");
        admin = new TestSession(mvc, json);
        admin.login("admin", "admin1234567");
        aliceAccount = open(alice, "Alice");
        bobAccount = open(bob, "Bob");
    }

    @Test
    void emptyAccountClosesAndKeepsItsHistory() throws Exception {
        long id = aliceAccount;
        // Put 50.00 in and take it out again, so the account has history but a zero balance.
        approve(request(alice, id, "deposit", "50"));
        approve(request(alice, id, "withdraw", "50"));

        var reply = close(alice, id);
        assertEquals(200, reply.getStatus());
        JsonNode closed = json.readTree(reply.getContentAsString());
        assertTrue(closed.get("closed").asBoolean());
        assertNotNull(closed.get("closedAt").asString());

        // The account is still listed (marked closed) and its history still loads.
        JsonNode listed = json.readTree(read(alice, "/api/accounts").getContentAsString());
        assertTrue(listed.get(0).get("closed").asBoolean());
        JsonNode history = json.readTree(read(alice, "/api/accounts/" + id + "/transactions").getContentAsString());
        assertEquals(2, history.size());
    }

    @Test
    void accountWithMoneyOrWaitingRequestsCannotClose() throws Exception {
        long id = aliceAccount;
        approve(request(alice, id, "deposit", "20"));
        var withMoney = close(alice, id);
        assertEquals(400, withMoney.getStatus());
        assertTrue(withMoney.getContentAsString().contains("balance must be"));

        approve(request(alice, id, "withdraw", "20"));
        request(alice, id, "deposit", "5");   // stays waiting
        var waiting = close(alice, id);
        assertEquals(400, waiting.getStatus());
        assertTrue(waiting.getContentAsString().contains("waiting requests"));
    }

    @Test
    void closedAccountCannotMoveMoneyAndOnlyTheOwnerCanClose() throws Exception {
        approve(request(bob, bobAccount, "deposit", "30"));
        assertEquals(404, close(bob, aliceAccount).getStatus());     // not bob's account
        assertEquals(403, close(admin, aliceAccount).getStatus());   // admin may not close
        assertEquals(200, close(alice, aliceAccount).getStatus());

        // Bob can no longer send money to the closed account, and nobody can ask to add money to it.
        assertEquals(400, post(bob, "/api/accounts/" + bobAccount + "/transfer",
                "{\"toAccountId\":" + aliceAccount + ",\"amount\":10}").getStatus());
        assertEquals(400, post(alice, "/api/accounts/" + aliceAccount + "/deposit", "{\"amount\":5}").getStatus());
        assertEquals(400, close(alice, aliceAccount).getStatus());   // already closed
        // The student-ID lookup does not offer it.
        assertEquals("[]", read(bob, "/api/accounts/student/alice").getContentAsString());
    }

    // ---------- helpers ----------

    private long open(TestSession who, String name) throws Exception {
        var reply = post(who, "/api/accounts", "{\"holderName\":\"" + name + "\"}");
        assertEquals(201, reply.getStatus());
        return json.readTree(reply.getContentAsString()).get("id").asLong();
    }

    private long request(TestSession who, long account, String kind, String amount) throws Exception {
        var reply = post(who, "/api/accounts/" + account + "/" + kind, "{\"amount\":" + amount + "}");
        assertEquals(201, reply.getStatus());
        return json.readTree(reply.getContentAsString()).get("id").asLong();
    }

    private void approve(long requestId) throws Exception {
        assertEquals(200, post(admin, "/api/requests/" + requestId + "/approve", "{}").getStatus());
    }

    private MockHttpServletResponse close(TestSession who, long id) throws Exception {
        return mvc.perform(delete("/api/accounts/" + id).session(who.session)).andReturn().getResponse();
    }

    private MockHttpServletResponse post(TestSession who, String path, String body) throws Exception {
        return mvc.perform(who.write(path, body)).andReturn().getResponse();
    }

    private MockHttpServletResponse read(TestSession who, String path) throws Exception {
        return mvc.perform(who.read(path)).andReturn().getResponse();
    }
}
