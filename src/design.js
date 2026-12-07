import logo1Url from './assets/logos/logo1.png';
import logo2WhiteUrl from './assets/logos/logo2-white.png';
import logo2BlackUrl from './assets/logos/logo2-black.png';

export const COLORS = [
  ['Hot pink', '#FF2E88'], ['Cherry red', '#E8202A'], ['Coral', '#FF6B5B'], ['Tangerine', '#FF7A00'],
  ['Sunshine', '#FFD000'], ['Lime', '#9BE22D'], ['Kelly green', '#00B84A'], ['Teal', '#00B3A4'],
  ['Sky', '#00B4FF'], ['Cobalt', '#2450FF'], ['Grape', '#7B2FFF'], ['Magenta', '#D62CF0'],
];

const presetFiles = import.meta.glob('./assets/presets/*.jpg', { eager: true, query: '?url', import: 'default' });
const PRESET_ORDER = [
  ['wakeskated', 'Have you wakeskated'], ['disc-golf', 'Disc golf'], ['island', 'Treasure island'], ['captain', 'Captain'],
  ['parrot', 'Parrot'], ['ship-blue', 'Ship, blue sky'], ['treasure', 'Treasure chest'], ['ship-clouds', 'Ship, clouds'],
  ['ship-pink', 'Ship, pink sky'], ['longship', 'Longship'],
];
export const PRESETS = PRESET_ORDER.map(([id, name]) => ({ id, name, url: presetFiles[`./assets/presets/${id}.jpg`] }));

export const LOGOS = { l1: logo1Url, l2white: logo2WhiteUrl, l2black: logo2BlackUrl };
export const SPOTS = [['ft', 'Front, top'], ['fb', 'Front, bottom'], ['bt', 'Back, top'], ['bb', 'Back, bottom']];

export const DEFAULT_DESIGN = {
  top: { mode: 'color', color: '#00B4FF', art: 'wakeskated' },
  bottom: { mode: 'art', color: '#FF2E88', art: 'wakeskated' },
  edge: '#FFD000',
  logo: 'l1',
  spot: 'bb',
  l2White: true,
};

// Share links carry everything except uploaded images, which never leave the visitor's device.
export function encodeDesign(d) {
  const json = JSON.stringify(d);
  return btoa(unescape(encodeURIComponent(json))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeDesign(str) {
  try {
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/');
    const d = JSON.parse(decodeURIComponent(escape(atob(b64))));
    const colorOk = (c) => typeof c === 'string' && COLORS.some(([, hex]) => hex === c);
    const artOk = (a) => PRESETS.some((p) => p.id === a);
    const face = (f, def) => ({
      mode: ['color', 'art'].includes(f?.mode) ? f.mode : def.mode, // uploads can't travel in a link
      color: colorOk(f?.color) ? f.color : def.color,
      art: artOk(f?.art) ? f.art : def.art,
    });
    return {
      top: face(d.top, DEFAULT_DESIGN.top),
      bottom: face(d.bottom, DEFAULT_DESIGN.bottom),
      edge: colorOk(d.edge) ? d.edge : DEFAULT_DESIGN.edge,
      logo: d.logo === 'l2' ? 'l2' : 'l1',
      spot: SPOTS.some(([id]) => id === d.spot) ? d.spot : DEFAULT_DESIGN.spot,
      l2White: d.l2White !== false,
    };
  } catch {
    return null;
  }
}
