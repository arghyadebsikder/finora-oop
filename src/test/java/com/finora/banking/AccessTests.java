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
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:finora-access-test")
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
        var created = mvc.perform(guest.write("/api/auth/register", registration)).andExpect(status().isCreated())
                .andReturn().getResponse();
        assertEquals("CUSTOMER", json.readTree(created.getContentAsByteArray()).get("role").asString());
        String stored = db.queryForObject("select password_hash from bank_users where username='new_user'", String.class);
        assertNotEquals("sample-pass-123", stored);
        mvc.perform(guest.write("/api/auth/register", registration)).andExpect(status().isConflict());
        mvc.perform(guest.write("/api/auth/register", registration.replace("New_User", "admin"))).andExpect(status().isBadRequest());
        mvc.perform(guest.write("/api/auth/register", registration.replace("sample-pass-123", "short"))).andExpect(status().isBadRequest());
        // At least 8 characters, with a letter and a number or symbol.
        for (String weak : new String[]{"short1", "abcdefgh", "12345678"}) {
            mvc.perform(guest.write("/api/auth/register", registration.replace("sample-pass-123", weak))).andExpect(status().isBadRequest());
        }
        mvc.perform(guest.write("/api/auth/register", registration.replace("New_User", "eight_chars").replace("sample-pass-123", "abcdef12"))).andExpect(status().isCreated());

        mvc.perform(guest.form("new_user", "wrong-password")).andExpect(status().isUnauthorized());
        guest.login("NEW_USER", "sample-pass-123");
        mvc.perform(guest.read("/api/auth/me")).andExpect(status().isOk());
        mvc.perform(guest.write("/api/auth/logout", "{}")).andExpect(status().isNoContent());
        assertTrue(guest.session.isInvalid());
    }

    @Test
    void customersSeeOnlyTheirOwnAccounts() throws Exception {
        TestSession alice = customer("alice");
        TestSession bob = customer("bob");
        long a = create(alice, "Student A");
        long b = create(bob, "Student B");
        TestSession admin = new TestSession(mvc, json);
        admin.login("admin", "admin1234567");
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

        assertEquals(1, read(alice, "/api/accounts").size());
        assertEquals(2, read(admin, "/api/accounts").size());
        assertEquals("bob", read(admin, foreign).get("ownerUsername").asString());
    }

    @Test
    void profilePhotoIsSavedAndRemoved() throws Exception {
        TestSession carol = customer("carol");
        String photo = "data:image/jpeg;base64,AAAA";
        mvc.perform(carol.write("/api/auth/photo", "{\"photo\":\"" + photo + "\"}")).andExpect(status().isOk());
        assertEquals(photo, read(carol, "/api/auth/me").get("photo").asString());
        // Signed out, anyone can still see the picture (the sign-in page shows it).
        mvc.perform(get("/api/auth/photo/carol")).andExpect(status().isOk())
                .andExpect(jsonPath("$.photo").value(photo));
        String tooBig = "x".repeat(20001);
        mvc.perform(carol.write("/api/auth/photo", "{\"photo\":\"" + tooBig + "\"}")).andExpect(status().isBadRequest());
        mvc.perform(carol.write("/api/auth/photo", "{\"photo\":\"\"}")).andExpect(status().isOk());
        assertTrue(read(carol, "/api/auth/me").get("photo").isNull());
        mvc.perform(get("/api/auth/photo/carol")).andExpect(jsonPath("$.photo").value(""));
        mvc.perform(post("/api/auth/photo").contentType("application/json").content("{}")).andExpect(status().isUnauthorized());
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
