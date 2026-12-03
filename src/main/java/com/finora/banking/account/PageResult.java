package com.finora.banking.account;

import org.springframework.data.domain.Page;
import java.util.List;

public record PageResult<T>(List<T> items, int page, int size, long total, int pages) {
    static <T> PageResult<T> from(Page<T> page) {
        return new PageResult<>(page.getContent(), page.getNumber(), page.getSize(),
                page.getTotalElements(), page.getTotalPages());
    }
}
