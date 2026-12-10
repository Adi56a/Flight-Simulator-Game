/**
 * MonetizationService abstraction for fair, cosmetic-only monetization & opt-in ads.
 *
 * Replace the mock implementations inside each method with your production SDK:
 * - Ads: Google AdSense for Games (H5 Games Ads), Poki SDK, CrazyGames SDK, or GameDistribution SDK.
 * - Payments: Stripe Checkout, Paddle, or Web Store billing API.
 *
 * Rules enforced here:
 * 1. NEVER show forced ads during active flight.
 * 2. Rewarded ads are strictly player opt-in (e.g., double mission reward or continue after crash).
 * 3. Interstitials are optional, shown only between sessions, and throttled to <= 1 every 5 minutes.
 * 4. Shop items are COSMETIC ONLY — never pay-to-win.
 */

export interface AdResult {
  completed: boolean;
  provider: string;
}

export interface PurchaseResult {
  success: boolean;
  itemId: string;
  transactionId?: string;
}

const INTERSTITIAL_COOLDOWN_MS = 5 * 60 * 1000; // 5 minutes

class MonetizationServiceImpl {
  private lastInterstitialAt = 0;

  /**
   * Shows an opt-in rewarded ad (e.g., "Watch ad to double mission reward" or "Continue after crash").
   */
  public async showRewardedAd(
    placement: 'double_reward' | 'crash_continue',
    onProgress?: (percent: number) => void
  ): Promise<AdResult> {
    // TODO: Plug in real H5 Games / Portal Rewarded Ad SDK here:
    // Example (Google AdSense H5 Games Ads):
    // adBreak({ type: 'reward', name: placement, beforeReward: (showAdFn) => showAdFn(), adViewed: () => resolve({ completed: true }) });

    // Clean short simulated preview (1.8s) so player can test the opt-in flow smoothly
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      await new Promise((r) => setTimeout(r, 140));
      onProgress?.(Math.round((i / steps) * 100));
    }
    return { completed: true, provider: `mock-rewarded:${placement}` };
  }

  /**
   * Optional between-session interstitial ad, capped at once every 5 minutes.
   */
  public async showInterstitial(): Promise<AdResult> {
    const now = Date.now();
    if (now - this.lastInterstitialAt < INTERSTITIAL_COOLDOWN_MS) {
      return { completed: false, provider: 'throttled' };
    }
    this.lastInterstitialAt = now;

    // TODO: Plug in real Interstitial Ad SDK here (only called between sessions, never mid-flight).
    return { completed: true, provider: 'mock-interstitial-skipped' };
  }

  /**
   * Cosmetic-only purchase hook.
   */
  public async purchase(itemId: string): Promise<PurchaseResult> {
    // TODO: Plug in real Payment Provider (Stripe / Paddle / Store Billing) here.
    await new Promise((r) => setTimeout(r, 220));
    return {
      success: true,
      itemId,
      transactionId: `demo_tx_${Date.now().toString(36)}`,
    };
  }
}

export const monetizationService = new MonetizationServiceImpl();
