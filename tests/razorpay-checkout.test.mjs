import assert from 'node:assert/strict'
import test from 'node:test'
import { razorpayCheckoutSchema } from '../lib/membership-checkout-schema.ts'
import { isSameOriginRequest } from '../lib/membership-billing.ts'
import { resolveRazorpayCredentials } from '../lib/razorpay-credentials.ts'
import { getRazorpaySubscriptionTotalCount, toRazorpayMinorUnits } from '../lib/razorpay-pricing.ts'
import { getMembershipIntervalPrice } from '../lib/membership-pricing.ts'

function postRequest(url, headers = {}) {
  return new Request(url, { method: 'POST', headers })
}

test('accepts requests whose Origin matches the public forwarded host and protocol', () => {
  const request = postRequest('http://localhost:3000/api/membership/checkout', {
    origin: 'https://app.example.com',
    'x-forwarded-host': 'app.example.com, internal.example.com',
    'x-forwarded-proto': 'https, http',
  })

  assert.equal(isSameOriginRequest(request), true)
})

test('accepts a direct same-origin request', () => {
  const request = postRequest('https://app.example.com/api/membership/checkout', {
    origin: 'https://app.example.com',
    host: 'app.example.com',
  })

  assert.equal(isSameOriginRequest(request), true)
})

test('accepts the browser host when the proxy forwards an internal host', () => {
  const request = postRequest('http://localhost:3000/api/membership/checkout', {
    origin: 'https://app.example.com',
    'x-forwarded-host': 'internal.service:3000',
    'x-forwarded-proto': 'https',
    host: 'app.example.com',
  })

  assert.equal(isSameOriginRequest(request), true)
})

test('checks every forwarded host in the proxy chain', () => {
  const request = postRequest('http://localhost:3000/api/membership/checkout', {
    origin: 'https://app.example.com',
    'x-forwarded-host': 'internal.service:3000, app.example.com',
    'x-forwarded-proto': 'https',
    host: 'internal.service:3000',
  })

  assert.equal(isSameOriginRequest(request), true)
})

test('accepts browser-confirmed same-origin requests when the proxy rewrites the scheme', () => {
  const request = postRequest('http://localhost:3000/api/membership/checkout', {
    origin: 'https://app.example.com',
    'x-forwarded-host': 'internal.service:3000',
    'x-forwarded-proto': 'http',
    host: 'internal.service:3000',
    'sec-fetch-site': 'same-origin',
  })

  assert.equal(isSameOriginRequest(request), true)
})

test('does not accept a cross-site Origin based on Fetch Metadata', () => {
  const request = postRequest('https://app.example.com/api/membership/checkout', {
    origin: 'https://attacker.example',
    host: 'app.example.com',
    'x-forwarded-proto': 'https',
    'sec-fetch-site': 'cross-site',
  })

  assert.equal(isSameOriginRequest(request), false)
})

test('rejects cross-origin, malformed, and opaque Origin values', () => {
  for (const origin of ['https://attacker.example', 'not a URL', 'null']) {
    const request = postRequest('https://app.example.com/api/membership/checkout', {
      origin,
      host: 'app.example.com',
    })

    assert.equal(isSameOriginRequest(request), false, `expected ${origin} to be rejected`)
  }
})

test('rejects protocol mismatches even when the host matches', () => {
  const request = postRequest('http://localhost:3000/api/membership/checkout', {
    origin: 'http://app.example.com',
    'x-forwarded-host': 'app.example.com',
    'x-forwarded-proto': 'https',
  })

  assert.equal(isSameOriginRequest(request), false)
})

test('uses Fetch Metadata when Origin is absent', () => {
  assert.equal(isSameOriginRequest(postRequest('https://app.example.com/api/membership/checkout', {
    'sec-fetch-site': 'same-origin',
  })), true)
  assert.equal(isSameOriginRequest(postRequest('https://app.example.com/api/membership/checkout', {
    'sec-fetch-site': 'cross-site',
  })), false)
  assert.equal(isSameOriginRequest(postRequest('https://app.example.com/api/membership/checkout')), true)
})

