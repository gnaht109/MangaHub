package com.mangahub.backend.service;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Comparator;
import java.util.List;

import org.springframework.stereotype.Service;

import com.mangahub.backend.dto.request.OrderCreateRequest;
import com.mangahub.backend.dto.request.OrderPayRequest;
import com.mangahub.backend.dto.response.OrderResponse;
import com.mangahub.backend.enums.FlashSaleStatus;
import com.mangahub.backend.enums.OrderStatus;
import com.mangahub.backend.exception.AppException;
import com.mangahub.backend.exception.ErrorCode;
import com.mangahub.backend.mapper.OrderMapper;
import com.mangahub.backend.model.Cart;
import com.mangahub.backend.model.CartItem;
import com.mangahub.backend.model.FlashSale;
import com.mangahub.backend.model.FlashSaleItem;
import com.mangahub.backend.model.Manga;
import com.mangahub.backend.model.Order;
import com.mangahub.backend.model.OrderItem;
import com.mangahub.backend.model.User;
import com.mangahub.backend.repository.CartItemRepository;
import com.mangahub.backend.repository.CartRepository;
import com.mangahub.backend.repository.OrderRepository;
import com.mangahub.backend.repository.UserRepository;
import com.mangahub.backend.repository.FlashSaleItemRepository;

import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;
import java.util.Comparator;
import java.util.Map;
import java.util.stream.Collectors;
import com.mangahub.backend.repository.FlashSaleItemRepository;

import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

