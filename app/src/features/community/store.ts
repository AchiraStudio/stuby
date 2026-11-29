/*
 * What the community preview remembers, all on this device: likes, saves, follows and comments in
 * localStorage; your own photos and videos in IndexedDB. Nothing is sent anywhere.
 */
import { useCallback, useEffect, useState } from 'react';
import { SAMPLE_POSTS, type Comment, type Post } from './samples';

/** Not a `stuby-` key: resetting display preferences must not delete what someone saved. */
const STATE_KEY = 'stuby.community';
const DB_NAME = 'stuby-community';
const STORE = 'posts';
/** Larger files make a phone browser struggle, and there is no server to take them. */
export const MAX_MEDIA_BYTES = 80 * 1024 * 1024;

export interface Reactions {
  liked: string[];
  saved: string[];
  following: string[];
  comments: Record<string, Comment[]>;
}

const EMPTY: Reactions = { liked: [], saved: [], following: [], comments: {} };

const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

export function readReactions(): Reactions {
  try {
    const raw = JSON.parse(window.localStorage.getItem(STATE_KEY) ?? 'null') as Partial<Reactions> | null;
    if (!raw) return EMPTY;
    return {
      liked: strings(raw.liked),
      saved: strings(raw.saved),
      following: strings(raw.following),
      comments: raw.comments && typeof raw.comments === 'object' ? raw.comments : {},
    };
  } catch {
    return EMPTY;
  }
}

export function useReactions() {
  const [state, setState] = useState<Reactions>(readReactions);

  const update = useCallback((change: (before: Reactions) => Reactions) => {
    setState((before) => {
      const next = change(before);
      try {
        window.localStorage.setItem(STATE_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable: it lasts for this session */
      }
      return next;
    });
  }, []);

  const toggle = useCallback(
    (list: 'liked' | 'saved' | 'following', id: string, on?: boolean) =>
      update((s) => {
        const has = s[list].includes(id);
        const want = on ?? !has;
        if (want === has) return s;
        return { ...s, [list]: want ? [...s[list], id] : s[list].filter((x) => x !== id) };
      }),
    [update],
  );

  const comment = useCallback(
    (postId: string, text: string) =>
      update((s) => ({ ...s, comments: { ...s.comments, [postId]: [...(s.comments[postId] ?? []), { author: 'you', text }] } })),
    [update],
  );

  return { reactions: state, toggle, comment };
}

/* ---- your own posts ------------------------------------------------------------------------------ */
interface Stored {
  id: string;
  caption: string;
  width: number;
  height: number;
  video: boolean;
  created: number;
  blob: Blob;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('no indexedDB'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

const toPost = (s: Stored): Post => ({
  id: s.id,
  author: 'you',
  tag: '',
  caption: s.caption,
  width: s.width,
  height: s.height,
  likes: 0,
  comments: [],
  video: s.video,
  url: URL.createObjectURL(s.blob),
});

/** Your posts (newest first) followed by the sample posts. */
export function usePosts() {
  const [own, setOwn] = useState<Post[]>([]);

  useEffect(() => {
    let alive = true;
    let urls: string[] = [];
    run<Stored[]>('readonly', (s) => s.getAll() as IDBRequest<Stored[]>)
      .then((rows) => {
        if (!alive) return;
        const posts = [...rows].sort((a, b) => b.created - a.created).map(toPost);
        urls = posts.map((p) => p.url!);
        setOwn(posts);
      })
      .catch(() => undefined); // no on-device storage: only the samples show
    return () => {
      alive = false;
      urls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, []);

  const add = useCallback(async (file: File, caption: string, size: { width: number; height: number }) => {
    const stored: Stored = {
      id: `own-${Date.now()}`,
      caption,
      ...size,
      video: file.type.startsWith('video'),
      created: Date.now(),
      blob: file,
    };
    await run('readwrite', (s) => s.put(stored));
    const post = toPost(stored);
    setOwn((before) => [post, ...before]);
    return post; // the feed scrolls to it once it is drawn
  }, []);

  const remove = useCallback(async (id: string) => {
    await run('readwrite', (s) => s.delete(id));
    setOwn((before) => before.filter((p) => p.id !== id));
  }, []);

  return { posts: [...own, ...SAMPLE_POSTS], add, remove };
}

/** The pixel size of a picked file, which decides how it is laid out. */
export function measureMedia(url: string, video: boolean): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    if (video) {
      const el = document.createElement('video');
      el.preload = 'metadata';
      el.onloadedmetadata = () => resolve({ width: el.videoWidth || 9, height: el.videoHeight || 16 });
      el.onerror = () => reject(new Error('unreadable'));
      el.src = url;
    } else {
      const el = new Image();
      el.onload = () => resolve({ width: el.naturalWidth || 1, height: el.naturalHeight || 1 });
      el.onerror = () => reject(new Error('unreadable'));
      el.src = url;
    }
  });
}
