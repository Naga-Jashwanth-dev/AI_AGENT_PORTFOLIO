import { z } from 'zod'

export const razorpayCheckoutSchema = z.object({
  planCode: z.enum(['GO', 'PRO', 'PREMIUM']),
  billingInterval: z.enum(['monthly', 'quarterly', 'yearly']),
}).strict()
