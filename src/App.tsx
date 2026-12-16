import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BrowserRouter,
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CelebrationOverlay,
  ThemeProvider,
  ToastProvider,
} from './design-system';
import { AuthProvider } from './auth/AuthContext';
import {
  OnboardingRoute,
  ProtectedRoute,
  PublicOnlyRoute,
} from './auth/RouteGuards';
import { AppShell } from './components/layout/AppShell';
import { APP_ROUTES } from './navigation/routes';
import { AuthPage } from './pages/AuthPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { DashboardPage } from './pages/DashboardPage';
import { TodayPage } from './pages/TodayPage';
import { VoiceAssistantPage } from './pages/VoiceAssistantPage';
import { InventoryPage } from './pages/InventoryPage';
import { SalesPage } from './pages/SalesPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { KhataPage } from './pages/KhataPage';
import { HistoryPage } from './pages/HistoryPage';
import { SmartBillingPage } from './pages/SmartBillingPage';
import { ReportsPage } from './pages/ReportsPage';
import { AdvisorPage } from './pages/AdvisorPage';
import { ModuleShellPage } from './pages/ModuleShellPage';
import { SettingsPage } from './pages/SettingsPage';
import { fetchConfigStatus, type ConfigStatusResponse } from './services/api';

function PageTransition({ children }: { children: React.ReactNode }) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <motion.div
      initial={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={prefersReducedMotion ? { opacity: 0 } : { opacity: 0, y: -4 }}
      transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}

