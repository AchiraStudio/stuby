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
  defaultDashboardFixture,
  defaultDocumentDetailFixture,
  defaultDocumentsFixture,
  defaultGetSettingsFixture,
  defaultHealthFixture,
  defaultLlmCheckFixture,
  defaultPingFixture,
  defaultPlayMapFixture,
  defaultQuizzesFixture,
  defaultSubjectsFixture,
} from '../test/e2e/harness/fixtures';

/** The games hub in the server's real shape (`features/games/types.ts`). */
function mockHub() {
  const mode = (key: string, title: string, desc: string, hints = true) => ({ key, title, desc, kind: key, hints, turns: { default: 6, min: 3, max: 10 } });
  return {
    profile: { level: 3, xp: 320, level_start: 200, next: 500 },
    streak: { current: 7, longest: 9 },
    quests: [
      { key: 'quiz', title: 'Selesaikan 1 kuis', xp: 25, done: true },
      { key: 'play', title: 'Mainkan 1 giliran', xp: 30, done: false },
      { key: 'cards', title: 'Ulangi 5 kartu', xp: 20, done: false },
    ],
    modes: [
      mode('ajari', 'Ajari Aku', 'Jelaskan ke murid yang penasaran'),
      mode('detektif', 'Detektif', 'Temukan argumen yang keliru'),
      mode('petualangan', 'Petualangan', 'Jawabanmu memilih jalan'),
      mode('kasus', 'Kasus Nyata', 'Selesaikan masalah dari dunia kerja'),
      mode('kilat', 'Kilat', 'Kejar waktu'),
      mode('boss', 'Ujian Boss', 'Hadapi penguji', false),
    ],
    documents: [{ id: 101, title: 'Pengantar Jaringan Komputer', subject_id: 1, subject: 'Ilmu Komputer', concepts: 6 }],
    subjects: [{ id: 1, name: 'Ilmu Komputer' }],
    levels: { baru: 2, dikenal: 1, paham: 2, kuasai: 1 },
    weak: [],
    cards: { total: 40, due: 5, new: 6, learning: 12, mature: 17 },
    active: null,
    achievements: [],
  };
}

function mockConcepts() {
  const names = ['Lapisan fisik', 'Data link', 'Model OSI', 'Transport', 'Subnetting', 'Routing'];
  return {
    concepts: names.map((term, i) => ({ id: i + 1, document_id: 101, term, definition: '', doc_title: 'Pengantar Jaringan Komputer', score: i < 2 ? 85 : 20, evidence_n: i < 2 ? 3 : 0, kinds: [] })),
    count: names.length,
  };
}

function mockProgress() {
  const now = Math.floor(Date.now() / 1000);
  return {
    overall: { attempts: 14, answers: 96, accuracy: 86, study_seconds: 25200, documents: 3, quizzes: 4, questions: 40 },
    streak: { current: 7, longest: 9, freezes: 1, at_risk: false, today: { day: new Date().toISOString().slice(0, 10), seconds: 900, quizzes: 1, goal_seconds: 1800, done: false } },
    weekly: { start: new Date().toISOString().slice(0, 10), seconds: 17280, quizzes: 5, goal_min: 210 },
    trend: [75, 80, 78, 85, 90].map((score, i) => ({ id: i + 1, ts: now - (5 - i) * 86_400, score, total: 100, mode: 'practice', title: 'Kuis jaringan' })),
    topics: [{ topic: 'Subnetting IPv4', n: 8, ok: 3, acc: 38, level: 'weak' }, { topic: 'Model OSI', n: 14, ok: 12, acc: 86, level: 'strong' }],
    documents: [{ id: 101, title: 'Pengantar Jaringan Komputer', n: 24, acc: 80 }, { id: 102, title: 'Termodinamika', n: 18, acc: 55 }, { id: 103, title: 'Aljabar Linear', n: 10, acc: 20 }],
    study_days: Array.from({ length: 14 }, (_, i) => ({ day: new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10), seconds: (i % 4) * 700, quizzes: i % 3 })),
    weak_count: 5,
    settings: {},
  };
}

function mockCards() {
  return {
    cards: [{ id: 1, front: 'Sebutkan tujuh lapisan model OSI.', back: 'Physical, Data link, Network, Transport, Session, Presentation, Application.', reps: 0, interval: 0, doc_title: 'Pengantar Jaringan Komputer' }],
    counts: { total: 35, due: 5, new: 6, learning: 12, mature: 17 },
    documents: [{ id: 101, title: 'Pengantar Jaringan Komputer', n: 35, due: 5 }],
    session_limit: 20,
  };
}

function mockOpportunities() {
  const day = 86_400;
  const now = Math.floor(Date.now() / 1000);
  return [
    ['Lomba Debat Bahasa Inggris Antar Universitas', 'competition', 'BEM Universitas', 7],
    ['Hackathon AI dan Web3', 'competition', 'Tech Innovators', 14],
    ['Beasiswa Djarum Plus', 'scholarship', 'Djarum Foundation', 20],
    ['Gemastik Pemrograman', 'competition', 'Puspresnas', 30],
    ['Beasiswa Unggulan', 'scholarship', 'Kemendikbud', 45],
  ].map(([title, category, organizer, days], i) => ({
    id: i + 1, title, description: '', category, organizer, deadline: now + (days as number) * day, reward: null,
    target_majors: [], eligibility: null, website_url: null, guideline_url: null, guideline_text: null, is_published: 1, created_at: now, updated_at: now,
  }));
}

const RPC: Record<string, unknown> = {
  dashboard: defaultDashboardFixture,
  get_settings: defaultGetSettingsFixture,
  list_subjects: defaultSubjectsFixture,
  list_documents: defaultDocumentsFixture,
  get_document: defaultDocumentDetailFixture,
  list_quizzes: defaultQuizzesFixture,
  progress: mockProgress(),
  cards_stats: { counts: mockCards().counts, documents: mockCards().documents },
  cards_due: mockCards(),
  play_hub: mockHub(),
  concepts_list: mockConcepts(),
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

    if (pathname === '/api/v1/opportunities') return json({ opportunities: mockOpportunities() });
    if (pathname === '/api/v1/tracked-opportunities') return json({ tracked: [] });

    const rpc = /^\/api\/rpc\/([\w-]+)/.exec(pathname);
    if (rpc) {
      const action = rpc[1]!;
      return json({ ok: true, data: RPC[action] ?? {} });
    }

    return json({ error: { code: 'not_found', message: 'Not part of the development mock.' } }, 404);
  }) as typeof window.fetch;

  console.info('[stuby] Mock API active: data is fictional and nothing is saved.');
}
