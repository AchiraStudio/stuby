/**
 * The content pack: the only thing generative AI writes for the games. The three games are fixed
 * templates (rules, physics, scoring) that read a pack, so new study material means a new pack and
 * no new game code.
 */
export interface PackItem {
  /** Stable within a pack; used to remember what was missed. */
  id: string;
  /** The word to learn, e.g. "TCP". */
  term: string;
  /** A meaning short enough to fit in a bubble. */
  short: string;
  /** The full sentence, shown after the item is solved. */
  detail: string;
  /** Daily Word hints, from vague to specific. */
  clues: string[];
  /** Page of the source file, when known. */
  page?: number;
}

export interface ContentPack {
  version: 1;
  title: string;
  items: PackItem[];
}

export const LIMITS = { term: 16, short: 28, detail: 220, minItems: 6, maxItems: 40 } as const;

const text = (v: unknown): string => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');

/** Accepts whatever the model returned and keeps only items the games can really show. */
export function parsePack(input: unknown): { pack: ContentPack | null; errors: string[] } {
  const errors: string[] = [];
  let raw = input;
  if (typeof raw === 'string') {
    try {
      // Models often wrap JSON in a code fence.
      raw = JSON.parse(raw.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''));
    } catch {
      return { pack: null, errors: ['not valid JSON'] };
    }
  }
  const doc = (raw ?? {}) as { title?: unknown; items?: unknown };
  if (!Array.isArray(doc.items)) return { pack: null, errors: ['"items" must be a list'] };

  const seen = new Set<string>();
  const items: PackItem[] = [];
  doc.items.slice(0, LIMITS.maxItems).forEach((entry, i) => {
    const e = (entry ?? {}) as Record<string, unknown>;
    const term = text(e.term);
    const short = text(e.short);
    const where = `item ${i + 1}`;
    if (!term || !short) return errors.push(`${where}: "term" and "short" are required`);
    if (term.length > LIMITS.term) return errors.push(`${where}: "term" is longer than ${LIMITS.term}`);
    if (short.length > LIMITS.short) return errors.push(`${where}: "short" is longer than ${LIMITS.short}`);
    if (seen.has(term.toLowerCase())) return errors.push(`${where}: "${term}" is repeated`);
    seen.add(term.toLowerCase());
    const clues = Array.isArray(e.clues) ? e.clues.map(text).filter(Boolean).slice(0, 6) : [];
    const page = Number(e.page);
    items.push({
      id: text(e.id) || `i${i + 1}`,
      term,
      short,
      detail: text(e.detail).slice(0, LIMITS.detail) || `${term}: ${short}.`,
      clues: clues.length ? clues : [short],
      ...(Number.isInteger(page) && page > 0 ? { page } : {}),
    });
  });

  if (items.length < LIMITS.minItems) {
    errors.push(`a pack needs at least ${LIMITS.minItems} usable items, got ${items.length}`);
    return { pack: null, errors };
  }
  return { pack: { version: 1, title: text(doc.title) || 'Study pack', items }, errors };
}

/** The instruction that turns study material into a pack. The server will send exactly this. */
export function buildPackPrompt(material: string, count = 12): string {
  return [
    'You write content for study games. Use only facts found in the MATERIAL.',
    `Return JSON only: {"title": string, "items": [{"term", "short", "detail", "clues", "page"}]} with ${count} items.`,
    `"term": a key word or name, at most ${LIMITS.term} characters. Prefer single words without spaces.`,
    `"short": its meaning, 2 to 5 words, at most ${LIMITS.short} characters. No two meanings may fit the same term.`,
    '"detail": one plain sentence that explains it.',
    '"clues": 3 to 5 hints from vague to specific. A clue never contains the term.',
    '"page": the page number where the material says it, or omit it.',
    'Write in the language of the MATERIAL.',
    '',
    'MATERIAL:',
    material.trim() || '(paste your study material here)',
  ].join('\n');
}

/** Small seeded generator, so a run can be replayed exactly (tests and the product video). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffle<T>(list: readonly T[], random: () => number): T[] {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as T, out[i] as T];
  }
  return out;
}

const item = (term: string, short: string, detail: string, clues: string[], page: number): PackItem => ({
  id: term.toLowerCase(),
  term,
  short,
  detail,
  clues,
  page,
});

/** Demo data, written by hand. It stands in for an AI-written pack until the server makes them. */
export const DEMO_PACK: ContentPack = {
  version: 1,
  title: 'Networks (demo pack)',
  items: [
    item('TCP', 'Checks every piece', 'TCP checks that every piece arrives and keeps the order.', ['It works at the transport layer', 'It starts with a handshake', 'It resends lost pieces'], 12),
    item('UDP', 'Sends, never checks', 'UDP sends without checking, which is faster, and a lost piece stays lost.', ['It works at the transport layer', 'Video calls often use it', 'It has no handshake'], 12),
    item('DNS', 'Names to addresses', 'DNS turns a name like a website into the address of a machine.', ['A phone book of the internet', 'Asked before a page loads', 'It answers with an address'], 18),
    item('ROUTER', 'Picks the next path', 'A router sends each packet on toward its destination network.', ['A device', 'It joins two networks', 'It chooses where a packet goes'], 9),
    item('SWITCH', 'Links one local net', 'A switch passes frames between the machines of one local network.', ['A device', 'It stays inside one network', 'It reads hardware addresses'], 8),
    item('PACKET', 'One piece of data', 'Data is cut into packets that travel on their own.', ['Something that travels', 'It has a header', 'A file is cut into many'], 5),
    item('LATENCY', 'Delay on the way', 'Latency is the time data takes to get there.', ['Measured in milliseconds', 'Games hate it', 'The wait before it arrives'], 6),
    item('PORT', 'Door for one app', 'A port number says which program on a machine the data is for.', ['It is a number', 'Web servers often use 80', 'It picks the program'], 13),
    item('SYN', 'Opens a handshake', 'SYN is the first message of the TCP handshake.', ['A flag', 'The first of three', 'SYN-ACK answers it'], 12),
    item('HTTP', 'Asks for web pages', 'HTTP is how a browser asks a server for pages.', ['A set of rules', 'Browsers speak it', 'GET is one of its words'], 15),
    item('MAC', 'Hardware address', 'A MAC address belongs to a network card.', ['An address', 'Set by the maker', 'Used inside a local network'], 7),
    item('FIREWALL', 'Blocks bad traffic', 'A firewall decides which traffic may pass.', ['A guard', 'It follows rules', 'It can block a port'], 21),
  ],
};
