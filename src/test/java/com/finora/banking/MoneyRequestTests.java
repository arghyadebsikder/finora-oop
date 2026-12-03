package com.finora.banking;

import com.finora.banking.account.MoneyRequestResponse;
import com.finora.banking.account.TransactionResponse;
import com.finora.banking.user.UserService;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockHttpServletResponse;
import org.springframework.test.context.jdbc.Sql;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

import static com.finora.banking.account.MoneyRequest.Status.*;
import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;

@SpringBootTest(properties = {"spring.datasource.url=jdbc:h2:mem:finora-requests-test",
        "finora.admin-password=test-admin-1234"})
@AutoConfigureMockMvc
@Sql(statements = {"delete from money_requests", "delete from bank_transactions",
        "delete from accounts", "delete from bank_users where role = 'CUSTOMER'"})
class MoneyRequestTests {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired UserService users;
    private TestSession customer;
    private TestSession admin;
    private long accountId;

    @BeforeEach
    void openFundedAccount() throws Exception {
        customer = customer("alice");
        admin = signIn("admin", "test-admin-1234");
        accountId = createAccount(customer);
        var funding = submit(customer, accountId, "deposit", "1000");
        assertEquals("0.00", balance());
        assertEquals(0, history().length);
        assertEquals("1000.00", approve(funding.id()).currentBalance());
    }

    @Test
    void customerSeesTheirRequestsAndOnlyAdminMayDecide() throws Exception {
        assertEquals(401, mvc.perform(get("/api/requests")).andReturn().getResponse().getStatus());
        assertEquals(403, post(admin, accountPath() + "/deposit", "{\"amount\":1}").getStatus());
        assertEquals(403, post(admin, accountPath() + "/withdraw", "{\"amount\":1}").getStatus());
        assertEquals(403, post(admin, accountPath() + "/transfer", "{\"toAccountId\":2,\"amount\":1}").getStatus());
        var withdrawal = submit(customer, accountId, "withdraw", "300");
        assertEquals(PENDING, withdrawal.status());
        assertNull(withdrawal.transactionId());
        assertNull(withdrawal.reviewer());
        assertEquals("1000.00", balance());
        assertEquals(1, history().length);
        assertEquals(403, post(customer, decisionPath(withdrawal.id(), "approve"), "{}").getStatus());
        assertEquals(403, post(customer, decisionPath(withdrawal.id(), "reject"), "{\"reason\":\"No\"}").getStatus());
        assertEquals(400, read(admin, "/api/requests?status=UNKNOWN").getStatus());

        TestSession bob = customer("bob");
        long bobId = createAccount(bob);
        var bobDeposit = submit(bob, bobId, "deposit", "12.50");
        assertEquals(List.of(withdrawal.id()), requestIds(customer, "?status=PENDING"));
        assertEquals(List.of(bobDeposit.id()), requestIds(bob, "?status=PENDING"));
        assertEquals(List.of(bobDeposit.id()), requestIds(admin, "?status=PENDING&type=DEPOSIT"));
        assertEquals(List.of(withdrawal.id()), requestIds(admin, "?status=PENDING&type=WITHDRAWAL"));

        var decision = approve(withdrawal.id());
        assertEquals(APPROVED, decision.status());
        assertEquals("admin", decision.reviewer());
        assertNotNull(decision.decidedAt());
        assertEquals("700.00", balance());
        var first = history()[0];
        assertEquals(decision.transactionId(), first.id());
        assertEquals("1000.00", first.balanceBefore());
        assertEquals("700.00", first.balanceAfter());

        String rejectPath = decisionPath(bobDeposit.id(), "reject");
        assertEquals(400, post(admin, rejectPath, "{\"reason\":\"   \"}").getStatus());
        var rejection = response(post(admin, rejectPath, "{\"reason\":\"  Amount could not be verified.  \"}"), 200);
        assertEquals(REJECTED, rejection.status());
        assertEquals("Amount could not be verified.", rejection.rejectionReason());
        assertNull(rejection.transactionId());
        assertEquals(List.of(bobDeposit.id()), requestIds(bob, "?status=REJECTED"));
        assertEquals("0.00", rejection.currentBalance());
        assertEquals("[]", read(bob, "/api/accounts/" + bobId + "/transactions").getContentAsString());
        assertEquals(409, post(admin, decisionPath(bobDeposit.id(), "approve"), "{}").getStatus());
        assertEquals(404, post(admin, "/api/requests/999999/approve", "{}").getStatus());
    }

