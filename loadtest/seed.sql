-- 1) the flash sale (active, created by the first user in the table)
INSERT INTO flash_sales (name, start_date, end_date, status, user_id)
VALUES ('Load test sale',
        CURDATE() - INTERVAL 1 DAY,
        CURDATE() + INTERVAL 7 DAY,
        'ACTIVE',
        (SELECT MIN(id) FROM users));

SET @sale_id = LAST_INSERT_ID();

-- 2) 200 test manga
INSERT INTO manga (author, price, title)
WITH RECURSIVE n AS (SELECT 1 AS i UNION ALL SELECT i + 1 FROM n WHERE i < 200)
SELECT 'Load Test', 200.00, CONCAT('Load test manga ', i) FROM n;

-- 3) put them all in the sale
INSERT INTO flash_sale_items (flash_sale_id, manga_id, discounted_price, stock_quantity)
SELECT @sale_id, id, 150.00, 100 FROM manga WHERE title LIKE 'Load test manga %';