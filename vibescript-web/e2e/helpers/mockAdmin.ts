import type { Page } from '@playwright/test';

export const MOCK_ADMIN_SESSION = {
  user: {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Test Admin',
    email: 'admin@farnese.test',
    role: 'Admin',
    hasAcceptedTerms: true,
    surveyCompleted: true,
    onboardingCompleted: true,
    useCase: 'Administration',
    credits: 999,
  },
  accessToken: 'mock-admin-jwt-token',
  expires: '2099-01-01T00:00:00.000Z',
};

export const MOCK_STATS = {
  totalUsers: 2,
  newUsersToday: 1,
  premiumUsers: 1,
  adminUsers: 1,
  freeUsers: 0,
  lockedUsers: 0,
  totalActivities: 4,
};

export const MOCK_USERS = [
  {
    id: '00000000-0000-0000-0000-000000000001',
    email: 'admin@farnese.test',
    fullName: 'Test Admin',
    role: 'Admin',
    credits: 999,
    dailyLoginCount: 2,
    lastLoginDate: '2026-12-29T10:00:00.000Z',
    createdAt: '2026-12-01T08:00:00.000Z',
    preferredLanguage: 'en',
    referralSource: 'Direct',
    useCase: 'Administration',
    purposes: '["Podcast"]',
    hasAcceptedTerms: true,
    surveyCompleted: true,
    onboardingCompleted: true,
    isLocked: false,
  },
  {
    id: '00000000-0000-0000-0000-000000000002',
    email: 'alice@farnese.test',
    fullName: 'Alice Creator',
    role: 'Premium',
    credits: 120,
    dailyLoginCount: 1,
    lastLoginDate: '2026-12-29T09:30:00.000Z',
    createdAt: '2026-12-15T12:00:00.000Z',
    preferredLanguage: 'vi',
    referralSource: 'YouTube',
    useCase: 'Podcast Production',
    purposes: '["Script","Voice-Over"]',
    hasAcceptedTerms: true,
    surveyCompleted: true,
    onboardingCompleted: true,
    isLocked: false,
  },
];

export const MOCK_AUDIT_LOGS = [
  {
    id: '10000000-0000-0000-0000-000000000001',
    createdAt: '2026-12-29T11:00:00.000Z',
    actorUserId: '00000000-0000-0000-0000-000000000001',
    actorEmail: 'admin@farnese.test',
    actorName: 'Test Admin',
    actionType: 'ADMIN_CHANGE_ROLE',
    details: {
      targetUserId: '00000000-0000-0000-0000-000000000002',
      targetEmail: 'alice@farnese.test',
      oldRole: 'Free',
      newRole: 'Premium',
    },
  },
  {
    id: '10000000-0000-0000-0000-000000000002',
    createdAt: '2026-12-29T11:15:00.000Z',
    actorUserId: '00000000-0000-0000-0000-000000000001',
    actorEmail: 'admin@farnese.test',
    actorName: 'Test Admin',
    actionType: 'ADMIN_EXPORT_USERS',
    details: {
      role: 'Premium',
      exportedCount: 1,
    },
  },
];

/**
 * Sets up deterministic, case-insensitive route mocks for NextAuth session and
 * Admin backend APIs. Register BEFORE calling page.goto().
 */
