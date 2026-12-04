/**
 * A bottom sheet over a dimmed screen (wireframes 7 and 13). A tap on the
 * dimmed part, or the Android back button, calls `onClose`.
 *
 * It is a `Modal`, so screen readers stay in it. The content scrolls when a
 * large font makes it taller than the screen (#153).
 *
 * Landscape (#185): a sheet over the game screen passes `turns`, so the
 * Modal may stay sideways with the game (on iOS a Modal turns the screen
 * back to portrait if it does not list landscape). On a wide screen the
 * sheet keeps a readable width (`MAX_SHEET_WIDTH`) in the middle.
 *
 * The `raised` look is the bottom sheet of the Figma polish pass (#515):
 * full width like `sheet`, with the raised fill, a brass top edge, 28 pt
 * top corners and a grab handle. The handle works (#652): drag it down and
 * the sheet follows the finger; let go past `DRAG_CLOSE_DISTANCE` and it
 * slides away and calls `onClose`, a shorter drag springs it back. The
 * dimmed part, the Android back button and the content's own button close
 * it too; screen readers use those (the handle is hidden from them).
 * Android needs its own `GestureHandlerRootView` in a `Modal`.
 *
 * `side` (the chat, #716): in a window that is wider than tall, the sheet
 * is a panel at the right edge, as tall as the window. The screen under
 * it leaves that room free (`SIDE_PANEL_WIDTH`), so the board beside it
 * stays whole. It has no grab
 * handle there (a drag down does not fit a side panel); the dimmed part,
 * the back button and the content's own button close it. The part beside
 * the panel is dimmed, so the board there does not look playable, and
 * `sideHint` says that a tap goes back to it (#719).
 *
 * A text field in it (the email code, the username) stays above the
 * keyboard: on iOS the sheet moves up with it (`KeyboardAvoidingView`);
 * Android resizes the window. While the keyboard shows, the content gets
 * all the room that is left (#729): `maxHeight` does not apply, the
 * footer keeps no room for the home bar, and a side panel hides its
 * header (a phone on its side has about 180 pt over the keyboard).
 */
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
  useWindowDimensions,
  type ModalProps,
} from 'react-native';
import {
  GestureDetector,
  GestureHandlerRootView,
  usePanGesture,
} from 'react-native-gesture-handler';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { scheduleOnRN } from 'react-native-worklets';

import { useKeyboardShown } from './keyboard';

/** A drag of the handle this far down closes the sheet (points). */
export const DRAG_CLOSE_DISTANCE = 90;
/** How far a closing sheet slides before the Modal fades (points). */
const DRAG_AWAY = 400;
/** The handle's touch area: taller than the bar, so a thumb finds it. */
const HANDLE_HEIGHT = 28;

/** The width of a `side` sheet as a panel (points), before the right inset. */
export const SIDE_PANEL_WIDTH = 340;

export type SheetLook = 'sheet' | 'raised' | 'dialog' | 'bare';

/** `sheet` and `raised` sit at the bottom edge, full width. */
function atBottom(look: SheetLook): boolean {
  return look === 'sheet' || look === 'raised';
}

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  /** Read by screen readers on the dimmed part, for example "Resume". */
  closeLabel: string;
  /**
   * The content has its own close button with the same job (the sign-in
   * sheet): the dimmed part still closes on a tap, but screen readers
   * skip it, so they do not hear two buttons with one label.
   */
  ownCloseButton?: boolean;
  /**
   * `dialog`: a card with side margins (13). `sheet`: full width (7).
   * `raised`: full width in the Figma look, with a grab handle (#515).
   * `bare`: placed like `dialog`, with no box of its own: the content
   * brings its own (the problem popup, #480). It adds no padding or gap
   * either: the content does its own spacing. A sheet that closes keeps
   * the look it had while it fades out.
   */
  look?: SheetLook;
  /** The screen under it turns with the phone (the game screen): the sheet turns too. */
  turns?: boolean;
  /**
   * In a window that is wider than tall, show the sheet as a panel at
   * the right edge (the chat, #716). Only for the looks at the bottom
   * edge (`sheet`, `raised`).
   */
  side?: boolean;
  /** With `side`, as a panel: a short line in the dimmed part ("Tap here to go back to the board"). */
  sideHint?: string;
  /**
   * The most of the window's height the sheet takes, from 0 to 1 (the
   * chat: the top row and part of the board stay in view, #719). Not for
   * a side panel. Default: the whole height.
   */
  maxHeight?: number;
  /**
   * A part over the scrolling content that stays in place (the chat's
   * header and its menu, #711): the content scrolls under it.
   */
  header?: ReactNode;
  /**
   * A part under the scrolling content that stays in place (the chat's
   * text field, #692): the content scrolls above it.
   */
  footer?: ReactNode;
  /**
   * The content is a list that grows at its end (the chat): the sheet
   * scrolls to the end when it opens and when the content grows.
   */
  stickToEnd?: boolean;
  children: ReactNode;
  testID?: string;
}

