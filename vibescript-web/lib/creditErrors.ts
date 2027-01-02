import { handleUnauthorized401 } from './handleUnauthorized';

export async function readApiErrorWithCreditCheck(
    res: Response,
    fallback: string,
    notifyInsufficientCredits: (message?: string) => void
): Promise<string> {
    let message = fallback;
    let isInsufficient = false;

    const text = await res.text().catch(() => '');
    if (text) {
        try {
            const parsed = JSON.parse(text) as { code?: string; message?: string };
            if (parsed?.code === 'INSUFFICIENT_CREDITS') {
                isInsufficient = true;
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
