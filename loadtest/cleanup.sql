DELETE FROM flash_sale_items
 WHERE flash_sale_id IN (SELECT id FROM flash_sales WHERE name = 'Load test sale');
DELETE FROM flash_sales WHERE name = 'Load test sale';
DELETE FROM manga WHERE title LIKE 'Load test manga %';