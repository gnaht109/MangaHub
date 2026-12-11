package com.mangahub.backend.service;

import com.mangahub.backend.repository.CartItemRepository;
import com.mangahub.backend.repository.FlashSaleItemRepository;

import java.util.List;

import org.hibernate.annotations.Cache;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.stereotype.Service;

import com.mangahub.backend.cache.EvictMangaCaches;
import com.mangahub.backend.dto.request.MangaCreateRequest;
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
    MangaRepository mangaRepository;
    MangaMapper mangaMapper;

    @EvictMangaCaches
    @Transactional 
    public MangaResponse createManga(MangaCreateRequest mangaCreateRequest) {
        String title = mangaCreateRequest.getTitle().trim();
        if (mangaRepository.existsByTitle(title)) {
            throw new AppException(ErrorCode.MANGA_ALREADY_EXISTS);
        }
        Manga manga = mangaMapper.toEntityManga(mangaCreateRequest);

        Manga savedManga = mangaRepository.save(manga);

        return mangaMapper.toMangaResponse(savedManga);
    }

    @CacheEvict(cacheNames = {"mangasAll", "mangasById", "flashSalesAll", "flashSalesActive", "flashSaleById"}, allEntries = true)
    @Transactional 
    public void deleteManga(Long mangaId) {
        Manga manga = mangaRepository.findById(mangaId)
                        .orElseThrow(() -> new AppException(ErrorCode.MANGA_NOT_FOUND));

        // clean up cart items and flash sale items to prevent foreign key constraints
        cartItemRepository.deleteByMangaId(mangaId);
        flashSaleItemRepository.deleteAllById(mangaId);

        mangaRepository.delete(manga);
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
