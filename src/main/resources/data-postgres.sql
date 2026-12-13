-- Demo data for the hosted (Postgres) version. Same data as data.sql, written in Postgres SQL.
-- Passwords are stored as BCrypt hashes. Admin: admin1234567. Demo students (252-15-397, 504, 613, 653, 687): demo123456.
-- Spring Boot runs this file on every start, so every statement is safe to repeat.

INSERT INTO bank_users (username, password_hash, role) VALUES
    ('admin', '$2a$10$QJVKN0.XxFd9o4pBKJUBwuWK8NdnFxdOzizEPNtu7V.D89NKuL5Om', 'ADMIN'),
    ('252_15_397', '$2a$10$YvvwZQha7p6DDOBOKCtBd.NZFQ1c3bUs/9Y/TvVI0/joHyzCCLMYS', 'CUSTOMER'),
    ('252_15_504', '$2a$10$YvvwZQha7p6DDOBOKCtBd.NZFQ1c3bUs/9Y/TvVI0/joHyzCCLMYS', 'CUSTOMER'),
    ('252_15_613', '$2a$10$YvvwZQha7p6DDOBOKCtBd.NZFQ1c3bUs/9Y/TvVI0/joHyzCCLMYS', 'CUSTOMER'),
    ('252_15_653', '$2a$10$YvvwZQha7p6DDOBOKCtBd.NZFQ1c3bUs/9Y/TvVI0/joHyzCCLMYS', 'CUSTOMER'),
    ('252_15_687', '$2a$10$YvvwZQha7p6DDOBOKCtBd.NZFQ1c3bUs/9Y/TvVI0/joHyzCCLMYS', 'CUSTOMER')
ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash, role = EXCLUDED.role;

-- seed_demo has one row only when the demo students have no accounts yet,
-- so restarting the app never adds the demo money twice.
DROP TABLE IF EXISTS seed_demo;
DROP TABLE IF EXISTS demo_account;
CREATE TEMPORARY TABLE seed_demo AS
SELECT 1 AS go WHERE NOT EXISTS (
    SELECT 1 FROM accounts a JOIN bank_users u ON u.id = a.owner_id
    WHERE u.username IN ('252_15_397', '252_15_504', '252_15_613', '252_15_653', '252_15_687'));

INSERT INTO accounts (id, holder_name, balance, owner_id)
SELECT v.id, v.holder, v.balance, u.id
FROM (VALUES
    (4821, '252_15_397', 'Md. Ashraful Islam Himel · Savings', 18450.00),
    (7305, '252_15_397', 'Md. Ashraful Islam Himel · Student', 2600.00),
    (2693, '252_15_504', 'Rahim Khan Sagor · Current', 9800.00),
    (5148, '252_15_613', 'Arghya Deb Sikder · Savings', 24300.00),
    (3967, '252_15_653', 'Abhay Modak Abhi · Student', 5200.00),
    (8412, '252_15_687', 'Md. Labibul Hasan · Current', 7750.00)
) AS v(id, username, holder, balance)
JOIN bank_users u ON u.username = v.username
CROSS JOIN seed_demo;

CREATE TEMPORARY TABLE demo_account(code VARCHAR(2), id BIGINT, owner_id BIGINT);
INSERT INTO demo_account
SELECT v.code, a.id, a.owner_id
FROM (VALUES
    ('AS', '252_15_397', 'Md. Ashraful Islam Himel · Savings'),
    ('AT', '252_15_397', 'Md. Ashraful Islam Himel · Student'),
    ('RC', '252_15_504', 'Rahim Khan Sagor · Current'),
    ('DS', '252_15_613', 'Arghya Deb Sikder · Savings'),
    ('BS', '252_15_653', 'Abhay Modak Abhi · Student'),
    ('LC', '252_15_687', 'Md. Labibul Hasan · Current')
) AS v(code, username, holder)
JOIN bank_users u ON u.username = v.username
JOIN accounts a ON a.owner_id = u.id AND a.holder_name = v.holder
CROSS JOIN seed_demo;

