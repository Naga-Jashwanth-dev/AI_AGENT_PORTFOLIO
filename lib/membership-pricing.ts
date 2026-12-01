import type { MembershipPlanView, PaidBillingInterval } from '@/lib/membership-types'

export function getMembershipIntervalPrice(
  plan: Pick<MembershipPlanView, 'monthlyPrice' | 'yearlyPrice'>,
  interval: PaidBillingInterval,
) {
  if (interval === 'monthly') return plan.monthlyPrice
  if (interval === 'yearly') return plan.yearlyPrice
  return plan.monthlyPrice === null ? null : Math.round(plan.monthlyPrice * 300) / 100
}