@Service 
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class OrderService {
    
    OrderRepository orderRepository;
    UserRepository userRepository;
    CartRepository cartRepository;
    CartItemRepository cartItemRepository;
    FlashSaleItemRepository flashSaleItemRepository;
    OrderMapper mapper;

    @Transactional(isolation = Isolation.READ_COMMITTED)
    public OrderResponse checkout(Long userId, OrderCreateRequest request) {
        // Lock this user's cart row: this user's checkouts now run one at a time.
        Cart cart = cartRepository.findByUserIdForUpdate(userId)
                .orElseThrow(() -> new AppException(ErrorCode.CART_NOT_FOUND));
        User user = cart.getUser();

        if (cart.getItems().isEmpty()) {
            throw new AppException(ErrorCode.CART_EMPTY);
        }

        LocalDateTime now = LocalDateTime.now();
        boolean hasExpiredItems = cart.getItems().stream()
                .anyMatch(item -> item.getReservedUntil() == null || !item.getReservedUntil().isAfter(now));
        if (hasExpiredItems) {
            cart.getItems().removeIf(item -> item.getReservedUntil() == null || !item.getReservedUntil().isAfter(now));
            cartRepository.save(cart);
            throw new AppException(ErrorCode.CART_RESERVATION_EXPIRED);
        }

        // Double click -> same order. Cart changed since -> cancel the stale pending order.
        Order reusable = null;
        for (Order pending : orderRepository.findByCustomerIdAndStatus(userId, OrderStatus.PENDING)) {
            if (reusable == null && matchesCart(pending, cart)) {
                reusable = pending;
            } else {
                // pending orders never took stock, so cancelling needs no restore
                orderRepository.transition(pending.getId(), OrderStatus.PENDING, OrderStatus.CANCELLED);
            }
        }
        if (reusable != null) {
            return mapper.toOrderResponse(reusable);
        }

        // 2. Make placeholder order (PENDING status)
        Order order = Order.builder()
                    .customer(user)
                    .status(OrderStatus.PENDING)
                    .totalAmount(BigDecimal.ZERO)
                    .build();
        BigDecimal totalAmount = BigDecimal.ZERO;

        for(CartItem cartItem : cart.getItems()) {
            FlashSaleItem flashSaleItem = cartItem.getFlashSaleItem();
            if(flashSaleItem == null) {
                throw new AppException(ErrorCode.INVALID_INPUT);
            }

            Manga manga = flashSaleItem.getManga();
            if (!manga.getId().equals(cartItem.getManga().getId())) {
                throw new AppException(ErrorCode.INVALID_INPUT);
            }

            // check if item is still on sale
            FlashSale flashSale = flashSaleItem.getFlashSale();
            boolean isActive = flashSale.getStatus() != FlashSaleStatus.CANCELLED
            && !LocalDate.now().isBefore(flashSale.getStartDate())
            && !LocalDate.now().isAfter(flashSale.getEndDate());

            if(!isActive) {
                throw new AppException(ErrorCode.FLASH_SALE_ALREADY_ENDED);
            }

            int qty = cartItem.getQuantity();
            int reservedByOthers = cartItemRepository.flashSaleStockReservedByOthers(flashSaleItem.getId(), now, cartItem.getId());
            int maxStock = flashSaleItem.getStockQuantity();
            int availableStock = maxStock - reservedByOthers;
            
            // prevent oversale
            if(qty > availableStock) {
                throw new AppException(ErrorCode.FLASH_SALE_ITEM_OUT_OF_STOCK);
            }

            // copy price snapshot at checkout time (so that future prices won't change past orders)
            BigDecimal originalPrice = manga.getBasePrice();
            BigDecimal unitPrice = flashSaleItem.getDiscountedPrice();

            // calculate subtotal for each item (then add to total)
            BigDecimal subtotal = unitPrice.multiply(BigDecimal.valueOf(qty));
            totalAmount = totalAmount.add(subtotal);

            // Create OrderItem
            // OrderItem orderItem = OrderItem.builder()
            //         .mangaTitle(manga.getTitle())
            //         .quantity(qty)
            //         .originalPrice(originalPrice)
            //         .unitPrice(unitPrice)
            //         .subtotal(subtotal)
            //         .build();

            OrderItem orderItem = OrderItem.builder()
                        .manga(manga)
                        .flashSaleItem(flashSaleItem)
                        .mangaTitle(manga.getTitle())
                        .quantity(qty)
                        .originalPrice(originalPrice)
                        .unitPrice(unitPrice)
                        .subtotal(subtotal)
                        .build();

            // Add OrderItem into Order
            order.addItem(orderItem);
        }
        // save total amount
        order.setTotalAmount(totalAmount);
        
        // 3. Save order
        Order savedOrder = orderRepository.save(order);

        return mapper.toOrderResponse(savedOrder);
    }

    // Confirm payment -> deduct stock, clear cart, set CONFIRMED
    @Transactional
    public OrderResponse confirmPayment(Long userId, Long orderId, OrderPayRequest request) {
        Order order = orderRepository.findByIdAndCustomerId(orderId, userId)
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));

        if (request.getShippingAddress() == null || request.getShippingAddress().isBlank()
                || request.getPaymentMethod() == null) {
            throw new AppException(ErrorCode.INVALID_INPUT);
        }

        // Claim the order: only ONE concurrent request gets 1 here, the rest get 0.
        int claimed = orderRepository.transition(orderId, OrderStatus.PENDING, OrderStatus.CONFIRMED);
        if (claimed == 0) {
            throw new AppException(ErrorCode.INVALID_ORDER);
        }
        order.setStatus(OrderStatus.CONFIRMED);   // keep memory in sync, or Hibernate would write back the stale PENDING

        // Deduct stock atomically, in id order so two orders can't deadlock each other.
        List<OrderItem> items = order.getItems().stream()
                .sorted(Comparator.comparing(i -> i.getFlashSaleItem().getId()))
                .toList();
        for (OrderItem item : items) {
            int updated = flashSaleItemRepository.deductStock(
                    item.getFlashSaleItem().getId(), item.getQuantity());
            if (updated == 0) {
                throw new AppException(ErrorCode.FLASH_SALE_ITEM_OUT_OF_STOCK);   // rolls everything back
            }
        }

        order.setShippingAddress(request.getShippingAddress());
        order.setPaymentMethod(request.getPaymentMethod());

        cartRepository.findByUserId(userId).ifPresent(cart -> {
            cart.getItems().clear();
            cartRepository.save(cart);
        });

        return mapper.toOrderResponse(order);
    }

    @Transactional
    public OrderResponse cancelOrder(Long userId, Long orderId) {
        Order order = orderRepository.findByIdAndCustomerId(orderId, userId)
                .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));

        OrderStatus previous = order.getStatus();
        if (previous != OrderStatus.PENDING && previous != OrderStatus.CONFIRMED) {
            throw new AppException(ErrorCode.ORDER_CANNOT_CANCEL);
        }

        // If a payment sneaks in first, this returns 0 and we refuse instead of cancelling a paid order.
        int updated = orderRepository.transition(orderId, previous, OrderStatus.CANCELLED);
        if (updated == 0) {
            throw new AppException(ErrorCode.ORDER_CANNOT_CANCEL);
        }
        order.setStatus(OrderStatus.CANCELLED);

        // Only CONFIRMED orders had stock deducted, so only those give it back.
        if (previous == OrderStatus.CONFIRMED) {
            for (OrderItem item : order.getItems()) {
                flashSaleItemRepository.restoreStock(item.getFlashSaleItem().getId(), item.getQuantity());
            }
        }
        return mapper.toOrderResponse(order);
    }


    public List<OrderResponse> getMyOrders(Long userId) {
        return mapper.toOrderResponses(orderRepository.findByCustomerIdOrderByOrderDateDesc(userId));
    }

    public OrderResponse getOrderById(Long userId, Long orderId) {
        Order order = orderRepository.findByIdAndCustomerId(orderId, userId)
        .orElseThrow(() -> new AppException(ErrorCode.ORDER_NOT_FOUND));
        return mapper.toOrderResponse(order);
    }


    private boolean matchesCart(Order order, Cart cart) {
    Map<Long, Integer> inOrder = order.getItems().stream().collect(
            Collectors.toMap(i -> i.getFlashSaleItem().getId(), OrderItem::getQuantity, Integer::sum));
    Map<Long, Integer> inCart = cart.getItems().stream().collect(
            Collectors.toMap(i -> i.getFlashSaleItem().getId(), CartItem::getQuantity, Integer::sum));
    return inOrder.equals(inCart);
}
}
