import React, {createContext, useContext, useEffect, useState, useCallback, useRef} from 'react';
import {signalrService} from '../services/signalrService';
import {SecureStorage} from '../utils/storage';
import {useAuth} from './AuthContext';
import {useToast} from './ToastContext';

interface SignalRContextType {
  isTransactionConnected: boolean;
  isNotificationConnected: boolean;
  /** Call when user views a transaction detail page to join its group for real-time updates */
  joinTransaction: (transactionId: string) => Promise<void>;
  /** Call when user leaves a transaction detail page */
  leaveTransaction: (transactionId: string) => Promise<void>;
  /** Force reconnection attempt */
  reconnect: () => Promise<void>;
  /**
   * Subscribe to ANY transaction status change for this user (live SignalR push).
   * Returns an unsubscribe function. List/dashboard screens use this to reload so a
   * status change made on another device (e.g. the buyer opening a dispute) shows up
   * without manual pull-to-refresh.
   */
  subscribeTransactionUpdates: (cb: () => void) => () => void;
}

const SignalRContext = createContext<SignalRContextType | undefined>(undefined);

export function SignalRProvider({children}: {children: React.ReactNode}) {
  const {isLoggedIn, user, isLoading, logout} = useAuth();
  const toast = useToast();
  const [txConnected, setTxConnected] = useState(false);
  const [notifConnected, setNotifConnected] = useState(false);
  const prevUserId = useRef<string | null>(null);
  // Screens that want to live-refresh on any transaction status change
  // (dashboard, transactions list). Invoked on every TransactionUpdated event.
  const updateSubscribers = useRef(new Set<() => void>());

  // Keep the latest toast/logout in refs so their (potentially unstable) identity
  // never forces the lifecycle effect below to re-run. Only an actual auth change
  // (user id / login state / loading) should tear down and rebuild the connections.
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const logoutRef = useRef(logout);
  logoutRef.current = logout;

  // Connection lifecycle: start when logged in, stop when logged out
  useEffect(() => {
    if (isLoading) return;

    if (!isLoggedIn || !user) {
      // Not logged in  ensure disconnected
      if (prevUserId.current) {
        signalrService.dispose().catch(() => {});
        prevUserId.current = null;
        setTxConnected(false);
        setNotifConnected(false);
      }
      return;
    }

    const userId = user.userId;
    prevUserId.current = userId;

    // Set up event handlers
    signalrService.onTransactionConnected = () => setTxConnected(true);
    signalrService.onTransactionDisconnected = () => setTxConnected(false);
    signalrService.onNotificationConnected = () => setNotifConnected(true);
    signalrService.onNotificationDisconnected = () => setNotifConnected(false);

    signalrService.onTransactionStatusChanged = (txId, status) => {
      // Show toast when a transaction status changes
      const statusLabels: Record<string, string> = {
        Funded: 'Transaction funded',
        Disputed: 'Dispute opened on transaction',
        Released: 'Funds released',
        Delivered: 'Item delivered',
        Cancelled: 'Transaction cancelled',
        Refunded: 'Transaction refunded',
      };
      const label = statusLabels[status] || `Status changed to ${status}`;
      toastRef.current.show(`${label} (${txId.slice(0, 8)}...)`, 'info', 5000);
      updateSubscribers.current.forEach(cb => { try { cb(); } catch {} });
    };

    signalrService.onNotificationReceived = () => {
      toastRef.current.show('New notification received', 'info', 4000);
    };

    // Handle server-initiated ForceDisconnect (session revoked, concurrent login, admin action)
    signalrService.onForceDisconnect = (message) => {
      signalrService.dispose().catch(() => {});
      toastRef.current.show(message || 'Your session has been revoked. Please log in again.', 'warning', 6000);
      logoutRef.current();
    };

    // Start connections
    (async () => {
      try {
        await signalrService.init();
        await signalrService.startTransactionConnection();
        // Join the user group on the transaction hub so list/dashboard screens
        // receive TransactionUpdated pushes for any of this user's transactions
        // (server broadcasts to user:{userId} in addition to per-transaction groups).
        if (user.userId) {
          await signalrService.joinTransactionUserGroup(user.userId);
        }
        // Start the notification hub so real-time push alerts reach the device.
        const token = await SecureStorage.getAuthToken();
        if (token && user.userId) {
          await signalrService.startNotificationConnection(token, user.userId);
        }
      } catch {}
    })();

    return () => {
      signalrService.dispose().catch(() => {});
    };
    // Key on the user's stable id and auth state — NOT on function/object identity.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isLoggedIn, user?.userId, isLoading]);

  const subscribeTransactionUpdates = useCallback((cb: () => void) => {
    updateSubscribers.current.add(cb);
    return () => { updateSubscribers.current.delete(cb); };
  }, []);

  const joinTransaction = useCallback(async (txId: string) => {
    await signalrService.joinTransactionGroup(txId);
  }, []);

  const leaveTransaction = useCallback(async (txId: string) => {
    await signalrService.leaveTransactionGroup(txId);
  }, []);

  const reconnect = useCallback(async () => {
    try {
      await signalrService.init();
      await signalrService.startTransactionConnection();
    } catch {}
  }, []);

  return (
    <SignalRContext.Provider value={{
      isTransactionConnected: txConnected,
      isNotificationConnected: notifConnected,
      joinTransaction,
      leaveTransaction,
      reconnect,
      subscribeTransactionUpdates,
    }}>
      {children}
    </SignalRContext.Provider>
  );
}

const noopUnsubscribe = () => {};

/**
 * No-op fallback used when a screen is rendered outside a SignalRProvider (unit
 * tests, deep links). Mirrors the navigation?.addListener?.() degradation pattern:
 * screens work without live updates instead of throwing.
 */
const fallbackSignalR: SignalRContextType = {
  isTransactionConnected: false,
  isNotificationConnected: false,
  joinTransaction: async () => {},
  leaveTransaction: async () => {},
  reconnect: async () => {},
  subscribeTransactionUpdates: () => noopUnsubscribe,
};

export function useSignalR(): SignalRContextType {
  const ctx = useContext(SignalRContext);
  if (!ctx) return fallbackSignalR;
  return ctx;
}
