/**
 * Settings → Board & look (#501, Figma "08 Settings"): a big preview of
 * the board as picked (the live 3D board when the game draws one, ADR-0012:
 * the only GL view on the page; the pickers stay pictures), a row of the board themes, the app colors right
 * under them (they follow the board by default), Board starting position
 * (Portrait or Landscape, with pictures, #623), Your home
 * and Pass-and-play view. Every pick saves at once and shows in the
 * preview.
 *
 * App colors (#528, Figma "13 Matching color themes"): Match the board (the
 * default) takes the colors made for the picked board; a theme keeps its
 * colors with any board. The whole app, this page too, changes at once.
 *
 * Face-to-face is not built yet (owner: after MVP1): it is a locked row
 * with a "Soon" chip, not an option of the view picker.
 */
import { MATCH_BOARD, THEME_CHOICES, themeForBoard, themes, type ThemeChoice } from '@tavli/ui';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { SectionCard, SectionRow } from '@/components/SectionCard';
import { SectionHeader } from '@/components/SectionHeader';
import { OptionList, type ListOption } from '@/components/settings/OptionList';
import { SegmentedControl, type SegmentOption } from '@/components/settings/SegmentedControl';
import { Surface } from '@/components/Surface';
import { boardLayout, useBoardTheme } from '@/features/board/boardTheme';
import { SAMPLE_POSITIONS } from '@/features/board/positions';
import { StaticBoard } from '@/features/board/StaticBoard';
import { useBoard3D } from '@/features/board3d/useBoard3D';

import { BoardLayoutPicker } from './BoardLayoutPicker';
import { BoardThemeStrip } from './BoardThemeStrip';
import { BlockHint } from './SettingBlock';
import {
  BOARD_FLIP_MODES,
  HOME_BOARD_SIDES,
  type BoardFlipMode,
  type HomeBoardSide,
} from './settings';
import { SettingsChip } from './SettingsChip';
import { SettingsPage } from './SettingsPage';
import { useSettings } from './store';

export function BoardLookSettings({ onBack }: { onBack?: () => void }) {
  const { t } = useTranslation();
  const boardTheme = useBoardTheme();
  const homeSide = useSettings((s) => s.homeBoardSide);
  const flipMode = useSettings((s) => s.boardFlipMode);
  const appTheme = useSettings((s) => s.theme);
  const boardThemeId = useSettings((s) => s.boardTheme);
  const setSetting = useSettings((s) => s.setSetting);
  const { Board3D, onRendererFailed } = useBoard3D();

  const homeOptions: SegmentOption<HomeBoardSide>[] = HOME_BOARD_SIDES.map((side) => ({
    value: side,
    label: t(`settings.homeBoard.${side}`),
  }));
  const viewOptions: SegmentOption<BoardFlipMode>[] = BOARD_FLIP_MODES.map((mode) => ({
    value: mode,
    label: t(`settings.boardView.${mode}`),
  }));
  const matched = themeForBoard(boardThemeId);
  const themeOptions: ListOption<ThemeChoice>[] = THEME_CHOICES.map((choice) =>
    choice === MATCH_BOARD
      ? {
          value: choice,
          label: t('settings.theme.matchBoard'),
          hint: t(`settings.theme.matchBoardHint.${themes[matched].scheme}`, {
            theme: t(`themes.${matched}`),
          }),
        }
      : {
          value: choice,
          label: t(`themes.${choice}`),
          hint: t(`settings.theme.${themes[choice].scheme}`),
        },
  );
  // The board as on a table: wide and low, so it fits the card.
  const aspectRatio = boardLayout(boardTheme, 'classic', homeSide).aspectRatio;

  return (
    <SettingsPage
      title={t('settings.boardLook.title')}
      onBack={onBack}
      testID="settings-board-look-screen"
      backTestID="settings-board-look-back">
      <Surface tier="raised" style={styles.preview}>
        <View
          style={{ aspectRatio }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          {Board3D !== null ? (
            // A picture to look at: no touch reaches it, so the page scrolls over it.
            <View style={styles.still} pointerEvents="none" collapsable={false}>
              <Board3D
                testID="settings-board-preview"
                theme={boardTheme}
                layout="classic"
                board={SAMPLE_POSITIONS.start}
                view={PREVIEW_VIEW}
                mover="white"
                legal={[]}
                positionKey="settings-preview"
                flights={[]}
                onFlightDone={() => {}}
                onMove={() => false}
                onRendererFailed={onRendererFailed}
              />
            </View>
          ) : (
            <StaticBoard
              testID="settings-board-preview"
              board={SAMPLE_POSITIONS.start}
              view={PREVIEW_VIEW}
              layout="classic"
            />
          )}
        </View>
      </Surface>

      <View style={styles.group}>
        <SectionHeader title={t('settings.boardTheme.label')} />
        <BoardThemeStrip testID="settings-board-theme" />
        <BlockHint>
          {appTheme === MATCH_BOARD
            ? t('settings.boardTheme.hintMatched')
            : t('settings.boardTheme.hint')}
        </BlockHint>
      </View>

      <View style={styles.group}>
        <SectionHeader title={t('settings.theme.label')} />
        <OptionList
          testID="settings-theme"
          label={t('settings.theme.label')}
          options={themeOptions}
          value={appTheme}
          onChange={(value) => setSetting('theme', value)}
        />
        <BlockHint>{t('settings.theme.hint')}</BlockHint>
      </View>

      <View style={styles.group}>
        <SectionCard title={t('settings.boardLayout.label')} padded>
          <BoardLayoutPicker testID="settings-board-layout" />
        </SectionCard>
        <BlockHint>{t('settings.boardLayout.hint')}</BlockHint>
      </View>

      <SectionCard title={t('settings.homeBoard.label')} padded>
        <SegmentedControl
          testID="settings-home-board"
          label={t('settings.homeBoard.label')}
          options={homeOptions}
          value={homeSide}
          onChange={(side) => setSetting('homeBoardSide', side)}
        />
        <BlockHint>{t(`settings.homeBoard.${homeSide}Hint`)}</BlockHint>
        <BlockHint>{t('settings.homeBoard.hint')}</BlockHint>
      </SectionCard>

      <SectionCard title={t('settings.boardView.label')} padded>
        <SegmentedControl
          testID="settings-board-view"
          label={t('settings.boardView.label')}
          options={viewOptions}
          value={flipMode}
          onChange={(mode) => setSetting('boardFlipMode', mode)}
        />
        <BlockHint>
          {flipMode === 'flip'
            ? t('settings.boardView.flipHint')
            : t('settings.boardView.fixedHint')}
        </BlockHint>
      </SectionCard>

      <SectionCard>
        <SectionRow
          testID="settings-face-to-face"
          icon="flipVertical"
          iconLook="bare"
          label={t('settings.boardView.faceToFace')}
          hint={t('settings.boardView.faceToFaceHint')}
          disabled
          accessibilityLabel={t('settings.boardView.faceToFace')}
          accessibilityHint={t('settings.boardView.faceToFaceSoon')}
          right={<SettingsChip label={t('settings.soon')} />}
        />
      </SectionCard>
    </SettingsPage>
  );
}

const PREVIEW_VIEW = { viewer: 'white', direction: 'contrary' } as const;

const styles = StyleSheet.create((theme) => ({
  preview: {
    padding: theme.space.md,
  },
  still: {
    flex: 1,
  },
  group: {
    gap: theme.space.sm,
  },
}));