export function Sheet({
  visible,
  onClose,
  closeLabel,
  ownCloseButton = false,
  look = 'sheet',
  turns = false,
  side = false,
  sideHint,
  maxHeight,
  header,
  footer,
  stickToEnd = false,
  children,
  testID,
}: SheetProps) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // Keep the last look while the Modal fades out: a caller that picks the
  // look from what it shows (Settings → Account) must not restyle a
  // closing sheet.
  const [kept, setKept] = useState(look);
  if (visible && kept !== look) setKept(look);
  const shown = visible ? look : kept;
  // A side panel while the window is wider than tall.
  const window = useWindowDimensions();
  const docked = side && atBottom(shown) && window.width > window.height;
  const keyboardUp = useKeyboardShown();

  // The drag of the handle (#652). A sheet that opens again starts in place.
  const dragY = useSharedValue(0);
  useEffect(() => {
    if (visible) dragY.set(0);
  }, [visible, dragY]);
  // A drag that closes asks `onClose`. A parent may keep the sheet open
  // (a call still on its way holds it): then the sheet springs back, so it
  // never stays off screen under the scrim.
  const [dragClosed, setDragClosed] = useState(0);
  useEffect(() => {
    if (dragClosed > 0 && visible) dragY.set(withSpring(0, SPRING));
  }, [dragClosed, visible, dragY]);
  const closeByDrag = () => {
    setDragClosed((n) => n + 1);
    onClose();
  };
  const pan = usePanGesture({
    // No spread here: the Worklets Babel plugin does not allow one in a gesture config.
    minDistance: 4,
    enabled: visible && shown === 'raised' && !docked,
    testID: 'sheet-handle-pan',
    onUpdate: (e) => {
      'worklet';
      // Never above its place: only down.
      dragY.set(Math.max(0, e.translationY));
    },
    onFinalize: (e) => {
      'worklet';
      // The end event has no translation: the last update left it in `dragY`.
      if (!e.canceled && dragY.get() >= DRAG_CLOSE_DISTANCE) {
        dragY.set(withTiming(DRAG_AWAY, { duration: 180 }));
        scheduleOnRN(closeByDrag);
      } else {
        dragY.set(withSpring(0, SPRING));
      }
    },
  });
  const dragged = useAnimatedStyle(() => ({ transform: [{ translateY: dragY.get() }] }));
  // The sheet is a Reanimated view, and Unistyles does not repaint one on a
  // theme change: its fill and edge colors come from `useUnistyles()`,
  // which renders the sheet again with the new theme.
  const { theme } = useUnistyles();
  const paint = sheetPaint(theme.colors, shown);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      supportedOrientations={turns ? TURNS : UPRIGHT}>
      <GestureHandlerRootView style={FILL}>
        <KeyboardAvoidingView
          style={styles.root(shown, docked)}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
          <Pressable
            style={styles.scrim(docked)}
            onPress={onClose}
            accessible={!ownCloseButton}
            accessibilityRole="button"
            accessibilityLabel={closeLabel}
            accessibilityElementsHidden={ownCloseButton}
            importantForAccessibility={ownCloseButton ? 'no-hide-descendants' : 'auto'}
          />
          {docked && sideHint !== undefined ? (
            <View
              style={styles.sideHint}
              pointerEvents="none"
              // The dimmed part is a button with its own label: screen readers skip this line.
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants">
              <Text style={styles.sideHintText}>{sideHint}</Text>
            </View>
          ) : null}
          <Animated.View
            testID={testID}
            style={[
              styles.sheet(shown, docked),
              paint,
              maxHeight === undefined || docked || keyboardUp
                ? null
                : { maxHeight: `${Math.round(maxHeight * 100)}%` },
              dragged,
            ]}
            accessibilityViewIsModal>
            {shown === 'raised' && !docked ? (
              <GestureDetector gesture={pan}>
                <View
                  testID="sheet-handle"
                  style={styles.handleArea}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants">
                  <View style={styles.handle} />
                </View>
              </GestureDetector>
            ) : null}
            {header != null && !(docked && keyboardUp) ? (
              <View style={styles.header(shown)}>{header}</View>
            ) : null}
            <ScrollView
              testID="sheet-scroll"
              ref={scroll}
              style={styles.scroll(docked)}
              contentContainerStyle={styles.content(shown, footer != null, docked && stickToEnd)}
              keyboardShouldPersistTaps="handled"
              {...(stickToEnd
                ? {
                    onContentSizeChange: () => scroll.current?.scrollToEnd({ animated: false }),
                  }
                : {})}>
              {children}
            </ScrollView>
            {footer != null ? <View style={styles.footer(shown, keyboardUp)}>{footer}</View> : null}
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * A plain style, not a Unistyles one: `GestureHandlerRootView` is not a
 * React Native component, so in a browser a Unistyles style gives it no
 * `flex`, the root has no height and the sheet sits at the top.
 */
