import { describe, expect, it } from 'vitest';
import {
  isValidIdempotencyKey,
  resolveDeliveryFee,
  validateAndPriceOrderItems,
  validateOrderContext,
  type CatalogCategory,
  type CatalogProduct,
  type CatalogTable,
} from '../src/server/pricing';

const categories: CatalogCategory[] = [
  { id: 'cat_active', restaurantId: 'r1', name: 'Burgerlar', active: true },
  { id: 'cat_hidden', restaurantId: 'r1', name: 'Yashirin', active: false },
];

const products: CatalogProduct[] = [
  {
    id: 'prod_burger',
    restaurantId: 'r1',
    categoryId: 'cat_active',
    name: 'Klassik Burger',
    price: 40000,
    discountPrice: 35000,
    prepMinutes: 12,
    active: true,
    available: true,
    isOrderable: true,
    maxProducibleCount: 5,
    modifiers: [
      { id: 'mod_cheese', name: 'Qo‘shimcha pishloq', price: 6000 },
      { id: 'mod_sauce', name: 'Sous', price: 3000 },
    ],
  },
  {
    id: 'prod_hidden_cat',
    restaurantId: 'r1',
    categoryId: 'cat_hidden',
    name: 'Maxfiy Taom',
    price: 50000,
    active: true,
    available: true,
    isOrderable: true,
    modifiers: [],
  },
];

const tables: CatalogTable[] = [
  { id: 'tbl_1', restaurantId: 'r1', number: '1', name: '1-stol', active: true },
  { id: 'tbl_2', restaurantId: 'r1', number: '2', name: '2-stol', active: false },
];

describe('Faza 2: Buyurtma narxi, konteksti va idempotency validatsiyasi', () => {
  it('mijoz yuborgan soxta narx va modifikator narxini inobatga olmaydi, faqat katalog narxini hisoblaydi', () => {
    const priced = validateAndPriceOrderItems({
      rawItems: [
        {
          productId: 'prod_burger',
          qty: 2,
          unitPrice: 1, // soxta narx
          modifiers: [{ id: 'mod_cheese', name: 'Soxta', price: -50000 }], // soxta manfiy narx
        },
      ],
      products,
      categories,
      allowStaffSource: false,
    });

    expect(priced.items[0].unitPrice).toBe(35000 + 6000);
    expect(priced.subtotal).toBe(82000);
    expect(priced.items[0].modifiers[0].price).toBe(6000);
  });

  it('katalogda yo‘q mahsulot yoki modifikatorni rad etadi', () => {
    expect(() =>
      validateAndPriceOrderItems({
        rawItems: [{ productId: 'prod_unknown', qty: 1, modifiers: [] }],
        products,
        categories,
        allowStaffSource: false,
      }),
    ).toThrow(/topilmadi/);

    expect(() =>
      validateAndPriceOrderItems({
        rawItems: [{ productId: 'prod_burger', qty: 1, modifiers: [{ id: 'mod_fake', price: 0 }] }],
        products,
        categories,
        allowStaffSource: false,
      }),
    ).toThrow(/qo‘shimcha/);
  });

  it('manfiy, kasr, NaN yoki limitdan oshgan miqdorni rad etadi', () => {
    for (const badQty of [0, -2, 1.5, Number.NaN, 100]) {
      expect(() =>
        validateAndPriceOrderItems({
          rawItems: [{ productId: 'prod_burger', qty: badQty, modifiers: [] }],
          products,
          categories,
          allowStaffSource: false,
        }),
      ).toThrow(/butun son/);
    }
  });

  it('ommaviy buyurtmada yashirin turkumni rad etadi', () => {
    expect(() =>
      validateAndPriceOrderItems({
        rawItems: [{ productId: 'prod_hidden_cat', qty: 1, modifiers: [] }],
        products,
        categories,
        allowStaffSource: false,
      }),
    ).toThrow(/yopiq/);
  });

  it('yopiq restoranda ommaviy buyurtmani rad etadi, lekin xodim buyurtmasiga ruxsat beradi', () => {
    expect(() =>
      validateOrderContext({
        allowStaffSource: false,
        restaurant: { isOpen: false, paused: false, deliveryFee: 15000 },
        body: { orderType: 'pickup', customerName: 'Ali', idempotencyKey: 'idem_123456' },
        tables,
      }),
    ).toThrow(/yopiq/);

    const staffCtx = validateOrderContext({
      allowStaffSource: true,
      restaurant: { isOpen: false, paused: false, deliveryFee: 15000 },
      body: { source: 'KASSA', orderType: 'pickup', customerName: 'Kassa' },
      tables,
    });
    expect(staffCtx.source).toBe('KASSA');
  });

  it('dine_in da faol stolni tekshiradi, pickup da stol talab qilmaydi, delivery da telefon/manzilni tekshiradi', () => {
    expect(() =>
      validateOrderContext({
        allowStaffSource: false,
        restaurant: { isOpen: true, paused: false },
        body: { orderType: 'dine_in', tableNumber: '2' },
        tables,
      }),
    ).toThrow(/faol emas/);

    expect(() =>
      validateOrderContext({
        allowStaffSource: false,
        restaurant: { isOpen: true, paused: false },
        body: { orderType: 'dine_in' },
        tables,
      }),
    ).toThrow(/faol stolni tanlang/);

    const pickupCtx = validateOrderContext({
      allowStaffSource: false,
      restaurant: { isOpen: true, paused: false },
      body: { orderType: 'pickup', customerName: 'Vali' },
      tables,
    });
    expect(pickupCtx.deliveryFee).toBe(0);
    expect(pickupCtx.tableId).toBeUndefined();

    expect(() =>
      validateOrderContext({
        allowStaffSource: false,
        restaurant: { isOpen: true, paused: false },
        body: { orderType: 'delivery', customerPhone: '123', deliveryAddress: 'Toshkent' },
        tables,
      }),
    ).toThrow(/telefon/i);

    const deliveryCtx = validateOrderContext({
      allowStaffSource: false,
      restaurant: { isOpen: true, paused: false, deliveryFee: 18000 },
      body: {
        orderType: 'delivery',
        customerPhone: '998901234567',
        deliveryAddress: 'Chilonzor 5-kvartal',
      },
      tables,
    });
    expect(deliveryCtx.deliveryFee).toBe(18000);
    expect(resolveDeliveryFee(undefined)).toBe(12000);
  });

  it('idempotencyKey formatini tekshiradi', () => {
    expect(isValidIdempotencyKey('idem_abc123')).toBe(true);
    expect(isValidIdempotencyKey('ab')).toBe(false);
    expect(isValidIdempotencyKey('bad key!')).toBe(false);

    expect(() =>
      validateOrderContext({
        allowStaffSource: false,
        restaurant: { isOpen: true, paused: false },
        body: { orderType: 'pickup', idempotencyKey: 'bad!' },
        tables,
      }),
    ).toThrow(/idempotencyKey/);
  });
});
