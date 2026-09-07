import {useMemo} from 'react';
import {useTheme} from '../context/ThemeContext';
import type {ThemeTokens} from './index';

/**
 * Builds a StyleSheet factory bound to the active theme palette.
 *
 * Define the factory at module scope so its identity is stable, then call the
 * hook inside the component:
 *
 *   const makeStyles = (colors: ThemeTokens) => StyleSheet.create({...});
 *   export default function Screen() {
 *     const styles = useThemedStyles(makeStyles);
 *     ...
 *   }
 *
 * The returned styles re-resolve whenever the palette (light/dark) changes.
 */
export function useThemedStyles<T>(factory: (colors: ThemeTokens) => T): T {
  const {colors} = useTheme();
  return useMemo(() => factory(colors), [colors, factory]);
}