package com.finora.banking;

import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.ObjectMapper;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Exercise the same session cookie and CSRF workflow as the browser.
class TestSession {
    final MockHttpSession session = new MockHttpSession();
    private final MockMvc mvc;
    private final ObjectMapper json;
    private String token;

    TestSession(MockMvc mvc, ObjectMapper json) throws Exception {
        this.mvc = mvc;
        this.json = json;
        refreshToken();
    }

    private void refreshToken() throws Exception {
        var response = mvc.perform(get("/api/auth/csrf").session(session)).andExpect(status().isOk()).andReturn().getResponse();
        token = json.readTree(response.getContentAsByteArray()).get("token").asString();
    }

    void login(String username, String password) throws Exception {
        mvc.perform(form(username, password)).andExpect(status().isNoContent());
        refreshToken();
    }

    MockHttpServletRequestBuilder form(String username, String password) {
        return post("/api/auth/login").session(session).header("X-CSRF-TOKEN", token)
                .param("username", username).param("password", password);
    }

    MockHttpServletRequestBuilder read(String path) {
        return get(path).session(session);
    }

    MockHttpServletRequestBuilder write(String path, String body) {
        return post(path).session(session).header("X-CSRF-TOKEN", token).contentType("application/json").content(body);
    }
}
