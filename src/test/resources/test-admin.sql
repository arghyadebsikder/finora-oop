-- The tests need the admin user but none of the demo students. Password: admin1234567.
MERGE INTO bank_users (username, password_hash, role) KEY (username) VALUES
    ('admin', '$2a$10$QJVKN0.XxFd9o4pBKJUBwuWK8NdnFxdOzizEPNtu7V.D89NKuL5Om', 'ADMIN');
