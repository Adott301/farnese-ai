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
                    console.log('Backend Login Response:', data);
                    const backendToken = data.token || data.accessToken || data.Token || data.AccessToken;
                    if (data && backendToken) {
                        return {
                            id: data.userId ?? data.UserId ?? data.id,
                            email: data.email ?? data.Email,
                            name: data.fullName ?? data.FullName ?? data.name,
                            role: data.role ?? data.Role ?? 'Free',
                            credits: typeof (data.credits ?? data.Credits) === 'number' ? Number(data.credits ?? data.Credits) : null,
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
                const idToken = account.id_token;
                if (!idToken) {
                    console.error('[NextAuth][signIn] Missing Google id_token in OAuth account response.');
                    return `/login?error=${encodeURIComponent('Thiếu Google ID token (idToken).')}`;
                }

                try {
                    const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                    console.log(`[NextAuth][signIn] Verifying Google idToken with backend at: ${backendUrl}/api/auth/google-login`);
                    const res = await fetch(`${backendUrl}/api/auth/google-login`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({ idToken }),
                    });

                    if (!res.ok) {
                        const errData = await res.json().catch(() => null) as { message?: string } | null;
                        const errMessage = errData?.message || 'Xác thực đăng nhập Google thất bại.';
                        console.error('[NextAuth][signIn] Backend google-login failed with status', res.status, errMessage);
                        return `/login?error=${encodeURIComponent(errMessage)}`;
                    }

                    const data = await res.json();
                    const backendToken = data?.token || data?.accessToken || data?.Token || data?.AccessToken;
                    if (!data || !backendToken) {
                        return `/login?error=${encodeURIComponent('Máy chủ không trả về mã đăng nhập hợp lệ.')}`;
                    }

                    user.id = data.userId ?? data.UserId ?? data.id ?? user.id;
                    user.role = data.role ?? data.Role ?? 'Free';
                    user.credits = typeof (data.credits ?? data.Credits) === 'number' ? Number(data.credits ?? data.Credits) : null;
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
                    return true;
                } catch (error) {
                    console.error('[NextAuth][signIn] Error calling backend google-login:', error);
                    return `/login?error=${encodeURIComponent('Không thể kết nối máy chủ để xác thực Google.')}`;
                }
            }

            return true;
        },
        async jwt({ token, user, account, trigger, session }) {
            // Khi đăng nhập bằng Google OAuth, đồng bộ bằng id_token đã ký nếu user chưa có accessToken
            if (account?.provider === 'google' && !(user?.accessToken || user?.token) && account.id_token) {
                try {
                    const backendUrl = process.env.NEXT_PUBLIC_API_URL || 'http://127.0.0.1:5167';
                    console.log(`[NextAuth][jwt] Syncing Google idToken with backend at: ${backendUrl}/api/auth/google-login`);
                    const res = await fetch(`${backendUrl}/api/auth/google-login`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                        },
                        body: JSON.stringify({ idToken: account.id_token }),
                    });

                    if (res.ok) {
                        const data = await res.json();
                        const backendToken = data.token || data.accessToken || data.Token || data.AccessToken;
                        if (backendToken) {
                            token.accessToken = backendToken;
                            if (user) {
                                user.accessToken = backendToken;
                                user.token = backendToken;
                            }
                            token.id = data.userId ?? data.UserId ?? data.id ?? token.id;
                            token.role = data.role ?? data.Role ?? 'Free';
                            token.credits = typeof (data.credits ?? data.Credits) === 'number' ? Number(data.credits ?? data.Credits) : null;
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
                session.user.credits = typeof token.credits === 'number' ? token.credits : null;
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
