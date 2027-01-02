import { NextRequest, NextResponse } from 'next/server';
import createIntlMiddleware from 'next-intl/middleware';
import { getToken } from 'next-auth/jwt';

const locales = ['vi', 'en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'pt', 'ru'];

const intlMiddleware = createIntlMiddleware({
    locales,
    defaultLocale: 'vi',
});

// Danh sách các route yêu cầu xác thực
const protectedPaths = ['/generator', '/generator/radio', '/studio', '/library', '/chat', '/profile', '/admin'];

export default async function proxy(req: NextRequest) {
    const pathname = req.nextUrl.pathname;

    const localePattern = `(?:${locales.join('|')})`;
    const segments = pathname.split('/').filter(Boolean);
    const locale = locales.includes(segments[0]) ? segments[0] : 'vi';

    const isAdminRoute = new RegExp(`^(?:/${localePattern})?/admin(?:/.*)?$`).test(pathname);
    const isOnboardingTermsRoute = new RegExp(`^(?:/${localePattern})?/onboarding/terms(?:/.*)?$`).test(pathname);
    const isLoginRoute = new RegExp(`^(?:/${localePattern})?/login(?:/.*)?$`).test(pathname);

    // Kiểm tra xem pathname hiện tại có thuộc các route cần bảo vệ hay không
    const isProtected = protectedPaths.some((path) => {
        const regex = new RegExp(`^(?:/${localePattern})?${path}(?:/.*)?$`);
        return regex.test(pathname);
    });

    const secret = process.env.NEXTAUTH_SECRET;
    if (!secret) {
        throw new Error("NEXTAUTH_SECRET is missing in environment variables");
    }

    const token = await getToken({
        req,
        secret,
    });

    if (isProtected && !token) {
        const loginUrl = new URL(`/${locale}/login`, req.url);
        loginUrl.searchParams.set('callbackUrl', req.nextUrl.pathname);
        return NextResponse.redirect(loginUrl);
    }

    if (token) {
        // Bắt buộc xác nhận điều khoản Onboarding: chặn bypass trên mọi route trừ /onboarding/terms và /login
        if (token.hasAcceptedTerms === false && !isOnboardingTermsRoute && !isLoginRoute) {
            return NextResponse.redirect(new URL(`/${locale}/onboarding/terms`, req.url));
        }

        // Bảo vệ khu vực Admin: Chặn hoàn toàn nếu role không phải Admin
        if (isAdminRoute && String(token.role ?? '').toLowerCase() !== 'admin') {
            return NextResponse.redirect(new URL(`/${locale}`, req.url));
        }
    }

    return intlMiddleware(req);
}

export { proxy };

export const config = {
    // Bỏ qua các đường dẫn hệ thống để không làm lỗi web (api, static files, favicon...)
    matcher: ['/((?!api|_next|.*\\..*).*)'],
};
