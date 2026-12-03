package com.finora.banking.account;

import com.finora.banking.user.BankUser;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;
import java.util.Locale;
import java.util.NoSuchElementException;

@Service
public class MoneyRequestService {
    private final MoneyRequestRepository requests;
    private final AccountService accounts;
    private final TransactionRepository transactions;

    public MoneyRequestService(MoneyRequestRepository requests, AccountService accounts,
                               TransactionRepository transactions) {
        this.requests = requests;
        this.accounts = accounts;
        this.transactions = transactions;
    }

    @Transactional
    public MoneyRequestResponse submit(BankUser customer, Long accountId, MoneyRequest.Type type, BigDecimal amount) {
        accounts.requireCustomer(customer);
        Account account = accounts.visibleAccount(customer, accountId);
        BigDecimal validAmount = switch (type) {
            case DEPOSIT -> Account.validAmount(amount);
            case WITHDRAWAL -> account.amountForWithdrawal(amount);
        };
        return MoneyRequestResponse.from(requests.save(new MoneyRequest(account, customer, type, validAmount)));
    }

    @Transactional(readOnly = true)
    public List<MoneyRequestResponse> list(BankUser user, MoneyRequest.Status status, MoneyRequest.Type type) {
        return queue(user, status, type, "", Pageable.unpaged(Sort.by(Sort.Direction.DESC, "id"))).getContent();
    }

    @Transactional(readOnly = true)
    public PageResult<MoneyRequestResponse> page(BankUser user, MoneyRequest.Status status, MoneyRequest.Type type,
                                                 String query, Boolean oldestFirst, int page) {
        boolean oldest = oldestFirst == null ? status == MoneyRequest.Status.PENDING : oldestFirst;
        var order = Sort.by(oldest ? Sort.Direction.ASC : Sort.Direction.DESC, "id");
        return PageResult.from(queue(user, status, type, query, PageRequest.of(page, 10, order)));
    }

    private Page<MoneyRequestResponse> queue(BankUser user, MoneyRequest.Status status, MoneyRequest.Type type,
                                             String query, Pageable page) {
        Long requesterId = user.isAdmin() ? null : user.getId();
        Boolean cancelled = status == null ? null : status == MoneyRequest.Status.CANCELLED;
        MoneyRequest.Status storedStatus = Boolean.TRUE.equals(cancelled) ? null : status;
        String search = query.strip().toLowerCase(Locale.ROOT);
        Long number = null;
        try {
            number = Long.valueOf(search.startsWith("#") ? search.substring(1) : search);
        } catch (NumberFormatException ignored) {
            // A name is also a valid search query.
        }
        return requests.findForQueue(requesterId, storedStatus, type, cancelled, search, number, user.isAdmin(), page)
                .map(MoneyRequestResponse::from);
    }

    @Transactional(readOnly = true)
    public MoneyRequestResponse detail(BankUser viewer, Long id) {
        var request = requests.findById(id).orElseThrow(() -> missing(id));
        if (!viewer.isAdmin() && !request.getRequester().getId().equals(viewer.getId())) {
            throw missing(id);
        }
        return MoneyRequestResponse.from(request);
    }

    @Transactional
    public MoneyRequestResponse cancel(BankUser customer, Long id) {
        accounts.requireCustomer(customer);
        var request = requests.findLockedById(id).orElseThrow(() -> missing(id));
        if (!request.getRequester().getId().equals(customer.getId())) {
            throw missing(id);
        }
        requirePending(request);
        request.cancel();
        return MoneyRequestResponse.from(request);
    }

    @Transactional
    public MoneyRequestResponse approve(BankUser admin, Long id) {
        accounts.requireAdmin(admin);
        // Lock before checking status. A second reviewer must see the first decision.
        MoneyRequest request = pendingRequest(id);
        Account account = accounts.accountForUpdate(request.getAccount().getId());
        BigDecimal amount = request.getAmount();

        BankTransaction transaction;
        if (request.getType() == MoneyRequest.Type.DEPOSIT) {
            try {
                account.deposit(amount);
            } catch (IllegalArgumentException exceedsLimit) {
                throw new ResponseStatusException(HttpStatus.CONFLICT, exceedsLimit.getMessage());
            }
            transaction = new BankTransaction(null, account, amount);
        } else {
            account.withdraw(amount);
            transaction = new BankTransaction(account, null, amount);
        }

        request.approve(admin, transactions.save(transaction));
        return MoneyRequestResponse.from(request);
    }

    @Transactional
    public MoneyRequestResponse reject(BankUser admin, Long id, String reason) {
        accounts.requireAdmin(admin);
        MoneyRequest request = pendingRequest(id);
        if (reason == null || reason.isBlank() || reason.strip().length() > 250) {
            throw new IllegalArgumentException("Enter a rejection reason of 1 to 250 characters.");
        }
        request.reject(admin, reason.strip());
        return MoneyRequestResponse.from(request);
    }

    private MoneyRequest pendingRequest(Long id) {
        MoneyRequest request = requests.findLockedById(id).orElseThrow(() -> missing(id));
        requirePending(request);
        return request;
    }

    private void requirePending(MoneyRequest request) {
        if (request.getStatus() != MoneyRequest.Status.PENDING) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "This request already has a final status.");
        }
    }

    private NoSuchElementException missing(Long id) {
        return new NoSuchElementException("Request #" + id + " was not found.");
    }
}
