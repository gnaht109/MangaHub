-- 1. point carts and orders at the lowest id of each duplicate group
UPDATE cart_item ci
JOIN flash_sale_items f ON f.id = ci.flash_sale_item_id
JOIN (SELECT flash_sale_id, manga_id, MIN(id) AS keep_id
      FROM flash_sale_items GROUP BY flash_sale_id, manga_id) k
  ON k.flash_sale_id = f.flash_sale_id AND k.manga_id = f.manga_id
SET ci.flash_sale_item_id = k.keep_id
WHERE f.id <> k.keep_id;

UPDATE order_items oi
JOIN flash_sale_items f ON f.id = oi.flash_sale_item_id
JOIN (SELECT flash_sale_id, manga_id, MIN(id) AS keep_id
      FROM flash_sale_items GROUP BY flash_sale_id, manga_id) k
  ON k.flash_sale_id = f.flash_sale_id AND k.manga_id = f.manga_id
SET oi.flash_sale_item_id = k.keep_id
WHERE f.id <> k.keep_id;

-- 2. put the combined stock on the row we keep
UPDATE flash_sale_items keep
JOIN (SELECT MIN(id) AS keep_id, SUM(stock_quantity) AS total
      FROM flash_sale_items GROUP BY flash_sale_id, manga_id HAVING COUNT(*) > 1) d
  ON d.keep_id = keep.id
SET keep.stock_quantity = d.total;

-- 3. delete the extra rows
DELETE f FROM flash_sale_items f
JOIN (SELECT flash_sale_id, manga_id, MIN(id) AS keep_id
      FROM flash_sale_items GROUP BY flash_sale_id, manga_id) k
  ON k.flash_sale_id = f.flash_sale_id AND k.manga_id = f.manga_id
WHERE f.id <> k.keep_id;

-- 4. now the database refuses duplicates
ALTER TABLE flash_sale_items
  ADD CONSTRAINT uq_flash_sale_manga UNIQUE (flash_sale_id, manga_id);