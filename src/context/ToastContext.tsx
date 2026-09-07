import React, {createContext, useContext, useState, useEffect, useCallback, useRef, useMemo} from 'react';
import {
  View, Text, StyleSheet, Animated, TouchableOpacity,
} from 'react-native';
import {FontSize, Radius, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

export type ToastType = 'info' | 'success' | 'warning' | 'error';

export interface Toast {
  id: string;
  text: string;
  type: ToastType;
  duration?: number; // ms, default 4000
  createdAt: number;
}

interface ToastContextType {
  show: (text: string, type?: ToastType, duration?: number) => void;
  success: (text: string) => void;
  error: (text: string) => void;
  warning: (text: string) => void;
  info: (text: string) => void;
  dismiss: (id: string) => void;
}

const ToastContext = createContext<ToastContextType | undefined>(undefined);

//  Toast Provider 
export function ToastProvider({children}: {children: React.ReactNode}) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);

  const dismiss = useCallback((id: string) => {
    setToasts(prev => prev.filter(t => t.id !== id));
  }, []);

  const show = useCallback((text: string, type: ToastType = 'info', duration: number = 4000) => {
    const id = `toast_${++nextId.current}`;
    const toast: Toast = {id, text, type, duration, createdAt: Date.now()};
    setToasts(prev => [...prev, toast]);
  }, []);

  const success = useCallback((text: string) => show(text, 'success'), [show]);
  const error = useCallback((text: string) => show(text, 'error'), [show]);
  const warning = useCallback((text: string) => show(text, 'warning'), [show]);
  const info = useCallback((text: string) => show(text, 'info'), [show]);

  // Auto-dismiss expired toasts
  useEffect(() => {
    const timer = setInterval(() => {
      const now = Date.now();
      setToasts(prev => prev.filter(t => (now - t.createdAt) < (t.duration || 4000)));
    }, 500);
    return () => clearInterval(timer);
  }, []);

  // Stable identity: the provider value must not change reference on every render,
  // otherwise any consumer that lists `toast`/`show` in an effect dependency array
  // (e.g. SignalRContext) would re-run its effect whenever a toast is shown, causing
  // dispose→reconnect storms that trip SignalR's "connection stopped during negotiation".
  const value = useMemo(
    () => ({show, success, error, warning, info, dismiss}),
    [show, success, error, warning, info, dismiss],
  );

  return (
    <ToastContext.Provider value={value}>
      {children}
      <ToastContainer toasts={toasts} onDismiss={dismiss} />
    </ToastContext.Provider>
  );
}

//  Toast UI Component 
function ToastContainer({toasts, onDismiss}: {toasts: Toast[]; onDismiss: (id: string) => void}) {
  const styles = useThemedStyles(makeStyles);
  if (toasts.length === 0) return null;

  const typeConfig: Record<ToastType, {icon: string; bg: string; border: string}> = {
    success: {icon: '✅', bg: 'rgba(63,185,80,0.15)', border: 'rgba(63,185,80,0.3)'},
    error: {icon: '❌', bg: 'rgba(248,81,73,0.15)', border: 'rgba(248,81,73,0.3)'},
    warning: {icon: '⚠️', bg: 'rgba(210,153,34,0.15)', border: 'rgba(210,153,34,0.3)'},
    info: {icon: 'ℹ️', bg: 'rgba(88,166,255,0.15)', border: 'rgba(88,166,255,0.3)'},
  };

  return (
    <View style={styles.container} pointerEvents="box-none">
      {toasts.map(toast => {
        const cfg = typeConfig[toast.type];
        return (
          <Animated.View key={toast.id} style={[styles.toast, {backgroundColor: cfg.bg, borderColor: cfg.border}]}>
            <Text style={styles.icon}>{cfg.icon}</Text>
            <Text style={styles.text} numberOfLines={2}>{toast.text}</Text>
            <TouchableOpacity onPress={() => onDismiss(toast.id)} style={styles.closeBtn}>
              <Text style={styles.closeText}>×</Text>
            </TouchableOpacity>
          </Animated.View>
        );
      })}
    </View>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  container: {
    position: 'absolute',
    top: 60,
    left: 16,
    right: 16,
    zIndex: 9999,
    gap: 8,
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: Radius.md,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 8,
    shadowOffset: {width: 0, height: 4},
    elevation: 8,
  },
  icon: {fontSize: FontSize.xl, marginRight: 10},
  text: {flex: 1, color: colors.text, fontSize: FontSize.sm, fontWeight: '500', lineHeight: 18},
  closeBtn: {padding: 4, marginLeft: 8},
  closeText: {fontSize: FontSize['3xl'], color: colors.textMuted, fontWeight: '700'},
});

//  Hook 
export function useToast(): ToastContextType {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used within ToastProvider');
  return ctx;
}
