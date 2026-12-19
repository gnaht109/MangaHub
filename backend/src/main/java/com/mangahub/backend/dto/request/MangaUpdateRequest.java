package com.mangahub.backend.dto.request;

import java.math.BigDecimal;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.experimental.FieldDefaults;

@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class MangaUpdateRequest {
    
    String title;

    String author;

    String description;

    String imageUrl;

    BigDecimal basePrice;

    // Boxed on purpose: Jackson may bind through the all-args constructor, where a flag the
    // client leaves out arrives as null; a primitive boolean turns that into a 500.
    // null and false both mean "keep".
    Boolean clearDescription;
    Boolean clearImageUrl;
}
