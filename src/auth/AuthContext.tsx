import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useTheme } from '../design-system';
import {
  fetchCurrentAccount,
  loginWithEmail,
  logoutSession,
  refreshAuthSession,
  signupWithEmail,
  submitShopOnboarding,
  type AuthSessionResponse,
  type AuthUser,
  type OnboardingPayload,
  type OnboardingResponse,
  type ShopProfile,
  type UserProfile,
} from '../services/api';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  status: AuthStatus;
  accessToken: string | null;
  user: AuthUser | null;
  profile: UserProfile | null;
  shop: ShopProfile | null;
  schemaMissing: boolean;
  needsOnboarding: boolean;
  login: (email: string, password: string) => Promise<void>;
  signup: (payload: {
    email: string;
    password: string;
    fullName: string;
  }) => Promise<AuthSessionResponse>;
  completeOnboarding: (payload: OnboardingPayload) => Promise<OnboardingResponse>;
  refreshAccount: () => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { setLanguage } = useTheme();
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [shop, setShop] = useState<ShopProfile | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const syncLanguage = useCallback(
    (nextShop: ShopProfile | null, nextProfile: UserProfile | null) => {
      const lang = nextShop?.preferred_language ?? nextProfile?.preferred_language;
      if (lang === 'en' || lang === 'mr' || lang === 'hi') {
        setLanguage(lang);
      }
    },
    [setLanguage]
  );

  // Attempt silent refresh from HttpOnly cookie on app load (no raw token in localStorage)
  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      try {
        const res = await refreshAuthSession();
        if (cancelled) return;

        if (res.authenticated && res.accessToken && res.user) {
          setAccessToken(res.accessToken);
          setUser(res.user);
          setProfile(res.profile ?? null);
          setShop(res.shop ?? null);
          setSchemaMissing(Boolean(res.schemaMissing));
          syncLanguage(res.shop ?? null, res.profile ?? null);
          setStatus('authenticated');
        } else {
          setStatus('unauthenticated');
        }
      } catch {
        if (!cancelled) {
          setStatus('unauthenticated');
        }
      }
    }

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [syncLanguage]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await loginWithEmail({ email, password });
      if (!res.accessToken || !res.user) {
        throw new Error('Could not start your session. Please try again.');
      }

      setAccessToken(res.accessToken);
      setUser(res.user);
      setProfile(res.profile ?? null);
      setShop(res.shop ?? null);
      setSchemaMissing(Boolean(res.schemaMissing));
      syncLanguage(res.shop ?? null, res.profile ?? null);
      setStatus('authenticated');
    },
    [syncLanguage]
  );

  const signup = useCallback(
    async (payload: { email: string; password: string; fullName: string }) => {
      const res = await signupWithEmail(payload);
      if (!res.requiresEmailConfirmation && res.accessToken && res.user) {
        setAccessToken(res.accessToken);
        setUser(res.user);
        setProfile(res.profile ?? null);
        setShop(res.shop ?? null);
        setSchemaMissing(Boolean(res.schemaMissing));
        syncLanguage(res.shop ?? null, res.profile ?? null);
        setStatus('authenticated');
      }
      return res;
    },
    [syncLanguage]
  );

  const completeOnboarding = useCallback(
    async (payload: OnboardingPayload) => {
      if (!accessToken) {
        throw new Error('Please log in again to finish setting up your shop.');
      }
      const res = await submitShopOnboarding(accessToken, payload);
      setProfile(res.profile);
      setShop(res.shop);
      setSchemaMissing(false);
      syncLanguage(res.shop, res.profile);
      return res;
    },
    [accessToken, syncLanguage]
  );

  const refreshAccount = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await fetchCurrentAccount(accessToken);
      setUser(res.user);
      setProfile(res.profile);
      setShop(res.shop);
      setSchemaMissing(Boolean(res.schemaMissing));
      syncLanguage(res.shop, res.profile);
    } catch {
      setAccessToken(null);
      setUser(null);
      setProfile(null);
      setShop(null);
      setStatus('unauthenticated');
    }
  }, [accessToken, syncLanguage]);

  const logout = useCallback(async () => {
    try {
      await logoutSession();
    } finally {
      setAccessToken(null);
      setUser(null);
      setProfile(null);
      setShop(null);
      setSchemaMissing(false);
      setStatus('unauthenticated');
    }
  }, []);

  const needsOnboarding = status === 'authenticated' && !shop;

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      accessToken,
      user,
      profile,
      shop,
      schemaMissing,
      needsOnboarding,
      login,
      signup,
      completeOnboarding,
      refreshAccount,
      logout,
    }),
    [
      status,
      accessToken,
      user,
      profile,
      shop,
      schemaMissing,
      needsOnboarding,
      login,
      signup,
      completeOnboarding,
      refreshAccount,
      logout,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
