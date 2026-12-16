package com.mangahub.backend.config;

import java.io.InputStream;
import java.util.List;

import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.io.ClassPathResource;

import com.mangahub.backend.dto.request.MangaCreateRequest;
import com.mangahub.backend.model.Manga;
import com.mangahub.backend.repository.MangaRepository;

import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.ObjectMapper;

@Configuration
public class MangaSeedConfig {
    private final MangaRepository mangaRepository;

    MangaSeedConfig(MangaRepository mangaRepository) {
        this.mangaRepository = mangaRepository;
    }

    @Bean
    CommandLineRunner seedManga(MangaRepository mangaRepository, ObjectMapper objectMapper) {
        return args -> {
            if(mangaRepository.count() > 0) {
                return; // skip if manga already exist
            }

            ClassPathResource resource = new ClassPathResource("db/seed/manga.json");
            if(!resource.exists()) {
                throw new Error("Manga Seed doesn't exist or empty");
            }

            try (InputStream is = resource.getInputStream()) {
                List<MangaCreateRequest> items = objectMapper.readValue(is, new TypeReference<List<MangaCreateRequest>>() {});

                List<Manga> mangas = items.stream()
                        .map(req -> Manga.builder()
                            .title(req.getTitle())
                            .author(req.getAuthor())
                            .description(req.getDescription())
                            .basePrice(req.getBasePrice())
                            .imageUrl(req.getImageUrl())
                            .build())
                            .toList();
                
                mangaRepository.saveAll(mangas);
            } catch (Exception e) {
                throw new Error(e.getMessage());
            }
        };
    }
}
