import { getRequestConfig } from 'next-intl/server';

export const locales = ['vi', 'en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'pt', 'ru'];

export default getRequestConfig(async (context: any) => {
    // Lấy locale từ context (hỗ trợ cả bản cũ lẫn bản mới của next-intl)
    let locale = context.locale;

    // Nếu dùng phiên bản next-intl mới, biến có thể nằm ở requestLocale
    if (!locale && context.requestLocale) {
        locale = await context.requestLocale;
    }

    // Ép về mặc định là 'vi' nếu hệ thống truyền vào undefined, loại bỏ hoàn toàn nguy cơ 404
    const validLocale = locales.includes(locale) ? locale : 'vi';

    return {
        locale: validLocale,
        messages: (await import(`./messages/${validLocale}.json`)).default
    };
});