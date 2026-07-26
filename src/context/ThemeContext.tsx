import React, {createContext, useContext, useState, useEffect, useCallback, useMemo} from 'react';
import {SecureStorage} from '../utils/storage';
import {Colors, type ThemeTokens} from '../theme';

interface ThemeContextType {
  mode: 'light' | 'dark';
  isDark: boolean;
  colors: ThemeTokens;
  toggle: () => void;
  setMode: (mode: 'light' | 'dark') => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export function ThemeProvider({children}: {children: React.ReactNode}) {
  const [mode, setModeState] = useState<'light' | 'dark'>('dark');

  // Load saved preference on mount
  useEffect(() => {
    (async () => {
      const saved = await SecureStorage.getTheme();
      if (saved === 'light' || saved === 'dark') {
        setModeState(saved);
      }
      // Default to dark (PayGuard brand) if no saved preference
    })();
  }, []);

  const setMode = useCallback(async (newMode: 'light' | 'dark') => {
    setModeState(newMode);
    await SecureStorage.setTheme(newMode);
  }, []);

  const toggle = useCallback(async () => {
    const next = mode === 'dark' ? 'light' : 'dark';
    setModeState(next);
    await SecureStorage.setTheme(next);
  }, [mode]);

  const colors = useMemo(() => mode === 'dark' ? Colors.dark : Colors.light, [mode]);
  const isDark = mode === 'dark';

  return (
    <ThemeContext.Provider value={{mode, isDark, colors, toggle, setMode}}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextType {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
