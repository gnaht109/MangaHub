
-- V1: Initial MangaHub database schema

-- 1. Users
CREATE TABLE users (
    id BIGINT NOT NULL AUTO_INCREMENT,
    created_at DATETIME(6) NOT NULL,
    email VARCHAR(255) NOT NULL,
    name VARCHAR(255) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('ADMIN', 'CUSTOMER') NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY UK6dotkott2kjsp8vw4d0m25fb7 (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


-- 2. Genres
CREATE TABLE genres (
    id BIGINT NOT NULL AUTO_INCREMENT,
    name VARCHAR(50) NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY UKpe1a9woik1k97l87cieguyhh4 (name)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


-- 3. Manga
CREATE TABLE manga (
    id BIGINT NOT NULL AUTO_INCREMENT,
    author VARCHAR(255) NOT NULL,
    price DECIMAL(10,2) NOT NULL,
    description TEXT,
    title VARCHAR(255) NOT NULL,
    PRIMARY KEY (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


-- 4. Cart
CREATE TABLE cart (
    id BIGINT NOT NULL AUTO_INCREMENT,
    user_id BIGINT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY UK9emlp6m95v5er2bcqkjsw48he (user_id),
    CONSTRAINT FKg5uhi8vpsuy0lgloxk2h4w5o6
        FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


-- 5. Flash sales
CREATE TABLE flash_sales (
    id BIGINT NOT NULL AUTO_INCREMENT,
    end_date DATE NOT NULL,
    name VARCHAR(50) NOT NULL,
    start_date DATE NOT NULL,
    status ENUM('ACTIVE', 'CANCELLED', 'ENDED', 'UPCOMING') NOT NULL,
    user_id BIGINT NOT NULL,
    PRIMARY KEY (id),
    UNIQUE KEY UK5ckrpgtijwotl1ndqksefs8hv (name),
    KEY FKg2rf0gf543qqadqn2fg806qn8 (user_id),
    CONSTRAINT FKg2rf0gf543qqadqn2fg806qn8
        FOREIGN KEY (user_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


-- 6. Orders
CREATE TABLE orders (
    id BIGINT NOT NULL AUTO_INCREMENT,
    order_date DATE NOT NULL,
    payment_method ENUM('COD', 'CREDIT_CARD', 'MOMO') DEFAULT NULL,
    shipping_address VARCHAR(255) DEFAULT NULL,
    status ENUM('CANCELLED', 'CONFIRMED', 'PENDING', 'SHIPPED') NOT NULL,
    total_amount DECIMAL(10,2) NOT NULL,
    customer_id BIGINT NOT NULL,
    PRIMARY KEY (id),
    KEY FKsjfs85qf6vmcurlx43cnc16gy (customer_id),
    CONSTRAINT FKsjfs85qf6vmcurlx43cnc16gy
        FOREIGN KEY (customer_id) REFERENCES users (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


-- 7. Flash sale items
CREATE TABLE flash_sale_items (
    id BIGINT NOT NULL AUTO_INCREMENT,
    discounted_price DECIMAL(38,2) NOT NULL,
    stock_quantity INT NOT NULL,
    flash_sale_id BIGINT NOT NULL,
    manga_id BIGINT NOT NULL,
    PRIMARY KEY (id),
    KEY FKmr5agn0eu29xqqog30yspa3e3 (flash_sale_id),
    KEY FK82s9qlqbubyniu0veoo4e09td (manga_id),
    CONSTRAINT FK82s9qlqbubyniu0veoo4e09td
        FOREIGN KEY (manga_id) REFERENCES manga (id),
    CONSTRAINT FKmr5agn0eu29xqqog30yspa3e3
        FOREIGN KEY (flash_sale_id) REFERENCES flash_sales (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


-- 8. Cart items
CREATE TABLE cart_item (
    id BIGINT NOT NULL AUTO_INCREMENT,
    quantity INT NOT NULL,
    reserved_until DATETIME(6) DEFAULT NULL,
    cart_id BIGINT NOT NULL,
    flash_sale_item_id BIGINT NOT NULL,
    manga_id BIGINT NOT NULL,
    PRIMARY KEY (id),
    KEY FK1uobyhgl1wvgt1jpccia8xxs3 (cart_id),
    KEY FKewebmlhy92oy4ajlnt59woh32 (flash_sale_item_id),
    KEY FK8llqo9y8hii7lwb82j9kd5ybu (manga_id),
    CONSTRAINT FK1uobyhgl1wvgt1jpccia8xxs3
        FOREIGN KEY (cart_id) REFERENCES cart (id),
    CONSTRAINT FK8llqo9y8hii7lwb82j9kd5ybu
        FOREIGN KEY (manga_id) REFERENCES manga (id),
    CONSTRAINT FKewebmlhy92oy4ajlnt59woh32
        FOREIGN KEY (flash_sale_item_id) REFERENCES flash_sale_items (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;


-- 9. Order items
CREATE TABLE order_items (
    id BIGINT NOT NULL AUTO_INCREMENT,
    manga_title VARCHAR(255) NOT NULL,
    original_price DECIMAL(10,2) NOT NULL,
    quantity INT NOT NULL,
    subtotal DECIMAL(10,2) NOT NULL,
    unit_price DECIMAL(10,2) NOT NULL,
    flash_sale_item_id BIGINT DEFAULT NULL,
    manga_id BIGINT DEFAULT NULL,
    order_id BIGINT NOT NULL,
    PRIMARY KEY (id),
    KEY FKldbxdc9i4j7tnnxcfk6aijahc (flash_sale_item_id),
    KEY FK46q274a5erd0mg1wan7eun6qa (manga_id),
    KEY FKbioxgbv59vetrxe0ejfubep1w (order_id),
    CONSTRAINT FK46q274a5erd0mg1wan7eun6qa
        FOREIGN KEY (manga_id) REFERENCES manga (id),
    CONSTRAINT FKbioxgbv59vetrxe0ejfubep1w
        FOREIGN KEY (order_id) REFERENCES orders (id),
    CONSTRAINT FKldbxdc9i4j7tnnxcfk6aijahc
        FOREIGN KEY (flash_sale_item_id) REFERENCES flash_sale_items (id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;
