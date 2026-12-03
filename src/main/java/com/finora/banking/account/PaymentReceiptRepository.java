package com.finora.banking.account;

import org.springframework.data.jpa.repository.JpaRepository;
import java.util.Optional;

public interface PaymentReceiptRepository extends JpaRepository<PaymentReceipt, Long> {
    Optional<PaymentReceipt> findByCustomerIdAndOperationKey(Long customerId, String operationKey);
}
