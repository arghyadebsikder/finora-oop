package com.finora.banking.account;

import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.time.Instant;

public interface TransactionRepository extends JpaRepository<BankTransaction, Long> {
    @Query("""
            select t from BankTransaction t
            where t.sender.id = :id or t.recipient.id = :id
            order by t.id desc
            """)
    List<BankTransaction> historyFor(@Param("id") Long accountId);

    @Query("""
            select t from BankTransaction t
            where (t.sender.id = :id or t.recipient.id = :id)
              and (:reference is null or t.id = :reference)
              and (:start is null or t.recordedAt >= :start)
              and (:end is null or t.recordedAt < :end)
              and (:kind = ''
                or (:kind = 'DEPOSIT' and t.sender is null)
                or (:kind = 'WITHDRAWAL' and t.recipient is null)
                or (:kind = 'TRANSFER_OUT' and t.sender.id = :id and t.recipient is not null)
                or (:kind = 'TRANSFER_IN' and t.recipient.id = :id and t.sender is not null))
            order by t.id desc
            """)
    Page<BankTransaction> historyPage(@Param("id") Long id, @Param("reference") Long reference,
                                      @Param("kind") String kind, @Param("start") Instant start,
                                      @Param("end") Instant end, Pageable page);
}
