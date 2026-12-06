package com.mangahub.backend.config;

import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Profile;
import org.springframework.security.crypto.password.PasswordEncoder;
import com.mangahub.backend.model.User;
import com.mangahub.backend.enums.UserRole;
import com.mangahub.backend.repository.UserRepository;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;

@Configuration
@Profile("dev")
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class ApplicationInitConfig {
    
    PasswordEncoder passwordEncoder;


    @Bean
    ApplicationRunner applicationRunner(UserRepository userRepository){

        return args -> {
            if (userRepository.findByFullName("admin") == null) {
            User admin = User.builder()
                .fullName("admin")
                .email("admin@examsphere.com")
                .password(passwordEncoder.encode("admin"))
                .role(UserRole.ADMIN)
                .build();
            userRepository.save(admin);
            System.out.println("Admin user created successfully.");
            } else {
                System.out.println("Admin user already exists.");
            }
        };
        
    }
}
