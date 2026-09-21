import React, {createContext, useContext, useState, useCallback, useMemo} from 'react';
import {Modal, View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import {Icons} from '../icons';
import {Colors, FontSize, Radius, Spacing, type ThemeTokens} from '../theme';
import {useThemedStyles} from '../theme/useThemedStyles';

export type NoticeType = 'info' | 'success' | 'error' | 'confirm';

export const DEFAULT_ERROR_MESSAGE = 'Something is not right, please retry';

export interface Notice {
  type: NoticeType;
  title: string;
  message: string;
  actionLabel?: string;
  cancelLabel?: string;
  onAction?: () => void;
}

interface NoticeContextType {
  success: (title: string, message?: string, actionLabel?: string, onAction?: () => void) => void;
  error: (title?: string, message?: string) => void;
  info: (title: string, message: string, actionLabel?: string, onAction?: () => void) => void;
  confirm: (opts: {title: string; message: string; confirmLabel?: string; cancelLabel?: string; onConfirm?: () => void}) => void;
  close: () => void;
}

const NoticeContext = createContext<NoticeContextType | undefined>(undefined);

//  Shared bottom-anchored notice modal. Replaces all native Alert.alert toasts so
// every status message uses the app's own UI. Errors default to the friendly copy
// and show a large, unmistakable error sign.
export function NoticeProvider({children}: {children: React.ReactNode}) {
  const [notice, setNotice] = useState<Notice | null>(null);
  const styles = useThemedStyles(makeStyles);

  const close = useCallback(() => setNotice(null), []);

  const success = useCallback((title: string, message?: string, actionLabel?: string, onAction?: () => void) => {
    setNotice({type: 'success', title, message: message ?? '', actionLabel, onAction});
  }, []);

  const error = useCallback((title = 'Something went wrong', message?: string) => {
    setNotice({type: 'error', title, message: message ?? DEFAULT_ERROR_MESSAGE, actionLabel: 'OK'});
  }, []);

  const info = useCallback((title: string, message: string, actionLabel = 'Got It', onAction?: () => void) => {
    setNotice({type: 'info', title, message, actionLabel, onAction});
  }, []);

  const confirm = useCallback((opts: {title: string; message: string; confirmLabel?: string; cancelLabel?: string; onConfirm?: () => void}) => {
    setNotice({
      type: 'confirm',
      title: opts.title,
      message: opts.message,
      actionLabel: opts.confirmLabel ?? 'Confirm',
      cancelLabel: opts.cancelLabel ?? 'Cancel',
      onAction: opts.onConfirm,
    });
  }, []);

  const isError = notice?.type === 'error';
  const showSecondary = !!notice?.cancelLabel;

  const renderIcon = () => {
    if (!notice) return null;
    if (notice.type === 'success') return <Icons.CheckCircle size={72} color={Colors.success} />;
    if (notice.type === 'error') return <Icons.ErrorOctagon size={96} color={Colors.danger} />;
    if (notice.type === 'confirm') return <Icons.AlertTriangle size={56} color={Colors.warning} />;
    return <Icons.Info size={56} color={Colors.info} />;
  };

  const handlePrimary = () => {
    const a = notice?.onAction;
    close();
    a?.();
  };

  const value = useMemo<NoticeContextType>(
    () => ({success, error, info, confirm, close}),
    [success, error, info, confirm, close],
  );

  return (
    <NoticeContext.Provider value={value}>
      {children}
      <Modal visible={notice !== null} transparent animationType="slide" onRequestClose={close} accessibilityViewIsModal>
        <View style={styles.modalOverlay}>
          <View style={styles.modal} accessibilityRole="alert">
            <View style={styles.iconWrap}>{renderIcon()}</View>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>{notice?.title}</Text>
            </View>
            <Text style={styles.modalDesc}>{notice?.message}</Text>
            <View style={styles.modalActions}>
              {showSecondary ? (
                <TouchableOpacity style={styles.cancelBtn} onPress={close}
                  accessibilityRole="button" accessibilityLabel={notice?.cancelLabel || 'Cancel'}>
                  <Text style={styles.cancelBtnText}>{notice?.cancelLabel}</Text>
                </TouchableOpacity>
              ) : null}
              <TouchableOpacity style={styles.primaryBtn} onPress={handlePrimary}
                accessibilityRole="button" accessibilityLabel={notice?.actionLabel || (isError ? 'OK' : 'Got It')}>
                <Text style={styles.primaryBtnText}>{notice?.actionLabel || (isError ? 'OK' : 'Got It')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </NoticeContext.Provider>
  );
}

const makeStyles = (colors: ThemeTokens) => StyleSheet.create({
  modalOverlay: {flex: 1, backgroundColor: colors.scrim, justifyContent: 'flex-end'},
  modal: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: Spacing.xl,
    alignItems: 'center',
    maxHeight: '80%',
  },
  iconWrap: {marginTop: Spacing.md, marginBottom: Spacing.md},
  modalHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.sm},
  modalTitle: {fontSize: FontSize['2xl'], fontWeight: '700', color: colors.text, textAlign: 'center'},
  modalDesc: {fontSize: FontSize.sm, color: colors.textSecondary, textAlign: 'center', lineHeight: 20},
  modalActions: {flexDirection: 'row', justifyContent: 'center', gap: Spacing.md, marginTop: Spacing.xl, width: '100%'},
  cancelBtn: {
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: Radius.lg,
  },
  cancelBtnText: {color: colors.textMuted, fontSize: FontSize.md, fontWeight: '600'},
  primaryBtn: {
    backgroundColor: Colors.accent,
    borderRadius: Radius.lg,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    justifyContent: 'center',
    alignItems: 'center',
    flex: 1,
  },
  primaryBtnText: {color: colors.onAccent, fontWeight: '700', fontSize: FontSize.md, textAlign: 'center'},
});

//  Hook 
export function useNotice(): NoticeContextType {
  const ctx = useContext(NoticeContext);
  if (!ctx) throw new Error('useNotice must be used within NoticeProvider');
  return ctx;
}