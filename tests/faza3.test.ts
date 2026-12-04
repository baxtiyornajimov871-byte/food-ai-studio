import { describe, expect, it } from 'vitest';
import {
  StateMachineError,
  validateStatusAndPaymentUpdate,
} from '../src/server/orderStateMachine';

describe('Faza 3: Buyurtma holat mashinasi va to‘lov nazorati (K5)', () => {
  it('qonuniy holat o‘tishlariga ruxsat beradi va noqonuniy o‘tishlarni 409 bilan rad etadi', () => {
    const ok1 = validateStatusAndPaymentUpdate({
      currentStatus: 'new',
      currentPaymentStatus: 'unpaid',
      currentPaymentMethod: 'cash',
      currentPaidAmount: 0,
      orderTotal: 50000,
      body: { status: 'accepted' },
      actorRole: 'restaurant_admin',
    });
    expect(ok1.nextStatus).toBe('accepted');

    expect(() =>
      validateStatusAndPaymentUpdate({
        currentStatus: 'new',
        currentPaymentStatus: 'unpaid',
        currentPaymentMethod: 'cash',
        currentPaidAmount: 0,
        orderTotal: 50000,
        body: { status: 'completed' },
        actorRole: 'restaurant_admin',
      }),
    ).toThrowError(StateMachineError);

    try {
      validateStatusAndPaymentUpdate({
        currentStatus: 'new',
        currentPaymentStatus: 'unpaid',
        currentPaymentMethod: 'cash',
        currentPaidAmount: 0,
        orderTotal: 50000,
        body: { status: 'served' },
        actorRole: 'restaurant_admin',
      });
    } catch (e) {
      expect((e as StateMachineError).statusCode).toBe(409);
    }
  });

  it('terminal buyurtmani (completed/cancelled) reopen siz o‘zgartirishni bloklaydi', () => {
    try {
      validateStatusAndPaymentUpdate({
        currentStatus: 'completed',
        currentPaymentStatus: 'paid',
        currentPaymentMethod: 'cash',
        currentPaidAmount: 50000,
        orderTotal: 50000,
        body: { status: 'ready' },
        actorRole: 'restaurant_admin',
      });
      throw new Error('should have thrown');
    } catch (e) {
      expect((e as StateMachineError).statusCode).toBe(409);
    }

    // Staff cannot reopen
    try {
      validateStatusAndPaymentUpdate({
        currentStatus: 'completed',
        currentPaymentStatus: 'paid',
        currentPaymentMethod: 'cash',
        currentPaidAmount: 50000,
        orderTotal: 50000,
        body: { reopen: true },
        actorRole: 'staff',
      });
      throw new Error('should have thrown');
    } catch (e) {
      expect((e as StateMachineError).statusCode).toBe(403);
    }

    // Owner can reopen completed -> ready
    const reopened = validateStatusAndPaymentUpdate({
      currentStatus: 'completed',
      currentPaymentStatus: 'paid',
      currentPaymentMethod: 'cash',
      currentPaidAmount: 50000,
      orderTotal: 50000,
      body: { reopen: true },
      actorRole: 'restaurant_admin',
    });
    expect(reopened.nextStatus).toBe('ready');
    expect(reopened.isReopen).toBe(true);
  });

  it('to‘lov summasi chegarasi va paymentStatus mosligini qat’iy tekshiradi', () => {
    // paidAmount > total -> 400
    expect(() =>
      validateStatusAndPaymentUpdate({
        currentStatus: 'ready',
        currentPaymentStatus: 'unpaid',
        currentPaymentMethod: 'cash',
        currentPaidAmount: 0,
        orderTotal: 50000,
        body: { paymentStatus: 'paid', paidAmount: 90000 },
        actorRole: 'restaurant_admin',
      }),
    ).toThrow(/50000/);

    // partial with 0 or full -> 400
    expect(() =>
      validateStatusAndPaymentUpdate({
        currentStatus: 'ready',
        currentPaymentStatus: 'unpaid',
        currentPaymentMethod: 'cash',
        currentPaidAmount: 0,
        orderTotal: 50000,
        body: { paymentStatus: 'partial', paidAmount: 50000 },
        actorRole: 'restaurant_admin',
      }),
    ).toThrow(/Qisman/);

    // paid with less than total -> 400
    expect(() =>
      validateStatusAndPaymentUpdate({
        currentStatus: 'ready',
        currentPaymentStatus: 'unpaid',
        currentPaymentMethod: 'cash',
        currentPaidAmount: 0,
        orderTotal: 50000,
        body: { paymentStatus: 'paid', paidAmount: 20000 },
        actorRole: 'restaurant_admin',
      }),
    ).toThrow(/teng/);

    // duplicate double-click on paid -> paymentChanged = false
    const repeat = validateStatusAndPaymentUpdate({
      currentStatus: 'ready',
      currentPaymentStatus: 'paid',
      currentPaymentMethod: 'card',
      currentPaidAmount: 50000,
      orderTotal: 50000,
      body: { paymentStatus: 'paid', paymentMethod: 'card', paidAmount: 50000 },
      actorRole: 'restaurant_admin',
    });
    expect(repeat.paymentChanged).toBe(false);
    expect(repeat.paymentDelta).toBe(0);
  });
});
