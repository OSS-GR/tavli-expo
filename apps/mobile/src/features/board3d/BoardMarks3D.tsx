/**
 * The marks the 3D board draws over its picture, in screen points: the count
 * badges and Asodio's frozen checkers (parity M8, M10). The top camera sees a
 * tower from above, so its height does not show: every stack the flat board
 * badges gets the same badge here, on its top checker. The marks come from
 * the same `layoutBoard` picture as the Skia board's (`BoardScene`), laid out
 * on the screen geometry, so they sit where the Skia board puts them.
 */
import type { ThemeManifest } from '@tavli/themes';
import { Text, View } from 'react-native';

import type { BoardPicture } from '@/features/board/boardModel';
import { FROZEN_MARK } from '@/features/board/marks';

function rgba(hex: string, opacity: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${opacity})`;
}

export function BoardMarks3D({
  theme,
  picture,
  hidden,
  testID,
}: {
  theme: ThemeManifest;
  picture: BoardPicture;
  /** Checkers in flight: their marks wait for them. */
  hidden: ReadonlySet<string>;
  testID?: string;
}) {
  const badge = theme.checkers.badge;
  return (
    <View
      pointerEvents="none"
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
      style={FILL}
      {...(testID ? { testID } : {})}>
      {picture.checkers.map((c) =>
        c.frozen && !hidden.has(c.key) ? (
          <View
            key={`frozen:${c.key}`}
            testID={testID ? `${testID}-frozen-${c.key}` : undefined}
            style={{
              position: 'absolute',
              left: c.x - c.r,
              top: c.y - c.r,
              width: 2 * c.r,
              height: 2 * c.r,
              borderRadius: c.r,
              backgroundColor: rgba(FROZEN_MARK.shade.color, FROZEN_MARK.shade.opacity),
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <View
              style={{
                width: 2 * c.r * FROZEN_MARK.ring.radius,
                height: 2 * c.r * FROZEN_MARK.ring.radius,
                borderRadius: c.r * FROZEN_MARK.ring.radius,
                borderWidth: c.r * FROZEN_MARK.ring.width,
                borderColor: rgba(FROZEN_MARK.ring.color, FROZEN_MARK.ring.opacity),
              }}
            />
          </View>
        ) : null,
      )}
      {picture.badges.map((b) => {
        const r = badge.radius * b.r;
        return (
          <View
            key={`badge:${b.key}`}
            testID={testID ? `${testID}-badge-${b.key}` : undefined}
            style={{
              position: 'absolute',
              left: b.x - r,
              top: b.y - r,
              width: 2 * r,
              height: 2 * r,
              borderRadius: r,
              backgroundColor: badge.fill,
              borderWidth: badge.borderWidth * b.r,
              borderColor: badge.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}>
            <Text
              allowFontScaling={false}
              style={{
                color: badge.text,
                fontSize: badge.fontSize * b.r,
                fontWeight: '700',
                includeFontPadding: false,
              }}>
              {b.count}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

// Plain objects: the marks are placed in points from the picture.
const FILL = { position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 } as const;
