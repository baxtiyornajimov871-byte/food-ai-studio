# FOOD Security Specification (Phase 0)

## 1. Data Invariants
1. Every document ID (`restaurantId`, `orderId`, `tableId`, `productId`, `staffId`, etc.) must match `^[a-zA-Z0-9_\-]+$` and be at most 128 characters.
2. Public guests may read restaurant storefronts (`restaurants`), menu (`categories`, `products`, `workflows`), active tables (`tables`), and non-PII `orderTickets`, and may only create `orders` + `orderTickets` atomically with `status == 'new'`, `paymentStatus == 'unpaid'`, and `source in ['QR', 'ONLAYN']`.
3. Public guests can NEVER read `orders`, `customers`, `payments`, `staff`, `auditLogs`, or `restaurantAdmins`, preventing customer phone/name PII scraping.
4. `users` profiles are strictly owner-readable/writable (with `role` immutable by non-Super-Admin) and Super-Admin readable.
5. Every restaurant subcollection write checks parent `restaurants/{restaurantId}` ownership (`ownerUid == request.auth.uid` or verified `staffUids`) or Super Admin status (`request.auth.token.email == 'baxtiyornajimov871@gmail.com' && request.auth.token.email_verified == true`).
6. Terminal order states (`completed`, `cancelled`) block subsequent mutations by non-admin staff, and `createdAt` / `ownerUid` / `restaurantId` remain immutable after creation.
7. Every timestamp uses `request.time`.

## 2. The "Dirty Dozen" Payloads
1. **Identity Spoofing on User Create**: `{ "uid": "other_uid", "role": "super_admin" }` -> `PERMISSION_DENIED` (UID mismatch + self-assigned super_admin role blocked).
2. **Shadow Field Injection on Order Create**: Valid order payload + `{ "isPaidBypass": true }` -> `PERMISSION_DENIED` (`hasOnly` rejects ghost key).
3. **Public Order Status Forgery**: Guest creating order with `{ "status": "completed", "paymentStatus": "paid" }` -> `PERMISSION_DENIED`.
4. **Cross-Tenant Order Read**: Restaurant A owner attempting `list` or `get` on Restaurant B's `/orders` -> `PERMISSION_DENIED`.
5. **Unauthenticated PII Scrape**: Guest attempting `list` on `/restaurants/{id}/orders` or `/customers` -> `PERMISSION_DENIED`.
6. **Email Spoofing**: Token with `email: "baxtiyornajimov871@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
7. **Orphan Order Create**: Creating `/orders/{orderId}` without atomic `/orderTickets/{orderId}` in batch -> `PERMISSION_DENIED` (`existsAfter` fails).
8. **ID Poisoning**: Document ID of 500 characters or containing `/` / `$` -> `PERMISSION_DENIED` (`isValidId` fails).
9. **Terminal State Tampering**: Staff trying to revert a `completed` order back to `new` -> `PERMISSION_DENIED`.
10. **Immutable Field Modification**: Updating `ownerUid` or `createdAt` on an existing restaurant or order -> `PERMISSION_DENIED`.
11. **Timestamp Forgery**: Providing a past/future client timestamp instead of `request.time` -> `PERMISSION_DENIED`.
12. **Unbounded Array Exhaustion**: Submitting 100 items in `order.items` (limit 50) -> `PERMISSION_DENIED`.
