import type { AppTheme } from './types';
import { walnutKafeneio } from './walnut-kafeneio';

/**
 * The app colors of Carved Walnut, the board rendered in Blender. It is the
 * same walnut as Walnut Kafeneio, so it keeps those colors, on a background
 * a little deeper, like the shade in its carved fields.
 */
export const carvedWalnut = {
  ...walnutKafeneio,
  id: 'carved-walnut',
  colors: { ...walnutKafeneio.colors, background: '#33241A' },
} as const satisfies AppTheme;
