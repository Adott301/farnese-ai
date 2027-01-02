import { handleUnauthorized401 } from './handleUnauthorized';

export function parseRetryAfterSeconds(res: Response, fallback = 60): number {
    const raw = res.headers.get('Retry-After');
    if (!raw) return fallback;
    const parsed = Number.parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export async function readApiErrorWithCreditCheck(
    res: Response,
    fallback: string,
    notifyInsufficientCredits: (message?: string) => void,
    formatRateLimited?: (seconds: number) => string
): Promise<string> {
    let message = fallback;
    let isInsufficient = false;
    let isRateLimited = res.status === 429;

    const text = await res.text().catch(() => '');
    if (text) {
        try {
            const parsed = JSON.parse(text) as { code?: string; message?: string };
            if (parsed?.code === 'INSUFFICIENT_CREDITS') {
                isInsufficient = true;
            }
            if (parsed?.code === 'RATE_LIMITED') {
                isRateLimited = true;
            }
            if (typeof parsed?.message === 'string' && parsed.message) {
                message = parsed.message;
            }
        } catch {
            message = text;
        }
    }

    if (res.status === 401) {
        handleUnauthorized401(401);
        return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
    }

    if (isRateLimited) {
        const seconds = parseRetryAfterSeconds(res, 60);
        if (formatRateLimited) {
            return formatRateLimited(seconds);
        }
        return message || `Bạn đang thao tác quá nhanh. Thử lại sau ${seconds} giây.`;
    }

    if (
        isInsufficient ||
        res.status === 402 ||
        res.status === 403 ||
        (res.status === 400 && /hết lượt|credit/i.test(message))
    ) {
        notifyInsufficientCredits(message);
    }

    return message;
}