    @Test
    void approvalRechecksFundsAfterATransferAndEnforcesTheBalanceLimit() throws Exception {
        long recipient = createAccount(customer);
        var withdrawal = submit(customer, accountId, "withdraw", "950.00");
        assertEquals(200, post(customer, accountPath() + "/transfer",
                "{\"toAccountId\":" + recipient + ",\"amount\":\"100.00\"}").getStatus());
        assertEquals(409, post(admin, decisionPath(withdrawal.id(), "approve"), "{}").getStatus());

        var excessiveDeposit = submit(customer, accountId, "deposit", "9999999999999.99");
        var failedDeposit = post(admin, decisionPath(excessiveDeposit.id(), "approve"), "{}");
        assertEquals(409, failedDeposit.getStatus());
        assertTrue(failedDeposit.getContentAsString().contains("balance limit"));

        assertEquals("900.00", balance());
        assertEquals(2, history().length);
        assertEquals(List.of(excessiveDeposit.id(), withdrawal.id()), requestIds(admin, "?status=PENDING"));
    }

    @Test
    void oneRequestCanOnlyBeApprovedOnce() throws Exception {
        var request = submit(customer, accountId, "withdraw", "300");
        String path = decisionPath(request.id(), "approve");
        TestSession otherSession = signIn("admin", "test-admin-1234");
        assertEquals(List.of(200, 409), concurrentStatuses(
                () -> post(admin, path, "{}").getStatus(),
                () -> post(otherSession, path, "{}").getStatus()));
        assertEquals("700.00", balance());
        assertEquals(2, history().length);
    }

    @Test
    void differentPendingWithdrawalsCannotOverdrawTheSameAccount() throws Exception {
        long first = submit(customer, accountId, "withdraw", "700").id();
        long second = submit(customer, accountId, "withdraw", "700").id();
        TestSession otherSession = signIn("admin", "test-admin-1234");
        assertEquals(List.of(200, 409), concurrentStatuses(
                () -> post(admin, decisionPath(first, "approve"), "{}").getStatus(),
                () -> post(otherSession, decisionPath(second, "approve"), "{}").getStatus()));
        assertEquals("300.00", balance());
        assertEquals(2, history().length);
        assertEquals(1, requestIds(admin, "?status=PENDING").size());
    }

    private List<Integer> concurrentStatuses(Callable<Integer> first, Callable<Integer> second) throws Exception {
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> {
                start.await();
                return first.call();
            });
            var b = pool.submit(() -> {
                start.await();
                return second.call();
            });
            start.countDown();
            return List.of(a.get(15, TimeUnit.SECONDS), b.get(15, TimeUnit.SECONDS))
                    .stream().sorted().toList();
        }
    }

    private TestSession customer(String username) throws Exception {
        users.register(username, "test-user-1234");
        return signIn(username, "test-user-1234");
    }

    private TestSession signIn(String username, String password) throws Exception {
        var session = new TestSession(mvc, json);
        session.login(username, password);
        return session;
    }

    private long createAccount(TestSession client) throws Exception {
        var created = post(client, "/api/accounts", "{\"holderName\":\"Lab account\"}");
        assertEquals(201, created.getStatus(), created.getContentAsString());
        return json.readTree(created.getContentAsByteArray()).get("id").asLong();
    }

    private String accountPath() {
        return "/api/accounts/" + accountId;
    }

    private String decisionPath(long id, String decision) {
        return "/api/requests/" + id + "/" + decision;
    }

    private MoneyRequestResponse submit(TestSession client, long id, String operation, String amount) throws Exception {
        return response(post(client, "/api/accounts/" + id + "/" + operation, "{\"amount\":\"" + amount + "\"}"), 201);
    }

    private MoneyRequestResponse approve(long id) throws Exception {
        return response(post(admin, decisionPath(id, "approve"), "{}"), 200);
    }

    private MoneyRequestResponse response(MockHttpServletResponse response, int status) throws Exception {
        assertEquals(status, response.getStatus(), response.getContentAsString());
        return json.readValue(response.getContentAsByteArray(), MoneyRequestResponse.class);
    }

    private List<Long> requestIds(TestSession client, String query) throws Exception {
        var response = read(client, "/api/requests" + query);
        assertEquals(200, response.getStatus(), response.getContentAsString());
        var list = json.readValue(response.getContentAsByteArray(), MoneyRequestResponse[].class);
        return java.util.Arrays.stream(list).map(MoneyRequestResponse::id).toList();
    }

    private String balance() throws Exception {
        var response = read(customer, accountPath());
        assertEquals(200, response.getStatus());
        return json.readTree(response.getContentAsByteArray()).get("balance").asString();
    }

    private TransactionResponse[] history() throws Exception {
        var response = read(customer, accountPath() + "/transactions");
        assertEquals(200, response.getStatus());
        return json.readValue(response.getContentAsByteArray(), TransactionResponse[].class);
    }

    private MockHttpServletResponse post(TestSession client, String path, String body) throws Exception {
        return mvc.perform(client.write(path, body)).andReturn().getResponse();
    }

    private MockHttpServletResponse read(TestSession client, String path) throws Exception {
        return mvc.perform(client.read(path)).andReturn().getResponse();
    }
}
