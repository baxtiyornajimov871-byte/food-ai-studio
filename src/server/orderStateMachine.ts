export type OrderStatusValue =
  | 'new'
  | 'accepted'
  | 'preparing'
  | 'ready'
  | 'served'
  | 'completed'
  | 'cancelled';

export type PaymentStatusValue = 'unpaid' | 'partial' | 'paid' | 'refunded';
export type PaymentMethodValue = 'cash' | 'card' | 'online';

export const VALID_ORDER_STATUSES: ReadonlySet<OrderStatusValue> = new Set([
  'new',
  'accepted',
  'preparing',
  'ready',
  'served',
  'completed',
  'cancelled',
]);

export const VALID_PAYMENT_STATUSES: ReadonlySet<PaymentStatusValue> = new Set([
  'unpaid',
  'partial',
  'paid',
  'refunded',
]);

export const VALID_PAYMENT_METHODS: ReadonlySet<PaymentMethodValue> = new Set([
  'cash',
  'card',
  'online',
]);

export const TERMINAL_ORDER_STATUSES: ReadonlySet<OrderStatusValue> = new Set([
  'completed',
  'cancelled',
]);

export const ALLOWED_STATUS_TRANSITIONS: Record<OrderStatusValue, readonly OrderStatusValue[]> = {
  new: ['accepted', 'cancelled'],
  accepted: ['preparing', 'ready', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['served', 'completed', 'cancelled'],
  served: ['completed'],
  completed: [],
  cancelled: [],
};

export class StateMachineError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function validateStatusAndPaymentUpdate(params: {
  currentStatus: string;
  currentPaymentStatus: string;
  currentPaymentMethod: string;
  currentPaidAmount: number;
  orderTotal: number;
  body: Record<string, unknown>;
  actorRole: 'super_admin' | 'restaurant_admin' | 'staff';
}): {
  nextStatus: OrderStatusValue;
  nextPaymentStatus: PaymentStatusValue;
  nextPaymentMethod: PaymentMethodValue;
  nextPaidAmount: number;
  isReopen: boolean;
  paymentChanged: boolean;
  paymentDelta: number;
} {
  const {
    currentStatus,
    currentPaymentStatus,
    currentPaymentMethod,
    currentPaidAmount,
    orderTotal,
    body,
    actorRole,
  } = params;

  if (!VALID_ORDER_STATUSES.has(currentStatus as OrderStatusValue)) {
    throw new StateMachineError(400, 'Joriy buyurtma holati noto‘g‘ri.');
  }
  const prevStatus = currentStatus as OrderStatusValue;
  const prevPayStatus = (
    VALID_PAYMENT_STATUSES.has(currentPaymentStatus as PaymentStatusValue)
      ? currentPaymentStatus
      : 'unpaid'
  ) as PaymentStatusValue;
  const prevPayMethod = (
    VALID_PAYMENT_METHODS.has(currentPaymentMethod as PaymentMethodValue)
      ? currentPaymentMethod
      : 'cash'
  ) as PaymentMethodValue;

  const isReopen = Boolean(body.reopen);

  if (TERMINAL_ORDER_STATUSES.has(prevStatus)) {
    if (!isReopen) {
      throw new StateMachineError(
        409,
        'Yakunlangan yoki bekor qilingan buyurtmani o‘zgartirib bo‘lmaydi.',
      );
    }
    if (actorRole !== 'super_admin' && actorRole !== 'restaurant_admin') {
      throw new StateMachineError(
        403,
        'Yakunlangan buyurtmani faqat restoran egasi yoki Super Admin qayta ochishi mumkin.',
      );
    }
  }

  let nextStatus: OrderStatusValue = prevStatus;
  if (body.status !== undefined) {
    const rawStatus = String(body.status);
    if (!VALID_ORDER_STATUSES.has(rawStatus as OrderStatusValue)) {
      throw new StateMachineError(400, `Noto‘g‘ri buyurtma holati: ${rawStatus}`);
    }
    nextStatus = rawStatus as OrderStatusValue;
  } else if (isReopen && TERMINAL_ORDER_STATUSES.has(prevStatus)) {
    nextStatus = prevStatus === 'completed' ? 'ready' : 'accepted';
  }

  if (TERMINAL_ORDER_STATUSES.has(prevStatus) && isReopen) {
    const allowedReopenTarget = prevStatus === 'completed' ? 'ready' : 'accepted';
    if (nextStatus !== allowedReopenTarget) {
      throw new StateMachineError(
        409,
        `Qayta ochish faqat "${allowedReopenTarget}" holatiga ruxsat etiladi.`,
      );
    }
  } else if (nextStatus !== prevStatus) {
    const allowedNext = ALLOWED_STATUS_TRANSITIONS[prevStatus] || [];
    if (!allowedNext.includes(nextStatus)) {
      throw new StateMachineError(
        409,
        `Buyurtma holatini "${prevStatus}" dan "${nextStatus}" ga o‘tkazish mumkin emas.`,
      );
    }
  }

  let nextPayMethod: PaymentMethodValue = prevPayMethod;
  if (body.paymentMethod !== undefined) {
    const rawMethod = String(body.paymentMethod);
    if (!VALID_PAYMENT_METHODS.has(rawMethod as PaymentMethodValue)) {
      throw new StateMachineError(400, `Noto‘g‘ri to‘lov usuli: ${rawMethod}`);
    }
    nextPayMethod = rawMethod as PaymentMethodValue;
  }

  const total = Math.max(0, Math.round(Number(orderTotal) || 0));
  const prevPaid = Math.max(0, Math.round(Number(currentPaidAmount) || 0));

  const hasPayStatusInput = body.paymentStatus !== undefined;
  const hasPaidAmountInput = body.paidAmount !== undefined;

  let nextPayStatus: PaymentStatusValue = prevPayStatus;
  if (hasPayStatusInput) {
    const rawPayStatus = String(body.paymentStatus);
    if (!VALID_PAYMENT_STATUSES.has(rawPayStatus as PaymentStatusValue)) {
      throw new StateMachineError(400, `Noto‘g‘ri to‘lov holati: ${rawPayStatus}`);
    }
    nextPayStatus = rawPayStatus as PaymentStatusValue;
  }

  let nextPaidAmount: number = prevPaid;
  if (hasPaidAmountInput) {
    const rawAmt = Number(body.paidAmount);
    if (!Number.isFinite(rawAmt) || rawAmt < 0 || rawAmt > total) {
      throw new StateMachineError(
        400,
        `To‘langan summa 0 dan ${total} so‘mgacha bo‘lishi kerak.`,
      );
    }
    nextPaidAmount = Math.round(rawAmt);
  } else if (hasPayStatusInput) {
    if (nextPayStatus === 'paid') nextPaidAmount = total;
    else if (nextPayStatus === 'unpaid' || nextPayStatus === 'refunded') nextPaidAmount = 0;
  }

  // Derive paymentStatus if only paidAmount was changed
  if (!hasPayStatusInput && hasPaidAmountInput) {
    if (nextPaidAmount === 0) nextPayStatus = 'unpaid';
    else if (nextPaidAmount < total) nextPayStatus = 'partial';
    else nextPayStatus = 'paid';
  }

  // Enforce strict consistency between paymentStatus and paidAmount
  if (hasPayStatusInput || hasPaidAmountInput) {
    if (nextPayStatus === 'unpaid' && nextPaidAmount !== 0) {
      throw new StateMachineError(400, 'To‘lanmagan buyurtma uchun summa 0 bo‘lishi kerak.');
    }
    if (nextPayStatus === 'refunded' && nextPaidAmount !== 0) {
      throw new StateMachineError(400, 'Qaytarilgan to‘lov uchun joriy summa 0 bo‘lishi kerak.');
    }
    if (nextPayStatus === 'partial') {
      if (total <= 0 || nextPaidAmount <= 0 || nextPaidAmount >= total) {
        throw new StateMachineError(
          400,
          'Qisman to‘lov summasi 0 dan katta va jami summadan kichik bo‘lishi kerak.',
        );
      }
    }
    if (nextPayStatus === 'paid' && nextPaidAmount < total) {
      throw new StateMachineError(
        400,
        'To‘langan holati uchun summa buyurtma summasiga teng bo‘lishi kerak.',
      );
    }
  }

  const paymentChanged =
    nextPayStatus !== prevPayStatus || nextPaidAmount !== prevPaid;
  const paymentDelta =
    nextPayStatus === 'refunded'
      ? prevPaid
      : Math.max(0, nextPaidAmount - prevPaid);

  return {
    nextStatus,
    nextPaymentStatus: nextPayStatus,
    nextPaymentMethod: nextPayMethod,
    nextPaidAmount,
    isReopen,
    paymentChanged,
    paymentDelta,
  };
}
