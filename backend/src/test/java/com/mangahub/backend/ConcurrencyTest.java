// package com.mangahub.backend;

// import static org.assertj.core.api.Assertions.assertThat;

// import java.math.BigDecimal;
// import java.time.LocalDate;
// import java.time.LocalDateTime;
// import java.util.ArrayList;
// import java.util.List;
// import java.util.UUID;
// import java.util.concurrent.Callable;
// import java.util.concurrent.CountDownLatch;
// import java.util.concurrent.ExecutorService;
// import java.util.concurrent.Executors;
// import java.util.concurrent.Future;
// import java.util.function.IntFunction;

// import org.junit.jupiter.api.Test;
// import org.springframework.beans.factory.annotation.Autowired;
// import org.springframework.boot.test.context.SpringBootTest;
// import org.springframework.test.context.ActiveProfiles;
// import org.springframework.test.context.DynamicPropertyRegistry;
// import org.springframework.test.context.DynamicPropertySource;
// import org.testcontainers.junit.jupiter.Container;
// import org.testcontainers.junit.jupiter.Testcontainers;
// import org.testcontainers.mysql.MySQLContainer;

// import com.mangahub.backend.dto.request.AddCartItemRequest;
// import com.mangahub.backend.dto.request.OrderCreateRequest;
// import com.mangahub.backend.dto.request.OrderPayRequest;
// import com.mangahub.backend.dto.response.OrderResponse;
// import com.mangahub.backend.enums.FlashSaleStatus;
// import com.mangahub.backend.enums.OrderStatus;
// import com.mangahub.backend.enums.PaymentMethod;
// import com.mangahub.backend.enums.UserRole;
// import com.mangahub.backend.exception.AppException;
// import com.mangahub.backend.model.*;
// import com.mangahub.backend.repository.*;
// import com.mangahub.backend.service.CartService;
// import com.mangahub.backend.service.OrderService;

// // NOTE: no @Transactional on this class. Every thread must run a REAL transaction and commit.
// @Testcontainers
// @SpringBootTest
// @ActiveProfiles("test")   // replaces the hardcoded "dev" profile, so the admin/admin seeder doesn't run
// class ConcurrencyTest {

//     @Container
//     static MySQLContainer mysql = new MySQLContainer("mysql:8.4");

//     @DynamicPropertySource
//     static void props(DynamicPropertyRegistry r) {
//         r.add("spring.datasource.url", mysql::getJdbcUrl);
//         r.add("spring.datasource.username", mysql::getUsername);
//         r.add("spring.datasource.password", mysql::getPassword);
//         r.add("spring.jpa.hibernate.ddl-auto", () -> "create-drop");
//         r.add("spring.datasource.hikari.maximum-pool-size", () -> "30"); // default 10 would hide collisions
//         r.add("app.jwt.secret", () -> "test-secret-test-secret-test-secret-test-secret-1234");
//         r.add("app.jwt.expiration-ms", () -> "86400000");
//     }

//     @Autowired OrderService orderService;
//     @Autowired CartService cartService;
//     @Autowired UserRepository userRepository;
//     @Autowired MangaRepository mangaRepository;
//     @Autowired FlashSaleRepository flashSaleRepository;
//     @Autowired FlashSaleItemRepository flashSaleItemRepository;
//     @Autowired OrderRepository orderRepository;
//     @Autowired CartRepository cartRepository;
//     @Autowired CartItemRepository cartItemRepository;

//     // ------------------------------------------------------------------ scenarios

//     // 1. 20 buyers, 5 units left: exactly 5 may win.
//     @Test
//     void manyBuyersForLastUnits_neverOversell() throws Exception {
//         FlashSaleItem item = seedItem(5);
//         List<User> buyers = new ArrayList<>();
//         List<Order> orders = new ArrayList<>();
//         for (int i = 0; i < 20; i++) {
//             User buyer = seedCustomer();
//             buyers.add(buyer);
//             orders.add(seedPendingOrder(buyer, item, 1));
//         }

