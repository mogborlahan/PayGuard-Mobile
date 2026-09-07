import {CommonActions} from '@react-navigation/native';

/**
 * Resets the More stack to its root menu + the target screen so back
 * navigation never lands on intermediate screens (Kyc, TrustScore, etc.).
 *
 * Works from BOTH navigation contexts:
 *  - Already inside the More stack (e.g. MoreMenuScreen): an un-targeted
 *    CommonActions.reset applies to the current (More) navigator directly.
 *  - TAB-level navigation object (FloatingTabBar, DashboardScreen): focuses
 *    the More tab, resolves the More stack's actual state key, and dispatches
 *    a key-targeted CommonActions.reset. (Id-based targeting —
 *    target: 'MoreStack' — is a silent no-op in React Navigation v7.)
 *
 * Falls back to a plain nested navigate if the More stack isn't initialized.
 */
export function resetMoreStackTo(navigation: any, screen: string) {
  const routes = navigation?.getState()?.routes ?? [];
  const inMoreStack = routes.some((r: any) => r.name === 'MoreMenu');
  if (inMoreStack) {
    navigation?.dispatch(
      CommonActions.reset({
        index: 1,
        routes: [{name: 'MoreMenu'}, {name: screen}],
      }),
    );
    return;
  }

  navigation?.navigate('More');
  const moreKey = routes.find((r: any) => r.name === 'More')?.state?.key;
  if (moreKey) {
    navigation?.dispatch({
      ...CommonActions.reset({
        index: 1,
        routes: [{name: 'MoreMenu'}, {name: screen}],
      }),
      target: moreKey,
    });
  }
  // ALWAYS land on the target screen. If the More stack was already mounted
  // the key-targeted reset above positions it (and this becomes a no-op); but
  // when the tab is still lazily mounting, the reset can be silently dropped
  // because the stack's action listener isn't registered yet — so the nested
  // NAVIGATE below guarantees the screen opens. v7 applies the pending nested
  // navigation when the stack mounts.
  navigation?.navigate('More', {screen});
}
