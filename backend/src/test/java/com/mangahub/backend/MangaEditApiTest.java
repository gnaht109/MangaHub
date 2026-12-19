package com.mangahub.backend;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.util.UUID;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.HttpMethod;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.ResultActions;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.mysql.MySQLContainer;

import com.mangahub.backend.enums.UserRole;
import com.mangahub.backend.model.Manga;
import com.mangahub.backend.model.User;
import com.mangahub.backend.repository.MangaRepository;
import com.mangahub.backend.repository.UserRepository;
import com.mangahub.backend.security.JwtService;
import com.mangahub.backend.security.UserDetailsImpl;

// PUT /api/manga/{id} through the real HTTP layer (JSON part parsing, security), as the frontend sends it.
@Testcontainers
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class MangaEditApiTest {

    @Container
    static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry r) {
        r.add("spring.datasource.url", mysql::getJdbcUrl);
        r.add("spring.datasource.username", mysql::getUsername);
        r.add("spring.datasource.password", mysql::getPassword);
        r.add("spring.jpa.hibernate.ddl-auto", () -> "create-drop");
        r.add("app.jwt.secret", () -> "test-secret-test-secret-test-secret-test-secret-1234");
        r.add("app.jwt.expiration-ms", () -> "86400000");
        r.add("app.cache.enabled", () -> "false");
    }

    @Autowired MockMvc mvc;
    @Autowired MangaRepository mangaRepository;
    @Autowired UserRepository userRepository;
    @Autowired JwtService jwtService;

    // 1. The frontend's edit form sends no clear* flags: this must save, not 500.
    @Test
    void editWithoutClearFlags_saves() throws Exception {
        Manga manga = seedManga("Old description");
        put(manga.getId(), "{\"title\":\"New title\",\"author\":\"New author\",\"basePrice\":150000,\"description\":\"New description\"}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.title").value("New title"))
                .andExpect(jsonPath("$.data.description").value("New description"));
        Manga saved = mangaRepository.findById(manga.getId()).orElseThrow();
        assertThat(saved.getAuthor()).isEqualTo("New author");
        assertThat(saved.getBasePrice()).isEqualByComparingTo("150000");
        assertThat(saved.getImageUrl()).isEqualTo("https://example.com/cover.jpg");
    }

    // 2. Only the fields that are sent change.
    @Test
    void editWithOnlyTitle_keepsTheRest() throws Exception {
        Manga manga = seedManga("Kept description");
        put(manga.getId(), "{\"title\":\"Only title\"}").andExpect(status().isOk());
        Manga saved = mangaRepository.findById(manga.getId()).orElseThrow();
        assertThat(saved.getTitle()).isEqualTo("Only title");
        assertThat(saved.getDescription()).isEqualTo("Kept description");
        assertThat(saved.getImageUrl()).isEqualTo("https://example.com/cover.jpg");
    }

    // 3. The flags still work when sent.
    @Test
    void clearFlags_clearDescriptionAndCover() throws Exception {
        Manga manga = seedManga("To be removed");
        put(manga.getId(), "{\"clearDescription\":true,\"clearImageUrl\":true}")
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.description").doesNotExist());
        Manga saved = mangaRepository.findById(manga.getId()).orElseThrow();
        assertThat(saved.getDescription()).isNull();
        assertThat(saved.getImageUrl()).isNull();
    }

    // 4. An explicit null flag means "don't clear", not a server error.
    @Test
    void nullClearFlags_meanKeep() throws Exception {
        Manga manga = seedManga("Still here");
        put(manga.getId(), "{\"clearDescription\":null,\"clearImageUrl\":null}").andExpect(status().isOk());
        Manga saved = mangaRepository.findById(manga.getId()).orElseThrow();
        assertThat(saved.getDescription()).isEqualTo("Still here");
        assertThat(saved.getImageUrl()).isEqualTo("https://example.com/cover.jpg");
    }

    // ------------------------------------------------------------------ helpers

    private ResultActions put(Long id, String json) throws Exception {
        MockMultipartFile part = new MockMultipartFile("manga", "", "application/json", json.getBytes(StandardCharsets.UTF_8));
        return mvc.perform(multipart(HttpMethod.PUT, "/api/manga/{id}", id)
                .file(part)
                .header("Authorization", "Bearer " + adminToken()));
    }

    private String adminToken() {
        User admin = userRepository.save(User.builder()
                .fullName("admin").email(unique("admin") + "@test.com").password("x").role(UserRole.ADMIN).build());
        return jwtService.generateToken(new UserDetailsImpl(admin));
    }

    private Manga seedManga(String description) {
        return mangaRepository.save(Manga.builder()
                .title(unique("Manga")).author("Author").basePrice(new BigDecimal("120000.00"))
                .description(description).imageUrl("https://example.com/cover.jpg").build());
    }

    private static String unique(String prefix) {
        return prefix + "-" + UUID.randomUUID().toString().substring(0, 8);
    }
}
