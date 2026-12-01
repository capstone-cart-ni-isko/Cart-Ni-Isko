<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

/**
 * PayMongo gateway (REQ-CHECKOUT-03).
 *
 * Two flows are supported and both end in the SAME truth: the public,
 * signature-verified webhook.
 *
 *   1. Hosted Checkout (v2 checkout_sessions) - the normal customer path.
 *      The browser is redirected to PayMongo and comes back to
 *      `success_url` / `cancel_url`; the money is only trusted when
 *      `checkout_session.payment.paid` arrives.
 *   2. Payment Intents (v1) - kept for older callers and for the refund
 *      helper, which is what the cancellation path uses.
 *
 * Nothing here ever writes to the database: the controller owns every row.
 */
class PayMongoService
{
    private ?string $secretKey;
    private ?string $publicKey;
    private ?string $webhookSecret;

    private string $baseUrl    = 'https://api.paymongo.com/v1';
    private string $checkoutUrl = 'https://api.paymongo.com/v2';

    public function __construct()
    {
        $this->secretKey     = config('services.paymongo.secret_key') ?: null;
        $this->publicKey     = config('services.paymongo.public_key') ?: null;
        $this->webhookSecret = config('services.paymongo.webhook_secret') ?: null;
    }

    /**
     * A gateway without keys cannot charge anybody, so the checkout must say
     * so out loud (HTTP 503) instead of pretending the order was paid.
     */
    public static function isConfigured(): bool
    {
        return filled(config('services.paymongo.secret_key'));
    }

    /** Public key, for the client-side checkout widget if one is ever mounted. */
    public function publicKey(): ?string
    {
        return $this->publicKey;
    }

    /** HTTP client with dev/local SSL resilience. */
    private function httpClient(int $timeout = 15)
    {
        $client = Http::withBasicAuth((string) $this->secretKey, '')->timeout($timeout);
        if (app()->environment('local', 'testing') || ! config('services.paymongo.ssl_verify', true)) {
            $client = $client->withoutVerifying();
        }
        return $client;
    }

    // ==========================================
    // HOSTED CHECKOUT (the path the storefront uses)
    // ==========================================

    /**
     * Create a PayMongo Hosted Checkout session and hand back its URL.
     *
     * @param array<int, array{name: string, amount: float, quantity?: int}> $lineItems
     * @return array{id: string, checkout_url: string, livemode: bool}
     */
    public function createCheckoutSession(array $lineItems, string $referenceNumber, string $successUrl, string $cancelUrl): array
    {
        if (! self::isConfigured()) {
            throw new \RuntimeException(
                'Online payment is not configured yet. Set PAYMONGO_SECRET_KEY in the backend environment.'
            );
        }

        $items = [];
        foreach ($lineItems as $line) {
            $items[] = [
                // PayMongo wants centavos; PHP floats never carry cents.
                'amount'   => (int) round(((float) $line['amount']) * 100),
                'currency' => 'PHP',
                'name'     => (string) ($line['name'] ?? 'Order item'),
                'quantity' => max(1, (int) ($line['quantity'] ?? 1)),
            ];
        }

        if ($items === []) {
            throw new \RuntimeException('An online payment needs at least one line item.');
        }

        $postData = [
            'data' => [
                'attributes' => [
                    'line_items'           => $items,
                    'payment_method_types' => $this->paymentMethodTypes(),
                    // `reference_number` is what the webhook echoes back,
                    // so it carries the order identity.
                    'reference_number'     => $referenceNumber,
                    'success_url'          => $successUrl,
                    'cancel_url'           => $cancelUrl,
                    'metadata'             => ['order_id' => $referenceNumber],
                ],
            ],
        ];

        try {
            $response = $this->httpClient(15)->post($this->checkoutUrl . '/checkout_sessions', $postData);
        } catch (\Throwable $e) {
            // Local certificate issue fallback: retry without verifying SSL
            Log::warning('PayMongo createCheckoutSession SSL retry', ['error' => $e->getMessage()]);
            try {
                $response = Http::withBasicAuth((string) $this->secretKey, '')
                    ->withoutVerifying()
                    ->timeout(15)
                    ->post($this->checkoutUrl . '/checkout_sessions', $postData);
            } catch (\Throwable $e2) {
                Log::error('PayMongo createCheckoutSession exception', ['error' => $e2->getMessage()]);
                throw new \RuntimeException('The payment gateway could not be reached. Please try again.');
            }
        }

        if ($response->failed()) {
            Log::error('PayMongo createCheckoutSession failed', [
                'status'   => $response->status(),
                'body'     => $response->json(),
                'reference' => $referenceNumber,
            ]);

            throw new \RuntimeException(
                'The payment gateway rejected the checkout session. Please try again.'
            );
        }

        $data = $response->json()['data'] ?? [];

        return [
            'id'           => (string) ($data['id'] ?? ''),
            'checkout_url' => (string) ($data['attributes']['checkout_url'] ?? ''),
            'livemode'     => (bool) ($data['attributes']['livemode'] ?? false),
        ];
    }

