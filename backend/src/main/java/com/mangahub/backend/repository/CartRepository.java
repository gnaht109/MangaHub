package com.mangahub.backend.repository;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Optional;

import com.mangahub.backend.model.Cart;

import jakarta.persistence.LockModeType;

public interface CartRepository extends JpaRepository<Cart, Long> {
    Optional<Cart> findByUserId(Long userId);
    //Optional<CartItem> findByUserIdAndMangaId(String id, String mangaId);
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM Cart c WHERE c.user.id = :userId")
    Optional<Cart> findByUserIdForUpdate(@Param("userId") Long userId);

    // Atomic "create if missing". A concurrent duplicate is silently ignored (relies on UNIQUE user_id).
    @Modifying
    @Query(value = "INSERT INTO cart (user_id) VALUES (:userId) ON DUPLICATE KEY UPDATE user_id = user_id",
        nativeQuery = true)
    void createIfAbsent(@Param("userId") Long userId);
}
