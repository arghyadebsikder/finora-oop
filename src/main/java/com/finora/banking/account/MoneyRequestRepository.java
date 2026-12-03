package com.finora.banking.account;

import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

public interface MoneyRequestRepository extends JpaRepository<MoneyRequest, Long> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<MoneyRequest> findLockedById(Long id);

    @EntityGraph(attributePaths = {"account", "requester", "reviewer"})
    @Query("""
            select r from MoneyRequest r
            where (:requesterId is null or r.requester.id = :requesterId)
              and (:status is null or r.status = :status)
              and (:type is null or r.type = :type)
              and (:cancelled is null
                or (:cancelled = true and r.cancelledAt is not null)
                or (:cancelled = false and r.cancelledAt is null))
              and (:search = '' or r.id = :number or r.account.id = :number
                or locate(:search, lower(r.account.holderName)) > 0
                or (:admin = true and locate(:search, lower(r.requester.username)) > 0))
            """)
    Page<MoneyRequest> findForQueue(@Param("requesterId") Long requesterId,
                                    @Param("status") MoneyRequest.Status status, @Param("type") MoneyRequest.Type type,
                                    @Param("cancelled") Boolean cancelled, @Param("search") String search,
                                    @Param("number") Long number, @Param("admin") boolean admin, Pageable page);
}
