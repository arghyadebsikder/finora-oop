package com.finora.banking.user;

import jakarta.persistence.LockModeType;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import java.util.Optional;

public interface UserRepository extends JpaRepository<BankUser, Long> {
    Optional<BankUser> findByUsername(String username);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<BankUser> findLockedById(Long id);
}
