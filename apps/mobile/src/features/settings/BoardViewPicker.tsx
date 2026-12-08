/**
 * Board view for pass-and-play: Flip / Face-to-face / Fixed (wireframes 5
 * and 10, #394). It edits Settings → Board view, so the new-game screen,
 * the game menu and Settings always agree, and a change applies at once,
 * also in a game.
 */
import { useTranslation } from 'react-i18next';
import { Text } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { SegmentedControl, type SegmentOption } from '@/components/settings/SegmentedControl';

import { BOARD_FLIP_MODES, type BoardFlipMode } from './settings';
import { useSettings } from './store';

/** The text keys of each view's one-line hint. */
export const BOARD_VIEW_HINTS = {
  flip: 'settings.boardView.flipHint',
  faceToFace: 'settings.boardView.faceToFaceViewHint',
  fixed: 'settings.boardView.fixedHint',
} as const satisfies Record<BoardFlipMode, string>;

export function BoardViewPicker({ testID }: { testID: string }) {
  const { t } = useTranslation();
  const mode = useSettings((s) => s.boardFlipMode);
  const setSetting = useSettings((s) => s.setSetting);

  const options: SegmentOption<BoardFlipMode>[] = BOARD_FLIP_MODES.map((value) => ({
    value,
    label: t(`settings.boardView.${value}`),
  }));

  return (
    <>
      <SegmentedControl
        testID={testID}
        label={t('settings.boardView.label')}
        options={options}
        value={mode}
        onChange={(value) => setSetting('boardFlipMode', value)}
      />
      <Text testID={`${testID}-hint`} style={styles.hint}>
        {t(BOARD_VIEW_HINTS[mode])}
      </Text>
    </>
  );
}

const styles = StyleSheet.create((theme) => ({
  hint: {
    ...theme.type.caption,
    color: theme.colors.textDim,
    paddingTop: theme.space.xs,
  },
}));