export async function mockAdminApis(page: Page) {
  const recordedRequests = {
    users: [] as string[],
    exports: [] as string[],
    auditLogs: [] as string[],
    unhandledApi: [] as string[],
  };

  // Fallback for any unexpected backend API call on port 5167 so it never triggers a 401 redirect.
  // Registered FIRST because Playwright evaluates routes in LIFO order.
  await page.route(/^https?:\/\/(?:localhost|127\.0\.0\.1):5167\/api\//i, async (route) => {
    const url = route.request().url();
    recordedRequests.unhandledApi.push(url);
    console.warn(`[mockAdmin] Unhandled backend API request mocked with 200: ${url}`);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({}),
    });
  });

  await page.route(/\/api\/auth\/session\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_ADMIN_SESSION),
    });
  });

  await page.route(/\/api\/auth\/me\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: MOCK_ADMIN_SESSION.user.id,
        email: MOCK_ADMIN_SESSION.user.email,
        fullName: MOCK_ADMIN_SESSION.user.name,
        role: MOCK_ADMIN_SESSION.user.role,
        credits: MOCK_ADMIN_SESSION.user.credits,
        hasAcceptedTerms: true,
        surveyCompleted: true,
        onboardingCompleted: true,
      }),
    });
  });

  await page.route(/\/api\/admin\/stats\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(MOCK_STATS),
    });
  });

  await page.route(/\/api\/admin\/users\/export\/?(?:$|\?)/i, async (route) => {
    recordedRequests.exports.push(route.request().url());
    const csv =
      '\uFEFFId,Email,FullName,Role,Credits,IsLocked,CreatedAt,LastLoginDate,SurveyCompleted,OnboardingCompleted\n' +
      `${MOCK_USERS[1].id},${MOCK_USERS[1].email},${MOCK_USERS[1].fullName},${MOCK_USERS[1].role},${MOCK_USERS[1].credits},false,${MOCK_USERS[1].createdAt},${MOCK_USERS[1].lastLoginDate},true,true\n`;
    await route.fulfill({
      status: 200,
      contentType: 'text/csv; charset=utf-8',
      headers: {
        'Content-Disposition': 'attachment; filename="farnese-users-2026-12-29.csv"',
      },
      body: csv,
    });
  });

  await page.route(/\/api\/admin\/users\/[^/?]+\/?(?:$|\?)/i, async (route) => {
    const url = route.request().url();
    if (/\/export|\/role|\/lock|\/unlock/i.test(url)) {
      await route.fallback();
      return;
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        ...MOCK_USERS[0],
        recentActivities: [],
      }),
    });
  });

  await page.route(/\/api\/admin\/users\/?(?:$|\?)/i, async (route) => {
    const url = route.request().url();
    recordedRequests.users.push(url);
    const parsed = new URL(url);
    const search = (parsed.searchParams.get('search') || '').trim().toLowerCase();
    const role = parsed.searchParams.get('role') || '';
    const pageNum = Math.max(1, Number(parsed.searchParams.get('page') || 1));
    const pageSize = Math.max(1, Number(parsed.searchParams.get('pageSize') || 20));

    let items = [...MOCK_USERS];
    if (search) {
      items = items.filter(
        (u) =>
          u.email.toLowerCase().includes(search) ||
          u.fullName.toLowerCase().includes(search)
      );
    }
    if (role && role !== 'all') {
      items = items.filter((u) => u.role.toLowerCase() === role.toLowerCase());
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items,
        total: items.length,
        page: pageNum,
        pageSize,
        totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
      }),
    });
  });

  await page.route(/\/api\/admin\/audit-logs\/?(?:$|\?)/i, async (route) => {
    const url = route.request().url();
    recordedRequests.auditLogs.push(url);
    const parsed = new URL(url);
    const actionType = parsed.searchParams.get('actionType') || '';
    const search = (parsed.searchParams.get('search') || '').trim().toLowerCase();
    const pageNum = Math.max(1, Number(parsed.searchParams.get('page') || 1));
    const pageSize = Math.max(1, Number(parsed.searchParams.get('pageSize') || 20));

    let items = [...MOCK_AUDIT_LOGS];
    if (actionType && actionType !== 'all') {
      items = items.filter((l) => l.actionType === actionType);
    }
    if (search) {
      items = items.filter(
        (l) =>
          l.actionType.toLowerCase().includes(search) ||
          l.actorEmail.toLowerCase().includes(search) ||
          JSON.stringify(l.details).toLowerCase().includes(search)
      );
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        items,
        total: items.length,
        page: pageNum,
        pageSize,
        totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
      }),
    });
  });

  return recordedRequests;
}
