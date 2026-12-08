import crypto from 'crypto';
import Razorpay from 'razorpay';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { HTTP_STATUS } from '../../constants/index.js';

export function isRazorpayConfigured(): boolean {
  return Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
}

export function isPaymentMockMode(): boolean {
  return env.RAZORPAY_MOCK || !isRazorpayConfigured();
}

export function getRazorpayPublicKey(): string {
  if (isPaymentMockMode()) {
    return env.RAZORPAY_KEY_ID || 'rzp_test_mock';
  }
  return env.RAZORPAY_KEY_ID;
}

function getClient(): Razorpay {
  if (!isRazorpayConfigured()) {
    throw new AppError(
      'Razorpay is not configured. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET, or enable RAZORPAY_MOCK=true.',
      HTTP_STATUS.INTERNAL_SERVER_ERROR,
    );
  }
  return new Razorpay({
    key_id: env.RAZORPAY_KEY_ID,
    key_secret: env.RAZORPAY_KEY_SECRET,
  });
}

export async function createRazorpayOrder(input: {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<{ id: string; amount: number; currency: string; mock: boolean }> {
  if (isPaymentMockMode()) {
    return {
      id: `order_mock_${crypto.randomBytes(8).toString('hex')}`,
      amount: input.amountPaise,
      currency: 'INR',
      mock: true,
    };
  }

  const payload: {
    amount: number;
    currency: string;
    receipt: string;
    notes?: Record<string, string>;
  } = {
    amount: input.amountPaise,
    currency: 'INR',
    receipt: input.receipt.slice(0, 40),
  };
  if (input.notes) {
    payload.notes = input.notes;
  }

  const order = await getClient().orders.create(payload);

  return {
    id: String(order.id),
    amount: Number(order.amount),
    currency: String(order.currency),
    mock: false,
  };
}

export function verifyRazorpaySignature(input: {
  orderId: string;
  paymentId: string;
  signature: string;
  mock?: boolean;
}): boolean {
  if (input.mock || isPaymentMockMode()) {
    // Deterministic mock signature so the client and server stay in sync.
    const expected = crypto
      .createHmac('sha256', env.RAZORPAY_KEY_SECRET || 'mock_secret')
      .update(`${input.orderId}|${input.paymentId}`)
      .digest('hex');
    return expected === input.signature;
  }

  if (!env.RAZORPAY_KEY_SECRET) {
    return false;
  }

  const expected = crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET)
    .update(`${input.orderId}|${input.paymentId}`)
    .digest('hex');

  try {
    return crypto.timingSafeEqual(
      Buffer.from(expected, 'hex'),
      Buffer.from(input.signature, 'hex'),
    );
  } catch {
    return false;
  }
}

/** Build the mock payment signature the app should send after a simulated success. */
export function buildMockPaymentSignature(orderId: string, paymentId: string): string {
  return crypto
    .createHmac('sha256', env.RAZORPAY_KEY_SECRET || 'mock_secret')
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
}
