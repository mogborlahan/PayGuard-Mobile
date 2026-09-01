/**
 * @format
 */
import React from 'react';
import ReactTestRenderer from 'react-test-renderer';
import {Text, View} from 'react-native';
import {AuthProvider, useAuth} from '../src/context/AuthContext';
import {UserInfo} from '../src/types';

// ── Test helpers ───────────────────────────────────────────────

const regularUser: UserInfo = {
  userId: 'user-1',
  email: 'buyer@example.com',
  firstName: 'John',
  lastName: 'Doe',
  roles: ['Buyer'],
};

const adminUser: UserInfo = {
  userId: 'admin-1',
  email: 'admin@example.com',
  firstName: 'Admin',
  lastName: 'User',
  roles: ['Admin', 'SuperAdmin'],
};

const supportAgent: UserInfo = {
  userId: 'support-1',
  email: 'support@example.com',
  firstName: 'Support',
  lastName: 'Agent',
  roles: ['SupportAgent'],
};

const makeAuthResponse = (overrides: any = {}) => ({
  accessToken: overrides.accessToken || 'test-token',
  refreshToken: overrides.refreshToken || 'test-refresh',
  expiresAt: '2026-12-31T23:59:59Z',
  userId: overrides.userId || regularUser.userId,
  email: overrides.email || regularUser.email,
  firstName: overrides.firstName || regularUser.firstName,
  lastName: overrides.lastName || regularUser.lastName || '',
  roles: overrides.roles || regularUser.roles || [],
  username: overrides.username || null,
  deviceId: overrides.deviceId || null,
  activeRole: overrides.activeRole || undefined,
});

function TestHarness() {
  const ctx = useAuth();
  return (
    <View>
      <Text testID="isLoggedIn">{String(ctx.isLoggedIn)}</Text>
      <Text testID="isLoading">{String(ctx.isLoading)}</Text>
      <Text testID="isBlockedAsAdmin">{String(ctx.isBlockedAsAdmin)}</Text>
      <Text testID="userId">{ctx.user?.userId || 'none'}</Text>
      <Text testID="activeRole">{ctx.activeRole}</Text>
    </View>
  );
}

function createTestTree() {
  let tree: ReactTestRenderer.ReactTestRenderer;
  ReactTestRenderer.act(() => {
    tree = ReactTestRenderer.create(
      <AuthProvider>
        <TestHarness />
      </AuthProvider>,
    );
  });
  return tree!;
}

// ── Mocks ──────────────────────────────────────────────────────
const mockLogin = jest.fn();
const mockRegisterNin = jest.fn();
const mockSetupCredentials = jest.fn();
const mockSwitchRole = jest.fn();
const mockRefresh = jest.fn();
const mockRevoke = jest.fn();
const mockGetProfile = jest.fn();

jest.mock('../src/api/auth', () => ({
  authApi: {
    login: (...args: any[]) => mockLogin(...args),
    registerNin: (...args: any[]) => mockRegisterNin(...args),
    setupCredentials: (...args: any[]) => mockSetupCredentials(...args),
    switchRole: (...args: any[]) => mockSwitchRole(...args),
    refresh: (...args: any[]) => mockRefresh(...args),
    revoke: (...args: any[]) => mockRevoke(...args),
    getProfile: (...args: any[]) => mockGetProfile(...args),
  },
}));

const mockGetAuthToken = jest.fn();
const mockSetAuthToken = jest.fn();
const mockGetRefreshToken = jest.fn();
const mockSetRefreshToken = jest.fn();
const mockSetUserInfo = jest.fn();
const mockClearAll = jest.fn();

const mockGetOrCreateDeviceId = jest.fn();
const mockGetActiveRole = jest.fn();
const mockSetActiveRole = jest.fn();

