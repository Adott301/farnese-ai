export interface UserOnboardingStatus {
    hasAcceptedTerms?: boolean;
    surveyCompleted?: boolean;
    onboardingCompleted?: boolean;
    useCase?: string | null;
    purposes?: string | null;
}

/**
 * Tính toán đường dẫn Onboarding kế tiếp cho người dùng dựa trên trạng thái các cờ:
 * - HasAcceptedTerms == false → /onboarding/terms
 * - HasAcceptedTerms == true && SurveyCompleted == false → /onboarding/info
 * - SurveyCompleted == true && OnboardingCompleted == false → /onboarding/usecase (hoặc /onboarding/purposes)
 * - OnboardingCompleted == true → /generator/radio
 */
export function getNextOnboardingRoute(user?: UserOnboardingStatus | null, locale = 'vi'): string {
    if (!user) return `/${locale}/login`;

    // Nếu đã hoàn thành Onboarding -> Vào thẳng Studio
    const isCompleted = Boolean(
        user.onboardingCompleted ?? (user as Record<string, unknown>).OnboardingCompleted
    );
    if (isCompleted) {
        return `/${locale}/generator/radio`;
    }

    // 1. Chưa đồng ý điều khoản
    if (user.hasAcceptedTerms === false) {
        return `/${locale}/onboarding/terms`;
    }

    // 2. Chưa hoàn thành khảo sát cơ bản (Tên, Ngôn ngữ, Nguồn)
    if (user.surveyCompleted === false) {
        return `/${locale}/onboarding/info`;
    }

    // 3. Chưa hoàn thành Onboarding (Nhu cầu / Mục đích)
    if (!user.useCase) {
        return `/${locale}/onboarding/usecase`;
    }
    return `/${locale}/onboarding/purposes`;
}

