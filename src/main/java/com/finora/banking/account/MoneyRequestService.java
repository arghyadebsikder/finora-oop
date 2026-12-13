package com.finora.banking.account;

import com.finora.banking.user.BankUser;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.math.BigDecimal;
import java.util.List;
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
        account.checkOpen();
        BigDecimal validAmount = Account.validAmount(amount);
        // A cash out must be covered by the balance now. It is checked again when the admin approves.
        if (type == MoneyRequest.Type.WITHDRAWAL && account.getBalance().compareTo(validAmount) < 0) {
            throw new InsufficientFundsException();
        }
        return MoneyRequestResponse.from(requests.save(new MoneyRequest(account, customer, type, validAmount)));
    }

    @Transactional(readOnly = true)
    public List<MoneyRequestResponse> list(BankUser user) {
        var found = user.isAdmin() ? requests.findAllByOrderByIdDesc()
                : requests.findByRequesterIdOrderByIdDesc(user.getId());
        return found.stream().map(MoneyRequestResponse::from).toList();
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
        var request = requests.findById(id).orElseThrow(() -> missing(id));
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
        MoneyRequest request = pendingRequest(id);
        Account account = request.getAccount();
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
        MoneyRequest request = requests.findById(id).orElseThrow(() -> missing(id));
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
