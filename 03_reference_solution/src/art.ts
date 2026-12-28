import type { TowerFamily } from './types';
const icons: Record<string, string> = {
  heart: '<path fill="#fc6753" stroke="none" d="M12 22 1 11V5l4-3h4l3 3 3-3h4l4 3v6Z"/>',
  coin: '<path fill="#ffbf3e" stroke="#ffe197" d="m12 1 10 6v10l-10 6-10-6V7Z"/><path stroke="#b46c12" d="m12 8 3 4-3 4-3-4Z"/>',
  kill: '<circle cx="12" cy="12" r="8"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/>',
  path: '<circle cx="4" cy="18" r="2"/><circle cx="20" cy="6" r="2"/><path d="M6 18h11a3 3 0 0 0 0-6H7a3 3 0 0 1 0-6h11"/>',
  sound: '<path d="M3 9h4l5-5v16l-5-5H3ZM16 8q4 4 0 8m3-11q6 7 0 14"/>',
  muted: '<path d="M3 9h4l5-5v16l-5-5H3ZM16 9l6 6m0-6-6 6"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9 9a3 3 0 1 1 4 3l-1 1v1m0 3v.2"/>',
  restart: '<path d="M3 10a9 9 0 1 1 2 8M3 4v6h6"/>',
  center: '<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/><circle cx="12" cy="12" r="3"/>',
  pause: '<path stroke-width="4" d="M8 5v14M16 5v14"/>',
  play: '<path fill="currentColor" d="M6 4v16l13-8Z"/>',
};
export const icon = (name: string) =>
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' +
  icons[name] +
  '</svg>';
export function portrait(type: TowerFamily, color: string) {
  const top = {
    rapid:
      '<path fill="#1f3048" d="M23 36v-9l27-8 15 13v14L38 56Z"/><path fill="currentColor" d="m23 27 19-10 23 10-19 10Zm23 12 19-10v12L46 51Z"/><path stroke="#273044" stroke-width="10" d="m28 31-22-11m32 7L16 16"/><path stroke="#9bcaff" stroke-width="5" d="M30 29 6 17m34 7L16 12"/><path stroke="#303845" stroke-width="7" d="m11 14-3 8m13-13-3 8"/><path fill="#ffc830" d="m50 40 11-6v5l-11 6Z"/>',
    frost:
      '<path fill="currentColor" d="m40 3 14 23-14 23-14-23Z"/><path fill="#baffff" d="M40 3v27l-14-4Z"/><path fill="#057d89" d="M40 49V30l14-4Z"/><ellipse cx="40" cy="33" rx="26" ry="7" stroke="#abfff7" stroke-width="2" fill="none" transform="rotate(-18 40 33)"/><path fill="currentColor" d="m17 25 9 21-5 3-7-13Zm46 0-9 21 5 3 7-13Z"/>',
    laser:
      '<path fill="#8c2850" d="M27 46 19 14l10 6 11 24 11-24 10-6-8 32-13 9Z"/><path fill="currentColor" d="M27 45 19 14l9 13 5 21Zm26 0 8-31-9 13-5 21ZM40 4l9 16-9 20-9-20Z"/><path fill="#ffcbdd" d="M40 4v20l-9-4Z"/><circle fill="#fff" cx="40" cy="19" r="4"/>',
    splash:
      '<path fill="currentColor" d="M20 33 40 23l23 11v12L40 56 20 46Z"/><path fill="#263243" d="M48 47 31 48 11 20 36 6l20 27Z"/><path stroke="currentColor" stroke-width="6" d="m21 32 26-14"/><ellipse cx="24" cy="13" rx="15" ry="9" transform="rotate(-29 24 13)" fill="#87919b"/><ellipse cx="24" cy="13" rx="10" ry="6" transform="rotate(-29 24 13)" fill="#151e2c"/><circle cx="51" cy="39" r="9" fill="currentColor"/><circle cx="51" cy="39" r="4" fill="#ffe698"/>',
  }[type];
  return (
    '<svg class="portrait" viewBox="0 0 80 74" style="color:' +
    color +
    '"><ellipse cx="40" cy="61" rx="34" ry="10" fill="#151c26"/><path fill="#516077" d="m10 49 30-13 30 13v10L40 71 10 59Z"/><path fill="currentColor" d="M10 52 40 64l30-12v4L40 68 10 56Z"/><path fill="#c8d4db" d="m10 49 30-13 30 13-30 12Z"/><ellipse cx="40" cy="47" rx="21" ry="8" fill="#364257"/>' +
    top +
    '</svg>'
  );
}
