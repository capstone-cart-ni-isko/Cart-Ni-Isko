<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;

/**
 * Remembers QR codes that were replaced by a newer one (a pickup or visit was
 * moved), so a scan of the old code can say so instead of "not found".
 * Only the fact is kept - never which order or customer it belonged to.
 */
class ReplacedQr
{
    private const TTL_DAYS = 30;

    public static function remember(?string $oldCode): void
    {
        $oldCode = trim((string) $oldCode);
        if ($oldCode === '') {
            return;
        }

        try {
            Cache::put(self::key($oldCode), true, now()->addDays(self::TTL_DAYS));
        } catch (\Throwable $e) {
            // A lost note only means the old code reads "not found" again.
        }
    }

    public static function wasReplaced(?string $code): bool
    {
        $code = trim((string) $code);

        try {
            return $code !== '' && Cache::has(self::key($code));
        } catch (\Throwable $e) {
            return false;
        }
    }

    public const MESSAGE = 'This QR code was replaced by a newer one when the booking was moved. '
        . 'Ask the customer to open their order and show the new QR code.';

    private static function key(string $code): string
    {
        return 'replaced_qr:' . hash('sha256', $code);
    }
}
