import type { Page } from '@playwright/test';

export interface MockChatOptions {
  initialCredits?: number;
  creditsAfterSend?: number;
  streamStatus?: number;
  streamBody?: string;
  streamErrorCode?: string;
  streamErrorMessage?: string;
  uploadResponse?: {
    fileId: string;
    url: string;
    mimeType: string;
    fileName: string;
    size: number;
  };
}

export function buildSseBody(chunks: string[], finalReply: string): string {
  const events = chunks.map(
    (text) => `data: ${JSON.stringify({ type: 'delta', text })}\n\n`
  );
  events.push(
    `data: ${JSON.stringify({
      type: 'done',
      reply: finalReply,
      sessionId: 'e2e-session-1',
      sessionTitle: 'Ý tưởng podcast E2E',
      userMessageId: 'e2e-user-msg-1',
      assistantMessageId: 'e2e-assistant-msg-1',
      thinkingTime: 1,
    })}\n\n`
  );
  return events.join('');
}

/**
 * Sets up deterministic, case-insensitive route mocks for NextAuth session and
 * Chat/Credit/Task backend APIs so tests never hit the real backend with a mock JWT
 * and never trigger handleUnauthorized401 redirects. Register BEFORE page.goto().
 */
export async function mockChatApis(page: Page, options: MockChatOptions = {}) {
  const initialCredits = options.initialCredits ?? 5;
  const creditsAfterSend = options.creditsAfterSend ?? Math.max(0, initialCredits - 1);
  let currentCredits = initialCredits;

  const recorded = {
    streamBodies: [] as unknown[],
    uploadCalls: 0,
    meCalls: 0,
    unhandledApi: [] as string[],
  };

  // Seed chat addressing preferences so tests land directly on the chat composer
  await page.addInitScript(() => {
    window.localStorage.setItem(
      'farnese_chat_prefs_v1',
      'Gọi mình là Test, xưng hô bạn - mình'
    );
  });

  // Fallback for any unexpected backend API call on port 5167 so it never triggers a 401 redirect.
  // Registered FIRST because Playwright evaluates routes in LIFO order.
  await page.route(/^https?:\/\/(?:localhost|127\.0\.0\.1):5167\/api\//i, async (route) => {
    const url = route.request().url();
    recorded.unhandledApi.push(url);
    console.warn(`[mockChat] Unhandled backend API request mocked with 200: ${url}`);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  await page.route(/\/api\/auth\/session\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        user: {
          id: '00000000-0000-0000-0000-000000000001',
          name: 'Test Creator',
          email: 'creator@farnese.test',
          role: 'Admin',
          hasAcceptedTerms: true,
          surveyCompleted: true,
          onboardingCompleted: true,
          useCase: 'Administration',
          credits: currentCredits,
        },
        accessToken: 'mock-jwt-token',
        token: 'mock-jwt-token',
        expires: '2099-01-01T00:00:00.000Z',
      }),
    });
  });

  await page.route(/\/api\/auth\/me\/?(?:$|\?)/i, async (route) => {
    recorded.meCalls += 1;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        id: '00000000-0000-0000-0000-000000000001',
        email: 'creator@farnese.test',
        fullName: 'Test Creator',
        role: 'Admin',
        credits: currentCredits,
        hasAcceptedTerms: true,
        surveyCompleted: true,
        onboardingCompleted: true,
      }),
    });
  });

  await page.route(/\/api\/chat\/sessions\/[^/?]+\/messages\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  await page.route(/\/api\/chat\/sessions\/[^/?]+\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.route(/\/api\/chat\/sessions\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  await page.route(/\/api\/chat\/messages\/[^/?]+\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.route(/\/api\/tasks(?:\/[^/?]+)*\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  await page.route(/\/api\/music(?:\/[^/?]+)*\/?(?:$|\?)/i, async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  const mockProjects = new Map<string, {
    id: string;
    userId: string;
    title: string;
    type: string;
    content: string;
    createdAt: string;
    updatedAt: string;
  }>();
  let projectSeq = 0;

  await page.route(/\/api\/projects(?:\/([^/?]+))?\/?(?:$|\?)/i, async (route) => {
    const req = route.request();
    const method = req.method().toUpperCase();
    const urlPath = new URL(req.url()).pathname;
    const match = urlPath.match(/\/api\/projects\/([^/]+)\/?$/i);
    const segment = match?.[1];

    if (method === 'GET' && (!segment || segment.toLowerCase() === 'recent')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(Array.from(mockProjects.values())),
      });
      return;
    }

    if (method === 'GET' && segment) {
      const existing = mockProjects.get(segment);
      await route.fulfill({
        status: existing ? 200 : 404,
        contentType: 'application/json',
        body: JSON.stringify(existing ?? { message: 'Project not found' }),
      });
      return;
    }

    if (method === 'POST' && !segment) {
      let body: { title?: string; type?: string; content?: string } = {};
      try {
        body = req.postDataJSON() as typeof body;
      } catch {
        // ignore
      }
      projectSeq += 1;
      const now = new Date().toISOString();
      const created = {
        id: `e2e-project-${projectSeq}`,
        userId: '00000000-0000-0000-0000-000000000001',
        title: body.title || 'Untitled Project',
        type: body.type || 'studio-timeline',
        content: body.content || '',
        createdAt: now,
        updatedAt: now,
      };
      mockProjects.set(created.id, created);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(created),
      });
      return;
    }

    if (method === 'PUT' && segment) {
      const existing = mockProjects.get(segment);
      if (!existing) {
        await route.fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'Project not found' }),
        });
        return;
      }
      let body: { title?: string; type?: string; content?: string } = {};
      try {
        body = req.postDataJSON() as typeof body;
      } catch {
        // ignore
      }
      const updated = {
        ...existing,
        title: body.title ?? existing.title,
        type: body.type ?? existing.type,
        content: body.content ?? existing.content,
        updatedAt: new Date().toISOString(),
      };
      mockProjects.set(segment, updated);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(updated),
      });
      return;
    }

    if (method === 'DELETE' && segment) {
      mockProjects.delete(segment);
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ id: segment }),
      });
      return;
    }

    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify([]),
    });
  });

  await page.route(/\/api\/chat\/upload\/?(?:$|\?)/i, async (route) => {
    recorded.uploadCalls += 1;
    const payload = options.uploadResponse ?? {
      fileId: 'mock-file-1',
      url: 'https://example.com/mock-podcast-cover.png',
      mimeType: 'image/png',
      fileName: 'cover.png',
      size: 128,
    };
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(payload),
    });
  });

  await page.route(/\/api\/chat\/stream\/?(?:$|\?)/i, async (route) => {
    try {
      recorded.streamBodies.push(route.request().postDataJSON());
    } catch {
      recorded.streamBodies.push(route.request().postData());
    }

    if (options.streamStatus === 402) {
      await route.fulfill({
        status: 402,
        contentType: 'application/json',
        body: JSON.stringify({
          code: options.streamErrorCode || 'INSUFFICIENT_CREDITS',
          message:
            options.streamErrorMessage ||
            'Bạn không đủ Credit để gửi tin nhắn. Vui lòng nâng cấp gói.',
        }),
      });
      return;
    }

    currentCredits = creditsAfterSend;
    const reply =
      'Đây là kịch bản podcast mẫu được stream từ mock SSE cho bài test E2E.';
    await route.fulfill({
      status: 200,
      contentType: 'text/event-stream; charset=utf-8',
      body:
        options.streamBody ??
        buildSseBody(['Đây là kịch bản ', 'podcast mẫu ', 'từ mock SSE.'], reply),
    });
  });

  await page.route(/\/api\/chat\/ask\/?(?:$|\?)/i, async (route) => {
    if (options.streamStatus === 402) {
      await route.fulfill({
        status: 402,
        contentType: 'application/json',
        body: JSON.stringify({
          code: 'INSUFFICIENT_CREDITS',
          message:
            options.streamErrorMessage ||
            'Bạn không đủ Credit để gửi tin nhắn. Vui lòng nâng cấp gói.',
        }),
      });
      return;
    }
    currentCredits = creditsAfterSend;
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        reply: 'Phản hồi mock từ /api/chat/ask.',
        sessionId: 'e2e-session-1',
      }),
    });
  });

  return recorded;
}
