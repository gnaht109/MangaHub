package com.mangahub.backend.controller;

import java.util.List;

import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.CrossOrigin;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.mangahub.backend.dto.request.MangaCreateRequest;
import com.mangahub.backend.dto.request.MangaUpdateRequest;
import com.mangahub.backend.dto.response.ApiResponse;
import com.mangahub.backend.dto.response.MangaResponse;
import com.mangahub.backend.service.MangaService;

import jakarta.validation.Valid;

import org.springframework.web.bind.annotation.PathVariable;

import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import org.springframework.web.bind.annotation.PutMapping;


@RestController
@RequestMapping("/api/manga")
@CrossOrigin(origins = "http://localhost:3000")
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class MangaController {
    MangaService mangaService;

    @GetMapping
    public ApiResponse<List<MangaResponse>> getAllManga() {
        List<MangaResponse> mangaList = mangaService.getAll();
        return ApiResponse.<List<MangaResponse>>builder()
                .data(mangaList)
                .build();
    }

    @GetMapping("/{id}")
    public ApiResponse<MangaResponse> getMangaById(@PathVariable Long id) {
        MangaResponse manga = mangaService.getById(id);
        return ApiResponse.<MangaResponse>builder()
                .data(manga)
                .build();
    }

    @PostMapping(consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<MangaResponse> createManga(@Valid @RequestPart("manga") MangaCreateRequest mangaCreateRequest,
                                                 @RequestPart(value = "image", required = false) MultipartFile image) {
        MangaResponse createdManga = mangaService.createManga(mangaCreateRequest, image);
        return ApiResponse.<MangaResponse>builder()
                .data(createdManga)
                .build();
    }

    @PutMapping(value = "/{id}", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ApiResponse<MangaResponse> editManga(@PathVariable Long id,
                                                @Valid @RequestPart("manga") MangaUpdateRequest request,
                                                @RequestPart(value = "image", required = false) MultipartFile image) {        
        return ApiResponse.<MangaResponse>builder()
                .message("Manga updated successfully")
                .data(mangaService.editManga(id, request, image))
                .build();
    }

    @DeleteMapping("/{id}")
    public ApiResponse<Void> deleteManga(@PathVariable Long id) {
        mangaService.deleteManga(id);
        return ApiResponse.<Void>builder()
                .message("Manga deleted successfully.")
                .build();
    }}
