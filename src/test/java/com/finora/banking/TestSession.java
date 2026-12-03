package com.finora.banking;

import org.springframework.mock.web.MockHttpSession;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import tools.jackson.databind.ObjectMapper;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

// Exercise the same session cookie and login workflow as the browser.
class TestSession {
    final MockHttpSession session = new MockHttpSession();
    private final MockMvc mvc;
    private final ObjectMapper json;

    TestSession(MockMvc mvc, ObjectMapper json) throws Exception {
        this.mvc = mvc;
        this.json = json;
    }

    void login(String username, String password) throws Exception {
        mvc.perform(form(username, password)).andExpect(status().isNoContent());
    }

    MockHttpServletRequestBuilder form(String username, String password) {
        return post("/api/auth/login").session(session)
                .param("username", username).param("password", password);
    }

    MockHttpServletRequestBuilder read(String path) {
        return get(path).session(session);
    }

    MockHttpServletRequestBuilder write(String path, String body) {
        return post(path).session(session).contentType("application/json").content(body);
    }
}
