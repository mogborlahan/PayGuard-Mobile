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
}

const SignalRContext = createContext<SignalRContextType | undefined>(undefined);

export function SignalRProvider({children}: {children: React.ReactNode}) {
  const {isLoggedIn, user, isLoading, logout} = useAuth();
  const toast = useToast();
  const [txConnected, setTxConnected] = useState(false);
  const [notifConnected, setNotifConnected] = useState(false);
  const prevUserId = useRef<string | null>(null);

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
        Released: 'Funds released',
        Delivered: 'Item delivered',
        Cancelled: 'Transaction cancelled',
        Refunded: 'Transaction refunded',
      };
      const label = statusLabels[status] || `Status changed to ${status}`;
      toastRef.current.show(`${label} (${txId.slice(0, 8)}...)`, 'info', 5000);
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
    }}>
      {children}
    </SignalRContext.Provider>
  );
}

export function useSignalR(): SignalRContextType {
  const ctx = useContext(SignalRContext);
  if (!ctx) throw new Error('useSignalR must be used within SignalRProvider');
  return ctx;
}
