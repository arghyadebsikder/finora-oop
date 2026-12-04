-- Demo data for the hosted (Postgres) version. Same data as data.sql, written in Postgres SQL.
-- Passwords are stored as BCrypt hashes. Admin: admin1234567. Demo students: demo123456.
-- Spring Boot runs this file on every start, so every statement is safe to repeat.

INSERT INTO bank_users (username, password_hash, role) VALUES
    ('admin', '$2a$10$QJVKN0.XxFd9o4pBKJUBwuWK8NdnFxdOzizEPNtu7V.D89NKuL5Om', 'ADMIN'),
    ('252_15_001', '$2a$10$YvvwZQha7p6DDOBOKCtBd.NZFQ1c3bUs/9Y/TvVI0/joHyzCCLMYS', 'CUSTOMER'),
    ('252_15_002', '$2a$10$YvvwZQha7p6DDOBOKCtBd.NZFQ1c3bUs/9Y/TvVI0/joHyzCCLMYS', 'CUSTOMER'),
    ('252_15_003', '$2a$10$YvvwZQha7p6DDOBOKCtBd.NZFQ1c3bUs/9Y/TvVI0/joHyzCCLMYS', 'CUSTOMER')
ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role;

-- seed_demo has one row only when the demo students have no accounts yet,
-- so restarting the app never adds the demo money twice.
DROP TABLE IF EXISTS seed_demo;
DROP TABLE IF EXISTS demo_account;
CREATE TEMPORARY TABLE seed_demo AS
SELECT 1 AS go WHERE NOT EXISTS (
    SELECT 1 FROM accounts a JOIN bank_users u ON u.id = a.owner_id
    WHERE u.username IN ('252_15_001', '252_15_002', '252_15_003'));

INSERT INTO accounts (holder_name, balance, owner_id)
SELECT v.holder, v.balance, u.id
FROM (VALUES
    ('252_15_001', 'Nusrat Jahan · Savings', 11250.00),
    ('252_15_001', 'Nusrat Jahan · Student', 3800.00),
    ('252_15_002', 'Rakib Hasan · Current', 12000.00),
    ('252_15_003', 'Tanvir Ahmed · Student', 4750.00)
) AS v(username, holder, balance)
JOIN bank_users u ON u.username = v.username
CROSS JOIN seed_demo;

CREATE TEMPORARY TABLE demo_account(code VARCHAR(2), id BIGINT, owner_id BIGINT);
INSERT INTO demo_account
SELECT v.code, a.id, a.owner_id
FROM (VALUES
    ('NS', '252_15_001', 'Nusrat Jahan · Savings'),
    ('NT', '252_15_001', 'Nusrat Jahan · Student'),
    ('RC', '252_15_002', 'Rakib Hasan · Current'),
    ('TS', '252_15_003', 'Tanvir Ahmed · Student')
) AS v(code, username, holder)
JOIN bank_users u ON u.username = v.username
JOIN accounts a ON a.owner_id = u.id AND a.holder_name = v.holder
CROSS JOIN seed_demo;

-- History, oldest first. A deposit has no sender and a cash out has no recipient.
INSERT INTO bank_transactions (recorded_at, amount, sender_id, recipient_id, sender_balance_after, recipient_balance_after)
SELECT CURRENT_TIMESTAMP - v.days * INTERVAL '1 day', v.amount, s.id, r.id, v.sender_after, v.recipient_after
FROM (VALUES
    (26, 15000.00, CAST(NULL AS VARCHAR), 'NS', CAST(NULL AS DECIMAL(15,2)), 15000.00),
    (24, 8000.00, NULL, 'RC', NULL, 8000.00),
    (21, 5000.00, NULL, 'NT', NULL, 5000.00),
    (18, 4000.00, NULL, 'TS', NULL, 4000.00),
    (13, 2500.00, 'NS', 'RC', 12500.00, 10500.00),
    (11, 1200.00, 'NT', NULL, 3800.00, NULL),
    (8, 1500.00, 'RC', 'TS', 9000.00, 5500.00),
    (5, 2000.00, 'NS', NULL, 10500.00, NULL),
    (3, 750.00, 'TS', 'NS', 4750.00, 11250.00),
    (1, 3000.00, NULL, 'RC', NULL, 12000.00)
) AS v(days, amount, sender, recipient, sender_after, recipient_after)
CROSS JOIN seed_demo
LEFT JOIN demo_account s ON s.code = v.sender
LEFT JOIN demo_account r ON r.code = v.recipient
ORDER BY v.days DESC;

-- Requests: the approved ones match the history above, three are waiting for the admin.
INSERT INTO money_requests (account_id, requester_id, request_type, amount, status, created_at,
                            reviewer_id, decided_at, rejection_reason, transaction_id)
SELECT d.id, d.owner_id, v.kind, v.amount, v.status, CURRENT_TIMESTAMP - (v.hours + 2) * INTERVAL '1 hour',
       CASE WHEN v.status <> 'PENDING' THEN boss.id END,
       CASE WHEN v.status <> 'PENDING' THEN CURRENT_TIMESTAMP - v.hours * INTERVAL '1 hour' END,
       v.reason,
       CASE WHEN v.status = 'APPROVED' THEN (
           SELECT MIN(t.id) FROM bank_transactions t WHERE t.amount = v.amount AND (
               (v.kind = 'DEPOSIT' AND t.recipient_id = d.id AND t.sender_id IS NULL) OR
               (v.kind = 'WITHDRAWAL' AND t.sender_id = d.id AND t.recipient_id IS NULL))) END
FROM (VALUES
    ('NS', 'DEPOSIT', 15000.00, 'APPROVED', 624, CAST(NULL AS VARCHAR)),
    ('RC', 'DEPOSIT', 8000.00, 'APPROVED', 576, NULL),
    ('NT', 'DEPOSIT', 5000.00, 'APPROVED', 504, NULL),
    ('TS', 'DEPOSIT', 4000.00, 'APPROVED', 432, NULL),
    ('NT', 'WITHDRAWAL', 1200.00, 'APPROVED', 264, NULL),
    ('TS', 'WITHDRAWAL', 10000.00, 'REJECTED', 144, 'The balance is too low for this cash out.'),
    ('NS', 'WITHDRAWAL', 2000.00, 'APPROVED', 120, NULL),
    ('RC', 'DEPOSIT', 3000.00, 'APPROVED', 24, NULL),
    ('NS', 'DEPOSIT', 2000.00, 'PENDING', 3, NULL),
    ('RC', 'WITHDRAWAL', 1000.00, 'PENDING', 2, NULL),
    ('TS', 'DEPOSIT', 1500.00, 'PENDING', 0, NULL)
) AS v(code, kind, amount, status, hours, reason)
JOIN demo_account d ON d.code = v.code
JOIN bank_users boss ON boss.username = 'admin'
ORDER BY v.hours DESC;

DROP TABLE demo_account;
DROP TABLE seed_demo;
