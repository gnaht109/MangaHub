package com.mangahub.backend.service;

import com.mangahub.backend.repository.CartItemRepository;
import com.mangahub.backend.repository.FlashSaleItemRepository;

import java.math.BigDecimal;
import java.util.List;

import org.hibernate.annotations.Cache;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.mangahub.backend.cache.EvictFlashSaleCaches;
import com.mangahub.backend.cache.EvictMangaCaches;
import com.mangahub.backend.dto.request.MangaCreateRequest;
import com.mangahub.backend.dto.request.MangaUpdateRequest;
import com.mangahub.backend.dto.response.MangaResponse;
import com.mangahub.backend.exception.AppException;
import com.mangahub.backend.exception.ErrorCode;
import com.mangahub.backend.mapper.MangaMapper;
import com.mangahub.backend.model.Manga;
import com.mangahub.backend.repository.MangaRepository;

import jakarta.transaction.Transactional;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

@Service
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class MangaService {

    FlashSaleItemRepository flashSaleItemRepository;
    CartItemRepository cartItemRepository;
    CloudinaryService cloudinaryService;
    MangaRepository mangaRepository;
    MangaMapper mangaMapper;

    @EvictMangaCaches
    @Transactional 
    public MangaResponse createManga(MangaCreateRequest mangaCreateRequest, MultipartFile image) {
        String title = mangaCreateRequest.getTitle().trim();
        if (mangaRepository.existsByTitle(title)) {
            throw new AppException(ErrorCode.MANGA_ALREADY_EXISTS);
        }
        Manga manga = mangaMapper.toEntityManga(mangaCreateRequest);

        if(image != null && !image.isEmpty()) {
            String imageUrl = cloudinaryService.uploadMangaImage(image);
            manga.setImageUrl(imageUrl);
        }

        Manga savedManga = mangaRepository.save(manga);

        return mangaMapper.toMangaResponse(savedManga);
    }

    @EvictMangaCaches
    @EvictFlashSaleCaches
    @Transactional 
    public void deleteManga(Long mangaId) {
        Manga manga = mangaRepository.findById(mangaId)
                        .orElseThrow(() -> new AppException(ErrorCode.MANGA_NOT_FOUND));

        // clean up cart items and flash sale items to prevent foreign key constraints
        cartItemRepository.deleteByMangaId(mangaId);
        flashSaleItemRepository.deleteAllByMangaId(mangaId);

        mangaRepository.delete(manga);
    }


    @EvictMangaCaches
    @EvictFlashSaleCaches
    @Transactional
    public MangaResponse editManga(Long id, MangaUpdateRequest request, MultipartFile image) {
        Manga manga = mangaRepository.findById(id)
        .orElseThrow(() -> new AppException(ErrorCode.MANGA_NOT_FOUND));

        String title = request.getTitle();
        String author = request.getAuthor();
        String description = request.getDescription();
        BigDecimal basePrice = request.getBasePrice();
        if(title != null && !title.isBlank()) {
            manga.setTitle(title);
        }
        if(author != null && !author.isBlank()) {
            manga.setAuthor(author);
        }
        if(basePrice != null) {
            manga.setBasePrice(basePrice);
        }
        boolean shouldClearDescription = Boolean.TRUE.equals(request.getClearDescription());
        boolean shouldClearImageUrl = Boolean.TRUE.equals(request.getClearImageUrl());

        if (shouldClearDescription) {
            manga.setDescription(null);
        } else if (request.getDescription() != null) {
            manga.setDescription(description);
        }

        if (image != null && !image.isEmpty()) {
            String uploadedUrl = cloudinaryService.uploadMangaImage(image);
            manga.setImageUrl(uploadedUrl);
        } else if (shouldClearImageUrl) {
            manga.setImageUrl(null);
        } else if (request.getImageUrl() != null && !request.getImageUrl().isBlank()) {
            manga.setImageUrl(request.getImageUrl().trim());
        }

        Manga saved = mangaRepository.save(manga);
        return mangaMapper.toMangaResponse(saved);
    }

    @Cacheable(cacheNames = "mangasAll", key = "'all'", sync = true)   
    public List<MangaResponse> getAll(){

        return mangaMapper.toMangaResponses(mangaRepository.findAll());

    }

    @Cacheable(cacheNames = "mangaById", key = "#id", sync = true)
    public MangaResponse getById(Long id) {
        Manga manga = mangaRepository.findById(id)
                .orElseThrow(() -> new AppException(ErrorCode.MANGA_NOT_FOUND));

        return mangaMapper.toMangaResponse(manga);
    }

}