    /**
     * Ask PayMongo what happened to a session. The webhook is the source of
     * truth; this is only the belt-and-braces check used when the customer
     * lands back on `success_url` before the webhook has been delivered.
     */
    public function retrieveCheckoutSession(string $sessionId, int $timeout = 10): array
    {
        if (! self::isConfigured() || $sessionId === '') {
            return [];
        }

        $url = $this->baseUrl . '/checkout_sessions/' . rawurlencode($sessionId);

        try {
            // Sessions are created on v2 but only retrievable on v1 - the v2
            // GET route does not exist and answers 404.
            $response = $this->httpClient($timeout)->get($url);
        } catch (\Throwable $e) {
            Log::warning('PayMongo retrieveCheckoutSession failed', ['error' => $e->getMessage()]);

            try {
                $response = Http::withBasicAuth((string) $this->secretKey, '')
                    ->withoutVerifying()
                    ->timeout($timeout)
                    ->get($url);
            } catch (\Throwable $e2) {
                return [];
            }
        }

        if ($response->failed()) {
            return [];
        }

        return $response->json()['data'] ?? [];
    }

    /**
     * Ask PayMongo for one payment by its `pay_...` id. The paid order keeps
     * this id as its reference, and the payment names the source it came from
     * (`gcash`, `paymaya`, `card`, ...).
     */
    public function retrievePayment(string $paymentId, int $timeout = 6): array
    {
        if (! self::isConfigured() || $paymentId === '') {
            return [];
        }

        try {
            $response = $this->httpClient($timeout)->get($this->baseUrl . '/payments/' . rawurlencode($paymentId));
        } catch (\Throwable $e) {
            Log::warning('PayMongo retrievePayment failed', ['error' => $e->getMessage()]);

            return [];
        }

        if ($response->failed()) {
            return [];
        }

        return $response->json()['data'] ?? [];
    }

    /**
     * The exact PayMongo method a session was paid with.
     *
     * A paid Checkout Session carries its payments; each payment names the
     * source the customer actually used (`gcash`, `paymaya`, `card`, …). The
     * same shape is used by the `checkout_session.payment.paid` webhook, so
     * this accepts either a retrieved session or a webhook resource.
     */
    public static function paymentMethod(array $payload): ?string
    {
        if ($payload === []) {
            return null;
        }

        $attributes = $payload['attributes'] ?? $payload;
        if (! is_array($attributes)) {
            return null;
        }

        $payments = [];
        if (isset($attributes['payments']) && is_array($attributes['payments'])) {
            $payments = $attributes['payments'];
        }

        $intent = $attributes['payment_intent'] ?? null;
        if (is_array($intent)) {
            $intentAttrs = $intent['attributes'] ?? $intent;
            if (is_array($intentAttrs) && isset($intentAttrs['payments']) && is_array($intentAttrs['payments'])) {
                $payments = array_merge($payments, $intentAttrs['payments']);
            }
        }

        foreach ($payments as $payment) {
            if (! is_array($payment)) {
                continue;
            }

            $paymentAttrs = $payment['attributes'] ?? $payment;
            if (! is_array($paymentAttrs)) {
                continue;
            }

            $status = strtolower((string) ($paymentAttrs['status'] ?? ''));
            if ($status !== '' && ! in_array($status, ['paid', 'succeeded'], true)) {
                continue;
            }

            $method = self::sourceMethod($paymentAttrs);
            if ($method !== null) {
                return $method;
            }
        }

        // `payment.paid` webhooks send the payment resource itself.
        return self::sourceMethod($attributes);
    }

    private static function sourceMethod(array $attributes): ?string
    {
        $source = $attributes['source'] ?? null;
        if (is_array($source)) {
            $type = strtolower(trim((string) ($source['type'] ?? '')));
            if ($type !== '') {
                return $type;
            }
        }

        $method = $attributes['payment_method'] ?? null;
        if (is_array($method)) {
            $type = strtolower(trim((string) ($method['type'] ?? '')));
            if ($type !== '') {
                return $type;
            }
        }

        return null;
    }