//         List<Outcome> outcomes = fireAtOnce(20, i -> () ->
//                 orderService.confirmPayment(buyers.get(i).getId(), orders.get(i).getId(), payRequest()));

//         assertOnlyBusinessFailures(outcomes);
//         assertThat(okCount(outcomes)).isEqualTo(5);
//         assertThat(stockOf(item)).isZero();
//         long confirmed = orders.stream()
//                 .filter(o -> orderRepository.findById(o.getId()).orElseThrow().getStatus() == OrderStatus.CONFIRMED)
//                 .count();
//         assertThat(confirmed).isEqualTo(5);
//     }

//     // 2. Double click on "Pay": the same order paid 10 times -> charged once.
//     @Test
//     void doubleClickOnPay_deductsStockOnce() throws Exception {
//         FlashSaleItem item = seedItem(10);
//         User buyer = seedCustomer();
//         Order order = seedPendingOrder(buyer, item, 3);

//         List<Outcome> outcomes = fireAtOnce(10, i -> () ->
//                 orderService.confirmPayment(buyer.getId(), order.getId(), payRequest()));

//         assertOnlyBusinessFailures(outcomes);
//         assertThat(okCount(outcomes)).isEqualTo(1);
//         assertThat(stockOf(item)).isEqualTo(7);
//     }

//     // 3. Cancelling a paid order gives the stock back (not concurrent, plain logic check).
//     @Test
//     void cancelPaidOrder_returnsStock() {
//         FlashSaleItem item = seedItem(10);
//         User buyer = seedCustomer();
//         Order order = seedPendingOrder(buyer, item, 4);

//         orderService.confirmPayment(buyer.getId(), order.getId(), payRequest());
//         assertThat(stockOf(item)).isEqualTo(6);

//         orderService.cancelOrder(buyer.getId(), order.getId());
//         assertThat(stockOf(item)).isEqualTo(10);
//     }

//     // 4. Double click on "Checkout": 10 requests, ONE order, same id in every response.
//     @Test
//     void doubleClickOnCheckout_createsOneOrder() throws Exception {
//         FlashSaleItem item = seedItem(50);
//         User buyer = seedCustomer();
//         Cart cart = Cart.builder().user(buyer).build();
//         cart.getItems().add(CartItem.builder()
//                 .cart(cart).manga(item.getManga()).flashSaleItem(item)
//                 .quantity(2).reservedUntil(LocalDateTime.now().plusMinutes(10))
//                 .build());
//         cartRepository.save(cart);

//         List<Outcome> outcomes = fireAtOnce(10, i -> () ->
//                 orderService.checkout(buyer.getId(), new OrderCreateRequest()));

//         assertOnlyBusinessFailures(outcomes);
//         assertThat(outcomes).allMatch(Outcome::ok);   // every click got an answer
//         long distinctIds = outcomes.stream()
//                 .map(o -> ((OrderResponse) o.value()).getId()).distinct().count();
//         assertThat(distinctIds).isEqualTo(1);
//         assertThat(orderRepository.findByCustomerIdAndStatus(buyer.getId(), OrderStatus.PENDING)).hasSize(1);
//     }

//     // 5. 20 buyers add the last 5 units to their carts: only 5 reservations allowed.
//     @Test
//     void manyBuyersAddToCart_neverReserveMoreThanStock() throws Exception {
//         FlashSaleItem item = seedItem(5);
//         List<User> buyers = new ArrayList<>();
//         for (int i = 0; i < 20; i++) buyers.add(seedCustomer());

//         List<Outcome> outcomes = fireAtOnce(20, i -> () ->
//                 cartService.addItem(buyers.get(i).getId(),
//                         new AddCartItemRequest(item.getManga().getId(), 1, item.getId())));

//         assertOnlyBusinessFailures(outcomes);
//         assertThat(okCount(outcomes)).isEqualTo(5);
//         assertThat(cartItemRepository.countReservedFlashSaleStock(item.getId(), LocalDateTime.now())).isEqualTo(5);
//     }

