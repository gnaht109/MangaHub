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

    @Builder.Default
    boolean clearDescription = false;

    @Builder.Default
    boolean clearImageUrl = false;
}
