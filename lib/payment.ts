export interface PaymentOptions {
  amount: number
  currency: string
  customerName: string
  customerEmail: string
  customerPhone: string
  description: string
  campaignId?: string
  donationType?: string
  anonymous?: boolean
  recurring?: boolean
  message?: string
}

export interface PaymentResponse {
  success: boolean
  paymentId?: string
  orderId?: string
  error?: string
  cancelled?: boolean
}

export const loadRazorpayScript = (): Promise<boolean> => {
  return new Promise((resolve) => {
    if (typeof window !== 'undefined' && (window as Window & { Razorpay?: unknown }).Razorpay) {
      resolve(true)
      return
    }

    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

export const initializePayment = async (options: PaymentOptions): Promise<PaymentResponse> => {
  try {
    const scriptLoaded = await loadRazorpayScript()
    if (!scriptLoaded) {
      throw new Error('Failed to load Razorpay checkout')
    }

    const orderResponse = await fetch('/api/payments/create-order', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: options.amount,
        donorName: options.customerName,
        donorEmail: options.customerEmail,
        donorPhone: options.customerPhone,
        campaignId: options.campaignId,
        donationType: options.donationType,
        anonymous: options.anonymous,
        recurring: options.recurring,
        message: options.message,
      }),
    })

    const orderData = await orderResponse.json()
    if (!orderResponse.ok || !orderData.order?.id) {
      throw new Error(orderData.error || 'Failed to create order')
    }

    return await new Promise((resolve) => {
      let settled = false
      const finish = (result: PaymentResponse) => {
        if (settled) return
        settled = true
        resolve(result)
      }

      const razorpay = new (window as Window & { Razorpay: new (opts: unknown) => { open: () => void; on: (e: string, cb: (payload: { error?: { description?: string } }) => void) => void } }).Razorpay({
        key: orderData.keyId,
        amount: orderData.order.amount,
        currency: orderData.order.currency,
        name: 'Anshika Helping Hands Foundation',
        description: options.description,
        order_id: orderData.order.id,
        prefill: {
          name: options.customerName,
          email: options.customerEmail,
          contact: options.customerPhone,
        },
        theme: { color: '#f97316' },
        handler: async (response: { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string }) => {
          try {
            const verifyResponse = await fetch('/api/payments/verify', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                paymentId: response.razorpay_payment_id,
                orderId: response.razorpay_order_id,
                signature: response.razorpay_signature,
                transactionId: orderData.transactionId,
              }),
            })
            const verifyData = await verifyResponse.json()
            if (!verifyResponse.ok || !verifyData.success) {
              finish({ success: false, error: verifyData.error || 'Payment verification failed' })
              return
            }
            finish({
              success: true,
              paymentId: response.razorpay_payment_id,
              orderId: response.razorpay_order_id,
            })
          } catch {
            finish({ success: false, error: 'Payment verification failed' })
          }
        },
        modal: {
          ondismiss: () => {
            fetch('/api/payments/cancel', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId: orderData.order.id }),
            }).catch(() => undefined)
            finish({ success: false, cancelled: true, error: 'Payment cancelled' })
          },
        },
      })

      razorpay.on('payment.failed', (payload) => {
        finish({
          success: false,
          error: payload?.error?.description || 'Payment failed',
        })
      })

      razorpay.open()
    })
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Payment initialization failed',
    }
  }
}

export const formatAmount = (amount: number, currency: string = 'INR'): string => {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
  }).format(amount)
}

export const validateAmount = (amount: number): { valid: boolean; error?: string } => {
  if (amount < 100) {
    return { valid: false, error: 'Minimum donation amount is ₹100' }
  }
  if (amount > 1000000) {
    return { valid: false, error: 'Maximum donation amount is ₹10,00,000' }
  }
  return { valid: true }
}
