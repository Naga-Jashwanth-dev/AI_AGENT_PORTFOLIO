type Environment = Record<string, string | undefined>

export function resolveRazorpayCredentials(environment: Environment = process.env) {
  const secondaryKeyId = environment.RAZORPAY_KEY_ID_2
  const secondaryKeySecret = environment.RAZORPAY_KEY_SECRET_2

  if (secondaryKeyId || secondaryKeySecret) {
    if (!secondaryKeyId || !secondaryKeySecret) {
      throw new Error('Razorpay credentials are incomplete.')
    }

    return { keyId: secondaryKeyId, keySecret: secondaryKeySecret }
  }

  const keyId = environment.RAZORPAY_KEY_ID
  const keySecret = environment.RAZORPAY_KEY_SECRET
  if (!keyId || !keySecret) throw new Error('Razorpay credentials are not configured.')

  return { keyId, keySecret }
}
