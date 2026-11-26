/**
 * Development only (`npm run dev:mock`). Answers the app's API calls in the browser with the same
 * realistic fixtures the tests use, so the whole UI can be tried and restyled instantly: no database,
 * no server, no build. It is loaded from `main.tsx` behind `import.meta.env.MODE === 'mock'`, so
 * production bundles never contain it.
 *
 * Data is fiction: saving a setting "succeeds" but nothing is stored (the profile is kept in memory), and pages whose
 * fixtures are not listed here show their normal empty or error state.
 */
import {
  defaultCardsDueFixture,
  defaultCardsStatsFixture,
  defaultDashboardFixture,
  defaultDocumentDetailFixture,
  defaultDocumentsFixture,
  defaultGetSettingsFixture,
  defaultHealthFixture,
  defaultLlmCheckFixture,
  defaultPingFixture,
  defaultPlayHubFixture,
  defaultPlayMapFixture,
  defaultProgressFixture,
  defaultQuizzesFixture,
  defaultSubjectsFixture,
} from '../test/e2e/harness/fixtures';

const RPC: Record<string, unknown> = {
  dashboard: defaultDashboardFixture,
  get_settings: defaultGetSettingsFixture,
  list_subjects: defaultSubjectsFixture,
  list_documents: defaultDocumentsFixture,
  get_document: defaultDocumentDetailFixture,
  list_quizzes: defaultQuizzesFixture,
  progress: defaultProgressFixture,
  cards_stats: defaultCardsStatsFixture,
  cards_due: defaultCardsDueFixture,
  play_hub: defaultPlayHubFixture,
  play_map: defaultPlayMapFixture,
  llm_check: defaultLlmCheckFixture,
  ping: defaultPingFixture,
};

/** The profile starts as the server creates it on first visit (placeholder name), so the "finish your profile"
 *  flow can be tried; edits live in memory until the page is reloaded. */
const mockProfile: Record<string, unknown> = {
  id: 1,
  user_id: 'mock-user',
  full_name: 'Mahasiswa Belajar',
  major: 'Informatika',
  batch_year: 2024,
  bio: '',
  academic_interests: [],
  skills: [],
  contact_info: {},
  is_looking_for_team: 1,
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export function installMockApi(): void {
  const realFetch = window.fetch.bind(window);

  window.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url, window.location.href);
    const { pathname } = url;
    if (!pathname.startsWith('/api')) return realFetch(input, init);

    await new Promise((r) => setTimeout(r, 120)); // a little latency, so loading states are visible

    if (pathname === '/api/session' || pathname === '/api/v1/auth/me') {
      return json({
        authenticated: true,
        has_accounts: true,
        local_mode: true,
        user: {
          id: '00000000-0000-0000-0000-000000000001',
          email: 'mahasiswa@stuby.local',
          display_name: 'Mahasiswa Belajar',
          role: 'admin',
          is_admin: true,
          cloud_user_id: null,
          sync_status: 'local_only',
          last_synced_at: null,
          created_at: 1763560000,
        },
      });
    }
    if (pathname === '/api/signup' || pathname === '/api/v1/auth/signup') {
      const body = JSON.parse(String(init?.body ?? '{}')) as { email?: string; display_name?: string };
      return json(
        {
          ok: true,
          user: {
            id: '00000000-0000-0000-0000-000000000002',
            email: body.email ?? 'baru@stuby.local',
            display_name: body.display_name ?? 'Pengguna Baru',
            role: 'student',
            is_admin: false,
            cloud_user_id: null,
            sync_status: 'local_only',
            last_synced_at: null,
            created_at: Date.now() / 1000,
          },
        },
        201,
      );
    }
    if (pathname === '/api/login' || pathname === '/api/logout' || pathname === '/api/v1/auth/login' || pathname === '/api/v1/auth/logout') {
      return json({ ok: true });
    }
    if (pathname === '/api/v1/sync/status') {
      return json({
        mode: 'local_sqlite',
        provider: 'supabase',
        configured: false,
        ready_for_cloud: true,
        user_id: '00000000-0000-0000-0000-000000000001',
        cloud_user_id: null,
        status: 'local_only',
        pending_changes: 0,
        last_synced_at: null,
        last_error: null,
      });
    }
    if (pathname === '/api/v1/health' || pathname === '/api/health') return json(defaultHealthFixture);

    if (pathname === '/api/v1/profiles/me') {
      if ((init?.method ?? 'GET').toUpperCase() === 'PUT') {
        Object.assign(mockProfile, JSON.parse(String(init?.body ?? '{}')));
      }
      return json({ profile: mockProfile });
    }

    const rpc = /^\/api\/rpc\/([\w-]+)/.exec(pathname);
    if (rpc) {
      const action = rpc[1]!;
      return json({ ok: true, data: RPC[action] ?? {} });
    }

    return json({ error: { code: 'not_found', message: 'Not part of the development mock.' } }, 404);
  }) as typeof window.fetch;

  console.info('[stuby] Mock API active: data is fictional and nothing is saved.');
}
