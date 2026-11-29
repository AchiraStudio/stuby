/*
 * Sample content for the community preview. There is no community server yet, so these posts are
 * made up and the screens say so. The "videos" are drawn live on a canvas, each in its own shape.
 * Their words are sample user content, so they are not part of the interface translation.
 */

export interface Author {
  handle: string;
  name: string;
  field: string;
  bio: string;
}

export const AUTHORS: Author[] = [
  { handle: 'dina', name: 'Dina', field: 'Computer Science', bio: 'Networks, one packet at a time.' },
  { handle: 'ayu', name: 'Ayu', field: 'Biology', bio: 'I turn cell cycles into loops.' },
  { handle: 'sinta', name: 'Sinta', field: 'Physics', bio: 'Heat engines and coffee.' },
  { handle: 'raka', name: 'Raka', field: 'Applied Math', bio: 'If it moves, it is a matrix.' },
  { handle: 'bima', name: 'Bima', field: 'Informatics', bio: 'Screen recordings of algorithms.' },
  { handle: 'nadia', name: 'Nadia', field: 'Informatics', bio: 'Notes worth photographing.' },
];

export const authorByHandle = (handle: string) => AUTHORS.find((a) => a.handle === handle);

export type SceneName = 'handshake' | 'mitosis' | 'carnot' | 'matrix' | 'sorting' | 'notes';

export interface Comment {
  author: string;
  text: string;
}

export interface Post {
  id: string;
  /** An author handle, or `you` for a post made on this device. */
  author: string;
  tag: string;
  caption: string;
  width: number;
  height: number;
  likes: number;
  comments: Comment[];
  /** Sample posts are drawn; a post of your own is an image or video URL. */
  scene?: SceneName;
  /** Length of the drawn loop in seconds; 0 for a still. */
  seconds?: number;
  url?: string;
  video?: boolean;
}

export const SAMPLE_POSTS: Post[] = [
  { id: 's-handshake', author: 'dina', tag: 'Computer Networks', scene: 'handshake', width: 960, height: 540, seconds: 5, likes: 214,
    caption: 'Three messages and the connection is open. If the last ACK is lost, the server keeps waiting and then sends SYN-ACK again.',
    comments: [{ author: 'raka', text: 'So that is why a SYN flood works.' }, { author: 'sinta', text: 'The timing finally makes sense.' }] },
  { id: 's-mitosis', author: 'ayu', tag: 'Biology', scene: 'mitosis', width: 540, height: 960, seconds: 6, likes: 532,
    caption: 'Mitosis in one loop. Say the four phases out loud while it plays.', comments: [{ author: 'bima', text: 'PMAT. Got it.' }] },
  { id: 's-carnot', author: 'sinta', tag: 'Thermodynamics', scene: 'carnot', width: 600, height: 600, seconds: 7, likes: 98,
    caption: 'The four strokes of a Carnot engine. Watch which two have no heat going in or out.', comments: [] },
  { id: 's-matrix', author: 'raka', tag: 'Linear Algebra', scene: 'matrix', width: 640, height: 800, seconds: 6, likes: 411,
    caption: 'A shear matrix, animated. The green and yellow arrows are its two columns.', comments: [{ author: 'nadia', text: 'Wish I had seen this first.' }] },
  { id: 's-sorting', author: 'bima', tag: 'Algorithms', scene: 'sorting', width: 840, height: 360, seconds: 9, likes: 176,
    caption: 'Bubble sort on a very wide screen recording. Nothing gets cut off, whatever its shape.', comments: [] },
  { id: 's-notes', author: 'nadia', tag: 'Shared note', scene: 'notes', width: 600, height: 800, seconds: 0, likes: 87,
    caption: 'A photo of my OSI notes. Stills sit in the same feed as video.', comments: [] },
];

export const SAMPLE_QUIZ = {
  question: 'Which message does the server send second in a TCP handshake?',
  options: ['SYN', 'SYN-ACK', 'ACK'],
  answer: 1,
};

/* ---- drawing ------------------------------------------------------------------------------------ */
const GREEN = '#8DC63F';
const INK = '#F4F6EE';
const DIM = '#5b665e';
const SUN = '#F5C73A';

type Ctx = CanvasRenderingContext2D;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
function text(c: Ctx, s: string, x: number, y: number, size: number, color = INK, align: CanvasTextAlign = 'center') {
  c.fillStyle = color;
  c.font = `800 ${size}px Bricolage, system-ui, sans-serif`;
  c.textAlign = align;
  c.fillText(s, x, y);
}
function disc(c: Ctx, x: number, y: number, r: number, color: string) {
  c.fillStyle = color;
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fill();
}
function line(c: Ctx, x1: number, y1: number, x2: number, y2: number, color: string, width = 4) {
  c.strokeStyle = color;
  c.lineWidth = width;
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.stroke();
}
function ground(c: Ctx, w: number, h: number, color: string) {
  c.fillStyle = color;
  c.fillRect(0, 0, w, h);
}

