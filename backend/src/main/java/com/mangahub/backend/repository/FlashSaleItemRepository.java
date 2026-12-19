package com.mangahub.backend.repository;

import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.mangahub.backend.model.FlashSaleItem;

import jakarta.persistence.LockModeType;

public interface FlashSaleItemRepository extends JpaRepository<FlashSaleItem, Long>{
    
    @Override
    @EntityGraph(attributePaths = {"manga", "flashSale"})
    Optional<FlashSaleItem> findById(Long id);

    @Modifying 
    @Query("DELETE FROM FlashSaleItem fsi WHERE fsi.manga.id = :mangaId")
    void deleteAllByMangaId(@Param("mangaId") Long mangaId);

    @Modifying(flushAutomatically = true)
    @Query("""
        UPDATE FlashSaleItem f
        SET f.stockQuantity = f.stockQuantity - :qty
        WHERE f.id = :id AND f.stockQuantity >= :qty
    """)
    int deductStock(@Param("id") Long id, @Param("qty") int qty);

    @Modifying(flushAutomatically = true)
    @Query("UPDATE FlashSaleItem f SET f.stockQuantity = f.stockQuantity + :qty WHERE f.id = :id")
    int restoreStock(@Param("id") Long id, @Param("qty") int qty);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT f FROM FlashSaleItem f WHERE f.id = :id")
    Optional<FlashSaleItem> findByIdForUpdate(@Param("id") Long id);
}
