import { NextAuthOptions } from 'next-auth';
import CredentialsProvider from 'next-auth/providers/credentials';
import GoogleProvider from 'next-auth/providers/google';

export const authOptions: NextAuthOptions = {
    providers: [
        GoogleProvider({
            clientId: process.env.GOOGLE_CLIENT_ID || '',
            clientSecret: process.env.GOOGLE_CLIENT_SECRET || '',
        }),
        CredentialsProvider({
            name: 'Credentials',
            credentials: {
                email: { label: 'Email', type: 'email' },
                password: { label: 'Password', type: 'password' },
            },
            async authorize(credentials) {
                if (!credentials?.email || !credentials?.password) {
                    throw new Error('Vui lòng nhập đầy đủ Email và Mật khẩu.');
                }

                try {
                    const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                    const res = await fetch(`${backendUrl}/api/auth/login`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            email: credentials.email,
                            password: credentials.password,
                        }),
                    });

                    if (!res.ok) {
                        const errorData = await res.json().catch(() => null);
                        throw new Error(errorData?.message || 'Đăng nhập không thành công. Kiểm tra lại thông tin.');
                    }

                    const data = await res.json();
                    console.log('[NextAuth][authorize] Backend login response:', data);
                    const backendToken = data.token ?? data.Token ?? data.accessToken ?? data.AccessToken;
                    if (data && backendToken) {
                        return {
                            id: data.userId ?? data.UserId ?? data.id,
                            email: data.email ?? data.Email,
                            name: data.fullName ?? data.FullName ?? data.name,
                            role: data.role ?? data.Role ?? 'Free',
                            credits: Number(data.credits ?? data.Credits ?? 150),
                            token: backendToken,
                            accessToken: backendToken,
                            hasAcceptedTerms: Boolean(data.hasAcceptedTerms ?? data.HasAcceptedTerms ?? false),
                            preferredLanguage: data.preferredLanguage ?? data.PreferredLanguage ?? 'vi',
                            referralSource: data.referralSource ?? data.ReferralSource ?? null,
                            surveyCompleted: Boolean(data.surveyCompleted ?? data.SurveyCompleted ?? false),
                            onboardingCompleted: Boolean(data.onboardingCompleted ?? data.OnboardingCompleted ?? false),
                            avatarUrl: data.avatarUrl ?? data.AvatarUrl ?? null,
                            image: data.avatarUrl ?? data.AvatarUrl ?? undefined,
                            bio: data.bio ?? data.Bio ?? null,
                            defaultVoiceId: data.defaultVoiceId ?? data.DefaultVoiceId ?? null,
                            defaultMood: data.defaultMood ?? data.DefaultMood ?? null,
                        };
                    }

                    return null;
                } catch (err: unknown) {
                    const message = err instanceof Error ? err.message : 'Lỗi kết nối máy chủ.';
                    throw new Error(message);
                }
            },
        }),
    ],
    callbacks: {
        async signIn({ user, account, profile }) {
            console.log('[NextAuth][signIn callback] Triggered:', {
                user: { id: user?.id, email: user?.email, name: user?.name, image: user?.image },
                account: {
                    provider: account?.provider,
                    type: account?.type,
                    providerAccountId: account?.providerAccountId,
                },
                profile,
            });

            if (account?.provider === 'google') {
                try {
                    const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                    const googleProfile = profile as { sub?: string; name?: string; email?: string } | undefined;
                    const email = user.email || googleProfile?.email || '';
                    const fullName = user.name || googleProfile?.name || email.split('@')[0] || '';
                    const googleId = googleProfile?.sub || account.providerAccountId || user.id || '';

                    console.log(`[NextAuth][signIn] Calling backend google-login at: ${backendUrl}/api/auth/google-login for ${email}`);
                    const res = await fetch(`${backendUrl}/api/auth/google-login`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            email,
                            fullName,
                            googleId,
                        }),
                    });

                    if (!res.ok) {
                        const errBody = await res.text().catch(() => '');
                        console.error('[NextAuth][signIn] Backend google-login failed with status', res.status, errBody);
                        // Vẫn cho phép đăng nhập, không trả về false để tránh lỗi Access Denied
                        return true;
                    }

                    const data = await res.json();
                    console.log('[NextAuth][signIn] Backend google-login response:', data);

                    const backendToken = data?.token ?? data?.Token ?? data?.accessToken ?? data?.AccessToken;
                    if (data && backendToken) {
                        user.id = data.userId ?? data.UserId ?? data.id ?? user.id;
                        user.role = data.role ?? data.Role ?? 'Free';
                        user.credits = Number(data.credits ?? data.Credits ?? 150);
                        user.token = backendToken;
                        user.accessToken = backendToken;
                        user.hasAcceptedTerms = Boolean(data.hasAcceptedTerms ?? data.HasAcceptedTerms ?? false);
                        user.preferredLanguage = data.preferredLanguage ?? data.PreferredLanguage ?? 'vi';
                        user.referralSource = data.referralSource ?? data.ReferralSource ?? null;
                        user.surveyCompleted = Boolean(data.surveyCompleted ?? data.SurveyCompleted ?? false);
                        user.onboardingCompleted = Boolean(data.onboardingCompleted ?? data.OnboardingCompleted ?? false);
                        user.avatarUrl = data.avatarUrl ?? data.AvatarUrl ?? null;
                        if (user.avatarUrl) {
                            user.image = user.avatarUrl;
                        }
                        user.bio = data.bio ?? data.Bio ?? null;
                        user.defaultVoiceId = data.defaultVoiceId ?? data.DefaultVoiceId ?? null;
                        user.defaultMood = data.defaultMood ?? data.DefaultMood ?? null;
                    }
                } catch (error) {
                    console.error('[NextAuth][signIn] Error calling backend google-login:', error);
                    // Không trả về false khi có lỗi để tránh Access Denied
                }

                return true;
            }

            return true;
        },
        async jwt({ token, user, account, profile, trigger, session }) {
            console.log('JWT Callback - user:', user, ' token:', token);

            // Khi đăng nhập bằng Google OAuth, đồng bộ với backend để lấy JWT Token chính chủ nếu user chưa có accessToken
            if (account?.provider === 'google' && !(user?.accessToken || user?.token)) {
                try {
                    const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                    const googleProfile = profile as { sub?: string; name?: string; email?: string } | undefined;
                    const email = user?.email || googleProfile?.email || token.email || '';
                    const fullName = user?.name || googleProfile?.name || token.name || email.split('@')[0] || '';
                    const googleId = googleProfile?.sub || account.providerAccountId || user?.id || '';

                    console.log(`[NextAuth][jwt] Syncing google-login with backend at: ${backendUrl}/api/auth/google-login for ${email}`);
                    const res = await fetch(`${backendUrl}/api/auth/google-login`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({
                            email,
                            fullName,
                            googleId,
                        }),
                    });

                    if (res.ok) {
                        const data = await res.json();
                        console.log('[NextAuth][jwt] Backend google-login response:', data);
                        const backendToken = data.token ?? data.Token ?? data.accessToken ?? data.AccessToken;
                        if (backendToken) {
                            token.accessToken = backendToken;
                            if (user) {
                                user.accessToken = backendToken;
                                user.token = backendToken;
                            }
                            token.id = data.userId ?? data.UserId ?? data.id ?? token.id;
                            token.role = data.role ?? data.Role ?? 'Free';
                            token.credits = Number(data.credits ?? data.Credits ?? 150);
                            token.hasAcceptedTerms = Boolean(data.hasAcceptedTerms ?? data.HasAcceptedTerms ?? false);
                            token.preferredLanguage = data.preferredLanguage ?? data.PreferredLanguage ?? 'vi';
                            token.referralSource = data.referralSource ?? data.ReferralSource ?? null;
                            token.surveyCompleted = Boolean(data.surveyCompleted ?? data.SurveyCompleted ?? false);
                            token.onboardingCompleted = Boolean(data.onboardingCompleted ?? data.OnboardingCompleted ?? false);
                            token.avatarUrl = data.avatarUrl ?? data.AvatarUrl ?? null;
                            token.bio = data.bio ?? data.Bio ?? null;
                            token.defaultVoiceId = data.defaultVoiceId ?? data.DefaultVoiceId ?? null;
                            token.defaultMood = data.defaultMood ?? data.DefaultMood ?? null;
                        }
                    } else {
                        const errBody = await res.text().catch(() => '');
                        console.error('[NextAuth][jwt] Backend google-login failed with status', res.status, errBody);
                    }
                } catch (error) {
                    console.error('[NextAuth][jwt] Error calling backend google-login:', error);
                }
            }

            if (user) {
                token.id = user.id || token.id;
                token.email = user.email || token.email;
                token.name = user.name || token.name;
                token.role = user.role || token.role || 'Free';
                if (user.credits !== undefined) token.credits = user.credits;
                token.accessToken = user.accessToken || user.token || (user as { Token?: string }).Token || token.accessToken;
                token.hasAcceptedTerms = user.hasAcceptedTerms ?? token.hasAcceptedTerms ?? false;
                token.preferredLanguage = user.preferredLanguage || token.preferredLanguage || 'vi';
                token.referralSource = user.referralSource || token.referralSource || null;
                token.surveyCompleted = user.surveyCompleted ?? token.surveyCompleted ?? false;
                token.onboardingCompleted = user.onboardingCompleted ?? token.onboardingCompleted ?? false;
                if (user.avatarUrl !== undefined) token.avatarUrl = user.avatarUrl;
                if (user.bio !== undefined) token.bio = user.bio;
                if (user.defaultVoiceId !== undefined) token.defaultVoiceId = user.defaultVoiceId;
                if (user.defaultMood !== undefined) token.defaultMood = user.defaultMood;
            }
            if (trigger === 'update' && session) {
                const sessionAccessToken = (session as { accessToken?: string }).accessToken;
                if (sessionAccessToken) {
                    token.accessToken = sessionAccessToken;
                }
                if (session.user) {
                    if (session.user.hasAcceptedTerms !== undefined) {
                        token.hasAcceptedTerms = session.user.hasAcceptedTerms;
                    }
                    if (session.user.surveyCompleted !== undefined) {
                        token.surveyCompleted = session.user.surveyCompleted;
                    }
                    if (session.user.onboardingCompleted !== undefined) {
                        token.onboardingCompleted = session.user.onboardingCompleted;
                    }
                    if (session.user.preferredLanguage !== undefined) {
                        token.preferredLanguage = session.user.preferredLanguage;
                    }
                    if (session.user.referralSource !== undefined) {
                        token.referralSource = session.user.referralSource;
                    }
                    if (session.user.name) {
                        token.name = session.user.name;
                    }
                    if (session.user.avatarUrl !== undefined) {
                        token.avatarUrl = session.user.avatarUrl;
                    }
                    if (session.user.image !== undefined) {
                        token.picture = session.user.image;
                    }
                    if (session.user.bio !== undefined) {
                        token.bio = session.user.bio;
                    }
                    if (session.user.defaultVoiceId !== undefined) {
                        token.defaultVoiceId = session.user.defaultVoiceId;
                    }
                    if (session.user.defaultMood !== undefined) {
                        token.defaultMood = session.user.defaultMood;
                    }
                    if (session.user.credits !== undefined) {
                        token.credits = session.user.credits;
                    }
                }
            }
            return token;
        },
        async session({ session, token }) {
            const accessToken = (token.accessToken || (token as { token?: string }).token) as string | undefined;
            session.accessToken = accessToken;

            if (session.user) {
                session.user.id = token.id as string;
                session.user.role = token.role as string;
                session.user.credits = typeof token.credits === 'number' ? token.credits : 150;
                (session.user as { token?: string }).token = accessToken;
                (session.user as { accessToken?: string }).accessToken = accessToken;
                session.user.hasAcceptedTerms = token.hasAcceptedTerms as boolean | undefined;
                session.user.preferredLanguage = token.preferredLanguage as string | null | undefined;
                session.user.referralSource = token.referralSource as string | null | undefined;
                session.user.surveyCompleted = token.surveyCompleted as boolean | undefined;
                session.user.onboardingCompleted = token.onboardingCompleted as boolean | undefined;
                session.user.avatarUrl = (token.avatarUrl as string | null | undefined) ?? null;
                session.user.bio = (token.bio as string | null | undefined) ?? null;
                session.user.defaultVoiceId = (token.defaultVoiceId as string | null | undefined) ?? null;
                session.user.defaultMood = (token.defaultMood as string | null | undefined) ?? null;
                if (token.avatarUrl) {
                    session.user.image = token.avatarUrl as string;
                }
            }
            if (typeof token.exp === 'number') {
                session.expiresAt = token.exp * 1000;
            } else if (session.expires) {
                session.expiresAt = new Date(session.expires).getTime();
            }
            console.log('Session Callback - session:', session, ' token:', token);
            return session;
        },
    },
    pages: {
        signIn: '/login',
    },
    session: {
        strategy: 'jwt',
        maxAge: 30 * 24 * 60 * 60, // 30 ngày (2,592,000 giây)
    },
    jwt: {
        maxAge: 30 * 24 * 60 * 60, // 30 ngày (2,592,000 giây)
    },
    secret: process.env.NEXTAUTH_SECRET || (() => {
        throw new Error("NEXTAUTH_SECRET is missing in environment variables");
    })(),
};