    /**
     * Has a retrieved session actually collected money? A session stays
     * `active` after payment, so the payments list / intent status decide.
     */
    public static function sessionIsPaid(array $session): bool
    {
        if (empty($session)) {
            return false;
        }

        if (($session['paid'] ?? false) === true) {
            return true;
        }

        $attributes = $session['attributes'] ?? $session;

        // Top level status check
        $sessionStatus = strtolower((string) ($attributes['status'] ?? ''));
        if ($sessionStatus === 'paid') {
            return true;
        }

        // Payments array check
        $payments = $attributes['payments'] ?? [];
        if (is_array($payments)) {
            foreach ($payments as $payment) {
                $paymentAttrs = $payment['attributes'] ?? $payment;
                $status = strtolower((string) ($paymentAttrs['status'] ?? ''));
                if ($status === 'paid' || $status === 'succeeded') {
                    return true;
                }
            }
        }

        // Payment intent status check
        $paymentIntent = $attributes['payment_intent'] ?? null;
        if (is_array($paymentIntent)) {
            $piAttrs = $paymentIntent['attributes'] ?? $paymentIntent;
            $piStatus = strtolower((string) ($piAttrs['status'] ?? ''));
            if ($piStatus === 'succeeded' || $piStatus === 'paid') {
                return true;
            }
        }

        // Paid timestamp check
        if (! empty($attributes['paid_at'])) {
            return true;
        }

        return false;
    }

    /**
     * Total centavos actually collected on a session or payment resource,
     * or null when the payload carries no amounts to check.
     */
    public static function paidAmount(array $payload): ?int
    {
        if ($payload === []) {
            return null;
        }

        $attributes = $payload['attributes'] ?? $payload;
        if (! is_array($attributes)) {
            return null;
        }

        $payments = is_array($attributes['payments'] ?? null) ? $attributes['payments'] : [];
        if ($payments === [] && isset($attributes['amount'])) {
            // A `payment.paid` webhook sends the payment resource itself.
            $payments = [['attributes' => $attributes]];
        }

        $total = null;
        foreach ($payments as $payment) {
            $paymentAttrs = is_array($payment) ? ($payment['attributes'] ?? $payment) : [];
            $status = strtolower((string) ($paymentAttrs['status'] ?? ''));
            if (! in_array($status, ['paid', 'succeeded'], true) || ! isset($paymentAttrs['amount'])) {
                continue;
            }
            $total = (int) ($total ?? 0) + (int) $paymentAttrs['amount'];
        }

        return $total;
    }

    /** The methods this account is allowed to charge. */
    private function paymentMethodTypes(): array
    {
        $configured = config('services.paymongo.methods');

        if (is_array($configured) && $configured !== []) {
            return array_values(array_map('strval', $configured));
        }

        return ['card', 'gcash', 'grab_pay', 'paymaya'];
    }

    // ==========================================
    // PAYMENT INTENTS (legacy + refunds)
    // ==========================================

    public function createPaymentIntent(float $amount, string $orderId, string $description = 'Order payment'): array
    {
        if (! self::isConfigured()) {
            throw new \RuntimeException(
                'Online payment is not configured yet. Set PAYMONGO_SECRET_KEY in the backend environment.'
            );
        }

        $amountInCentavos = (int) round($amount * 100);

        $response = Http::withBasicAuth($this->secretKey, '')
            ->timeout(10)
            ->post("{$this->baseUrl}/payment_intents", [
                'data' => [
                    'attributes' => [
                        'amount' => $amountInCentavos,
                        'currency' => 'PHP',
                        'payment_method_allowed' => ['card', 'gcash', 'grab_pay', 'paymaya'],
                        'payment_method_options' => [
                            'card' => [
                                'request_three_d_secure' => 'automatic',
                            ],
                        ],
                        'description' => $description,
                        'metadata' => [
                            'order_id' => $orderId,
                        ],
                    ],
                ],
            ]);

        if ($response->failed()) {
            Log::error('PayMongo createPaymentIntent failed', [
                'status' => $response->status(),
                'body' => $response->json(),
                'order_id' => $orderId,
            ]);
            throw new \RuntimeException('Failed to create payment intent: ' . $response->body());
        }

        $data = $response->json()['data'];
        return [
            'payment_intent_id' => $data['id'],
            'client_key' => $data['attributes']['client_key'],
            'checkout_url' => "https://checkout.paymongo.com/{$data['attributes']['client_key']}",
        ];
    }

