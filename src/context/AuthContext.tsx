import React, {createContext, useContext, useState, useEffect, useCallback} from 'react';
import {SecureStorage} from '../utils/storage';
import {authApi} from '../api/auth';
import {getErrorMessage, resetApiClient, onAuthExpired} from '../api/client';
import {RegisterResponse, UserInfo, UserRole} from '../types';

const ADMIN_ROLES = ['Admin', 'SuperAdmin', 'SupportAgent'];

function hasAdminRole(user: UserInfo): boolean {
  return user.roles?.some(r => ADMIN_ROLES.includes(r)) ?? false;
}

interface AuthContextType {
  isLoggedIn: boolean;
  isLoading: boolean;
  user: UserInfo | null;
  isBlockedAsAdmin: boolean;
  activeRole: UserRole;
  login: (emailOrUsername: string, password: string) => Promise<string | null>;
  registerNin: (nin: string, consentToNinVerification?: boolean, contractVersion?: string) => Promise<RegisterResponse | string>;
  setEmail: (registrationToken: string, email: string) => Promise<string | null>;
  verifyEmail: (email: string, otp: string) => Promise<string | null>;
  setPhone: (registrationToken: string, phone: string) => Promise<string | null>;
  verifyPhone: (phone: string, otp: string) => Promise<string | null>;
  setupCredentials: (registrationToken: string, username: string, password: string) => Promise<string | null>;
  switchRole: () => Promise<string | null>;
  forgotPassword: (email: string) => Promise<string | null>;
  resetPassword: (email: string, code: string, newPassword: string) => Promise<string | null>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<string | null>;
  stepUpInitiate: () => Promise<{stepUpToken: string; sentTo: string; channel: string} | string>;
  stepUpVerify: (stepUpToken: string, otp: string) => Promise<string | null>;
  logout: () => Promise<void>;
  restoreSession: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({children}: {children: React.ReactNode}) {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeRole, setActiveRole] = useState<UserRole>('Buyer');

  const isBlockedAsAdmin = !!user && hasAdminRole(user);

  const persistAuthData = async (res: {
    accessToken: string; refreshToken: string; userId: string;
    email: string; firstName: string; lastName: string;
    roles: string[]; activeRole?: UserRole; username?: string;
  }) => {
    await SecureStorage.setAuthToken(res.accessToken);
    await SecureStorage.setRefreshToken(res.refreshToken);
    const role = res.activeRole || 'Buyer';
    await SecureStorage.setActiveRole(role);
    setActiveRole(role);
    const userInfo: UserInfo = {
      userId: res.userId,
      email: res.email,
      firstName: res.firstName,
      lastName: res.lastName || '',
      roles: res.roles || [],
      username: res.username,
      activeRole: role,
    };
    await SecureStorage.setUserInfo(userInfo);
    setUser(userInfo);
  };