test('accepts paid GO, PRO, and PREMIUM checkout selections but rejects FREE', () => {
  assert.equal(razorpayCheckoutSchema.safeParse({ planCode: 'GO', billingInterval: 'monthly' }).success, true)
  assert.equal(razorpayCheckoutSchema.safeParse({ planCode: 'PRO', billingInterval: 'monthly' }).success, true)
  assert.equal(razorpayCheckoutSchema.safeParse({ planCode: 'PREMIUM', billingInterval: 'yearly' }).success, true)
  assert.equal(razorpayCheckoutSchema.safeParse({ planCode: 'PRO', billingInterval: 'quarterly' }).success, true)
  assert.equal(razorpayCheckoutSchema.safeParse({ planCode: 'FREE', billingInterval: 'monthly' }).success, false)
  assert.equal(razorpayCheckoutSchema.safeParse({ planCode: 'PRO', billingInterval: 'weekly' }).success, false)
  assert.equal(razorpayCheckoutSchema.safeParse({ planCode: 'PRO', billingInterval: 'monthly', amount: 1 }).success, false)
})

test('prefers the complete secondary Razorpay key pair when configured', () => {
  assert.deepEqual(resolveRazorpayCredentials({
    RAZORPAY_KEY_ID: 'rzp_test_legacy',
    RAZORPAY_KEY_SECRET: 'legacy-secret',
    RAZORPAY_KEY_ID_2: 'rzp_test_current',
    RAZORPAY_KEY_SECRET_2: 'current-secret',
  }), {
    keyId: 'rzp_test_current',
    keySecret: 'current-secret',
  })
})

test('uses the primary Razorpay pair when no secondary pair is configured', () => {
  assert.deepEqual(resolveRazorpayCredentials({
    RAZORPAY_KEY_ID: 'rzp_test_primary',
    RAZORPAY_KEY_SECRET: 'primary-secret',
  }), {
    keyId: 'rzp_test_primary',
    keySecret: 'primary-secret',
  })
})

test('rejects an incomplete secondary pair instead of mixing key pairs', () => {
  assert.throws(() => resolveRazorpayCredentials({
    RAZORPAY_KEY_ID: 'rzp_test_primary',
    RAZORPAY_KEY_SECRET: 'primary-secret',
    RAZORPAY_KEY_ID_2: 'rzp_test_current',
  }), /credentials are incomplete/)
})

test('prices quarterly billing at three times the configured monthly amount', () => {
  assert.equal(getMembershipIntervalPrice({ monthlyPrice: 199, yearlyPrice: 2388 }, 'quarterly'), 597)
  assert.equal(getMembershipIntervalPrice({ monthlyPrice: 399, yearlyPrice: 4788 }, 'quarterly'), 1197)
  assert.equal(getMembershipIntervalPrice({ monthlyPrice: null, yearlyPrice: 2388 }, 'quarterly'), null)
})

test('caps recurring subscriptions at the 30-year UPI AutoPay mandate limit', () => {
  assert.equal(getRazorpaySubscriptionTotalCount('monthly'), 360)
  assert.equal(getRazorpaySubscriptionTotalCount('quarterly'), 120)
  assert.equal(getRazorpaySubscriptionTotalCount('yearly'), 30)
})

test('converts checkout prices into currency-specific minor units', () => {
  assert.equal(toRazorpayMinorUnits(199, 'INR'), 19900)
  assert.equal(toRazorpayMinorUnits(19.99, 'USD'), 1999)
  assert.equal(toRazorpayMinorUnits(199, 'JPY'), 199)
  assert.equal(toRazorpayMinorUnits(1.234, 'KWD'), 1234)
})

test('rejects prices that cannot be represented safely in minor units', () => {
  assert.equal(toRazorpayMinorUnits(1.001, 'INR'), null)
  assert.equal(toRazorpayMinorUnits(0, 'INR'), null)
  assert.equal(toRazorpayMinorUnits(-1, 'INR'), null)
  assert.equal(toRazorpayMinorUnits(Number.POSITIVE_INFINITY, 'INR'), null)
  assert.equal(toRazorpayMinorUnits(1, 'not-a-currency'), null)
})
