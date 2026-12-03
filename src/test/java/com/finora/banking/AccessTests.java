package com.finora.banking;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.web.servlet.MockMvc;
import tools.jackson.databind.ObjectMapper;

import static org.junit.jupiter.api.Assertions.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = {"spring.datasource.url=jdbc:h2:mem:finora-access-test", "finora.admin-password=test-admin-1234"})
@AutoConfigureMockMvc
class AccessTests {
    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired JdbcTemplate db;

    @Test
    void registrationSessionsAndRoles() throws Exception {
        mvc.perform(get("/api/accounts")).andExpect(status().isUnauthorized());
        TestSession guest = new TestSession(mvc, json);
        String registration = "{\"username\":\"New_User\",\"password\":\"sample-pass-123\",\"role\":\"ADMIN\"}";
        mvc.perform(post("/api/auth/register").contentType("application/json").content(registration))
                .andExpect(status().isForbidden());
        var created = mvc.perform(guest.write("/api/auth/register", registration)).andExpect(status().isCreated())
                .andReturn().getResponse();
        assertEquals("CUSTOMER", json.readTree(created.getContentAsByteArray()).get("role").asString());
        String stored = db.queryForObject("select password_hash from bank_users where username='new_user'", String.class);
        assertNotEquals("sample-pass-123", stored);
        mvc.perform(guest.write("/api/auth/register", registration)).andExpect(status().isConflict());
        mvc.perform(guest.write("/api/auth/register", registration.replace("New_User", "admin"))).andExpect(status().isBadRequest());
        mvc.perform(guest.write("/api/auth/register", registration.replace("sample-pass-123", "short"))).andExpect(status().isBadRequest());
        mvc.perform(guest.form("new_user", "wrong-password")).andExpect(status().isUnauthorized());
        guest.login("NEW_USER", "sample-pass-123");
        mvc.perform(guest.read("/api/auth/me")).andExpect(status().isOk());
        mvc.perform(guest.write("/api/auth/logout", "{}")).andExpect(status().isNoContent());
        assertTrue(guest.session.isInvalid());
    }

    @Test
    void customersSeeTheirOwnAccountsAndAdminCanLinkLegacyAccounts() throws Exception {
        TestSession alice = customer("alice");
        TestSession bob = customer("bob");
        long a = create(alice, "Student A");
        long b = create(bob, "Student B");
        TestSession admin = new TestSession(mvc, json);
        admin.login("admin", "test-admin-1234");
        var request = mvc.perform(alice.write("/api/accounts/" + a + "/deposit", "{\"amount\":100}"))
                .andExpect(status().isCreated()).andReturn().getResponse();
        long requestId = json.readTree(request.getContentAsByteArray()).get("id").asLong();
        mvc.perform(admin.write("/api/requests/" + requestId + "/approve", "{}")).andExpect(status().isOk());
        String foreign = "/api/accounts/" + b;
        mvc.perform(alice.read(foreign)).andExpect(status().isNotFound());
        mvc.perform(alice.read(foreign + "/transactions")).andExpect(status().isNotFound());
        for (String operation : new String[]{"/deposit", "/withdraw"}) {
            mvc.perform(alice.write(foreign + operation, "{\"amount\":1}")).andExpect(status().isNotFound());
        }
        mvc.perform(alice.write(foreign + "/transfer", "{\"amount\":1,\"toAccountId\":" + a + "}")).andExpect(status().isNotFound());
        var transfer = mvc.perform(alice.write("/api/accounts/" + a + "/transfer", "{\"amount\":25,\"toAccountId\":" + b + "}"))
                .andExpect(status().isOk()).andReturn().getResponse();
        var receipt = json.readTree(transfer.getContentAsByteArray());
        assertTrue(receipt.get("recipient").isNull());
        assertEquals(b, receipt.get("recipientId").asLong());
        assertEquals("25.00", read(bob, foreign).get("balance").asString());

        db.update("insert into accounts(holder_name,balance) values ('Legacy holder',15.00)");
        long legacy = db.queryForObject("select id from accounts where holder_name='Legacy holder'", Long.class);
        String path = "/api/accounts/" + legacy;
        assertEquals(1, read(alice, "/api/accounts").size());
        mvc.perform(alice.write(path + "/owner", "{\"username\":\"alice\"}")).andExpect(status().isForbidden());
        assertEquals(3, read(admin, "/api/accounts").size());
        assertTrue(read(admin, path).get("ownerUsername").isNull());
        mvc.perform(admin.write(path + "/owner", "{\"username\":\"alice\"}")).andExpect(status().isOk());
        assertEquals("alice", read(alice, path).get("ownerUsername").asString());
        assertEquals(2, read(alice, "/api/accounts").size());
        mvc.perform(admin.write(path + "/owner", "{\"username\":\"bob\"}")).andExpect(status().isBadRequest());
        mvc.perform(bob.read(path)).andExpect(status().isNotFound());
    }

    private tools.jackson.databind.JsonNode read(TestSession client, String path) throws Exception {
        var res = mvc.perform(client.read(path)).andExpect(status().isOk()).andReturn().getResponse();
        return json.readTree(res.getContentAsByteArray());
    }

    private TestSession customer(String name) throws Exception {
        TestSession client = new TestSession(mvc, json);
        mvc.perform(client.write("/api/auth/register", "{\"username\":\"" + name + "\",\"password\":\"test-pass-1234\"}"))
                .andExpect(status().isCreated());
        client.login(name, "test-pass-1234");
        return client;
    }

    private long create(TestSession client, String holder) throws Exception {
        var res = mvc.perform(client.write("/api/accounts", "{\"holderName\":\"" + holder + "\"}"))
                .andExpect(status().isCreated()).andReturn().getResponse();
        return json.readTree(res.getContentAsByteArray()).get("id").asLong();
    }
}
