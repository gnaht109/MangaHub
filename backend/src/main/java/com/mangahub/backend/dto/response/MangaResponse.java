package com.mangahub.backend.dto.response;

import java.io.Serializable;
import java.math.BigDecimal;
import lombok.AccessLevel;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import lombok.experimental.FieldDefaults;
import java.io.Serializable;


@Data
@NoArgsConstructor
@AllArgsConstructor
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class MangaResponse implements Serializable {
    static final long serialVersionUID = 1L;
    Long id;
    String title;
    String author;
    String description;
    String imageUrl;
    BigDecimal basePrice;
}
