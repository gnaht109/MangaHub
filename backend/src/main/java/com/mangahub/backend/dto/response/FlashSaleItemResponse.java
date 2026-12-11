package com.mangahub.backend.dto.response;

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
public class FlashSaleItemResponse implements Serializable {
    static final long serialVersionUID = 1L;
    Long id;
    Long mangaId;
    String mangaTitle;
    Long flashSaleId;
    BigDecimal originalPrice;
    BigDecimal discountedPrice;
    Integer stockQuantity;
    Integer availableStock;  
}
