package com.mangahub.backend.service;

import com.mangahub.backend.repository.FlashSaleItemRepository;

import java.time.LocalDate;
import java.time.LocalDateTime;

import org.springframework.stereotype.Service;

import com.mangahub.backend.dto.request.AddCartItemRequest;
import com.mangahub.backend.dto.response.CartResponse;
import com.mangahub.backend.enums.FlashSaleStatus;
import com.mangahub.backend.exception.ErrorCode;
import com.mangahub.backend.repository.CartItemRepository;
import com.mangahub.backend.repository.CartRepository;
import com.mangahub.backend.mapper.CartMapper;
import com.mangahub.backend.exception.AppException;

import jakarta.persistence.EntityManager;

import jakarta.transaction.Transactional;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

import com.mangahub.backend.model.Cart;
import com.mangahub.backend.model.CartItem;
import com.mangahub.backend.model.FlashSale;
import com.mangahub.backend.model.FlashSaleItem;
import com.mangahub.backend.repository.UserRepository;

@Service
@Transactional 
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class CartService {
    FlashSaleItemRepository flashSaleItemRepository;
    CartRepository cartRepository;
    CartItemRepository cartItemRepository;
    UserRepository userRepository;
    CartMapper cartMapper;
    EntityManager entityManager;

    private final int RESERVATION_MINUTES = 15;

    @Transactional 
    public CartResponse getCart(Long userId){
        Cart cart = findOrCreateCart(userId);
        cartItemRepository.deleteExpiredByCartId(cart.getId(), LocalDateTime.now());
        entityManager.refresh(cart);
        return cartMapper.toCartResponse(cart);
    }

    @Transactional 
    public CartResponse addItem(Long userId, AddCartItemRequest request){
        if(request.getFlashSaleItemId() == null) {
            throw new AppException(ErrorCode.FLASH_SALE_ITEM_NOT_FOUND);
        }
        
        Cart cart = findOrCreateCart(userId);
        FlashSaleItem flashSaleItem = flashSaleItemRepository.findById(request.getFlashSaleItemId())
                .orElseThrow(() -> new AppException(ErrorCode.FLASH_SALE_NOT_FOUND));
        
        LocalDateTime now = LocalDateTime.now();
        Long flashSaleItemId = request.getFlashSaleItemId();

        if (!flashSaleItem.getManga().getId().equals(request.getMangaId())) {
            throw new AppException(ErrorCode.INVALID_INPUT);
        }

        // removes expired cart items when a user clicks add to cart
        cart.getItems().removeIf(i -> i.getReservedUntil() != null && i.getReservedUntil().isBefore(now));

        // check if item is still on sale
        FlashSale flashSale = flashSaleItem.getFlashSale();
        boolean isActive = flashSale.getStatus() != FlashSaleStatus.CANCELLED
        && !LocalDate.now().isBefore(flashSale.getStartDate())
        && !LocalDate.now().isAfter(flashSale.getEndDate());

        if(!isActive) {
            throw new AppException(ErrorCode.FLASH_SALE_ALREADY_ENDED);
        }

        int cartItemQuantity = cart.findItemByFlashSaleItemId(flashSaleItem.getId())
                .map(CartItem::getQuantity)
                .orElse(0);

        // Max 10 items per manga
        if(cartItemQuantity + request.getQuantity() > Cart.MAX_QUANTITY_PER_ITEM) {
            throw new AppException(ErrorCode.MAX_CART_QUANTITY_EXCEEDED);
        }
        
        int reservedCount = cartItemRepository.countReservedFlashSaleStock(flashSaleItemId, now);
        int maxStock = flashSaleItem.getStockQuantity();

        int remainingStock = maxStock - reservedCount;

        if(cartItemQuantity + request.getQuantity() > remainingStock) {
            throw new AppException(ErrorCode.FLASH_SALE_ITEM_OUT_OF_STOCK);
        }

        cart.addOrIncreaseItem(flashSaleItem, request.getQuantity(), now.plusMinutes(RESERVATION_MINUTES));
        cart = cartRepository.saveAndFlush(cart);
        return cartMapper.toCartResponse(cart);
    }

    @Transactional 
    public CartResponse removeItem(Long userId, Long cartItemId){
        Cart cart = findOrCreateCart(userId);
        cart.removeItemById(cartItemId);
        return cartMapper.toCartResponse(cart);
    }

    @Transactional
    public CartResponse updateQuantity(Long userId, Long cartItemId, int quantity){
        Cart cart = findOrCreateCart(userId);
        LocalDateTime now = LocalDateTime.now();

       // removes expired cart items when a user updates a cart item's quantity
        cart.getItems().removeIf(i -> i.getReservedUntil() != null && i.getReservedUntil().isBefore(now));

        CartItem item = cart.findItemById(cartItemId)
            .orElseThrow(() -> new AppException(ErrorCode.CART_ITEM_NOT_FOUND));
        
        if (quantity == 0) {
            cart.removeItemById(cartItemId);
            return cartMapper.toCartResponse(cart);
        
        }
        FlashSaleItem flashSaleItem = item.getFlashSaleItem();

        if(quantity > Cart.MAX_QUANTITY_PER_ITEM) {
            throw new AppException(ErrorCode.MAX_CART_QUANTITY_EXCEEDED);
        }

        // check if item is still on sale
        FlashSale flashSale = flashSaleItem.getFlashSale();
        boolean isActive = flashSale.getStatus() != FlashSaleStatus.CANCELLED
        && !LocalDate.now().isBefore(flashSale.getStartDate())
        && !LocalDate.now().isAfter(flashSale.getEndDate());

        if(!isActive) {
            throw new AppException(ErrorCode.FLASH_SALE_ALREADY_ENDED);
        }

        int reservedByOthers = cartItemRepository.flashSaleStockReservedByOthers(flashSaleItem.getId(), now, cartItemId);
        int maxStock = flashSaleItem.getStockQuantity();
        int availableStock = maxStock - reservedByOthers;

        if(quantity > availableStock) {
            throw new AppException(ErrorCode.FLASH_SALE_ITEM_OUT_OF_STOCK);
        }

        item.setQuantity(quantity);

        return cartMapper.toCartResponse(cart);
    }

    //---------------private helpers-----------------//
    private Cart findOrCreateCart(Long userId){
        return cartRepository.findByUserId(userId)
                .orElseGet(() -> {
                    Cart newCart = new Cart();
                    newCart.setUser(userRepository.findById(userId)
                            .orElseThrow(() -> new AppException(ErrorCode.USER_NOT_FOUND)));
                    return cartRepository.save(newCart);
                });
    }

}
