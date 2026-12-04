/**
 * Line icons as SVG path data on a 24 x 24 grid, drawn by `Icon`.
 *
 * The shapes come from Lucide (lucide.dev, v0.460.0, ISC license, see
 * `docs/design/style/LICENSES.md`). Circles and rectangles are written as
 * paths, so one Skia `Path` draws each part.
 */

/** A circle as a path: two half arcs. */
function circle(cx: number, cy: number, r: number): string {
  return `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
}

/** A rectangle with round corners as a path. */
function roundRect(x: number, y: number, w: number, h: number, r: number): string {
  return (
    `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${h - 2 * r}` +
    `a${r} ${r} 0 0 1 ${-r} ${r}h${-(w - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${-r}` +
    `v${-(h - 2 * r)}a${r} ${r} 0 0 1 ${r} ${-r}z`
  );
}

export interface IconShape {
  /** Parts drawn as 2 pt lines. */
  readonly strokes: readonly string[];
  /** Parts drawn filled. */
  readonly fills?: readonly string[];
}

export const ICONS = {
  settings: {
    strokes: [
      'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z',
      circle(12, 12, 3),
    ],
  },
  bot: {
    strokes: [
      'M12 8V4H8',
      roundRect(4, 8, 16, 12, 2),
      'M2 14h2',
      'M20 14h2',
      'M15 13v2',
      'M9 13v2',
    ],
  },
  users: {
    strokes: [
      'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
      circle(9, 7, 4),
      'M22 21v-2a4 4 0 0 0-3-3.87',
      'M16 3.13a4 4 0 0 1 0 7.75',
    ],
  },
  globe: {
    strokes: [circle(12, 12, 10), 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20', 'M2 12h20'],
  },
  book: {
    strokes: [
      'M12 7v14',
      'M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z',
    ],
  },
  history: {
    strokes: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5', 'M12 7v5l4 2'],
  },
  play: {
    strokes: [],
    fills: ['M7 4.5 19.5 12 7 19.5z'],
  },
  graduation: {
    strokes: [
      'M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z',
      'M22 10v6',
      'M6 12.5V16a6 3 0 0 0 12 0v-3.5',
    ],
  },
  chevronRight: {
    strokes: ['m9 18 6-6-6-6'],
  },
  chevronLeft: {
    strokes: ['m15 18-6-6 6-6'],
  },
  check: {
    strokes: ['M20 6 9 17l-5-5'],
  },
  link: {
    strokes: [
      'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71',
      'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71',
    ],
  },
  // Settings rows (#360).
  checkCheck: {
    strokes: ['M18 6 7 17l-5-5', 'm22 10-7.5 7.5L13 16'],
  },
  lightbulb: {
    strokes: [
      'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5',
      'M9 18h6',
      'M10 22h4',
    ],
  },
  fastForward: {
    strokes: ['M13 19 22 12 13 5z', 'M2 19 11 12 2 5z'],
  },
  flipVertical: {
    strokes: [
      'm17 3-5 5-5-5h10',
      'm17 21-5-5-5 5h10',
      'M4 12H2',
      'M10 12H8',
      'M16 12h-2',
      'M22 12h-2',
    ],
  },
  gauge: {
    strokes: ['m12 14 4-4', 'M3.34 19a10 10 0 1 1 17.32 0'],
  },
  volume: {
    strokes: [
      'M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z',
      'M16 9a5 5 0 0 1 0 6',
      'M19.364 18.364a9 9 0 0 0 0-12.728',
    ],
  },
  vibrate: {
    strokes: ['m2 8 2 2-2 2 2 2-2 2', 'm22 8-2 2 2 2-2 2 2 2', roundRect(8, 5, 8, 14, 1)],
  },
  languages: {
    strokes: ['m5 8 6 6', 'm4 14 6-6 2-3', 'M2 5h12', 'M7 2h1', 'm22 22-5-10-5 10', 'M14 18h6'],
  },
  image: {
    strokes: [
      roundRect(3, 3, 18, 18, 2),
      circle(9, 9, 2),
      'm21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21',
    ],
  },
  smartphone: {
    strokes: [roundRect(5, 2, 14, 20, 2), 'M12 18h.01'],
  },
  house: {
    strokes: [
      'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8',
      'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
    ],
  },
  palette: {
    strokes: [
      circle(13.5, 6.5, 0.5),
      circle(17.5, 10.5, 0.5),
      circle(8.5, 7.5, 0.5),
      circle(6.5, 12.5, 0.5),
      'M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10c.926 0 1.648-.746 1.648-1.688 0-.437-.18-.835-.437-1.125-.29-.289-.438-.652-.438-1.125a1.64 1.64 0 0 1 1.668-1.668h1.996c3.051 0 5.555-2.503 5.555-5.554C21.965 6.012 17.461 2 12 2z',
    ],
    fills: [
      circle(13.5, 6.5, 0.5),
      circle(17.5, 10.5, 0.5),
      circle(8.5, 7.5, 0.5),
      circle(6.5, 12.5, 0.5),
    ],
  },
  list: {
    strokes: ['M3 12h.01', 'M3 18h.01', 'M3 6h.01', 'M8 12h13', 'M8 18h13', 'M8 6h13'],
  },
  menu: {
    strokes: ['M4 12h16', 'M4 6h16', 'M4 18h16'],
  },
  trash: {
    strokes: [
      'M3 6h18',
      'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6',
      'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2',
      'M10 11v6',
      'M14 11v6',
    ],
  },
  bell: {
    strokes: ['M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9', 'M10.3 21a1.94 1.94 0 0 0 3.4 0'],
  },
  bellOff: {
    strokes: [
      'M8.7 3A6 6 0 0 1 18 8a21.3 21.3 0 0 0 .6 5',
      'M17 17H3s3-2 3-9a4.67 4.67 0 0 1 .3-1.7',
      'M10.3 21a1.94 1.94 0 0 0 3.4 0',
      'm2 2 20 20',
    ],
  },
  chart: {
    strokes: ['M3 3v16a2 2 0 0 0 2 2h16', 'M18 17V9', 'M13 17V5', 'M8 17v-3'],
  },
  shield: {
    strokes: [
      'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z',
    ],
  },
  // Friends on Home (#486).
  handshake: {
    strokes: [
      'm11 17 2 2a1 1 0 1 0 3-3',
      'm14 14 2.5 2.5a1 1 0 1 0 3-3l-3.88-3.88a3 3 0 0 0-4.24 0l-.88.88a1 1 0 1 1-3-3l2.81-2.81a5.79 5.79 0 0 1 7.06-.87l.47.28a2 2 0 0 0 1.42.25L21 4',
      'm21 3 1 11h-2',
      'M3 3 2 14l6.5 6.5a1 1 0 1 0 3-3',
      'M3 4h8',
    ],
  },
  trophy: {
    strokes: [
      'M6 9H4.5a2.5 2.5 0 0 1 0-5H6',
      'M18 9h1.5a2.5 2.5 0 0 0 0-5H18',
      'M4 22h16',
      'M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20.24 7 22',
      'M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20.24 17 22',
      'M18 2H6v7a6 6 0 0 0 12 0V2Z',
    ],
  },
  // Leaderboards (#502): the global board switch and "How ratings work" (it also uses `clock`).
  lock: {
    strokes: [roundRect(3, 11, 18, 11, 2), 'M7 11V7a5 5 0 0 1 10 0v4'],
  },
  circleHelp: {
    strokes: [circle(12, 12, 10), 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3', 'M12 17h.01'],
  },
  swords: {
    strokes: [
      'M14.5 17.5L3 6V3h3l11.5 11.5',
      'M13 19l6-6',
      'M16 16l4 4',
      'M19 21l2-2',
      'M14.5 6.5L18 3h3v3l-3.5 3.5',
      'M5 14l4 4',
      'M7 17l-3 3',
      'M3 19l2 2',
    ],
  },
  // A problem: error popups and lines (#462).
  circleAlert: {
    strokes: [circle(12, 12, 10), 'M12 8v4', 'M12 16h.01'],
  },
  // Report or block a player (#435).
  flag: {
    strokes: ['M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z', 'M4 22v-7'],
  },
  // Settings → Blocked players (#435).
  userX: {
    strokes: [
      'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2',
      circle(9, 7, 4),
      'M17 8l5 5',
      'M22 8l-5 5',
    ],
  },
  // Settings → Account (#402).
  user: {
    strokes: ['M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2', circle(12, 7, 4)],
  },
  logOut: {
    strokes: ['M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4', 'M16 17l5-5-5-5', 'M21 12H9'],
  },
  // Apple's logo, only for Sign in with Apple (#563). Not Lucide: the
  // shape is Simple Icons' "apple" (CC0); the mark is Apple's.
  apple: {
    strokes: [],
    fills: [
      'M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701',
    ],
  },
  keyRound: {
    strokes: [
      'M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z',
      circle(16.5, 7.5, 0.5),
    ],
  },
  // Join with a code (#333).
  keyboard: {
    strokes: [
      'M10 8h.01',
      'M12 12h.01',
      'M14 8h.01',
      'M16 12h.01',
      'M18 8h.01',
      'M6 8h.01',
      'M7 16h10',
      'M8 12h.01',
      roundRect(2, 4, 20, 16, 2),
    ],
  },
  // The game dock and the turn clock (#499).
  clock: {
    strokes: [circle(12, 12, 10), 'M12 6v6l4 2'],
  },
  undo: {
    strokes: ['M9 14 4 9l5-5', 'M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11'],
  },
  // Stop (fast forward, #185).
  square: {
    strokes: [roundRect(3, 3, 18, 18, 2)],
  },
  doorOpen: {
    strokes: [
      'M11 20H2',
      'M11 4.562v16.157a1 1 0 0 0 1.242.97L19 20V5.562a2 2 0 0 0-1.515-1.94l-4-1A2 2 0 0 0 11 4.561z',
      'M11 4H8a2 2 0 0 0-2 2v14',
      'M14 12h.01',
      'M22 20h-3',
    ],
  },
  layers: {
    strokes: [
      'm12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z',
      'm22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65',
      'm22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65',
    ],
  },
  // Asodio's ace-two (#574): two dice side by side, one pip and two. Our own paths.
  diceAceTwo: {
    strokes: [
      roundRect(1.5, 7, 10, 10, 2),
      'M6.5 12h.01',
      roundRect(12.5, 7, 10, 10, 2),
      'M15.5 10h.01',
      'M19.5 14h.01',
    ],
  },
  dices: {
    strokes: [
      roundRect(2, 10, 12, 12, 2),
      'm17.92 14 3.5-3.5a2.24 2.24 0 0 0 0-3l-5-4.92a2.24 2.24 0 0 0-3 0L10 6',
      'M6 18h.01',
      'M10 14h.01',
      'M15 6h.01',
      'M18 9h.01',
    ],
  },
  // What's new (#471).
  sparkles: {
    strokes: [
      'M9.937 15.5A2 2 0 0 0 8.5 14.063l-6.135-1.582a.5.5 0 0 1 0-.962L8.5 9.936A2 2 0 0 0 9.937 8.5l1.582-6.135a.5.5 0 0 1 .963 0L14.063 8.5A2 2 0 0 0 15.5 9.937l6.135 1.581a.5.5 0 0 1 0 .964L15.5 14.063a2 2 0 0 0-1.437 1.437l-1.582 6.135a.5.5 0 0 1-.963 0z',
      'M20 3v4',
      'M22 5h-4',
      'M4 17v2',
      'M5 18H3',
    ],
  },
  // Friends and Add a friend in the Figma pass (#503).
  userPlus: {
    strokes: ['M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2', circle(9, 7, 4), 'M19 8v6', 'M22 11h-6'],
  },
  send: {
    strokes: [
      'M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z',
      'm21.854 2.147-10.94 10.939',
    ],
  },
  ellipsis: {
    strokes: [circle(12, 12, 1), circle(19, 12, 1), circle(5, 12, 1)],
  },
  info: {
    strokes: [circle(12, 12, 10), 'M12 16v-4', 'M12 8h.01'],
  },
  compass: {
    strokes: [
      circle(12, 12, 10),
      'm16.24 7.76-1.804 5.411a2 2 0 0 1-1.265 1.265L7.76 16.24l1.804-5.411a2 2 0 0 1 1.265-1.265z',
    ],
  },
  search: {
    strokes: [circle(11, 11, 8), 'm21 21-4.3-4.3'],
  },
  share: {
    strokes: ['M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8', 'M16 6l-4-4-4 4', 'M12 2v13'],
  },
  messageCircle: {
    strokes: ['M7.9 20A9 9 0 1 0 4 16.1L2 22Z'],
  },
  rotateCcw: {
    strokes: ['M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8', 'M3 3v5h5'],
  },
  chevronDown: {
    strokes: ['m6 9 6 6 6-6'],
  },
  clipboard: {
    strokes: [
      roundRect(8, 2, 8, 4, 1),
      'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2',
    ],
  },
  mail: {
    strokes: [roundRect(2, 4, 20, 16, 2), 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7'],
  },
  // Close buttons: the game menu (#515), the welcome consent step (#520) and the invite wait screen (#516).
  x: {
    strokes: ['M18 6 6 18', 'm6 6 12 12'],
  },
  // Support Tavlaki (#590): the Settings row, the Support screen and the ask card.
  heart: {
    strokes: [
      'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z',
    ],
  },
  coffee: {
    strokes: [
      'M10 2v2',
      'M14 2v2',
      'M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1',
      'M6 2v2',
    ],
  },
  star: {
    strokes: [
      'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z',
    ],
  },
  externalLink: {
    strokes: [
      'M15 3h6v6',
      'M10 14 21 3',
      'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
    ],
  },
} as const satisfies Record<string, IconShape>;

export type IconName = keyof typeof ICONS;
