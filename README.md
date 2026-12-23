
# MangaHub

## Highlights

- **Correct under concurrency:** atomic stock updates, compare-and-set order
  status, and row locks, verified by tests against a real MySQL (Testcontainers)
- **Redis caching:** ~7.9x higher throughput on the flash-sale list
  (113 → 890 req/s, p95 625 → 79 ms; local k6 test)
- **One-command setup:** `docker compose up --build`
- **CI:** backend tests, frontend lint/tests/build and a Docker smoke test on every push

A manga store with limited-time **flash sales**, built to stay correct when many
customers click "buy" at the same moment: no overselling, no double payments,
no duplicate orders.

![CI](https://github.com/gnaht109/MangaHub/actions/workflows/ci.yml/badge.svg)

## Screenshots

<!-- TODO: put images in a screenshots/ folder (NOT docs/, which is gitignored) -->
| Flash sales | Cart | Admin |
|---|---|---|
| ![Flash sales](screenshots/flash-sales.png) | ![Cart](screenshots/cart.png) | ![Admin](screenshots/admin.png) |

## Features

**Customers**
- Sign up and log in (JWT)
- Browse manga and active flash sales
- Add flash-sale items to a cart; each reservation is held for **15 minutes**
  (max 10 per item) and released automatically when it expires
- Checkout, pay (simulated: COD / credit card / MoMo), cancel, view order history

**Admins**
- Create and delete manga, create genres
- Create, edit and cancel flash sales; add, edit and remove sale items

**Platform**
- Versioned database migrations (Flyway)
- Redis caching for read-heavy pages
- OpenAPI / Swagger documentation
- One-command start with Docker Compose

## Tech stack

| Layer | Technology |
|---|---|
| Backend | Java 25, Spring Boot 4, Spring Security, Spring Data JPA (Hibernate), MapStruct |
| Auth | JWT (jjwt), BCrypt |
| Database | MySQL 8.4, Flyway migrations |
| Cache | Redis |
| Frontend | React, Vite, Vitest |
| Tests | JUnit, Testcontainers (real MySQL) |
| Docs | springdoc OpenAPI (Swagger UI) |
| Deploy | Docker, Docker Compose, nginx |

## Architecture

```mermaid
flowchart LR
    B[Browser] --> N[nginx + React build]
    N -- /api --> S[Spring Boot API]
    S --> M[(MySQL)]
    S --> R[(Redis cache)]
```

nginx serves the built frontend and forwards `/api/*` to the backend, so the
browser only ever talks to one origin.

## Quick start (Docker)

You need Docker with Compose.

```bash
git clone https://github.com/gnaht109/MangaHub.git
cd MangaHub
cp .env.example .env        # then edit the values
docker compose up --build
```

| Service | URL |
|---|---|
| App | http://localhost:3000 |
| Swagger UI | http://localhost:8080/swagger-ui/index.html |

Log in with the admin account you set in `.env` (`APP_ADMIN_EMAIL` /
`APP_ADMIN_PASSWORD`). The database starts empty; Flyway creates the tables.

Useful commands:

```bash
docker compose logs -f backend   # backend logs
docker compose down              # stop (keeps data)
docker compose down -v           # stop and delete the database
```

## Run without Docker (development)

Requires Java 25, Node 22, a local MySQL 8 and Redis.

```bash
# backend (http://localhost:8080) - set the variables from the table below first
cd backend
./mvnw spring-boot:run

# frontend (http://localhost:5173, proxies /api to the backend)
cd frontend
npm ci
npm run dev
```

## Configuration

| Variable | Purpose |
|---|---|
| `DB_PASSWORD`, `DB_ROOT_PASSWORD` | MySQL passwords (Docker) |
| `SPRING_DATASOURCE_URL`, `_USERNAME`, `_PASSWORD` | Database connection (non-Docker) |
| `JWT_SECRET_KEY` | Signing key, at least 32 characters |
| `JWT_EXPIRATION` | Token lifetime in ms (default 86400000) |
| `CLOUDINARY_CLOUD_NAME` | Cloudinary name |
| `CLOUDINARY_API_KEY` | Cloudinary key |
| `CLOUDINARY_API_SECRET` | Cloudinary secret key |
| `APP_ADMIN_EMAIL`, `APP_ADMIN_PASSWORD` | Admin account created at startup if both are set |
| `SPRING_REDIS_HOST` | Redis host (default `localhost`) |
| `APP_CACHE_ENABLED` | `false` disables caching (default `true`) |
| `SWAGGER_ENABLED` | `false` hides Swagger (default `true`) |

## API overview

Full interactive docs are in Swagger UI. Summary:

| Area | Endpoints |
|---|---|
| Auth | `POST /api/auth/signup`, `POST /api/auth/login` |
| Manga | `GET /api/manga`, `GET /api/manga/{id}`; admin: `POST`, `DELETE /api/manga/{id}` |
| Genres | `GET /api/genres`; admin: `POST` |
| Flash sales | `GET /api/flash-sale`, `GET /api/flash-sale/active`; admin: create, edit, cancel, manage items |
| Cart | `GET /api/cart`, `POST /api/cart/items`, `PUT` and `DELETE /api/cart/items/{id}` |
| Orders | `POST /api/order/checkout`, `PATCH /api/order/{id}/pay`, `POST /api/order/{id}/cancel`, `GET /api/order` |

## Handling concurrency

A flash sale is the worst case for a shop: many people want the last few items
at the same instant. Code that *reads a value, checks it, then writes it back*
breaks under that load. These are the problems found in the first version and
how each was fixed.

| Problem | Fix |
|---|---|
| **Overselling at payment**: two buyers read "5 left" and both succeed | Check and subtract in one SQL statement: `UPDATE ... SET stock = stock - ? WHERE id = ? AND stock >= ?` |
| **Double payment** (double click) and pay-vs-cancel races | Compare-and-set status change: `UPDATE ... SET status = 'CONFIRMED' WHERE id = ? AND status = 'PENDING'`; only one request can win |
| **Over-reserving carts**: reservations are a sum over many rows | Lock the flash-sale item row while checking and reserving; `READ_COMMITTED` isolation |
| **Duplicate orders** from clicking checkout repeatedly | Per-user cart-row lock, then reuse the matching pending order, so repeated clicks return the same order |
| **Duplicate flash-sale items** when adding the same manga twice | Merge into the existing item, plus a database `UNIQUE (flash_sale_id, manga_id)` constraint |
| **Two requests creating the same cart** | `INSERT ... ON DUPLICATE KEY` instead of check-then-insert |
| **Deadlocks** between orders sharing items | Always process items in ascending id order |

Races that still surface (lock timeouts, constraint violations) become a clean
`409 Conflict` instead of a 500.

### How it is tested

`ConcurrencyTest` runs against a real MySQL started by Testcontainers (not an
in-memory database, which locks differently). Each scenario fires all requests
at the same instant using a start gate, then checks the database:

- 20 buyers pay for 5 remaining units: exactly 5 succeed, stock ends at 0
- 10 parallel payments of the same order: exactly 1 succeeds, stock drops once
- 10 parallel checkouts by one user: one order, same id in every response
- 20 buyers add the last 5 units to their carts: exactly 5 reservations
- Cancelling a paid order returns the stock
- The database rejects duplicate flash-sale items

I also checked that the tests fail when a fix is removed.

## Caching

Read-heavy pages (flash-sale lists, manga catalog, genres) are cached in Redis.
Flash-sale entries live for 5 seconds because they include remaining stock; the
catalog lives for 10 minutes. Admin changes evict the affected caches. Stock
checks for carts and payments **never** use the cache, so a stale number on a
page can't cause overselling. If Redis is down, the app falls back to the
database.

| `GET /api/flash-sale/active`, 50 virtual users, 30 s | Requests/s | p95 latency |
|---|---|---|
| Cache off | ~113 | ~625 ms |
| Cache on (Redis) | ~890 | ~79 ms |

Measured locally with Docker on a laptop (k6, 200 items in the sale, average of
two warmed-up runs per setting). Absolute numbers will differ on other hardware;
the ratio is the point. Reproduce with `loadtest/loadtest.js`.

```powershell
Get-Content loadtest.js | docker run --rm -i -e BASE=http://host.docker.internal:8080 -e EMAIL=vietthang05p@gmail.com -e PASSWORD=t1092005pham grafana/k6 run -
```

## Database

Schema changes are Flyway migrations in `backend/src/main/resources/db/migration`.
Hibernate only *validates* the schema (`ddl-auto=validate`). Never edit a
migration that has already run; add a new `V{n}__description.sql` instead.

## Running the tests

```bash
cd backend && ./mvnw test    # needs Docker running (Testcontainers)
cd frontend && npm test
```

## Project structure

```
backend/    Spring Boot API (controller, service, repository, model, config)
frontend/   React app (pages, components, lib)
docker-compose.yml
.env.example
```

## Design decisions and limitations

- **Flash-sale only.** Customers buy items through flash sales; there is no
  regular-price purchase flow. This keeps the stock logic focused on the
  hard case.
- **Payment is simulated.** The "pay" step records a payment method and
  confirms the order; there is no real payment gateway.
- **Planned:** admin order management (marking orders as shipped), manga
  editing, pagination.
