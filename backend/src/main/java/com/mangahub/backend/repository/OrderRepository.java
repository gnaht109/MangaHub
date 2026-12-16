package com.mangahub.backend.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import com.mangahub.backend.enums.OrderStatus;
import com.mangahub.backend.model.Cart;
import com.mangahub.backend.model.Order;

import jakarta.persistence.LockModeType;

public interface OrderRepository extends JpaRepository<Order, Long> {

    @EntityGraph(attributePaths = {"items", "items.manga", "items.flashSaleItem"})
    List<Order> findByCustomerIdOrderByOrderDateDesc(Long customerId);
    

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM Cart c WHERE c.user.id = :userId")
    Optional<Cart> findByUserIdForUpdate(@Param("userId") Long userId);

    // prevent users from looking at other user's orders
    @EntityGraph(attributePaths = {"items", "items.manga", "items.flashSaleItem"})
    Optional<Order> findByIdAndCustomerId(Long id, Long userId);

    @Modifying(flushAutomatically = true)
    @Query("UPDATE Order o SET o.status = :to WHERE o.id = :id AND o.status = :from")
    int transition(@Param("id") Long id,
                @Param("from") OrderStatus from,
                @Param("to") OrderStatus to);

    @EntityGraph(attributePaths = {"items", "items.flashSaleItem"})
    List<Order> findByCustomerIdAndStatus(Long customerId, OrderStatus status);

    // Atomic "create if missing". A concurrent duplicate is silently ignored (relies on UNIQUE user_id).
    @Modifying
    @Query(value = "INSERT INTO cart (user_id) VALUES (:userId) ON DUPLICATE KEY UPDATE user_id = user_id",
        nativeQuery = true)
    void createIfAbsent(@Param("userId") Long userId);
}