jest.mock('../src/utils/storage', () => ({
  SecureStorage: {
    getAuthToken: (...args: any[]) => mockGetAuthToken(...args),
    setAuthToken: (...args: any[]) => mockSetAuthToken(...args),
    getRefreshToken: (...args: any[]) => mockGetRefreshToken(...args),
    setRefreshToken: (...args: any[]) => mockSetRefreshToken(...args),
    setUserInfo: (...args: any[]) => mockSetUserInfo(...args),
    clearAll: (...args: any[]) => mockClearAll(...args),
    getOrCreateDeviceId: (...args: any[]) => mockGetOrCreateDeviceId(...args),
    getActiveRole: (...args: any[]) => mockGetActiveRole(...args),
    setActiveRole: (...args: any[]) => mockSetActiveRole(...args),
  },
}));

jest.mock('../src/api/client', () => ({
  getApiClient: jest.fn(),
  resetApiClient: jest.fn(),
  getErrorMessage: (err: any) => err?.response?.data?.error || err?.message || '',
  onAuthExpired: () => jest.fn(),
}));

// ── Tests ──────────────────────────────────────────────────────
describe('AuthContext — Admin Blocking', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // By default: no stored tokens (fresh app launch)
    mockGetAuthToken.mockResolvedValue(null);
    mockGetRefreshToken.mockResolvedValue(null);
    mockClearAll.mockResolvedValue(undefined);
    mockSetAuthToken.mockResolvedValue(undefined);
    mockSetRefreshToken.mockResolvedValue(undefined);
    mockSetUserInfo.mockResolvedValue(undefined);
    mockGetOrCreateDeviceId.mockResolvedValue('test-device-id');
    mockGetActiveRole.mockResolvedValue(null);
    mockSetActiveRole.mockResolvedValue(undefined);
  });

  describe('login()', () => {
    it('blocks admin users and returns error message', async () => {
      mockLogin.mockResolvedValue(makeAuthResponse({
        roles: adminUser.roles,
        userId: adminUser.userId,
        email: adminUser.email,
      }));

      let loginError: string | null = '';
      ReactTestRenderer.act(() => {
        const TestLogin = () => {
          const {login} = useAuth();
          React.useEffect(() => {
            (async () => {
              loginError = await login('admin@example.com', 'admin123');
            })();
          }, [login]);
          return null;
        };
        ReactTestRenderer.create(
          <AuthProvider>
            <TestLogin />
          </AuthProvider>,
        );
      });

      // Wait for async effect
      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      expect(loginError).toContain('Admin accounts cannot access this app');
      // Tokens should NOT be stored
      expect(mockSetAuthToken).not.toHaveBeenCalled();
      expect(mockSetRefreshToken).not.toHaveBeenCalled();
      expect(mockSetUserInfo).not.toHaveBeenCalled();
    });

    it('blocks SupportAgent role', async () => {
      mockLogin.mockResolvedValue(makeAuthResponse({
        roles: supportAgent.roles,
        userId: supportAgent.userId,
        email: supportAgent.email,
      }));

      let loginError: string | null = '';
      ReactTestRenderer.act(() => {
        const TestLogin = () => {
          const {login} = useAuth();
          React.useEffect(() => {
            (async () => {
              loginError = await login('support@example.com', 'support123');
            })();
          }, [login]);
          return null;
        };
        ReactTestRenderer.create(
          <AuthProvider>
            <TestLogin />
          </AuthProvider>,
        );
      });

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      expect(loginError).toContain('Admin accounts cannot access this app');
      expect(mockSetAuthToken).not.toHaveBeenCalled();
    });

    it('allows regular user login and stores tokens', async () => {
      mockLogin.mockResolvedValue(makeAuthResponse({
        userId: regularUser.userId,
        email: regularUser.email,
        roles: regularUser.roles,
      }));

      let loginError: string | null = '';
      ReactTestRenderer.act(() => {
        const TestLogin = () => {
          const {login} = useAuth();
          React.useEffect(() => {
            (async () => {
              loginError = await login('buyer@example.com', 'password');
            })();
          }, [login]);
          return null;
        };
        ReactTestRenderer.create(
          <AuthProvider>
            <TestLogin />
          </AuthProvider>,
        );
      });

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      expect(loginError).toBeNull();
      expect(mockSetAuthToken).toHaveBeenCalledWith('test-token');
      expect(mockSetRefreshToken).toHaveBeenCalledWith('test-refresh');
      expect(mockSetUserInfo).toHaveBeenCalledWith(expect.objectContaining({
        userId: regularUser.userId,
        email: regularUser.email,
        firstName: regularUser.firstName,
      }));
    });

    it('returns error message on API failure', async () => {
      mockLogin.mockRejectedValue({
        response: {data: {error: 'Invalid credentials'}},
      });

      let loginError: string | null = '';
      ReactTestRenderer.act(() => {
        const TestLogin = () => {
          const {login} = useAuth();
          React.useEffect(() => {
            (async () => {
              loginError = await login('bad@example.com', 'wrong');
            })();
          }, [login]);
          return null;
        };
        ReactTestRenderer.create(
          <AuthProvider>
            <TestLogin />
          </AuthProvider>,
        );
      });

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      expect(loginError).toBe('Invalid credentials');
    });
  });

  describe('registerNin()', () => {
    it('blocks admin registration', async () => {
      mockRegisterNin.mockRejectedValue({
        response: {data: {error: 'Admin registrations not allowed'}},
      });

      let regError: any = '';
      ReactTestRenderer.act(() => {
        const TestRegister = () => {
          const {registerNin} = useAuth();
          React.useEffect(() => {
            (async () => {
              regError = await registerNin('91234567891');
            })();
          }, [registerNin]);
          return null;
        };
        ReactTestRenderer.create(
          <AuthProvider>
            <TestRegister />
          </AuthProvider>,
        );
      });

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      expect(regError).toBe('Admin registrations not allowed');
      expect(mockSetAuthToken).not.toHaveBeenCalled();
    });

    it('allows regular user registration', async () => {
      mockRegisterNin.mockResolvedValue({registrationToken: 'reg-token-123'});

      let regError: any = '';
      ReactTestRenderer.act(() => {
        const TestRegister = () => {
          const {registerNin} = useAuth();
          React.useEffect(() => {
            (async () => {
              regError = await registerNin('91234567891');
            })();
          }, [registerNin]);
          return null;
        };
        ReactTestRenderer.create(
          <AuthProvider>
            <TestRegister />
          </AuthProvider>,
        );
      });

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      expect(regError).toEqual({registrationToken: 'reg-token-123'});
    });
  });

  describe('setupCredentials()', () => {
    it('blocks admin registration at final step', async () => {
      mockSetupCredentials.mockResolvedValue(
        makeAuthResponse({roles: adminUser.roles, userId: adminUser.userId, email: adminUser.email})
      );

      let credError: string | null = '';
      ReactTestRenderer.act(() => {
        const TestSetup = () => {
          const {setupCredentials} = useAuth();
          React.useEffect(() => {
            (async () => {
              credError = await setupCredentials('reg-token', 'admin_user', 'password123');
            })();
          }, [setupCredentials]);
          return null;
        };
        ReactTestRenderer.create(
          <AuthProvider>
            <TestSetup />
          </AuthProvider>,
        );
      });

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      expect(credError).toContain('Admin accounts cannot access this app');
      expect(mockSetAuthToken).not.toHaveBeenCalled();
    });
  });

  describe('restoreSession()', () => {
    it('blocks admin user when profile is fetched', async () => {
      mockGetAuthToken.mockResolvedValue('existing-token');
      mockGetProfile.mockResolvedValue(adminUser);

      const tree = createTestTree();

      // Wait for restoreSession to complete
      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      // Admin should be blocked — session cleared
      const isLoggedIn = tree.root.findByProps({testID: 'isLoggedIn'});
      const isBlocked = tree.root.findByProps({testID: 'isBlockedAsAdmin'});
      const userId = tree.root.findByProps({testID: 'userId'});

      expect(isLoggedIn.props.children).toBe('false');
      expect(isBlocked.props.children).toBe('false');
      expect(userId.props.children).toBe('none');
      expect(mockClearAll).toHaveBeenCalled();
    });

    it('restores regular user session from profile', async () => {
      mockGetAuthToken.mockResolvedValue('existing-token');
      mockGetProfile.mockResolvedValue(regularUser);

      const tree = createTestTree();

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      const isLoggedIn = tree.root.findByProps({testID: 'isLoggedIn'});
      const userId = tree.root.findByProps({testID: 'userId'});

      expect(isLoggedIn.props.children).toBe('true');
      expect(userId.props.children).toBe('user-1');
      expect(mockClearAll).not.toHaveBeenCalled();
    });

    it('blocks admin user restored via refresh token', async () => {
      // Token expired, refresh succeeds but returns admin user
      mockGetAuthToken.mockResolvedValue('expired-token');
      mockGetProfile.mockRejectedValue(new Error('Token expired'));
      mockGetRefreshToken.mockResolvedValue('valid-refresh');
      mockRefresh.mockResolvedValue(makeAuthResponse({
        roles: adminUser.roles,
        userId: adminUser.userId,
        email: adminUser.email,
        accessToken: 'new-admin-token',
        refreshToken: 'new-admin-refresh',
      }));

      const tree = createTestTree();

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      const isLoggedIn = tree.root.findByProps({testID: 'isLoggedIn'});
      const isBlocked = tree.root.findByProps({testID: 'isBlockedAsAdmin'});

      expect(isLoggedIn.props.children).toBe('false');
      expect(isBlocked.props.children).toBe('false');
      // Tokens should NOT be saved
      expect(mockSetAuthToken).not.toHaveBeenCalled();
      expect(mockSetRefreshToken).not.toHaveBeenCalled();
      expect(mockClearAll).toHaveBeenCalled();
    });

    it('clears expired tokens when refresh also fails', async () => {
      mockGetAuthToken.mockResolvedValue('expired-token');
      mockGetProfile.mockRejectedValue(new Error('Token expired'));
      mockGetRefreshToken.mockResolvedValue('expired-refresh');
      mockRefresh.mockRejectedValue(new Error('Refresh failed'));

      createTestTree();

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      expect(mockClearAll).toHaveBeenCalled();
    });

    it('handles no stored token gracefully', async () => {
      mockGetAuthToken.mockResolvedValue(null);

      const tree = createTestTree();

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      const isLoading = tree.root.findByProps({testID: 'isLoading'});
      const isLoggedIn = tree.root.findByProps({testID: 'isLoggedIn'});

      expect(isLoading.props.children).toBe('false');
      expect(isLoggedIn.props.children).toBe('false');
    });
  });

  describe('Role switching & refresh', () => {
    it('login defaults to Buyer and persists the backend activeRole', async () => {
      mockLogin.mockResolvedValue(makeAuthResponse({
        userId: regularUser.userId,
        email: regularUser.email,
        roles: ['Buyer', 'Seller'],
        activeRole: 'Buyer',
      }));

      let loginError: string | null = '';
      ReactTestRenderer.act(() => {
        const TestLogin = () => {
          const {login} = useAuth();
          React.useEffect(() => {
            (async () => {
              loginError = await login('buyer@example.com', 'password');
            })();
          }, [login]);
          return null;
        };
        ReactTestRenderer.create(
          <AuthProvider>
            <TestLogin />
          </AuthProvider>,
        );
      });

      await ReactTestRenderer.act(async () => {
        await Promise.resolve();
      });

      expect(loginError).toBeNull();
      expect(mockSetActiveRole).toHaveBeenCalledWith('Buyer');
      expect(mockSetUserInfo).toHaveBeenCalledWith(expect.objectContaining({
        activeRole: 'Buyer',
      }));
    });

    it('switchRole() persists the Seller role and re-minted tokens', async () => {
      mockLogin.mockResolvedValue(makeAuthResponse({
        userId: regularUser.userId,
        email: regularUser.email,
        roles: ['Buyer', 'Seller'],
        activeRole: 'Buyer',
      }));
      mockSwitchRole.mockResolvedValue({
        accessToken: 'seller-token',
        refreshToken: 'seller-refresh',
        activeRole: 'Seller',
      });

      let switchError: string | null = null;
      // Use a ref guard so the effect body only runs once — without it,
      // switchRole() toggles activeRole → switchRole identity changes →
      // the [login, switchRole] deps trigger a re-run → infinite loop.
      const onceRef = {current: false};
      ReactTestRenderer.act(() => {
        const TestSwitch = () => {
          const {login, switchRole} = useAuth();
          React.useEffect(() => {
            if (onceRef.current) return;
            onceRef.current = true;
            (async () => {
              await login('buyer@example.com', 'password');
              switchError = await switchRole();
            })();
          }, [login, switchRole]);
          return null;
        };
        ReactTestRenderer.create(
          <AuthProvider>
            <TestSwitch />
          </AuthProvider>,
        );
      });

      // Flush all microtasks from the nested async chain (login → persistAuthData
      // → switchRole → setTokens → setUser).
      await ReactTestRenderer.act(async () => {
        for (let i = 0; i < 12; i++) await Promise.resolve();
      });

      expect(switchError).toBeNull();
      expect(mockSwitchRole).toHaveBeenCalledWith('Seller');
      expect(mockSetAuthToken).toHaveBeenCalledWith('seller-token');
      expect(mockSetRefreshToken).toHaveBeenCalledWith('seller-refresh');
      expect(mockSetActiveRole).toHaveBeenCalledWith('Seller');
    });

    it('restoreSession keeps the stored Seller role after a refresh (backend mints session.ActiveRole)', async () => {
      // Seller-view session: token expired, stored role is Seller.
      mockGetAuthToken.mockResolvedValue('expired-token');
      mockGetActiveRole.mockResolvedValue('Seller');
      mockGetProfile.mockRejectedValue(new Error('Token expired'));
      mockGetRefreshToken.mockResolvedValue('valid-refresh');
      mockRefresh.mockResolvedValue(makeAuthResponse({
        roles: ['Buyer', 'Seller'],
        accessToken: 'new-seller-token',
        refreshToken: 'new-seller-refresh',
        activeRole: 'Seller',
      }));

      const tree = createTestTree();

      // restoreSession has a deep async chain: getAuthToken → getActiveRole →
      // getProfile [throws] → getRefreshToken → refresh → setTokens → setUser →
      // setIsLoading. A single Promise.resolve() is not enough to flush all
      // microtasks; use setTimeout(0) to yield through the entire queue.
      await ReactTestRenderer.act(async () => {
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 0));
      });

      const activeRole = tree.root.findByProps({testID: 'activeRole'});
      const isLoggedIn = tree.root.findByProps({testID: 'isLoggedIn'});

      expect(activeRole.props.children).toBe('Seller');
      expect(isLoggedIn.props.children).toBe('true');
      expect(mockSetAuthToken).toHaveBeenCalledWith('new-seller-token');
      expect(mockSetRefreshToken).toHaveBeenCalledWith('new-seller-refresh');
    });

    it('restoreSession keeps Buyer when the stored role is unset (new-session fallback)', async () => {
      mockGetAuthToken.mockResolvedValue('expired-token');
      mockGetActiveRole.mockResolvedValue(null);
      mockGetProfile.mockRejectedValue(new Error('Token expired'));
      mockGetRefreshToken.mockResolvedValue('valid-refresh');
      mockRefresh.mockResolvedValue(makeAuthResponse({
        roles: ['Buyer', 'Seller'],
        accessToken: 'new-buyer-token',
        refreshToken: 'new-buyer-refresh',
        activeRole: 'Buyer',
      }));

      const tree = createTestTree();

      await ReactTestRenderer.act(async () => {
        await new Promise(resolve => setTimeout(resolve, 0));
        await new Promise(resolve => setTimeout(resolve, 0));
      });

      const activeRole = tree.root.findByProps({testID: 'activeRole'});
      expect(activeRole.props.children).toBe('Buyer');
    });
  });
});