//     // ------------------------------------------------------------------ concurrency helper

//     record Outcome(Object value, Throwable error) {
//         boolean ok() { return error == null; }
//     }

//     /** Runs n tasks on n threads that all start at the same instant. */
//     private List<Outcome> fireAtOnce(int n, IntFunction<Callable<Object>> taskFactory) throws Exception {
//         ExecutorService pool = Executors.newFixedThreadPool(n);
//         CountDownLatch ready = new CountDownLatch(n);   // threads tell us "I'm at the gate"
//         CountDownLatch go = new CountDownLatch(1);      // we open the gate once

//         List<Future<Outcome>> futures = new ArrayList<>();
//         for (int i = 0; i < n; i++) {
//             Callable<Object> task = taskFactory.apply(i);
//             futures.add(pool.submit(() -> {
//                 ready.countDown();
//                 go.await();
//                 try {
//                     return new Outcome(task.call(), null);
//                 } catch (Throwable t) {
//                     return new Outcome(null, t);
//                 }
//             }));
//         }
//         ready.await();
//         go.countDown();

//         List<Outcome> results = new ArrayList<>();
//         for (Future<Outcome> f : futures) results.add(f.get());
//         pool.shutdown();
//         return results;
//     }

//     // Business rejections (AppException) are expected. Anything else (deadlock, SQL error) fails the test.
//     private void assertOnlyBusinessFailures(List<Outcome> outcomes) {
//         assertThat(outcomes).filteredOn(o -> !o.ok())
//                 .allSatisfy(o -> assertThat(o.error()).isInstanceOf(AppException.class));
//     }

//     private long okCount(List<Outcome> outcomes) {
//         return outcomes.stream().filter(Outcome::ok).count();
//     }

//     private int stockOf(FlashSaleItem item) {
//         return flashSaleItemRepository.findById(item.getId()).orElseThrow().getStockQuantity();
//     }

//     // ------------------------------------------------------------------ seed helpers

//     private String unique(String prefix) { return prefix + "-" + UUID.randomUUID(); }

//     private User seedCustomer() {
//         return userRepository.save(User.builder()
//                 .fullName("buyer").email(unique("buyer") + "@test.com").password("x").build());
//     }

//     private FlashSaleItem seedItem(int stock) {
//         User admin = userRepository.save(User.builder()
//                 .fullName("admin").email(unique("admin") + "@test.com").password("x").role(UserRole.ADMIN).build());
//         Manga manga = mangaRepository.save(Manga.builder()
//                 .title("Test manga").author("Author").basePrice(new BigDecimal("200.00")).build());
//         FlashSale sale = flashSaleRepository.save(FlashSale.builder()
//                 .name(unique("sale"))                         // unique + max 50 chars
//                 .startDate(LocalDate.now().minusDays(1))
//                 .endDate(LocalDate.now().plusDays(1))
//                 .status(FlashSaleStatus.ACTIVE)
//                 .user(admin).build());
//         return flashSaleItemRepository.save(FlashSaleItem.builder()
//                 .flashSale(sale).manga(manga)
//                 .discountedPrice(new BigDecimal("150.00")).stockQuantity(stock).build());
//     }

//     private Order seedPendingOrder(User customer, FlashSaleItem item, int qty) {
//         BigDecimal subtotal = new BigDecimal("150.00").multiply(BigDecimal.valueOf(qty));
//         Order order = Order.builder()
//                 .customer(customer).status(OrderStatus.PENDING).totalAmount(subtotal).build();
//         order.addItem(OrderItem.builder()
//                 .manga(item.getManga()).flashSaleItem(item).mangaTitle("Test manga")
//                 .quantity(qty).originalPrice(new BigDecimal("200.00"))
//                 .unitPrice(new BigDecimal("150.00")).subtotal(subtotal).build());
//         return orderRepository.save(order);
//     }

//     private OrderPayRequest payRequest() {
//         return OrderPayRequest.builder().shippingAddress("1 Test St").paymentMethod(PaymentMethod.COD).build();
//     }
// }