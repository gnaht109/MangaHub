package com.mangahub.backend.config;

import com.mangahub.backend.model.User;
import com.mangahub.backend.enums.UserRole;
import com.mangahub.backend.repository.UserRepository;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.crypto.password.PasswordEncoder;

@Configuration
@Slf4j
public class AdminSeedConfig {

    @Bean
    ApplicationRunner adminSeeder(UserRepository users, PasswordEncoder encoder,
                                  @Value("${app.admin.email:}") String email,
                                  @Value("${app.admin.password:}") String password) {
        return args -> {
            if (email.isBlank() || password.isBlank()) {
                log.info("No APP_ADMIN_EMAIL/APP_ADMIN_PASSWORD set; skipping admin seed");
                return;
            }
            if (users.existsByEmail(email)) return;
            users.save(User.builder()
                    .fullName("admin").email(email)
                    .password(encoder.encode(password))
                    .role(UserRole.ADMIN).build());
            log.info("Admin account created for {}", email);
        };
    }
}
