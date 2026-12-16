-- 1. Update the manga table to have cover image
ALTER TABLE manga
    ADD COLUMN cover_image VARCHAR(500) NULL;