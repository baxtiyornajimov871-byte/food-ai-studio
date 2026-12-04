import { describe, expect, it } from 'vitest';
import { countCompletedItemsToday } from '../src/components/staff/StationKdsView';
import type { Order } from '../src/types/food';

function makeOrder(partial: Partial<Order>): Order {
  return {
    id: partial.id || 'ord_1',
    restaurantId: 'rest_1',
    ownerUid: 'owner_1',
    staffUids: [],
    orderNumber: 'A001',
    source: 'KASSA',
    orderType: 'dine_in',
    customerName: 'Mehmon',
    status: 'completed',
    paymentMethod: 'cash',
    paymentStatus: 'paid',
    subtotal: 35000,
    discountAmount: 0,
    total: 35000,
    paidAmount: 35000,
    idempotencyKey: 'idem_1',
    items: [],
    ...partial,
  };
}

describe('Faza 1: KDS bugungi tayyor taomlar hisobi', () => {
  it('faqat bugun yakunlangan va bekor qilinmagan buyurtma taomlarini sanaydi', () => {
    const now = new Date(2026, 11, 4, 14, 30, 0).getTime();
    const todayDoneMs = new Date(2026, 11, 4, 10, 0, 0).getTime();
    const yesterdayDoneMs = new Date(2026, 11, 3, 22, 0, 0).getTime();

    const orders: Order[] = [
      makeOrder({
        id: 'ord_today',
        items: [
          {
            productId: 'p1',
            name: 'Lavash',
            categoryId: 'c1',
            qty: 1,
            unitPrice: 30000,
            modifiers: [],
            stages: [],
            stageIndex: 0,
            started: true,
            done: true,
            completedAt: todayDoneMs,
          },
          {
            productId: 'p2',
            name: 'Burger',
            categoryId: 'c1',
            qty: 1,
            unitPrice: 35000,
            modifiers: [],
            stages: [],
            stageIndex: 0,
            started: false,
            done: false,
          },
        ],
      }),
      makeOrder({
        id: 'ord_yesterday',
        createdAt: yesterdayDoneMs,
        updatedAt: yesterdayDoneMs,
        items: [
          {
            productId: 'p3',
            name: 'Pitsa',
            categoryId: 'c1',
            qty: 1,
            unitPrice: 60000,
            modifiers: [],
            stages: [],
            stageIndex: 0,
            started: true,
            done: true,
            completedAt: yesterdayDoneMs,
          },
        ],
      }),
      makeOrder({
        id: 'ord_cancelled',
        status: 'cancelled',
        items: [
          {
            productId: 'p4',
            name: 'Hot-dog',
            categoryId: 'c1',
            qty: 1,
            unitPrice: 20000,
            modifiers: [],
            stages: [],
            stageIndex: 0,
            started: true,
            done: true,
            completedAt: todayDoneMs,
          },
        ],
      }),
    ];

    expect(countCompletedItemsToday(orders, now)).toBe(1);
  });
});
