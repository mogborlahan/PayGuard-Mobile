import React, {createContext, useContext, useState, useEffect, useCallback} from 'react';
import {SecureStorage} from '../utils/storage';
import {authApi} from '../api/auth';
import {getApiClient, resetApiClient} from '../api/client';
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
  registerNin: (nin: string, consentToNinVerification?: boolean) => Promise<RegisterResponse | string>;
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
  logoutAll: () => Promise<string | null>;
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

  const login = async (emailOrUsername: string, password: string): Promise<string | null> => {
    try {
      const deviceId = await SecureStorage.getOrCreateDeviceId();
      const res = await authApi.login(emailOrUsername, password, deviceId);
      if (hasAdminRole({
        userId: res.userId, email: res.email,
        firstName: res.firstName, lastName: res.lastName,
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

  const registerNin = async (nin: string, consentToNinVerification?: boolean): Promise<RegisterResponse | string> => {
    try {
      const deviceId = await SecureStorage.getOrCreateDeviceId();
      const res = await authApi.registerNin({nin, deviceId, consentToNinVerification: consentToNinVerification ?? false});
      return res;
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
        userId: res.userId, email: res.email,
        firstName: res.firstName, lastName: res.lastName,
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

  const switchRole = async (): Promise<string | null> => {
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
  };

  const refreshProfile = useCallback(async (): Promise<void> => {
    try {
      const profile = await authApi.getProfile();
      setUser(prev => prev ? {...prev, ...profile, activeRole: prev.activeRole} : {...profile, activeRole: 'Buyer'});
    } catch {}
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
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Step-up verification failed';
    }
  };

  const logoutAll = async (): Promise<string | null> => {
    try {
      await authApi.logoutAll();
      await SecureStorage.clearAll();
      await resetApiClient();
      setUser(null);
      return null;
    } catch (err: any) {
      return err?.response?.data?.error || err?.message || 'Logout all failed';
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
        logoutAll,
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