-- History, oldest first. A deposit has no sender and a cash out has no recipient.
INSERT INTO bank_transactions (recorded_at, amount, sender_id, recipient_id, sender_balance_after, recipient_balance_after)
SELECT CURRENT_TIMESTAMP - v.days * INTERVAL '1 day', v.amount, s.id, r.id, v.sender_after, v.recipient_after
FROM (VALUES
    (27, 20000.00, CAST(NULL AS VARCHAR), 'AS', CAST(NULL AS DECIMAL(15,2)), 20000.00),
    (25, 4000.00, NULL, 'AT', NULL, 4000.00),
    (24, 12000.00, NULL, 'RC', NULL, 12000.00),
    (23, 30000.00, NULL, 'DS', NULL, 30000.00),
    (20, 6000.00, NULL, 'BS', NULL, 6000.00),
    (19, 10000.00, NULL, 'LC', NULL, 10000.00),
    (14, 2500.00, 'DS', 'RC', 27500.00, 14500.00),
    (12, 2000.00, 'AS', NULL, 18000.00, NULL),
    (10, 800.00, 'AT', 'BS', 3200.00, 6800.00),
    (9, 3200.00, 'DS', NULL, 24300.00, NULL),
    (8, 1250.00, 'LC', 'AS', 8750.00, 19250.00),
    (7, 4700.00, 'RC', NULL, 9800.00, NULL),
    (5, 800.00, 'AS', 'AT', 18450.00, 4000.00),
    (4, 1600.00, 'BS', NULL, 5200.00, NULL),
    (3, 1400.00, 'AT', NULL, 2600.00, NULL),
    (2, 1000.00, 'LC', NULL, 7750.00, NULL)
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
    ('AS', 'DEPOSIT', 20000.00, 'APPROVED', 648, CAST(NULL AS VARCHAR)),
    ('AT', 'DEPOSIT', 4000.00, 'APPROVED', 600, NULL),
    ('RC', 'DEPOSIT', 12000.00, 'APPROVED', 576, NULL),
    ('DS', 'DEPOSIT', 30000.00, 'APPROVED', 552, NULL),
    ('BS', 'DEPOSIT', 6000.00, 'APPROVED', 480, NULL),
    ('LC', 'DEPOSIT', 10000.00, 'APPROVED', 456, NULL),
    ('AS', 'WITHDRAWAL', 2000.00, 'APPROVED', 288, NULL),
    ('DS', 'WITHDRAWAL', 3200.00, 'APPROVED', 216, NULL),
    ('BS', 'WITHDRAWAL', 20000.00, 'REJECTED', 144, 'The balance is too low for this cash out.'),
    ('RC', 'WITHDRAWAL', 4700.00, 'APPROVED', 168, NULL),
    ('BS', 'WITHDRAWAL', 1600.00, 'APPROVED', 96, NULL),
    ('AT', 'WITHDRAWAL', 1400.00, 'APPROVED', 72, NULL),
    ('LC', 'WITHDRAWAL', 1000.00, 'APPROVED', 48, NULL),
    ('AT', 'DEPOSIT', 1500.00, 'PENDING', 3, NULL),
    ('RC', 'WITHDRAWAL', 1000.00, 'PENDING', 2, NULL),
    ('DS', 'DEPOSIT', 2000.00, 'PENDING', 0, NULL)
) AS v(code, kind, amount, status, hours, reason)
JOIN demo_account d ON d.code = v.code
JOIN bank_users boss ON boss.username = 'admin'
ORDER BY v.hours DESC;

DROP TABLE demo_account;
DROP TABLE seed_demo;

-- Closing an account: an account that holds money can never be marked closed, even if the Java had a bug.
-- Safe to repeat on every start.
ALTER TABLE accounts DROP CONSTRAINT IF EXISTS chk_closed_zero;
ALTER TABLE accounts ADD CONSTRAINT chk_closed_zero CHECK (closed_at IS NULL OR balance = 0);
CREATE INDEX IF NOT EXISTS idx_request_account_status ON money_requests (account_id, status);
