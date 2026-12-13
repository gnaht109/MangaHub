package com.mangahub.backend.cache;

import org.springframework.cache.annotation.CacheEvict;
import java.lang.annotation.ElementType;
import java.lang.annotation.Retention;
import java.lang.annotation.RetentionPolicy;
import java.lang.annotation.Target;

@Target(ElementType.METHOD)
@Retention(RetentionPolicy.RUNTIME)
@CacheEvict(cacheNames = {"flashSalesAll", "flashSalesActive", "flashSaleById"}, allEntries = true)
public @interface EvictFlashSaleCaches {}