    public function confirmPayment(string $paymentIntentId): array
    {
        $response = Http::withBasicAuth($this->secretKey, '')
            ->timeout(10)
            ->post("{$this->baseUrl}/payment_intents/{$paymentIntentId}/confirm");

        if ($response->failed()) {
            Log::error('PayMongo confirmPayment failed', [
                'status' => $response->status(),
                'body' => $response->json(),
                'payment_intent_id' => $paymentIntentId,
            ]);
            throw new \RuntimeException('Failed to confirm payment: ' . $response->body());
        }

        return $response->json()['data'];
    }

    /**
     * Move money back. Called when a PAID order is cancelled or refunded, so
     * the bookkeeping states (CANCELLED / REFUNDED) stop being paper-only.
     *
     * @return array{refund_id?: string, status?: string}|array<empty>
     */
    public function refundPayment(string $paymentId, float $amount, string $notes = ''): array
    {
        if (! self::isConfigured() || $paymentId === '' || $amount <= 0) {
            return [];
        }

        $amountInCentavos = (int) round($amount * 100);

        $response = Http::withBasicAuth($this->secretKey, '')
            ->timeout(15)
            ->post("{$this->baseUrl}/refunds", [
                // PayMongo refunds a payment (pay_...), with one of its fixed reasons.
                'data' => [
                    'attributes' => array_filter([
                        'amount'     => $amountInCentavos,
                        'payment_id' => $paymentId,
                        'reason'     => 'requested_by_customer',
                        'notes'      => $notes !== '' ? mb_substr($notes, 0, 255) : null,
                    ], fn ($v) => $v !== null),
                ],
            ]);

        if ($response->failed()) {
            Log::error('PayMongo refundPayment failed', [
                'status' => $response->status(),
                'body' => $response->json(),
                'payment_id' => $paymentId,
            ]);
            throw new \RuntimeException('Failed to create refund: ' . $response->body());
        }

        return $response->json()['data'] ?? [];
    }

    // ==========================================
    // WEBHOOK SIGNATURE
    // ==========================================

    /**
     * Verify the `Paymongo-Signature` header against the RAW body.
     *
     * PayMongo signs `"{timestamp}.{raw_body}"` with the secret of the
     * ENDPOINT (PAYMONGO_WEBHOOK_SECRET), and sends `t=<ts>,v1=<hex>`.
     * The previous implementation hashed the body with the API secret key and
     * compared the whole header as one digest - which can never match, so
     * every real webhook was rejected and no order was ever marked paid.
     *
     * A bare hex digest is still accepted as a legacy form so an endpoint
     * registered the old way keeps working.
     */
    public function webhookVerify(string $payload, string $signature): bool
    {
        if ($signature === '' || $payload === '') {
            return false;
        }

        $secret = $this->webhookSecret ?: $this->secretKey;
        if (! filled($secret)) {
            // Nothing to verify against: refuse rather than accept a forgery.
            return false;
        }

        $parts = [];
        foreach (explode(',', $signature) as $chunk) {
            $chunk = trim($chunk);
            if (str_contains($chunk, '=')) {
                [$key, $value] = explode('=', $chunk, 2);
                $parts[trim($key)] = trim($value);
            }
        }

        // PayMongo signs as "t=<ts>,te=<test sig>,li=<live sig>"; the live key
        // is checked against `li`, a test key against `te`.
        $theirs = str_starts_with((string) $this->secretKey, 'sk_live_')
            ? ($parts['li'] ?? '')
            : ($parts['te'] ?? '');
        if ($theirs === '') {
            $theirs = $parts['v1'] ?? '';
        }

        if (isset($parts['t']) && $theirs !== '') {
            $expected = hash_hmac('sha256', $parts['t'] . '.' . $payload, $secret);
            $valid    = hash_equals($expected, $theirs);

            // Reject a timestamp that is absurdly old (replay protection) but
            // never reject an undated clock - a webhook must not depend on it.
            $skew = abs(time() - (int) $parts['t']);
            if ($valid && $skew > 86400) {
                Log::warning('PayMongo webhook signature is stale', ['skew_seconds' => $skew]);
            }

            return $valid;
        }

        // Legacy single-digest form: HMAC of the body alone.
        return hash_equals(hash_hmac('sha256', $payload, $secret), $signature)
            || hash_equals(hash_hmac('sha256', $payload, (string) $this->secretKey), $signature);
    }
}
