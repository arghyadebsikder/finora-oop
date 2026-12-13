package com.finora.banking.account;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.List;

public interface MoneyRequestRepository extends JpaRepository<MoneyRequest, Long> {
    List<MoneyRequest> findAllByOrderByIdDesc();

    List<MoneyRequest> findByRequesterIdOrderByIdDesc(Long requesterId);

    boolean existsByAccountIdAndStatus(Long accountId, MoneyRequest.Status status);
}