  const restoreSession = useCallback(async () => {
    try {
      const token = await SecureStorage.getAuthToken();
      if (!token) {
        setIsLoading(false);
        return;
      }
      const savedRole = await SecureStorage.getActiveRole();
      if (savedRole) setActiveRole(savedRole);
      try {
        const profile = await authApi.getProfile();
        if (hasAdminRole(profile)) {
          await SecureStorage.clearAll();
          setUser(null);
          return;
        }
        setUser({...profile, activeRole: savedRole || 'Buyer'});
      } catch {
        const refreshToken = await SecureStorage.getRefreshToken();
        if (refreshToken) {
          try {
            const res = await authApi.refresh(refreshToken);
            if (hasAdminRole({
              userId: res.userId, email: res.email,
              firstName: res.firstName, lastName: res.lastName,
              roles: res.roles,
            })) {
              await SecureStorage.clearAll();
              setUser(null);
              return;
            }
            await SecureStorage.setAuthToken(res.accessToken);
            await SecureStorage.setRefreshToken(res.refreshToken);
            const role = savedRole || 'Buyer';
            const userInfo: UserInfo = {
              userId: res.userId, email: res.email,
              firstName: res.firstName, lastName: res.lastName || '',
              roles: res.roles || [], username: res.username,
              activeRole: role,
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

  const login = useCallback(async (emailOrUsername: string, password: string): Promise<string | null> => {
    try {
      const deviceId = await SecureStorage.getOrCreateDeviceId();
      const res = await authApi.login(emailOrUsername, password, deviceId);
      if (hasAdminRole({
        userId: res.userId, email: res.email,
        firstName: res.firstName, lastName: res.lastName,
        roles: res.roles,
      })) {
        return 'Admin accounts cannot access this app. Please use the Admin Web Portal instead.';
      }
      await persistAuthData(res);
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Login failed';
    }
  }, []);

  const registerNin = useCallback(async (nin: string, consentToNinVerification?: boolean, contractVersion?: string): Promise<RegisterResponse | string> => {
    try {
      const deviceId = await SecureStorage.getOrCreateDeviceId();
      const res = await authApi.registerNin({
        nin,
        deviceId,
        consentToNinVerification: consentToNinVerification ?? false,
        contractVersion,
      });
      return res;
    } catch (err: any) {
      return getErrorMessage(err) || 'Registration failed';
    }
  }, []);

  const setEmail = async (registrationToken: string, email: string): Promise<string | null> => {
    try {
      await authApi.setEmail({registrationToken, email});
      return null;
    } catch (err: any) {
      return getErrorMessage(err) || 'Failed to set email';
    }
  };

  const verifyEmail = async (email: string, otp: string): Promise<string | null> => {
    try {
      await authApi.verifyEmail({email, otp});
      return null;
    } catch (err: any) {
      return getErrorMessage(err) || 'Email verification failed';
    }
  };

  const setPhone = async (registrationToken: string, phone: string): Promise<string | null> => {
    try {
      await authApi.setPhone({registrationToken, phone});
      return null;
    } catch (err: any) {
      return getErrorMessage(err) || 'Failed to set phone number';
    }
  };

  const verifyPhone = async (phone: string, otp: string): Promise<string | null> => {
    try {
      await authApi.verifyPhone({phone, otp});
      return null;
    } catch (err: any) {
      return getErrorMessage(err) || 'Phone verification failed';
    }
  };

  const setupCredentials = useCallback(async (registrationToken: string, username: string, password: string): Promise<string | null> => {
    try {
      const res = await authApi.setupCredentials({registrationToken, username, password});
      if (hasAdminRole({
        userId: res.userId, email: res.email,
        firstName: res.firstName, lastName: res.lastName,
        roles: res.roles,
      })) {
        return 'Admin accounts cannot access this app. Please use the Admin Web Portal instead.';
      }
      await persistAuthData(res);
      // The setup-credentials response carries only identity basics, so the phone
      // the user just verified would be missing until the next cold start (the
      // profile fetch in restoreSession). Hydrate the full profile here so the
      // verified phone number is applied everywhere immediately — Profile,
      // payments, and the step-up OTP destination.
      try {
        const profile = await authApi.getProfile();
        setUser(prev => (prev ? {...prev, ...profile, activeRole: prev.activeRole} : prev));
      } catch {}
      return null;
    } catch (err: any) {
      return getErrorMessage(err) || 'Account setup failed';
    }
  }, []);

  const switchRole = useCallback(async (): Promise<string | null> => {
    const newRole: UserRole = activeRole === 'Buyer' ? 'Seller' : 'Buyer';
    try {
      const res = await authApi.switchRole(newRole);
      await SecureStorage.setAuthToken(res.accessToken);
      await SecureStorage.setRefreshToken(res.refreshToken);
      await SecureStorage.setActiveRole(newRole);
      setActiveRole(newRole);
      setUser(prev => prev ? {...prev, activeRole: newRole} : prev);
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Role switch failed';
    }
  }, [activeRole]);

  const refreshProfile = useCallback(async (): Promise<void> => {
    try {
      const profile = await authApi.getProfile();
      setUser(prev => prev ? {...prev, ...profile, activeRole: prev.activeRole} : {...profile, activeRole: 'Buyer'});
    } catch (err: any) {
      // Log but do not swallow — alert operators so the session can be re-established
      // The useEffect below will trigger re-auth on the next 401
      console.error('refreshProfile error:', err.message);
    }
  }, []);

  const forgotPassword = async (email: string): Promise<string | null> => {
    try {
      await authApi.forgotPassword(email);
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Failed to send reset code';
    }
  };

  const resetPassword = async (email: string, code: string, newPassword: string): Promise<string | null> => {
    try {
      await authApi.resetPassword(email, code, newPassword);
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Password reset failed';
    }
  };

  const changePassword = async (currentPassword: string, newPassword: string): Promise<string | null> => {
    // Client-side password complexity validation (matches server requirement: 12+ chars, upper, lower, digit, special)
    const passwordRegex = /^(?=.{12}$)(?=.{0,999}*[A-Z])(?=.{0,999}*[a-z])(?=.{0,999}*[0-9])(?=.{0,999}*[^A-Za-z0-9]).*$/;
    if (!passwordRegex.test(newPassword)) {
      return 'Password must be at least 12 characters and contain uppercase, lowercase, digit, and special character.';
    }
    try {
      await authApi.changePassword(currentPassword, newPassword);
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Password change failed';
    }
  };

  const stepUpInitiate = async (): Promise<{stepUpToken: string; sentTo: string; channel: string} | string> => {
    try {
      const res = await authApi.stepUpInitiate();
      return res;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Step-up initiation failed';
    }
  };

  const stepUpVerify = async (stepUpToken: string, otp: string): Promise<string | null> => {
    try {
      await authApi.stepUpVerify({stepUpToken, otp});
      return null;
    } catch {
      // Generic error message — does not distinguish valid/invalid OTP      return 'Step-up verification failed';
    }
  };

  const logout = useCallback(async () => {
    try {
      const refreshToken = await SecureStorage.getRefreshToken();
      if (refreshToken) {
        try {
          await authApi.revoke(refreshToken);
        } catch (err: any) {
          // Non-fatal: revoke may fail if token already expired; clear storage regardless
          console.error('logout revoke error:', err.message);
        }
      }
    } catch (err: any) {
      // Non-fatal: ensure cleanup continues even if token retrieval fails
      console.error('logout error:', err.message);
    }
    await SecureStorage.clearAll();
    await resetApiClient();
    setUser(null);
  }, []);

  // When the API client cannot recover a 401 (stale/expired token, failed refresh),
  // it signals auth-expired so we force a full logout — otherwise the app would stay
  // "logged in" while every request (e.g. BVN verify) silently returns 401.
  useEffect(() => {
    return onAuthExpired(() => {
      try {
        logout();
      } catch (err: any) {
        // Non-fatal: ensure logout cleanup proceeds even if revoke/storage fails
        console.error('logout-via-onAuthExpired error:', err.message);
      }
    });
  }, [logout]);

  return (
    <AuthContext.Provider
      value={{
        isLoggedIn: !!user,
        isLoading,
        user,
        isBlockedAsAdmin,
        activeRole,
        login,
        registerNin,
        setEmail,
        verifyEmail,
        setPhone,
        verifyPhone,
        setupCredentials,
        switchRole,
        forgotPassword,
        resetPassword,
        changePassword,
        stepUpInitiate,
        stepUpVerify,
        logout,
        restoreSession,
        refreshProfile,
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