const SCENES: Record<SceneName, (c: Ctx, w: number, h: number, t: number) => void> = {
  handshake(c, w, h, t) {
    ground(c, w, h, '#1d2a22');
    text(c, 'TCP handshake', w / 2, 70, 40);
    line(c, 150, 120, 150, h - 60, DIM);
    line(c, w - 150, 120, w - 150, h - 60, DIM);
    text(c, 'You', 150, h - 24, 28, GREEN);
    text(c, 'Server', w - 150, h - 24, 28, GREEN);
    (['SYN', 'SYN-ACK', 'ACK'] as const).forEach((name, i) => {
      const y = 160 + i * 110;
      const k = ease(Math.max(0, Math.min(1, t * 3.6 - i)));
      if (!k) return;
      const from = i === 1 ? w - 150 : 150;
      const to = i === 1 ? 150 : w - 150;
      const x = from + (to - from) * k;
      line(c, from, y, x, y + 44 * k, GREEN);
      disc(c, x, y + 44 * k, 13, SUN);
      text(c, name, (from + to) / 2, y, 30);
    });
  },
  mitosis(c, w, h, t) {
    ground(c, w, h, '#152019');
    text(c, 'Mitosis', w / 2, 120, 52);
    const k = ease(Math.max(0, Math.min(1, (t - 0.2) / 0.6)));
    const cy = h / 2;
    const gap = k * 190;
    disc(c, w / 2, cy - gap, 130 - k * 28, '#3c6b34');
    disc(c, w / 2, cy + gap, 130 - k * 28, '#3c6b34');
    for (let i = 0; i < 4; i++) {
      const x = w / 2 - 54 + i * 36;
      line(c, x, cy - gap - 22, x + 12, cy - gap + 22, SUN, 11);
      line(c, x, cy + gap - 22, x + 12, cy + gap + 22, SUN, 11);
    }
    text(c, ['Prophase', 'Metaphase', 'Anaphase', 'Telophase'][Math.floor(t * 4) % 4]!, w / 2, h - 110, 42, GREEN);
  },
  carnot(c, w, h, t) {
    ground(c, w, h, '#2b2616');
    text(c, 'Carnot cycle', w / 2, 70, 40);
    const pts: [number, number][] = [[150, 150], [430, 220], [460, 460], [190, 390]];
    const names = ['expand, hot', 'expand, no heat', 'compress, cold', 'compress, no heat'];
    pts.forEach((p, i) => line(c, p[0], p[1], pts[(i + 1) % 4]![0], pts[(i + 1) % 4]![1], DIM, 7));
    const side = Math.floor(t * 4) % 4;
    const k = ease((t * 4) % 1);
    const a = pts[side]!;
    const b = pts[(side + 1) % 4]!;
    for (let i = 0; i < side; i++) line(c, pts[i]![0], pts[i]![1], pts[i + 1]![0], pts[i + 1]![1], SUN, 7);
    line(c, a[0], a[1], a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, SUN, 7);
    disc(c, a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, 18, INK);
    text(c, names[side]!, w / 2, h - 50, 34, SUN);
  },
  matrix(c, w, h, t) {
    ground(c, w, h, '#18202a');
    text(c, 'A matrix moves space', w / 2, 64, 34);
    const k = ease(0.5 - 0.5 * Math.cos(t * Math.PI * 2));
    const cx = w / 2;
    const cy = h / 2 + 30;
    const map = (x: number, y: number): [number, number] => [cx + (x + y * 0.7 * k) * 52, cy - (y + x * 0.25 * k) * 52];
    for (let i = -6; i <= 6; i++) {
      line(c, ...map(i, -6), ...map(i, 6), '#3a4656', 2);
      line(c, ...map(-6, i), ...map(6, i), '#3a4656', 2);
    }
    line(c, cx, cy, ...map(2, 0), GREEN, 9);
    line(c, cx, cy, ...map(0, 2), SUN, 9);
    disc(c, cx, cy, 8, INK);
    text(c, `[ 1  ${(0.7 * k).toFixed(1)} ]`, cx, h - 84, 34);
    text(c, `[ ${(0.25 * k).toFixed(1)}  1 ]`, cx, h - 40, 34);
  },
  sorting(c, w, h, t) {
    ground(c, w, h, '#241a1a');
    text(c, 'Bubble sort', 40, 56, 34, INK, 'left');
    const bars = [7, 3, 12, 1, 9, 5, 14, 2, 11, 6, 13, 4, 10, 8];
    const steps = Math.floor(t * 100);
    let done = 0;
    let hot = -1;
    outer: for (let i = 0; i < bars.length; i++) {
      for (let j = 0; j < bars.length - i - 1; j++) {
        if (done++ >= steps) {
          hot = j;
          break outer;
        }
        if (bars[j]! > bars[j + 1]!) [bars[j], bars[j + 1]] = [bars[j + 1]!, bars[j]!];
      }
    }
    const bw = (w - 80) / bars.length;
    bars.forEach((v, i) => {
      c.fillStyle = i === hot || i === hot + 1 ? SUN : GREEN;
      c.fillRect(40 + i * bw, h - 30 - v * 21, bw - 12, v * 21);
    });
  },
  notes(c, w, h) {
    ground(c, w, h, '#F6F4EC');
    for (let y = 130; y < h; y += 56) line(c, 0, y, w, y, '#d9d5c6', 2);
    text(c, 'OSI layers', 60, 96, 52, '#141816', 'left');
    ['7  Application', '6  Presentation', '5  Session', '4  Transport', '3  Network', '2  Data link', '1  Physical'].forEach((s, i) =>
      text(c, s, 60, 176 + i * 56, 36, '#2F7A1F', 'left'),
    );
    text(c, '"Please Do Not Throw', 60, 640, 32, '#141816', 'left');
    text(c, 'Sausage Pizza Away"', 60, 690, 32, '#141816', 'left');
  },
};

/** Draw a sample post at `t` (0 to 1 through its loop). Safe where canvas is unavailable. */
export function drawScene(canvas: HTMLCanvasElement | null, post: Post, t: number): void {
  if (!canvas || !post.scene) return;
  const c = canvas.getContext('2d');
  if (c) SCENES[post.scene](c, post.width, post.height, t);
}

/** The frame a still preview shows. */
export const POSTER_T = 0.72;
