package com.finora.banking.account;

import com.finora.banking.user.BankUser;
import com.finora.banking.user.UserRepository;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import java.math.BigDecimal;
import java.util.NoSuchElementException;
import java.util.UUID;
import java.util.function.Supplier;

@Service
public class PaymentService {
    private final AccountService accounts;
    private final MoneyRequestService requests;
    private final UserRepository users;
    private final PaymentReceiptRepository receipts;
    private final ObjectMapper json;

    public PaymentService(AccountService accounts, MoneyRequestService requests, UserRepository users,
                          PaymentReceiptRepository receipts, ObjectMapper json) {
        this.accounts = accounts;
        this.requests = requests;
        this.users = users;
        this.receipts = receipts;
        this.json = json;
    }

    @Transactional
    public MoneyRequestResponse request(BankUser user, UUID key, Long account, MoneyRequest.Type type, BigDecimal amount) {
        return writeOnce(user, key, type + "|" + account, amount, MoneyRequestResponse.class,
                () -> requests.submit(user, account, type, amount));
    }

    @Transactional
    public TransferResponse transfer(BankUser user, UUID key, Long source, Long destination, BigDecimal amount) {
        return writeOnce(user, key, "TRANSFER|" + source + "|" + destination, amount, TransferResponse.class,
                () -> accounts.transfer(user, source, destination, amount));
    }

    @Transactional(readOnly = true)
    public JsonNode result(BankUser user, UUID key) {
        accounts.requireCustomer(user);
        var receipt = receipts.findByCustomerIdAndOperationKey(user.getId(), key.toString())
                .orElseThrow(() -> new NoSuchElementException("This submission has no saved result yet."));
        return json.readTree(receipt.getResponse());
    }

    private <T> T writeOnce(BankUser user, UUID key, String action, BigDecimal amount, Class<T> responseType,
                            Supplier<T> perform) {
        accounts.requireCustomer(user);
        if (key == null) {
            return perform.get();
        }
        String details = action + "|" + Account.validAmount(amount).toPlainString();
        // Lock the customer before looking up the key so two concurrent retries cannot both post.
        users.findLockedById(user.getId()).orElseThrow();
        var existing = receipts.findByCustomerIdAndOperationKey(user.getId(), key.toString());
        if (existing.isPresent()) {
            if (!existing.get().getDetails().equals(details)) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, "This submission key belongs to a different action.");
            }
            return json.readValue(existing.get().getResponse(), responseType);
        }
        T result = perform.get();
        // The receipt and the money operation commit in the same database transaction.
        receipts.save(new PaymentReceipt(user.getId(), key.toString(), details, json.writeValueAsString(result)));
        return result;
    }
}