const FILL = { flex: 1 } as const;

/** How a dragged sheet goes back to its place. */
const SPRING = { damping: 20, stiffness: 220 };

/** iOS only: the orientations the Modal allows. Android follows the screen under it. */
const UPRIGHT: ModalProps['supportedOrientations'] = ['portrait'];
const TURNS: ModalProps['supportedOrientations'] = ['portrait', 'landscape'];

/** The widest a sheet gets (a phone on its side is about 950 pt wide). */
export const MAX_SHEET_WIDTH = 560;

type SheetColors = ReturnType<typeof useUnistyles>['theme']['colors'];

/** The colors of a sheet's look (see `styles.sheet` for its shape). */
function sheetPaint(colors: SheetColors, look: SheetLook) {
  if (look === 'bare') return null;
  return look === 'raised'
    ? {
        backgroundColor: colors.surfaceRaised,
        borderColor: colors.accentLine,
        boxShadow: `inset 0px 1px 0px ${colors.border}`,
      }
    : { backgroundColor: colors.surface, borderColor: colors.border };
}

const styles = StyleSheet.create((theme, rt) => ({
  root: (look: SheetLook, docked: boolean) => ({
    flex: 1,
    justifyContent: 'flex-end',
    // A side panel sits at the right edge and pads the right inset itself.
    alignItems: docked ? 'flex-end' : 'center',
    // Clear of a camera at the side (an iPhone Duo's camera column).
    paddingLeft: rt.insets.left + (atBottom(look) ? 0 : theme.space.lg),
    paddingRight: docked ? 0 : rt.insets.right + (atBottom(look) ? 0 : theme.space.lg),
  }),
  // A side panel has the board beside it: dimmed, so it does not look playable (#719).
  scrim: (docked: boolean) => ({
    ...StyleSheet.absoluteFillObject,
    backgroundColor: theme.colors.backgroundDeep,
    opacity: docked ? 0.55 : 0.7,
  }),
  sheet: (look: SheetLook, docked: boolean) => ({
    // Never taller than the screen: the content scrolls instead.
    flexShrink: 1,
    maxHeight: '100%',
    width: '100%',
    maxWidth: MAX_SHEET_WIDTH,
    // `bare` clips nothing: the content's own border and corners show whole.
    overflow: look === 'bare' ? 'visible' : 'hidden',
    marginTop: rt.insets.top,
    marginBottom: atBottom(look) ? 0 : rt.insets.bottom + theme.space.lg,
    // `bare` has no box: no fill, no border, and no corners that would cut
    // the content's own.
    ...(look === 'bare'
      ? {}
      : look === 'raised'
        ? {
            borderTopLeftRadius: theme.radii.sheet,
            borderTopRightRadius: theme.radii.sheet,
            backgroundColor: theme.colors.surfaceRaised,
            borderTopWidth: 1,
            borderColor: theme.colors.accentLine,
            boxShadow: `inset 0px 1px 0px ${theme.colors.border}`,
          }
        : {
            borderTopLeftRadius: theme.radii.xl,
            borderTopRightRadius: theme.radii.xl,
            borderBottomLeftRadius: look === 'sheet' ? 0 : theme.radii.xl,
            borderBottomRightRadius: look === 'sheet' ? 0 : theme.radii.xl,
            backgroundColor: theme.colors.surface,
            borderWidth: 1,
            borderColor: theme.colors.border,
          }),
    // A side panel: as tall as the window, at the right edge. These come
    // last, so they stand over the look's own edges and corners.
    ...(docked
      ? {
          height: '100%',
          width: SIDE_PANEL_WIDTH + rt.insets.right,
          maxWidth: '60%',
          marginTop: 0,
          paddingTop: rt.insets.top + theme.space.md,
          paddingRight: rt.insets.right,
          borderTopRightRadius: 0,
          borderBottomLeftRadius: 0,
          borderTopLeftRadius: 0,
          borderTopWidth: 0,
          borderRightWidth: 0,
          borderBottomWidth: 0,
          borderLeftWidth: 1,
        }
      : {}),
  }),
  // The line in the dimmed part beside a side panel, at the bottom.
  sideHint: {
    position: 'absolute',
    left: rt.insets.left,
    right: SIDE_PANEL_WIDTH + rt.insets.right,
    bottom: rt.insets.bottom + theme.space.md,
    alignItems: 'center',
  },
  sideHintText: {
    ...theme.type.footnote,
    color: theme.colors.text,
    textAlign: 'center',
  },
  handleArea: {
    height: HANDLE_HEIGHT,
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingTop: theme.space.sm,
  },
  handle: {
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: theme.colors.border,
  },
  // A side panel's content fills the height between the header and the footer.
  scroll: (docked: boolean) => ({
    flexGrow: docked ? 1 : 0,
  }),
  // One object for every look, so a theme change repaints it (#539).
  content: (look: SheetLook, hasFooter: boolean, atEnd: boolean) => ({
    // A side panel with a list that grows at its end: the list sits at the bottom.
    ...(atEnd ? { flexGrow: 1, justifyContent: 'flex-end' } : {}),
    gap: look === 'bare' ? 0 : theme.space.sm,
    paddingHorizontal: look === 'bare' ? 0 : look === 'raised' ? theme.space.lg : theme.space.xl,
    // `raised`: the handle area above already gives the space.
    paddingTop: look === 'bare' ? 0 : look === 'raised' ? theme.space.xxs : theme.space.xl,
    // With a footer, the footer keeps clear of the bottom edge.
    paddingBottom: hasFooter
      ? theme.space.sm
      : look === 'bare'
        ? 0
        : look === 'sheet' || look === 'raised'
          ? rt.insets.bottom + theme.space.lg
          : theme.space.xl,
  }),
  header: (look: SheetLook) => ({
    paddingHorizontal: look === 'bare' ? 0 : look === 'raised' ? theme.space.lg : theme.space.xl,
    paddingTop: look === 'raised' || look === 'bare' ? 0 : theme.space.xl,
    paddingBottom: theme.space.sm,
  }),
  footer: (look: SheetLook, keyboardUp: boolean) => ({
    paddingHorizontal: look === 'bare' ? 0 : look === 'raised' ? theme.space.lg : theme.space.xl,
    paddingTop: theme.space.sm,
    // Over the keyboard there is no home bar to keep clear of.
    paddingBottom: keyboardUp
      ? theme.space.sm
      : look === 'sheet' || look === 'raised'
        ? rt.insets.bottom + theme.space.lg
        : theme.space.xl,
  }),
}));
