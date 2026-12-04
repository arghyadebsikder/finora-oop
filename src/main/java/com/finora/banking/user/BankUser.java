package com.finora.banking.user;

import com.finora.banking.BaseEntity;
import jakarta.persistence.*;

@Entity
@Table(name = "bank_users")
public class BankUser extends BaseEntity {
    @Column(nullable = false, unique = true, length = 32)
    private String username;

    @Column(nullable = false)
    private String passwordHash;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false)
    private Role role;

    // Profile picture as a small JPEG "data:" text (about 10 KB). Empty until the user uploads one.
    @Column(length = 20000)
    private String photo;

    protected BankUser() {
    }

    BankUser(String username, String passwordHash, Role role) {
        this.username = username;
        this.passwordHash = passwordHash;
        this.role = role;
    }

    public String getUsername() { return username; }
    String getPasswordHash() { return passwordHash; }
    public Role getRole() { return role; }
    public boolean isAdmin() { return role == Role.ADMIN; }
    public String getPhoto() { return photo; }
    public void setPhoto(String photo) { this.photo = photo; }
}
