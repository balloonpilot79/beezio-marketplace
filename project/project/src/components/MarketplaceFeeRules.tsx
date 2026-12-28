import { MARKETPLACE_V4_FEE_COPY, MARKETPLACE_V4_REFERRAL_COPY } from '../../shared/marketplaceOrderV4';
import { DEFAULT_BEEZIO_PLATFORM_FEE_MIN, MARKETPLACE_PLATFORM_FEE as fee } from '../../shared/beezioFee';
import { MARKETPLACE_PROCESSING_FIXED_USD, MARKETPLACE_PROCESSING_RATE } from '../../shared/customerPrice';
import {
  BUYER_REFERRER_REWARD_USD, MICRO_REFERRAL_MAX_ASK_USD, MICRO_REFERRAL_PER_SLOT_USD,
  REFERRER_BONUS_THRESHOLD, REFERRER_BONUS_UNDER_THRESHOLD, REFERRER_BONUS_AT_OR_ABOVE_THRESHOLD,
} from '../../shared/referralBonus';
import { formatCurrency } from '../utils/pricing';

export function MarketplaceReferralRules() {
  return <div className="space-y-2">
    {import.meta.env.VITE_MARKETPLACE_ORDER_PRICING_V4 === 'true' && <><p>{MARKETPLACE_V4_REFERRAL_COPY}</p><p><strong>Earlier item-priced orders retain their applicable terms:</strong></p></>}
    <p>A qualifying seller referrer and affiliate referrer each earn {formatCurrency(MICRO_REFERRAL_PER_SLOT_USD)} on asks up to ${MICRO_REFERRAL_MAX_ASK_USD}, {formatCurrency(REFERRER_BONUS_UNDER_THRESHOLD)} above ${MICRO_REFERRAL_MAX_ASK_USD} through ${REFERRER_BONUS_THRESHOLD}, and {formatCurrency(REFERRER_BONUS_AT_OR_ABOVE_THRESHOLD)} above ${REFERRER_BONUS_THRESHOLD}, per eligible item.</p>
    <p>The shopper’s referrer earns {formatCurrency(BUYER_REFERRER_REWARD_USD)} per qualifying item, funded from the Beezio fee. The shopper pays the same price.</p>
  </div>;
}

export default function MarketplaceFeeRules() {
  return <div className="space-y-2">
    {import.meta.env.VITE_MARKETPLACE_ORDER_PRICING_V4 === 'true' && <><p>{MARKETPLACE_V4_FEE_COPY}</p><p><strong>Earlier item-priced orders:</strong></p></>}
    <p>The older item-priced Beezio platform fee is based on the seller ask per item.</p>
    <ul className="list-disc space-y-1 pl-5">
      <li>For positive asks through {formatCurrency(fee.microAskMax)}, the fee is {formatCurrency(DEFAULT_BEEZIO_PLATFORM_FEE_MIN)}.</li>
      <li>Above {formatCurrency(fee.microAskMax)} through {formatCurrency(fee.percentAskMax)}, round {fee.rate * 100}% of the ask to cents. Use at least {formatCurrency(fee.baseFloor)} and at most {formatCurrency(fee.baseCap)} for that amount. Add {formatCurrency(fee.perItemCharge)}, apply a {formatCurrency(DEFAULT_BEEZIO_PLATFORM_FEE_MIN)} minimum, then add {formatCurrency(fee.standardTierIncrease)}.</li>
      <li>Above {formatCurrency(fee.percentAskMax)}, charge $1 per {formatCurrency(fee.largeAskIncrement)} of seller ask, rounding partial increments up, plus {formatCurrency(fee.perItemCharge)}.</li>
    </ul>
    <p>The payment processing allowance is {(MARKETPLACE_PROCESSING_RATE * 100).toFixed(2)}% of the estimated charge including tax, plus {formatCurrency(MARKETPLACE_PROCESSING_FIXED_USD)}, rounded up to the cent. Checkout uses the applicable tax. The allowance is a Beezio estimate and the payment processor’s actual fee is recorded separately when available.</p>
  </div>;
}
