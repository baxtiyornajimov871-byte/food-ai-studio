# Server mantig‘ini modullarga ajratish rejasi (Faza 0)

`server.ts` ichidagi asosiy biznes va xavfsizlik mantig‘ini birlik (unit) va integratsion testlar bilan qamrab olish uchun quyidagi alohida modullarga ajratish rejalashtirilgan:

1. **`src/server/pricing.ts` (Faza 2)**
   - Katalogdan mahsulot narxini (`price` / `discountPrice`) olish.
   - Modifikatorlarni `product.modifiers` ro‘yxatidan ID/nom bo‘yicha tekshirib narxlash (mijozdan kelgan narxni rad etish).
   - `deliveryFee` va `subtotal` / `total` ni serverda deterministik hisoblash.

2. **`src/server/orderStateMachine.ts` (Faza 3)**
   - Ruxsat etilgan status o‘tish jadvali (`new -> accepted -> preparing -> ready -> served -> completed | cancelled`).
   - Terminal holatlarni himoyalash va `paidAmount` / `paymentStatus` muvofiqligini hisoblash.

3. **`src/server/rateLimiter.ts` (Faza 4)**
   - Xotirada saqlanadigan sliding/fixed window rate limiter (`login`, `public/orders`, `public/complaints`, `staff/login`).
   - Ketma-ket xato loginlardan keyingi eksponensial bloklash va eskirgan yozuvlarni tozalash.

4. **`src/server/permissions.ts` (Faza 6)**
   - Xodim rollari (`kassir`, `oshxona`, `bar`, `razdasha`, `ofitsiant`) bo‘yicha ruxsat matritsasi.
   - Stansiya tegishliligi va aktivlik tekshiruvlari.

5. **`src/server/dto.ts` (Faza 5)**
   - Ommaviy API (`PublicRestaurantDto`, `PublicDisplayTicketDto`) va xodim operatsiyalari uchun xavfsiz DTO filtrlari.
