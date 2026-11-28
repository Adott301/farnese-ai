import NextAuth, { DefaultSession, DefaultUser } from 'next-auth';
import { JWT } from 'next-auth/jwt';

declare module 'next-auth' {
    interface Session {
        user: {
            id: string;
            role?: string;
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
        token?: string;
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
        accessToken?: string;
        exp?: number;
        hasAcceptedTerms?: boolean;
        preferredLanguage?: string | null;
        referralSource?: string | null;
        surveyCompleted?: boolean;
        onboardingCompleted?: boolean;
    }
}
