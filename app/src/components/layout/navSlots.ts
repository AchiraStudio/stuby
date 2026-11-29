import { useCallback, useState } from 'react';
import { MOBILE_TAB_MENUS, isRouteActive } from './navigation';

/*
 * The phone bar's slots. Holding a slot offers the pages of its group; the one you pick takes the slot
 * over (icon, label and where a tap goes) and is remembered. While you are on any page of the group,
 * however you got there, the slot shows that page.
 */

/** Not a `stuby-` key: resetting display preferences should not rearrange someone's bar. */
const STORAGE_KEY = 'stuby.navSlots';

function read(): Record<string, string> {
  try {
    const raw: unknown = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? '{}');
    if (!raw || typeof raw !== 'object') return {};
    // Drop anything the current menus no longer offer.
    return Object.fromEntries(
      Object.entries(raw as Record<string, unknown>).filter(
        (e): e is [string, string] => typeof e[1] === 'string' && Boolean(MOBILE_TAB_MENUS[e[0]]?.includes(e[1])),
      ),
    );
  } catch {
    return {};
  }
}

export function useNavSlots(pathname: string) {
  const [picked, setPicked] = useState<Record<string, string>>(read);

  const pick = useCallback((slot: string, path: string) => {
    setPicked((before) => {
      const next = { ...before, [slot]: path };
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* storage unavailable: the choice lasts for this session */
      }
      return next;
    });
  }, []);

  /** The page a slot stands for right now. */
  const shown = useCallback(
    (slot: string): string => {
      const here = MOBILE_TAB_MENUS[slot]?.find((p) => isRouteActive(pathname, p));
      return here ?? picked[slot] ?? slot;
    },
    [pathname, picked],
  );

  return { shown, pick };
}