function ProtectedWorkspace({
  configStatus,
  onRefreshStatus,
  onTriggerCelebration,
  onTransactionSaved,
  onInventoryChanged,
  refreshSignal,
}: {
  configStatus: ConfigStatusResponse | null;
  onRefreshStatus: () => Promise<void>;
  onTriggerCelebration: (summary?: { title: string; subtitle: string }) => void;
  onTransactionSaved: (summary: { title: string; subtitle: string }) => void;
  onInventoryChanged: () => void;
  refreshSignal: number;
}) {
  const location = useLocation();
  const navigate = useNavigate();

  const openVoiceAssistant = useCallback(() => {
    navigate('/');
  }, [navigate]);

  const shellRoutes = APP_ROUTES.filter(
    (route) =>
      ![
        'voice',
        'today',
        'dashboard',
        'inventory',
        'sales',
        'purchases',
        'expenses',
        'khata',
        'history',
        'billing',
        'reports',
        'advisor',
        'settings',
      ].includes(route.id)
  );

  return (
    <AppShell
      configStatus={configStatus}
      onOpenVoice={openVoiceAssistant}
      isVoiceOpen={location.pathname === '/' || location.pathname === '/voice'}
    >
      <AnimatePresence mode="wait" initial={false}>
        <Routes location={location} key={location.pathname}>
          <Route
            path="/"
            element={
              <PageTransition>
                <VoiceAssistantPage
                  sarvamConfigured={Boolean(configStatus?.sarvamConfigured)}
                  onTransactionSaved={onTransactionSaved}
                  onInventoryChanged={onInventoryChanged}
                />
              </PageTransition>
            }
          />
          <Route
            path="/voice"
            element={
              <PageTransition>
                <VoiceAssistantPage
                  sarvamConfigured={Boolean(configStatus?.sarvamConfigured)}
                  onTransactionSaved={onTransactionSaved}
                  onInventoryChanged={onInventoryChanged}
                />
              </PageTransition>
            }
          />
          <Route
            path="/today"
            element={
              <PageTransition>
                <TodayPage
                  onOpenVoice={openVoiceAssistant}
                  refreshSignal={refreshSignal}
                />
              </PageTransition>
            }
          />
          <Route
            path="/dashboard"
            element={
              <PageTransition>
                <DashboardPage
                  onOpenVoice={openVoiceAssistant}
                  refreshSignal={refreshSignal}
                />
              </PageTransition>
            }
          />
          <Route
            path="/inventory"
            element={
              <PageTransition>
                <InventoryPage onInventoryChanged={onInventoryChanged} />
              </PageTransition>
            }
          />
          <Route
            path="/sales"
            element={
              <PageTransition>
                <SalesPage
                  onOpenVoice={openVoiceAssistant}
                  onTransactionSaved={onTransactionSaved}
                />
              </PageTransition>
            }
          />
          <Route
            path="/purchases"
            element={
              <PageTransition>
                <PurchasesPage
                  onOpenVoice={openVoiceAssistant}
                  onTransactionSaved={onTransactionSaved}
                />
              </PageTransition>
            }
          />
          <Route
            path="/expenses"
            element={
              <PageTransition>
                <ExpensesPage
                  onOpenVoice={openVoiceAssistant}
                  onTransactionSaved={onTransactionSaved}
                />
              </PageTransition>
            }
          />
          <Route
            path="/khata"
            element={
              <PageTransition>
                <KhataPage
                  onTransactionSaved={() =>
                    onTransactionSaved({
                      title: 'Khata updated',
                      subtitle: 'Customer balance & ledger synced',
                    })
                  }
                  onInventoryChanged={onInventoryChanged}
                />
              </PageTransition>
            }
          />
          <Route
            path="/history"
            element={
              <PageTransition>
                <HistoryPage onTransactionChanged={onInventoryChanged} />
              </PageTransition>
            }
          />
          <Route
            path="/billing"
            element={
              <PageTransition>
                <SmartBillingPage
                  onTransactionSaved={() =>
                    onTransactionSaved({
                      title: 'Invoice saved',
                      subtitle: 'Sale recorded & stock updated',
                    })
                  }
                  onInventoryChanged={onInventoryChanged}
                />
              </PageTransition>
            }
          />
          <Route
            path="/reports"
            element={
              <PageTransition>
                <ReportsPage />
              </PageTransition>
            }
          />
          <Route
            path="/advisor"
            element={
              <PageTransition>
                <AdvisorPage
                  sarvamConfigured={Boolean(configStatus?.sarvamConfigured)}
                />
              </PageTransition>
            }
          />
          {shellRoutes.map((route) => (
            <Route
              key={route.id}
              path={route.path}
              element={
                <PageTransition>
                  <ModuleShellPage
                    route={route}
                    onOpenVoice={openVoiceAssistant}
                  />
                </PageTransition>
              }
            />
          ))}
          <Route
            path="/settings"
            element={
              <PageTransition>
                <SettingsPage
                  configStatus={configStatus}
                  onRefreshStatus={onRefreshStatus}
                  onTriggerCelebration={() =>
                    onTriggerCelebration({
                      title: 'Entry saved',
                      subtitle: 'Design system celebration preview',
                    })
                  }
                />
              </PageTransition>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AnimatePresence>
    </AppShell>
  );
}

function AppRouter() {
  const [configStatus, setConfigStatus] = useState<ConfigStatusResponse | null>(null);
  const [refreshSignal, setRefreshSignal] = useState(0);
  const [celebration, setCelebration] = useState<{
    visible: boolean;
    title: string;
    subtitle: string;
  }>({
    visible: false,
    title: 'Saved!',
    subtitle: 'Transaction recorded',
  });

  const celebrationTimerRef = useRef<number | null>(null);

  const loadConfigStatus = useCallback(async () => {
    try {
      const status = await fetchConfigStatus();
      setConfigStatus(status);
    } catch {
      setConfigStatus({
        sarvamConfigured: false,
        supabaseUrlConfigured: false,
        supabaseAnonKeyConfigured: false,
        supabaseServiceRoleConfigured: false,
        supabaseReady: false,
        environment: 'development',
      });
    }
  }, []);

  useEffect(() => {
    void loadConfigStatus();
  }, [loadConfigStatus]);

  useEffect(() => {
    return () => {
      if (celebrationTimerRef.current) {
        window.clearTimeout(celebrationTimerRef.current);
      }
    };
  }, []);

  const triggerCelebration = useCallback((summary?: { title: string; subtitle: string }) => {
    if (celebrationTimerRef.current) {
      window.clearTimeout(celebrationTimerRef.current);
    }

    setCelebration({
      visible: true,
      title: summary?.title ?? 'Saved!',
      subtitle: summary?.subtitle ?? 'Entry recorded cleanly',
    });

    celebrationTimerRef.current = window.setTimeout(() => {
      setCelebration((prev) => ({ ...prev, visible: false }));
    }, 1700);
  }, []);

  const handleTransactionSaved = useCallback(
    (summary: { title: string; subtitle: string }) => {
      setRefreshSignal((prev) => prev + 1);
      triggerCelebration(summary);
    },
    [triggerCelebration]
  );

  const handleInventoryChanged = useCallback(() => {
    setRefreshSignal((prev) => prev + 1);
  }, []);

  return (
    <>
      <Routes>
        <Route
          path="/login"
          element={
            <PublicOnlyRoute>
              <AuthPage mode="login" configStatus={configStatus} />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/signup"
          element={
            <PublicOnlyRoute>
              <AuthPage mode="signup" configStatus={configStatus} />
            </PublicOnlyRoute>
          }
        />
        <Route
          path="/onboarding"
          element={
            <OnboardingRoute>
              <OnboardingPage onCompleteCelebration={triggerCelebration} />
            </OnboardingRoute>
          }
        />
        <Route
          path="/*"
          element={
            <ProtectedRoute>
              <ProtectedWorkspace
                configStatus={configStatus}
                onRefreshStatus={loadConfigStatus}
                onTriggerCelebration={triggerCelebration}
                onTransactionSaved={handleTransactionSaved}
                onInventoryChanged={handleInventoryChanged}
                refreshSignal={refreshSignal}
              />
            </ProtectedRoute>
          }
        />
      </Routes>

      <CelebrationOverlay
        visible={celebration.visible}
        title={celebration.title}
        subtitle={celebration.subtitle}
      />
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <AppRouter />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </ThemeProvider>
  );
}
