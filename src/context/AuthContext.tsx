import React, {createContext, useContext, useState, useEffect, useCallback} from 'react';
import {SecureStorage} from '../utils/storage';
import {authApi} from '../api/auth';
import {getApiClient, resetApiClient} from '../api/client';
import {UserInfo} from '../types';

// Admin roles that are blocked from using the user app
const ADMIN_ROLES = ['Admin', 'SuperAdmin', 'SupportAgent'];

function hasAdminRole(user: UserInfo): boolean {
  return user.roles?.some(r => ADMIN_ROLES.includes(r)) ?? false;
}

interface AuthContextType {
  isLoggedIn: boolean;
  isLoading: boolean;
  user: UserInfo | null;
  /** True when the logged-in user has an admin role (blocked from using this app) */
  isBlockedAsAdmin: boolean;
  login: (emailOrUsername: string, password: string) => Promise<string | null>;
  /** NIN-only registration: step 1 — register with NIN, returns registrationToken */
  registerNin: (nin: string) => Promise<{registrationToken: string} | string>;
  /** NIN-only registration: step 2 — set email on pending registration */
  setEmail: (registrationToken: string, email: string) => Promise<string | null>;
  /** NIN-only registration: step 3 — verify email with OTP */
  verifyEmail: (email: string, otp: string) => Promise<string | null>;
  /** NIN-only registration: step 4 — set phone number, sends voice OTP */
  setPhone: (registrationToken: string, phone: string) => Promise<string | null>;
  /** NIN-only registration: step 5 — verify phone with OTP */
  verifyPhone: (phone: string, otp: string) => Promise<string | null>;
  /** NIN-only registration: step 6 — set username & password, receives JWT */
  setupCredentials: (registrationToken: string, username: string, password: string) => Promise<string | null>;
  logout: () => Promise<void>;
  restoreSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({children}: {children: React.ReactNode}) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const isBlockedAsAdmin = !!user && hasAdminRole(user);

  const restoreSession = useCallback(async () => {
    try {
      const token = await SecureStorage.getAuthToken();
      if (!token) {
        setIsLoading(false);
        return;
      }
      // Validate the token by fetching profile
      try {
        const profile = await authApi.getProfile();
        if (hasAdminRole(profile)) {
          // Admin users cannot use the user app  clear session
          await SecureStorage.clearAll();
          setUser(null);
          return;
        }
        setUser(profile);
      } catch {
        // Token expired  try refresh
        const refreshToken = await SecureStorage.getRefreshToken();
        if (refreshToken) {
          try {
            const res = await authApi.refresh(refreshToken);
            if (hasAdminRole({
              userId: res.userId,
              email: res.email,
              firstName: res.firstName,
              lastName: res.lastName,
              roles: res.roles,
            })) {
              await SecureStorage.clearAll();
              setUser(null);
              return;
            }
            await SecureStorage.setAuthToken(res.accessToken);
            await SecureStorage.setRefreshToken(res.refreshToken);
            const userInfo: UserInfo = {
              userId: res.userId,
              email: res.email,
              firstName: res.firstName,
              lastName: res.lastName || '',
              roles: res.roles || [],
            };
            setUser(userInfo);
          } catch {
            await SecureStorage.clearAll();
          }
        } else {
          await SecureStorage.clearAll();
        }
      }
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    restoreSession();
  }, [restoreSession]);

  const login = async (emailOrUsername: string, password: string): Promise<string | null> => {
    try {
      const deviceId = await SecureStorage.getOrCreateDeviceId();
      const res = await authApi.login(emailOrUsername, password, deviceId);
      // Block admin users from using the user app
      if (hasAdminRole({
        userId: res.userId,
        email: res.email,
        firstName: res.firstName,
        lastName: res.lastName,
        roles: res.roles,
      })) {
        return 'Admin accounts cannot access this app. Please use the Admin Web Portal (http://localhost:5002/admin) instead.';
      }
      await persistAuthData(res);
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Login failed';
    }
  };

  const persistAuthData = async (res: { accessToken: string; refreshToken: string; userId: string; email: string; firstName: string; lastName: string; roles: string[] }) => {
    await SecureStorage.setAuthToken(res.accessToken);
    await SecureStorage.setRefreshToken(res.refreshToken);
    const userInfo: UserInfo = {
      userId: res.userId,
      email: res.email,
      firstName: res.firstName,
      lastName: res.lastName || '',
      roles: res.roles || [],
    };
    await SecureStorage.setUserInfo(userInfo);
    setUser(userInfo);
  };

  const registerNin = async (nin: string): Promise<{registrationToken: string} | string> => {
    try {
      const deviceId = await SecureStorage.getOrCreateDeviceId();
      const res = await authApi.registerNin({nin, deviceId});
      return res; // Returns { registrationToken }
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Registration failed';
    }
  };

  const setEmail = async (registrationToken: string, email: string): Promise<string | null> => {
    try {
      await authApi.setEmail({registrationToken, email});
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Failed to set email';
    }
  };

  const verifyEmail = async (email: string, otp: string): Promise<string | null> => {
    try {
      await authApi.verifyEmail({email, otp});
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Email verification failed';
    }
  };

  const setPhone = async (registrationToken: string, phone: string): Promise<string | null> => {
    try {
      await authApi.setPhone({registrationToken, phone});
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Failed to set phone number';
    }
  };

  const verifyPhone = async (phone: string, otp: string): Promise<string | null> => {
    try {
      await authApi.verifyPhone({phone, otp});
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Phone verification failed';
    }
  };

  const setupCredentials = async (registrationToken: string, username: string, password: string): Promise<string | null> => {
    try {
      const res = await authApi.setupCredentials({registrationToken, username, password});
      if (hasAdminRole({
        userId: res.userId,
        email: res.email,
        firstName: res.firstName,
        lastName: res.lastName,
        roles: res.roles,
      })) {
        return 'Admin accounts cannot access this app. Please use the Admin Web Portal (http://localhost:5002/admin) instead.';
      }
      await persistAuthData(res);
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Account setup failed';
    }
  };

  const logout = async () => {
    try {
      const refreshToken = await SecureStorage.getRefreshToken();
      if (refreshToken) {
        await authApi.revoke(refreshToken).catch(() => {});
      }
    } catch {}
    await SecureStorage.clearAll();
    await resetApiClient();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        isLoggedIn: !!user,
        isLoading,
        user,
        isBlockedAsAdmin,
        login,
        registerNin,
        setEmail,
        verifyEmail,
        setPhone,
        verifyPhone,
        setupCredentials,
        logout,
        restoreSession,
      }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
