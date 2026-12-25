import { getRequestConfig } from 'next-intl/server';

export const locales = ['vi', 'en', 'zh', 'ja', 'ko', 'fr', 'de', 'es', 'pt', 'ru'];

function deepMerge(base: Record<string, unknown>, override: Record<string, unknown>): Record<string, unknown> {
    const result: Record<string, unknown> = { ...base };
    for (const key of Object.keys(override)) {
        const bVal = base[key];
        const oVal = override[key];
        if (
            bVal && oVal &&
            typeof bVal === 'object' && !Array.isArray(bVal) &&
            typeof oVal === 'object' && !Array.isArray(oVal)
        ) {
            result[key] = deepMerge(bVal as Record<string, unknown>, oVal as Record<string, unknown>);
        } else {
            result[key] = oVal;
        }
    }
    return result;
}

export default getRequestConfig(async (context: any) => {
    // Lấy locale từ context (hỗ trợ cả bản cũ lẫn bản mới của next-intl)
    let locale = context.locale;

    // Nếu dùng phiên bản next-intl mới, biến có thể nằm ở requestLocale
    if (!locale && context.requestLocale) {
        locale = await context.requestLocale;
    }

    // Ép về mặc định là 'vi' nếu hệ thống truyền vào undefined, loại bỏ hoàn toàn nguy cơ 404
    const validLocale = locales.includes(locale) ? locale : 'vi';
    const enMessages = (await import('./messages/en.json')).default;
    const localeMessages = validLocale === 'en'
        ? enMessages
        : (await import(`./messages/${validLocale}.json`)).default;

    return {
        locale: validLocale,
        messages: validLocale === 'en' ? enMessages : deepMerge(enMessages, localeMessages)
    };
});