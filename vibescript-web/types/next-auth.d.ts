import NextAuth, { DefaultSession, DefaultUser } from 'next-auth';
import { JWT } from 'next-auth/jwt';

declare module 'next-auth' {
    interface Session {
        user: {
            id: string;
            role?: string;
            credits?: number;
            avatarUrl?: string | null;
            bio?: string | null;
            defaultVoiceId?: string | null;
            defaultMood?: string | null;
            hasAcceptedTerms?: boolean;
            preferredLanguage?: string | null;
            referralSource?: string | null;
            surveyCompleted?: boolean;
            onboardingCompleted?: boolean;
        } & DefaultSession['user'];
        accessToken?: string;
        expiresAt?: number;
    }

    interface User extends DefaultUser {
        role?: string;
        credits?: number;
        token?: string;
        accessToken?: string;
        avatarUrl?: string | null;
        bio?: string | null;
        defaultVoiceId?: string | null;
        defaultMood?: string | null;
        hasAcceptedTerms?: boolean;
        preferredLanguage?: string | null;
        referralSource?: string | null;
        surveyCompleted?: boolean;
        onboardingCompleted?: boolean;
    }
}

declare module 'next-auth/jwt' {
    interface JWT {
        id?: string;
        role?: string;
        credits?: number;
        accessToken?: string;
        avatarUrl?: string | null;
        bio?: string | null;
        defaultVoiceId?: string | null;
        defaultMood?: string | null;
        exp?: number;
        hasAcceptedTerms?: boolean;
        preferredLanguage?: string | null;
        referralSource?: string | null;
        surveyCompleted?: boolean;
        onboardingCompleted?: boolean;
    }
}
