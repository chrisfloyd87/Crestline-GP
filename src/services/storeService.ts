import type { User } from 'firebase/auth';
import type { StoreItemId } from '../types';

export interface CheckoutResponse {
  ok: boolean;
  mode: 'stripe' | 'sandbox';
  itemId: StoreItemId;
  receiptId?: string;
  checkoutUrl?: string;
  message: string;
}

/**
 * Initiates a Pro Shop checkout on the Wave Run GP server.
 * When STRIPE_SECRET_KEY is configured on the server, returns a hosted Stripe Checkout URL;
 * otherwise returns an instant verified sandbox receipt so monetization flows can be tested end-to-end.
 */
export async function checkoutStoreItem(
  itemId: StoreItemId,
  user: User | null
): Promise<CheckoutResponse> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (user) {
    try {
      const token = await user.getIdToken();
      headers.Authorization = `Bearer ${token}`;
    } catch {
      // Proceed as guest sandbox checkout if token fetch fails
    }
  }

  const res = await fetch('/api/store/checkout', {
    method: 'POST',
    headers,
    body: JSON.stringify({ itemId }),
  });

  const data = (await res.json()) as Partial<CheckoutResponse> & { error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error ?? `Checkout failed (${res.status})`);
  }

  return {
    ok: true,
    mode: data.mode === 'stripe' ? 'stripe' : 'sandbox',
    itemId,
    receiptId: data.receiptId,
    checkoutUrl: data.checkoutUrl,
    message: data.message ?? 'Purchase complete!',
  };
}
