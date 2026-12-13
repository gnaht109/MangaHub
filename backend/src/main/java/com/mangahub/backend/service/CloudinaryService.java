package com.mangahub.backend.service;

import java.util.Map;
import java.util.Set;

import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import com.cloudinary.Cloudinary;
import com.cloudinary.utils.ObjectUtils;
import com.mangahub.backend.exception.AppException;
import com.mangahub.backend.exception.ErrorCode;

import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

@Service
@RequiredArgsConstructor 
@FieldDefaults (level = lombok.AccessLevel.PRIVATE, makeFinal = true)
public class CloudinaryService {
    Cloudinary cloudinary;


    private static final Set<String> ALLOWED_CONTENT_TYPES = Set.of(
        "image/jpeg", "image/png", "image/jpg", "image/webp"
    );

    public String uploadMangaImage(MultipartFile file) {
        if(file == null || file.isEmpty()) {
            return null;
        }

        String contentType = file.getContentType();
        System.out.println(contentType);

        if(contentType == null || !ALLOWED_CONTENT_TYPES.contains(contentType.toLowerCase())) {
            throw new AppException(ErrorCode.INVALID_INPUT);
        }

        try {
            @SuppressWarnings("unchecked")
            Map<String, Object> uploadResult = cloudinary.uploader().upload(
                file.getBytes(),
                ObjectUtils.asMap(
                    "folder", "mangahub/manga",
                    "resource_type", "image"
                )
            );

            Object secureUrl = uploadResult.get("secure_url");
            System.out.println(secureUrl);
            if(secureUrl == null) {
                System.out.println("secureUrl is null");
                throw new AppException(ErrorCode.INVALID_INPUT);
            }

            return secureUrl.toString();
        } catch (Exception e) {
            throw new Error(e.getMessage());
        }
    }
}
