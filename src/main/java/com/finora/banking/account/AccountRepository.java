package com.finora.banking.account;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface AccountRepository extends JpaRepository<Account, Long> {
    List<Account> findByOwnerIdOrderById(Long ownerId);
    List<Account> findByOwnerUsernameOrderById(String username);
}
