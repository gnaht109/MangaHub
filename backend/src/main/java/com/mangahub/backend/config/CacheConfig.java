package com.mangahub.backend.config;

import lombok.extern.slf4j.Slf4j;

import java.time.Duration;
import java.util.Map;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.CachingConfigurer;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.interceptor.CacheErrorHandler;
import org.springframework.cache.support.NoOpCacheManager;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;


@Configuration
@EnableCaching
@Slf4j
public class CacheConfig implements CachingConfigurer {

    @Bean
    @ConditionalOnProperty(name = "app.cache.enabled", havingValue = "true", matchIfMissing = true)
    public CacheManager cacheManager(RedisConnectionFactory connectionFactory) {
        // passing the class loader avoids a ClassCastException when running with devtools' restart loader
        RedisCacheConfiguration base = RedisCacheConfiguration
                .defaultCacheConfig(CacheConfig.class.getClassLoader())
                .disableCachingNullValues()
                .prefixCacheNameWith("mangahub:")
                .entryTtl(Duration.ofMinutes(10));

        Map<String, RedisCacheConfiguration> perCache = Map.of(
                "flashSalesAll",    base.entryTtl(Duration.ofSeconds(5)),
                "flashSalesActive", base.entryTtl(Duration.ofSeconds(5)),
                "flashSaleById",    base.entryTtl(Duration.ofSeconds(5)));

        return RedisCacheManager.builder(connectionFactory)
                .cacheDefaults(base)
                .withInitialCacheConfigurations(perCache)
                .build();
    }

    // when switched off, caching annotations stay in the code but do nothing
    @Bean
    @ConditionalOnProperty(name = "app.cache.enabled", havingValue = "false")
    public CacheManager noOpCacheManager() {
        return new NoOpCacheManager();
    }

    // Redis down => log and fall through to the database, instead of failing the request
    @Override
    public CacheErrorHandler errorHandler() {
        return new CacheErrorHandler() {
            @Override public void handleCacheGetError(RuntimeException e, Cache c, Object k) {
                log.warn("Cache GET failed [{}]: {}", c.getName(), e.toString());
            }
            @Override public void handleCachePutError(RuntimeException e, Cache c, Object k, Object v) {
                log.warn("Cache PUT failed [{}]: {}", c.getName(), e.toString());
            }
            @Override public void handleCacheEvictError(RuntimeException e, Cache c, Object k) {
                log.warn("Cache EVICT failed [{}]: {}", c.getName(), e.toString());
            }
            @Override public void handleCacheClearError(RuntimeException e, Cache c) {
                log.warn("Cache CLEAR failed [{}]: {}", c.getName(), e.toString());
            }
        };
    }
}
