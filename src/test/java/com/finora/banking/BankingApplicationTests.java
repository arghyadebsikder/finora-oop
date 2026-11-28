package com.finora.banking;

import org.junit.jupiter.api.Test;
import org.springframework.boot.test.context.SpringBootTest;

@SpringBootTest(properties = "spring.datasource.url=jdbc:h2:mem:finora-context-test")
class BankingApplicationTests {

	@Test
	void contextLoads() {
	}

}
