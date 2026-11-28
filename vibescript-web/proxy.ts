import { NextRequest, NextResponse } from 'next/server';
import createIntlMiddleware from 'next-intl/middleware';
import { getToken } from 'next-auth/jwt';

const locales = ['vi', 'en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'pt', 'ru'];

const intlMiddleware = createIntlMiddleware({
    locales,
    defaultLocale: 'vi',
});

// Danh sách các route yêu cầu xác thực
const protectedPaths = ['/generator/radio', '/library', '/admin'];

export default async function proxy(req: NextRequest) {
    const pathname = req.nextUrl.pathname;

    // Kiểm tra xem pathname hiện tại có thuộc các route cần bảo vệ hay không
    const isProtected = protectedPaths.some((path) => {
        const regex = new RegExp(`^(?:/(?:vi|en|zh|ja|ko|fr|de|es|pt|ru))?${path}(?:/.*)?$`);
        return regex.test(pathname);
    });

    if (isProtected) {
        const secret = process.env.NEXTAUTH_SECRET;
        if (!secret) {
            throw new Error("NEXTAUTH_SECRET is missing in environment variables");
        }

        const token = await getToken({
            req,
            secret,
        });

        if (!token) {
            // Xác định locale từ URL hoặc fallback sang 'vi'
            const segments = pathname.split('/').filter(Boolean);
            const locale = locales.includes(segments[0]) ? segments[0] : 'vi';

            const loginUrl = new URL(`/${locale}/login`, req.url);
            loginUrl.searchParams.set('callbackUrl', req.nextUrl.pathname);
            return NextResponse.redirect(loginUrl);
        }
    }

    return intlMiddleware(req);
}

export { proxy };

export const config = {
    // Bỏ qua các đường dẫn hệ thống để không làm lỗi web (api, static files, favicon...)
    matcher: ['/((?!api|_next|.*\\..*).*)'],
};
