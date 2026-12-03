package com.finora.banking.account;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface TransactionRepository extends JpaRepository<BankTransaction, Long> {
    @Query("""
            select t from BankTransaction t
            where t.sender.id = :id or t.recipient.id = :id
            order by t.id desc
            """)
    List<BankTransaction> historyFor(@Param("id") Long accountId);
}
