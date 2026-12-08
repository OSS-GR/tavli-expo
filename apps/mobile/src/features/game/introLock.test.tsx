import { act, render } from '@testing-library/react-native';
import { Orientation, OrientationLock } from 'expo-screen-orientation';

import {
  lockFor,
  ORIENTATION_NUDGE_MS,
  setFaceToFaceShowing,
  setIntroShowing,
  useIntroOrientationLock,
} from './introLock';

import { locks, setOrientation } from '../../../test/screenOrientationMock';

describe('lockFor', () => {
  it('holds the interface orientation on iOS', () => {
    expect(lockFor(Orientation.PORTRAIT_UP, 'ios')).toBe('portrait_up');
    expect(lockFor(Orientation.LANDSCAPE_LEFT, 'ios')).toBe('landscape_left');
    expect(lockFor(Orientation.LANDSCAPE_RIGHT, 'ios')).toBe('landscape_right');
    expect(lockFor(Orientation.UNKNOWN, 'ios')).toBeNull();
  });

  it('holds landscape on either side on Android', () => {
    expect(lockFor(Orientation.LANDSCAPE_LEFT, 'android')).toBe('landscape');
    expect(lockFor(Orientation.LANDSCAPE_RIGHT, 'android')).toBe('landscape');
  });
});

describe('useIntroOrientationLock', () => {
  afterEach(() => {
    setIntroShowing(false);
    setFaceToFaceShowing(false);
    setOrientation(Orientation.PORTRAIT_UP);
  });

  it('locks the route while the intro shows, then turns with the phone again', async () => {
    const setOptions = jest.fn();
    function Route() {
      useIntroOrientationLock({ setOptions });
      return null;
    }
    setOrientation(Orientation.LANDSCAPE_RIGHT);
    await render(<Route />);
    expect(setOptions).toHaveBeenLastCalledWith({ orientation: 'default' });
    await act(async () => {
      setIntroShowing(true);
    });
    expect(setOptions).toHaveBeenLastCalledWith({ orientation: 'landscape_right' });
    await act(async () => {
      setIntroShowing(false);
    });
    expect(setOptions).toHaveBeenLastCalledWith({ orientation: 'default' });
  });

  it('tells iOS to read the list again after each change, or the lock never holds', async () => {
    jest.useFakeTimers();
    try {
      function Route() {
        useIntroOrientationLock({ setOptions: () => {} });
        return null;
      }
      await render(<Route />);
      locks.length = 0;
      await act(async () => {
        setIntroShowing(true);
      });
      expect(locks).toEqual([]);
      await act(async () => {
        jest.advanceTimersByTime(ORIENTATION_NUDGE_MS);
      });
      expect(locks).toEqual([OrientationLock.PORTRAIT_UP]);
      await act(async () => {
        setIntroShowing(false);
        jest.advanceTimersByTime(ORIENTATION_NUDGE_MS);
      });
      expect(locks).toEqual([OrientationLock.PORTRAIT_UP, OrientationLock.DEFAULT]);
    } finally {
      jest.useRealTimers();
    }
  });

  it('holds a face-to-face game upright, intro or not (#394)', async () => {
    const setOptions = jest.fn();
    function Route() {
      useIntroOrientationLock({ setOptions });
      return null;
    }
    setOrientation(Orientation.LANDSCAPE_RIGHT);
    await render(<Route />);
    await act(async () => {
      setFaceToFaceShowing(true);
      setIntroShowing(true);
    });
    expect(setOptions).toHaveBeenLastCalledWith({ orientation: 'portrait_up' });
    await act(async () => {
      setIntroShowing(false);
    });
    expect(setOptions).toHaveBeenLastCalledWith({ orientation: 'portrait_up' });
    await act(async () => {
      setFaceToFaceShowing(false);
    });
    expect(setOptions).toHaveBeenLastCalledWith({ orientation: 'default' });
  });
});
