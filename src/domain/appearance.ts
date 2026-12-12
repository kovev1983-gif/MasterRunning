import type { CSSProperties } from 'react';
export const accents = [
  ['brand', 'Фирменный'],
  ['#007958', 'Мята'],
  ['#086faa', 'Лагуна'],
  ['#7944bf', 'Сирень'],
  ['#ab4a22', 'Терракота'],
  ['#ad325f', 'Ягода'],
];
export const patterns = [
  ['run', 'Беговые мелочи'],
  ['trails', 'Тропы'],
  ['stadium', 'Стадион'],
  ['dots', 'Точки'],
  ['plain', 'Без узора'],
];
const old: Record<string, string> = { green: '#338663', blue: '#467ba6', amber: '#ad7633' };
const color = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const format = (rgb: number[]) =>
  '#' + rgb.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a: string, b: string, t: number) =>
  format(color(a).map((n, i) => n * (1 - t) + color(b)[i] * t));
const lum = (hex: string) =>
  color(hex)
    .map((n) => n / 255)
    .map((n) => (n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4))
    .reduce((s, n, i) => s + n * [0.2126, 0.7152, 0.0722][i], 0);
const contrast = (a: string, b: string) =>
  (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
export function safeInk(hex: string | undefined) {
  return (hex && (/^#[a-f0-9]{6}$/i.test(hex) ? hex : old[hex])) || old.green;
}
export function accentStyle(accent: string | undefined, dark: boolean): CSSProperties {
  if (!accent || !/^#[a-f0-9]{6}$/i.test(accent)) return {};
  const surface = dark ? '#1b2232' : '#ffffff',
    bg = dark ? '#101521' : '#f2f4f9',
    toward = dark ? '#ffffff' : '#000000';
  let ink = accent;
  for (let t = 0; t <= 1 && (contrast(ink, surface) < 4.7 || contrast(ink, bg) < 4.7); t += 0.025)
    ink = mix(accent, toward, Math.min(1, t + 0.025));
  const on = contrast(ink, '#ffffff') > contrast(ink, '#101521') ? '#ffffff' : '#101521';
  return {
    '--accent': ink,
    '--on-accent': on,
    '--accent-soft': mix(surface, ink, dark ? 0.23 : 0.12),
    '--lime': mix(accent, '#ffffff', 0.47),
    '--bg': mix(bg, accent, dark ? 0.045 : 0.04),
    '--line': mix(dark ? '#343f53' : '#dce1eb', accent, 0.06),
    '--brand-color': ink,
  } as CSSProperties;
}
const motifMarks: Record<string, string[]> = {
  run: [
    '<path d="M2 14l4-2 3-6 3 4 4 2 6 1v4q-10 2-20 0zM8 11l3 2m0-3 3 2"/>',
    '<circle cx="12" cy="13" r="7"/><path d="M12 9v5l3 1M10 3h4m3 3 2-2"/>',
    '<path d="m7 8 3-2h5l2 2v12H7zm3-5h4v3m-7 8h10"/><path d="m10 15 2-2h2"/>',
    '<path d="M5 20V4q3-2 6 0t7 0v8q-4 2-7 0t-6 0"/>',
    '<path d="M2 13h5l3-7 4 13 3-7h5"/>',
    '<circle cx="11" cy="9" r="5"/><path d="m8 14-2 6 4-2 3 2 1-7"/>',
    '<circle cx="15" cy="4" r="2"/><path d="m4 12 4-5 4 1 3 5 5 1M12 8l-4 6 5 3-2 5m-3-8-3 5H1"/>',
    '<path d="m4 16 12-9-7 1m7-1-2 7"/>',
    '<ellipse cx="8" cy="10" rx="3" ry="5" transform="rotate(-17 8 10)"/><ellipse cx="15" cy="15" rx="3" ry="5" transform="rotate(14 15 15)"/><path d="m6 17 3 1m5 4 3-1"/>',
  ],
  trails: [
    '<path d="m2 18 7-12 4 7 3-5 6 10zM6 12l3 2 2-2"/>',
    '<path d="m12 3-6 8h3l-4 6h14l-4-6h3zm0 14v5"/>',
    '<path d="M2 18c0-6 14 1 15-5s-9-2-8-7 8-3 12-1"/>',
    '<path d="M11 20s-6-7-6-11a6 6 0 0 1 12 0c0 4-6 11-6 11z"/><circle cx="11" cy="9" r="2"/>',
  ],
  stadium: [
    '<rect x="2" y="6" width="20" height="12" rx="6"/><rect x="5" y="9" width="14" height="6" rx="3"/>',
    '<path d="M3 18h18M5 18V8h12v10M5 11h12m-4-3 3 3m-8-3 3 3"/>',
    '<path d="m3 15 12-11 5 5-12 11zM7 15l3 3m4-12 4 4"/>',
    '<path d="M4 19V5h16l-4 4 4 3H4"/>',
  ],
};
export type Look = {
  appAccent?: string;
  chatPattern?: boolean;
  chatMotif?: string;
  chatTint?: string;
  chatColor?: string;
  chatOpacity?: number;
};
export function patternStyle(v: Look): CSSProperties {
  const motif = v.chatMotif ?? 'run',
    tint = v.chatTint,
    ink = safeInk(v.chatColor),
    opacity = Math.min(0.4, Math.max(0, (v.chatOpacity ?? 12) / 100));
  const style: CSSProperties = {
    backgroundColor:
      tint && /^#[a-f0-9]{6}$/i.test(tint)
        ? 'color-mix(in srgb, ' + tint + ' 26%, var(--surface))'
        : 'var(--soft)',
    backgroundImage: 'none',
  };
  if (v.chatPattern === false || motif === 'plain' || !opacity) return style;
  if (motif === 'dots')
    return {
      ...style,
      backgroundImage:
        'radial-gradient(' +
        ink +
        Math.round(opacity * 255)
          .toString(16)
          .padStart(2, '0') +
        ' 1.25px, transparent 1.5px)',
      backgroundSize: '12px 12px',
    };
  const shapes = motifMarks[motif] ?? motifMarks.run;
  const pos = [
    [2, 4, -15],
    [35, 0, 12],
    [68, 8, -9],
    [15, 36, 13],
    [48, 32, -16],
    [83, 43, 16],
    [0, 68, 8],
    [39, 65, 16],
    [72, 73, -14],
  ];
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" width="110" height="98" viewBox="0 0 110 98"><g fill="none" stroke="' +
    ink +
    '" opacity="' +
    opacity +
    '" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">' +
    pos
      .map(
        ([x, y, r], i) =>
          '<g transform="translate(' +
          x +
          ' ' +
          y +
          ') rotate(' +
          r +
          ' 10 10) scale(.84)">' +
          shapes[i % shapes.length] +
          '</g>',
      )
      .join('') +
    '</g></svg>';
  return {
    ...style,
    backgroundSize: '110px 98px',
    backgroundImage: 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")',
  };
}
