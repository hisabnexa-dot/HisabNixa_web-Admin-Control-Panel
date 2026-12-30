import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Inbox,
  Languages,
  LayoutGrid,
  Menu,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminPreferences,
  AuditLogEntry,
  ConfirmDialogState,
  DashboardMetrics,
  DiscoveredTable,
  LoadedAdminData,
  NavSectionId,
  NormalizedNotification,
  NormalizedUser,
  SchemaInspectionResult,
  SchemaMapping,
  SupabaseCredentials,
} from './types/admin';
import {
  getSupabaseClient,
  inspectSupabaseSchema,
  invokeAdminEdgeFunction,
  loadAdminData,
  recordAdminAuditLog,
  resetSupabaseClient,
  subscribeToRealtimeChanges,
  syncAuthUsersViaRpc,
  updateMappedUserRecord,
  updateOrCreateSubscription,
} from './lib/supabaseService';
import { getEnvSupabaseCredentials } from './lib/supabaseConfig';
import { isToday } from './lib/formatters';
import { getInitialLanguage, LanguageProvider, useLanguage } from './lib/i18n';
import {
  changeAdminCredentials,
  fetchAdminAuthStatus,
  loginAdmin,
  logoutAdmin,
  restoreAdminSession,
  setupFirstAdmin,
  type AdminUserProfile,
} from './lib/adminAuthApi';
import {
  fetchServerAuthUsers,
  fetchServerDashboardSnapshot,
  fetchServerSupabaseStatus,
  generateResetLinkViaServerAdmin,
  markNotificationsReadViaServerAdmin,
  setPasswordViaServerAdmin,
  syncApprovalViaServerAdmin,
  updateUserViaServerAdmin,
  fetchMobileCatalogViaServerAdmin,
  upsertSubscriptionViaServerAdmin,
  type ServerAuthUserRecord,
} from './lib/adminSupabaseApi';
import { SetupScreen } from './components/SetupScreen';
import { LoginScreen } from './components/LoginScreen';
import { SchemaInspectorView, type ReconnectSummary } from './components/SchemaInspectorView';
import { NAV_TITLES, Sidebar } from './components/Sidebar';
import { DashboardOverview } from './components/DashboardOverview';
import { UsersTableView } from './components/UsersTableView';
import { SubscriptionsView } from './components/SubscriptionsView';
import { ActivityAndUsageView } from './components/ActivityAndUsageView';
import { NotificationsView } from './components/NotificationsView';
import { ReportsView } from './components/ReportsView';
import { SettingsView } from './components/SettingsView';
import { QuickInstallBanner } from './components/QuickInstallBanner';
import { UserDetailView } from './components/UserDetailView';
import { UserDetailModal } from './components/UserDetailModal';
import { AppControlView } from './components/AppControlView';
import { MobileCatalogView } from './components/MobileCatalogView';
import { ConfirmDialog } from './components/ConfirmDialog';
import {
  ApproveUserModal,
  EditUserModal,
  ManageSubscriptionModal,
  PasswordActionModal,
} from './components/ActionModals';

type AppStage = 'setup' | 'schema' | 'login' | 'dashboard';

const DEFAULT_PREFERENCES: AdminPreferences = {
  language: getInitialLanguage(),
  defaultTrialDays: 7,
  defaultSubscriptionDays: 365,
  requireApprovalForNewUsers: true,
  expiringAlertDays: 7,
  notifyOnNewRegistration: true,
  notifyOnExpiringSoon: true,
  notifyOnBlockedUser: true,
  edgeFunctionSetPassword: 'admin-set-password',
  edgeFunctionResetPassword: 'admin-reset-password',
  edgeFunctionBlockUser: 'admin-toggle-ban',
};

const CREDS_STORAGE_KEY = 'super_admin_supabase_creds_v1';
const PREFS_STORAGE_KEY = 'super_admin_preferences_v1';
const MAPPING_STORAGE_KEY = 'hisabnexa_schema_mapping_v1';
const READ_NOTIFS_STORAGE_KEY = 'hisabnexa_read_notifs_v1';

const EMPTY_MAPPING: SchemaMapping = {
  usersTable: '',
  subscriptionsTable: '',
  activityTable: '',
  notificationsTable: '',
  paymentsTable: '',
  auditLogsTable: '',
  settingsTable: '',
  userFields: {},
};

function loadStoredCreds(): SupabaseCredentials | null {
  try {
    const raw =
      localStorage.getItem(CREDS_STORAGE_KEY) ||
      sessionStorage.getItem(CREDS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SupabaseCredentials;
    if (parsed?.url && parsed?.publishableKey) return parsed;
    return null;
  } catch {
    return null;
  }
}

function loadStoredPrefs(): AdminPreferences {
  try {
    const raw = localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return DEFAULT_PREFERENCES;
    const parsed = JSON.parse(raw) as Partial<AdminPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
      language: parsed.language === 'en' || parsed.language === 'bn' ? parsed.language : getInitialLanguage(),
    };
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function loadStoredMapping(): SchemaMapping {
  try {
    const raw = localStorage.getItem(MAPPING_STORAGE_KEY);
    if (!raw) return EMPTY_MAPPING;
    const parsed = JSON.parse(raw) as Partial<SchemaMapping>;
    return {
      ...EMPTY_MAPPING,
      ...parsed,
      userFields: parsed.userFields || {},
    };
  } catch {
    return EMPTY_MAPPING;
  }
}

function loadReadNotificationIds(): Set<string> {
  try {
    const raw = localStorage.getItem(READ_NOTIFS_STORAGE_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw) as unknown;
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((x): x is string => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

function persistReadNotificationIds(ids: Set<string>): void {
  try {
    localStorage.setItem(READ_NOTIFS_STORAGE_KEY, JSON.stringify(Array.from(ids).slice(-500)));
  } catch {
    // Ignore storage quota errors
  }
}

function mergeSchemaMapping(prev: SchemaMapping, suggested: SchemaMapping): SchemaMapping {
  const mergedFields: SchemaMapping['userFields'] = { ...suggested.userFields };
  for (const [k, v] of Object.entries(prev.userFields || {})) {
    if (v) {
      mergedFields[k as keyof SchemaMapping['userFields']] = v;
    }
  }
  return {
    usersTable: prev.usersTable || suggested.usersTable,
    subscriptionsTable: prev.subscriptionsTable || suggested.subscriptionsTable,
    activityTable: prev.activityTable || suggested.activityTable,
    notificationsTable: prev.notificationsTable || suggested.notificationsTable,
    paymentsTable: prev.paymentsTable || suggested.paymentsTable,
    auditLogsTable: prev.auditLogsTable || suggested.auditLogsTable,
    settingsTable: prev.settingsTable || suggested.settingsTable,
    userFields: mergedFields,
  };
}

function resolveBestMapping(
  prev: SchemaMapping,
  result: SchemaInspectionResult
): SchemaMapping {
  const merged = mergeSchemaMapping(prev, result.suggestedMapping);
  const prevInfo = prev.usersTable
    ? result.tables.find((table) => table.name === prev.usersTable)
    : undefined;
  const suggestedInfo = result.suggestedMapping.usersTable
    ? result.tables.find((table) => table.name === result.suggestedMapping.usersTable)
    : undefined;

  const prevValid = Boolean(prevInfo && prevInfo.readable);
  const shouldSwitchToSuggested =
    !prevValid ||
    Boolean(
      prevInfo &&
        (prevInfo.rowCount ?? 0) === 0 &&
        suggestedInfo &&
        suggestedInfo.readable &&
        (suggestedInfo.rowCount ?? 0) > 0
    );

  if (!shouldSwitchToSuggested) {
    return merged;
  }

  return {
    ...result.suggestedMapping,
    subscriptionsTable: result.suggestedMapping.subscriptionsTable || merged.subscriptionsTable,
    activityTable: result.suggestedMapping.activityTable || merged.activityTable,
    notificationsTable: result.suggestedMapping.notificationsTable || merged.notificationsTable,
    paymentsTable: result.suggestedMapping.paymentsTable || merged.paymentsTable,
    auditLogsTable: result.suggestedMapping.auditLogsTable || merged.auditLogsTable,
    settingsTable: result.suggestedMapping.settingsTable || merged.settingsTable,
  };
}

const EMPTY_DATA: LoadedAdminData = {
  users: [],
  subscriptions: [],
  activities: [],
  payments: [],
  dbNotifications: [],
  dbAuditLogs: [],
  userContent: {},
  tableErrors: {},
  lastLoadedAt: '',
};

function AdminApp() {
  const { language, setLanguage, t } = useLanguage();
  const envConfig = useMemo(() => getEnvSupabaseCredentials(), []);
  const isEnvConfigured = Boolean(envConfig.credentials);

  const [credentials, setCredentials] = useState<SupabaseCredentials | null>(
    () => envConfig.credentials || loadStoredCreds()
  );
  const [preferences, setPreferences] = useState<AdminPreferences>(() => loadStoredPrefs());
  const [stage, setStage] = useState<AppStage>(() =>
    envConfig.credentials || loadStoredCreds() ? 'login' : 'setup'
  );
  const [returnStageFromSchema, setReturnStageFromSchema] = useState<AppStage>('login');

  const [inspection, setInspection] = useState<SchemaInspectionResult | null>(null);
  const [mapping, setMappingState] = useState<SchemaMapping>(() => loadStoredMapping());

  const setMapping = useCallback(
    (next: SchemaMapping | ((prev: SchemaMapping) => SchemaMapping)) => {
      setMappingState((prev) => {
        const resolved = typeof next === 'function' ? next(prev) : next;
        try {
          localStorage.setItem(MAPPING_STORAGE_KEY, JSON.stringify(resolved));
        } catch {
          // Ignore storage quota errors
        }
        return resolved;
      });
    },
    []
  );

  const [adminSession, setAdminSession] = useState<{ token: string; admin: AdminUserProfile } | null>(null);
  const [authInitialized, setAuthInitialized] = useState(false);
  const [authEnvManaged, setAuthEnvManaged] = useState(false);
  const [authStatusLoading, setAuthStatusLoading] = useState(true);
  const [configuredAdminEmail, setConfiguredAdminEmail] = useState<string | null>(null);
  const [serverAdminEnabled, setServerAdminEnabled] = useState(false);
  const [serverAdminChecked, setServerAdminChecked] = useState(false);
  const [data, setData] = useState<LoadedAdminData>(EMPTY_DATA);
  const [loadingConnect, setLoadingConnect] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(() => envConfig.error);
  const [loadingData, setLoadingData] = useState(false);

  const [activeSection, setActiveSection] = useState<NavSectionId>('dashboard');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [modalUserId, setModalUserId] = useState<string | null>(null);
  const [globalQuery, setGlobalQuery] = useState('');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [readNotificationIds, setReadNotificationIds] = useState<Set<string>>(() =>
    loadReadNotificationIds()
  );
  const [sessionAudits, setSessionAudits] = useState<AuditLogEntry[]>([]);

  const [toast, setToast] = useState<{ message: string; type: 'info' | 'error' } | null>(null);
  const [confirmState, setConfirmState] = useState<ConfirmDialogState | null>(null);

  const [approveModalUser, setApproveModalUser] = useState<NormalizedUser | null>(null);
  const [editModalUser, setEditModalUser] = useState<NormalizedUser | null>(null);
  const [subModalUser, setSubModalUser] = useState<NormalizedUser | null>(null);
  const [passwordModalUser, setPasswordModalUser] = useState<NormalizedUser | null>(null);
  const [mobileBrandsCount, setMobileBrandsCount] = useState(0);
  const [mobileModelsCount, setMobileModelsCount] = useState(0);

  const handleCatalogUpdated = useCallback((brandsCount: number, modelsCount: number) => {
    setMobileBrandsCount(brandsCount);
    setMobileModelsCount(modelsCount);
  }, []);

  useEffect(() => {
    if (!adminSession?.token) return;
    let cancelled = false;
    fetchMobileCatalogViaServerAdmin(adminSession.token).then((res) => {
      if (cancelled || !res.ok || !res.brands) return;
      setMobileBrandsCount(res.brands.length);
      setMobileModelsCount(res.brands.reduce((sum, b) => sum + b.models.length, 0));
    });
    return () => {
      cancelled = true;
    };
  }, [adminSession?.token]);

  const showToast = useCallback((message: string, type: 'info' | 'error' = 'info') => {
    setToast({ message, type });
    window.setTimeout(() => {
      setToast((prev) => (prev?.message === message ? null : prev));
    }, 4500);
  }, []);

  // Check server-side admin setup status AND restore persistent HttpOnly session cookie on boot
  useEffect(() => {
    let active = true;
    void Promise.all([
      fetchAdminAuthStatus().catch(() => null),
      restoreAdminSession().catch(() => ({ ok: false as const })),
    ])
      .then(([status, restored]) => {
        if (!active) return;
        if (status) {
          setAuthInitialized(status.initialized);
          setAuthEnvManaged(status.envManaged);
          setConfiguredAdminEmail(status.adminEmailHint);
        } else {
          setAuthInitialized(false);
        }
        if (restored.ok && restored.admin) {
          setAdminSession({
            token: restored.token || 'cookie',
            admin: restored.admin,
          });
          setConfiguredAdminEmail(restored.admin.email);
          setAuthInitialized(true);
          if (credentials) {
            setStage('dashboard');
          }
        }
      })
      .finally(() => {
        if (active) setAuthStatusLoading(false);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-inspect Supabase schema once credentials exist
  useEffect(() => {
    if (!credentials || inspection) return;
    void inspectSupabaseSchema(credentials)
      .then((result) => {
        setInspection(result);
        setMapping((prev) => resolveBestMapping(prev, result));
      })
      .catch((err) => {
        setConnectError(
          err instanceof Error
            ? err.message
            : t('Supabase প্রজেক্টে সংযোগ করা যায়নি।', 'Unable to reach Supabase project.')
        );
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [credentials]);

  // Check whether server-side SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY are configured
  useEffect(() => {
    if (!adminSession?.token) {
      setServerAdminEnabled(false);
      setServerAdminChecked(false);
      return;
    }
    let active = true;
    void fetchServerSupabaseStatus(adminSession.token)
      .then((status) => {
        if (!active) return;
        setServerAdminEnabled(status.serverAdminEnabled);
        setServerAdminChecked(true);
      })
      .catch(() => {
        if (!active) return;
        setServerAdminEnabled(false);
        setServerAdminChecked(true);
      });
    return () => {
      active = false;
    };
  }, [adminSession?.token]);

  const loadWithOptionalAuthUsers = useCallback(
    async (
      creds: SupabaseCredentials,
      map: SchemaMapping,
      tables: DiscoveredTable[],
      tokenOverride?: string,
      serverEnabledOverride?: boolean
    ) => {
      const token = tokenOverride ?? adminSession?.token;
      const shouldUseServer = Boolean(token && (serverEnabledOverride ?? serverAdminEnabled));
      if (shouldUseServer && token) {
        const snapshot = await fetchServerDashboardSnapshot(token);
        if (snapshot.ok) {
          return {
            users: snapshot.users,
            subscriptions: snapshot.subscriptions,
            activities: snapshot.activities,
            payments: snapshot.payments,
            dbNotifications: snapshot.dbNotifications,
            dbAuditLogs: snapshot.dbAuditLogs,
            userContent: snapshot.userContent,
            tableErrors: snapshot.tableErrors,
            lastLoadedAt: snapshot.lastLoadedAt,
          };
        }
        let authUsers: ServerAuthUserRecord[] = [];
        const authRes = await fetchServerAuthUsers(token);
        if (authRes.ok) {
          authUsers = authRes.users;
        }
        return loadAdminData(creds, map, preferences.expiringAlertDays, tables, authUsers);
      }
      return loadAdminData(creds, map, preferences.expiringAlertDays, tables, []);
    },
    [adminSession?.token, serverAdminEnabled, preferences.expiringAlertDays]
  );

  const refreshData = useCallback(
    async (
      overrideCreds?: SupabaseCredentials,
      overrideMapping?: SchemaMapping,
      overrideTables?: DiscoveredTable[],
      overrideToken?: string
    ) => {
      const creds = overrideCreds || credentials;
      const map = overrideMapping || mapping;
      const tables = overrideTables || inspection?.tables || [];
      if (!creds) return;
      setLoadingData(true);
      try {
        let serverEnabled = serverAdminEnabled;
        const token = overrideToken ?? adminSession?.token;
        if (overrideToken || (token && !serverAdminChecked)) {
          const st = await fetchServerSupabaseStatus(token!);
          serverEnabled = st.serverAdminEnabled;
          setServerAdminEnabled(serverEnabled);
          setServerAdminChecked(true);
        }
        const result = await loadWithOptionalAuthUsers(creds, map, tables, token, serverEnabled);
        setData(result);
      } catch (err) {
        showToast(
          err instanceof Error
            ? err.message
            : t('ডাটা রিফ্রেশ করা যায়নি।', 'Unable to refresh Supabase records.'),
          'error'
        );
      } finally {
        setLoadingData(false);
      }
    },
    [credentials, mapping, inspection, adminSession?.token, serverAdminEnabled, serverAdminChecked, loadWithOptionalAuthUsers, showToast, t]
  );

  // Realtime sync + silent 15s polling while authenticated inside the control panel
  // (ensures new app accounts pop into Pending immediately even if Realtime SQL isn't enabled)
  useEffect(() => {
    if (!credentials || !adminSession || stage !== 'dashboard' || !serverAdminChecked) return;
    const unsubscribe = subscribeToRealtimeChanges(credentials, mapping, () => {
      void refreshData();
    });
    const pollTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      void loadWithOptionalAuthUsers(credentials, mapping, inspection?.tables || [])
        .then((loaded) => {
          setData(loaded);
        })
        .catch(() => {
          // Keep existing view quietly during background polls
        });
    }, 15000);
    return () => {
      unsubscribe();
      window.clearInterval(pollTimer);
    };
  }, [credentials, adminSession, stage, serverAdminChecked, mapping, inspection, loadWithOptionalAuthUsers, refreshData]);

  // Initial load once entering dashboard and server admin availability check has finished
  useEffect(() => {
    if (credentials && adminSession && stage === 'dashboard' && serverAdminChecked) {
      void refreshData();
    }
  }, [credentials, adminSession, stage, serverAdminChecked, serverAdminEnabled, refreshData]);

  const handleConnect = async (creds: SupabaseCredentials) => {
    setLoadingConnect(true);
    setConnectError(null);
    try {
      const result = await inspectSupabaseSchema(creds);
      localStorage.setItem(CREDS_STORAGE_KEY, JSON.stringify(creds));
      sessionStorage.setItem(CREDS_STORAGE_KEY, JSON.stringify(creds));
      setCredentials(creds);
      setInspection(result);
      const nextMapping = resolveBestMapping(mapping, result);
      setMapping(nextMapping);
      setReturnStageFromSchema(adminSession ? 'dashboard' : 'login');
      setStage(adminSession ? 'dashboard' : 'login');
      if (adminSession) {
        await refreshData(creds, nextMapping, result.tables);
      }
      showToast(
        t(
          `কানেক্ট হয়েছে! ${result.tables.length} টি টেবিল পাওয়া গেছে।`,
          `Connected! Discovered ${result.tables.length} table(s).`
        )
      );
    } catch (err) {
      setConnectError(
        err instanceof Error
          ? err.message
          : t('Supabase প্রজেক্টে কানেক্ট করা যায়নি।', 'Unable to connect to the provided Supabase project.')
      );
    } finally {
      setLoadingConnect(false);
    }
  };

  const handleReconnectAndAutoSetup = useCallback(async (): Promise<ReconnectSummary> => {
    if (!credentials) {
      return {
        ok: false,
        tablesFound: 0,
        usersLoaded: 0,
        error: t('Supabase কানেকশন পাওয়া যায়নি।', 'Supabase connection not found.'),
      };
    }

    try {
      // Silently try RPC sync only if already installed; ignore errors so no SQL is required
      let syncedAuthUsers: number | undefined;
      if (adminSession) {
        try {
          const rpcRes = await syncAuthUsersViaRpc(credentials);
          if (rpcRes.ok) {
            syncedAuthUsers = rpcRes.syncedCount ?? 0;
          }
        } catch {
          // Optional RPC is not required for auto-connect
        }
      }

      // Re-inspect live Supabase schema and auto-probe common tables directly
      const result = await inspectSupabaseSchema(credentials);
      setInspection(result);

      const effectiveMapping = resolveBestMapping(mapping, result);
      setMapping(effectiveMapping);

      // Immediately reload live rows and compute linked-table usage client-side
      const loaded = await loadWithOptionalAuthUsers(credentials, effectiveMapping, result.tables);
      setData(loaded);

      const errorEntries = Object.entries(loaded.tableErrors);
      if (errorEntries.length > 0 && loaded.users.length === 0) {
        const errMsg = errorEntries.map(([tbl, m]) => `${tbl}: ${m}`).join(' · ');
        showToast(
          t(`কিছু টেবিল অ্যাক্সেস করা যায়নি: ${errMsg}`, `Some tables could not be read: ${errMsg}`),
          'error'
        );
        return {
          ok: false,
          tablesFound: result.tables.length,
          usersLoaded: loaded.users.length,
          syncedAuthUsers,
          error: errMsg,
        };
      }

      showToast(
        t(
          `অটো কানেক্ট সফল! ${result.tables.length} টি টেবিল · ${loaded.users.length} জন ইউজার লোড হয়েছে।`,
          `Auto connect successful! ${result.tables.length} table(s) · ${loaded.users.length} user(s) loaded.`
        )
      );
      return {
        ok: true,
        tablesFound: result.tables.length,
        usersLoaded: loaded.users.length,
        syncedAuthUsers,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : t('অটো কানেক্ট করা যায়নি।', 'Unable to auto-connect.');
      showToast(msg, 'error');
      return {
        ok: false,
        tablesFound: inspection?.tables.length || 0,
        usersLoaded: data.users.length,
        error: msg,
      };
    }
  }, [
    credentials,
    adminSession,
    mapping,
    preferences.expiringAlertDays,
    inspection,
    data.users.length,
    loadWithOptionalAuthUsers,
    setMapping,
    showToast,
    t,
  ]);

  const enterDashboardAfterAuth = async (nextToken: string, admin: AdminUserProfile) => {
    setAdminSession({ token: nextToken, admin });
    setConfiguredAdminEmail(admin.email);
    setAuthInitialized(true);

    if (credentials) {
      try {
        const schemaResult = await inspectSupabaseSchema(credentials);
        setInspection(schemaResult);
        const nextMapping = resolveBestMapping(mapping, schemaResult);
        setMapping(nextMapping);
        setStage('dashboard');
        await refreshData(credentials, nextMapping, schemaResult.tables, nextToken);
        return;
      } catch {
        // Proceed to dashboard even if schema inspection needs retry
      }
    }
    setStage('dashboard');
  };

  const handleLogin = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await loginAdmin(email, password);
    if (!res.ok || !res.token || !res.admin) {
      return {
        ok: false,
        error: res.error || t('ইমেইল বা পাসওয়ার্ড সঠিক নয়।', 'Invalid admin email or password.'),
      };
    }
    await enterDashboardAfterAuth(res.token, res.admin);
    return { ok: true };
  };

  const handleSetupAdmin = async (
    name: string,
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    const res = await setupFirstAdmin(name, email, password);
    if (!res.ok || !res.token || !res.admin) {
      return {
        ok: false,
        error: res.error || t('অ্যাডমিন সেটআপ করা যায়নি।', 'Unable to set up admin account.'),
      };
    }
    await enterDashboardAfterAuth(res.token, res.admin);
    showToast(
      t(
        'অ্যাডমিন সেটআপ সম্পন্ন! পরের বার শুধু ইমেইল ও পাসওয়ার্ড দিয়ে লগইন করবেন।',
        'Admin setup complete! Next time sign in directly with your email and password.'
      )
    );
    return { ok: true };
  };

  const handleChangeCredentials = async (payload: {
    currentPassword: string;
    newEmail?: string;
    newPassword?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    if (!adminSession) {
      return { ok: false, error: t('আগে লগইন করুন।', 'Please sign in first.') };
    }
    const res = await changeAdminCredentials(adminSession.token, payload);
    if (!res.ok || !res.token || !res.admin) {
      return { ok: false, error: res.error || t('আপডেট করা যায়নি।', 'Could not update credentials.') };
    }
    setAdminSession({ token: res.token, admin: res.admin });
    setConfiguredAdminEmail(res.admin.email);
    showToast(t('অ্যাডমিন লগইন তথ্য আপডেট হয়েছে।', 'Admin login updated.'));
    return { ok: true };
  };

  const handleSignOut = async () => {
    if (adminSession) {
      await logoutAdmin(adminSession.token);
    }
    setAdminSession(null);
    setData(EMPTY_DATA);
    setSelectedUserId(null);
    setStage('login');
  };

  const handleDisconnect = async () => {
    if (adminSession) {
      await logoutAdmin(adminSession.token);
    }
    localStorage.removeItem(CREDS_STORAGE_KEY);
    sessionStorage.removeItem(CREDS_STORAGE_KEY);
    resetSupabaseClient();
    setCredentials(null);
    setAdminSession(null);
    setInspection(null);
    setData(EMPTY_DATA);
    setSelectedUserId(null);
    setStage('setup');
  };

  const logAudit = useCallback(
    async (targetUserId: string | null, action: string, details: string) => {
      const actor = adminSession?.admin.email || null;
      const entry: AuditLogEntry = {
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        actorEmail: actor,
        targetUserId,
        action,
        details,
        createdAt: new Date().toISOString(),
        source: 'session',
      };
      setSessionAudits((prev) => [entry, ...prev].slice(0, 100));
      if (credentials) {
        await recordAdminAuditLog(credentials, mapping, actor, targetUserId, action, details);
      }
    },
    [credentials, mapping, adminSession]
  );

  const getIdCandidates = useCallback(
    (user: NormalizedUser): string[] => {
      const raw = user.raw || {};
      const list = Array.from(
        new Set(
          [mapping.userFields.id || 'id', 'id', 'user_id', 'uid'].filter(
            (col) => Object.keys(raw).length === 0 || col in raw
          )
        )
      );
      if (list.length === 0) list.push(mapping.userFields.id || 'id');
      return list;
    },
    [mapping.userFields.id]
  );

  const persistUserUpdate = useCallback(
    async (
      user: NormalizedUser,
      payload: Record<string, unknown>,
      authMetadataPatch?: Record<string, unknown>
    ): Promise<{ ok: boolean; rlsBlocked?: boolean; needsServiceKey?: boolean; error?: string }> => {
      if (!credentials) {
        return { ok: false, error: t('Supabase সংযুক্ত নেই।', 'Supabase is not connected.') };
      }
      if (serverAdminEnabled && adminSession?.token) {
        const res = await updateUserViaServerAdmin(adminSession.token, {
          table: mapping.usersTable,
          userId: user.id,
          idCandidates: getIdCandidates(user),
          payload,
          authMetadataPatch,
        });
        if (res.ok || !res.needsServiceKey) {
          return res;
        }
      }
      return updateMappedUserRecord(credentials, mapping, user.id, payload, user.raw);
    },
    [credentials, serverAdminEnabled, adminSession?.token, mapping, getIdCandidates, t]
  );

  const persistSubscriptionUpdate = useCallback(
    async (
      user: NormalizedUser,
      planType: string,
      status: string,
      startDate: string,
      endDate: string,
      paymentStatus?: string
    ): Promise<{ ok: boolean; error?: string }> => {
      if (!credentials) {
        return { ok: false, error: t('Supabase সংযুক্ত নেই।', 'Supabase is not connected.') };
      }
      if (serverAdminEnabled && adminSession?.token) {
        if (mapping.subscriptionsTable) {
          const subPayload: Record<string, unknown> = {
            user_id: user.id,
            plan_type: planType,
            status,
            start_date: startDate,
            end_date: endDate,
          };
          if (paymentStatus) subPayload.payment_status = paymentStatus;
          return upsertSubscriptionViaServerAdmin(adminSession.token, {
            table: mapping.subscriptionsTable,
            existingId: user.subscription?.id,
            payload: subPayload,
          });
        }
        const embeddedPayload: Record<string, unknown> = {};
        if (mapping.userFields.subscriptionType) embeddedPayload[mapping.userFields.subscriptionType] = planType;
        if (mapping.userFields.subscriptionStatus) embeddedPayload[mapping.userFields.subscriptionStatus] = status;
        if (mapping.userFields.subscriptionStart) embeddedPayload[mapping.userFields.subscriptionStart] = startDate;
        if (mapping.userFields.subscriptionEnd) embeddedPayload[mapping.userFields.subscriptionEnd] = endDate;
        if (paymentStatus && mapping.userFields.paymentStatus) embeddedPayload[mapping.userFields.paymentStatus] = paymentStatus;
        if (status === 'trial') {
          if (mapping.userFields.trialStart) embeddedPayload[mapping.userFields.trialStart] = startDate;
          if (mapping.userFields.trialEnd) embeddedPayload[mapping.userFields.trialEnd] = endDate;
        }
        if (Object.keys(embeddedPayload).length > 0) {
          return updateUserViaServerAdmin(adminSession.token, {
            table: mapping.usersTable,
            userId: user.id,
            idCandidates: getIdCandidates(user),
            payload: embeddedPayload,
            authMetadataPatch: {
              plan_type: planType,
              subscription_status: status,
              subscription_end: endDate,
            },
          });
        }
      }
      return updateOrCreateSubscription(
        credentials,
        mapping,
        user.id,
        user.subscription,
        planType,
        status,
        startDate,
        endDate,
        paymentStatus
      );
    },
    [credentials, serverAdminEnabled, adminSession?.token, mapping, getIdCandidates, t]
  );

  const formatUpdateError = useCallback(
    (res: { rlsBlocked?: boolean; needsServiceKey?: boolean; error?: string }, fallbackBn: string, fallbackEn: string) => {
      if (res.rlsBlocked || res.needsServiceKey || !serverAdminEnabled) {
        return t(
          'অ্যাপ্রুভ/আপডেট ব্লক হয়েছে (RLS)। Settings → Secrets এ SUPABASE_URL এবং SUPABASE_SERVICE_ROLE_KEY যোগ করে সার্ভার রিস্টার্ট করুন।',
          'Update blocked by Supabase RLS. Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in Settings → Secrets and restart.'
        );
      }
      return res.error || t(fallbackBn, fallbackEn);
    },
    [serverAdminEnabled, t]
  );

  const handleApproveSubmit = async (
    user: NormalizedUser,
    options: { mode: 'trial' | 'paid' | 'none'; durationDays: number; planLabel: string; paymentStatus: string }
  ): Promise<boolean> => {
    if (!credentials) return false;
    const now = new Date();
    const nowIso = now.toISOString();

    if (serverAdminEnabled && adminSession?.token) {
      const syncRes = await syncApprovalViaServerAdmin(adminSession.token, {
        userId: user.id,
        businessId: user.businessId,
        action: 'approve',
        mode: options.mode,
        planType: options.planLabel,
        durationDays: options.durationDays,
        paymentStatus: options.paymentStatus,
      });
      if (!syncRes.ok) {
        showToast(
          formatUpdateError(syncRes, 'অনুমোদন স্ট্যাটাস আপডেট করা যায়নি।', 'Could not update approval status.'),
          'error'
        );
        return false;
      }

      setData((prev) => ({
        ...prev,
        users: prev.users.map((u) =>
          u.id === user.id
            ? {
                ...u,
                accountStatus: 'approved',
                isActive: true,
                isBlocked: false,
                isSuspended: false,
                approvedAt: nowIso,
                approvalSource: 'both',
              }
            : u
        ),
      }));

      await logAudit(
        user.id,
        'Account Approved',
        options.mode === 'none'
          ? 'Approved and synced with app admin panel.'
          : `Approved with ${options.planLabel} (${options.durationDays} days) — synced across profile, business, subscription & auth.`
      );
      showToast(t(`${user.name} অনুমোদিত ও অ্যাপসহ সব জায়গায় অ্যাক্টিভ হয়েছে।`, `${user.name} approved and synced with the app.`));
      await refreshData();
      return true;
    }

    const raw = user.raw || {};
    const payload: Record<string, unknown> = {};

    if (mapping.userFields.status) payload[mapping.userFields.status] = 'approved';
    if (mapping.userFields.approvedAt) payload[mapping.userFields.approvedAt] = nowIso;
    if (mapping.userFields.isActive) payload[mapping.userFields.isActive] = true;
    if (mapping.userFields.isBlocked) payload[mapping.userFields.isBlocked] = false;

    for (const col of ['account_status', 'approval_status', 'status', 'registration_status']) {
      if (col in raw && !(col in payload)) payload[col] = 'approved';
    }
    for (const col of ['is_approved', 'approved', 'admin_approved', 'is_active']) {
      if (col in raw && !(col in payload)) payload[col] = true;
    }
    if ('approved_at' in raw && !('approved_at' in payload)) payload.approved_at = nowIso;
    if ('is_blocked' in raw && !('is_blocked' in payload)) payload.is_blocked = false;

    if (Object.keys(payload).length === 0) {
      showToast(
        t(
          'এই টেবিলে স্ট্যাটাস বা অ্যাপ্রুভাল কলাম পাওয়া যায়নি। স্কিমা ম্যাপিং চেক করুন।',
          'No status or approval columns found on this table.'
        ),
        'error'
      );
      return false;
    }

    const res = await persistUserUpdate(user, payload, {
      account_status: 'approved',
      approval_status: 'approved',
      is_approved: true,
      approved: true,
      is_active: true,
      is_blocked: false,
      approved_at: nowIso,
    });
    if (!res.ok) {
      showToast(
        formatUpdateError(res, 'অনুমোদন স্ট্যাটাস আপডেট করা যায়নি।', 'Could not update approval status.'),
        'error'
      );
      return false;
    }

    if (options.mode !== 'none') {
      const endDate = new Date(now.getTime() + options.durationDays * 86400000).toISOString();
      await persistSubscriptionUpdate(
        user,
        options.planLabel,
        options.mode === 'trial' ? 'trial' : 'active',
        nowIso,
        endDate,
        options.paymentStatus
      );
    }

    setData((prev) => ({
      ...prev,
      users: prev.users.map((u) =>
        u.id === user.id
          ? {
              ...u,
              accountStatus: 'approved',
              isActive: true,
              isBlocked: false,
              approvedAt: nowIso,
            }
          : u
      ),
    }));

    await logAudit(
      user.id,
      'Account Approved',
      options.mode === 'none'
        ? 'Approved without assigning a plan.'
        : `Approved with ${options.planLabel} (${options.durationDays} days).`
    );
    showToast(t(`${user.name} অনুমোদিত ও অ্যাক্টিভ হয়েছে।`, `${user.name} has been approved and activated.`));
    await refreshData();
    return true;
  };

  const handleRejectClick = (user: NormalizedUser) => {
    setConfirmState({
      open: true,
      title: t('অ্যাকাউন্ট রিকোয়েস্ট বাতিল', 'Reject Account Request'),
      description: t(
        `${user.name}-এর অ্যাকাউন্ট বাতিল হিসেবে চিহ্নিত করা হবে।`,
        `Mark ${user.name}'s account as rejected. This records the rejection timestamp and reason in your database.`
      ),
      confirmLabel: t('বাতিল নিশ্চিত করুন', 'Confirm Rejection'),
      variant: 'danger',
      requireReason: true,
      reasonLabel: t('বাতিলের কারণ', 'Rejection reason'),
      reasonPlaceholder: t('কেন বাতিল করা হচ্ছে লিখুন', 'Explain why this account request was rejected'),
      onConfirm: async (reason) => {
        if (!credentials) return;
        if (serverAdminEnabled && adminSession?.token) {
          const syncRes = await syncApprovalViaServerAdmin(adminSession.token, {
            userId: user.id,
            businessId: user.businessId,
            action: 'reject',
            reason,
          });
          if (!syncRes.ok) {
            showToast(formatUpdateError(syncRes, 'অ্যাকাউন্ট বাতিল করা যায়নি।', 'Failed to reject account.'), 'error');
            return;
          }
          showToast(t(`${user.name} বাতিল করা হয়েছে।`, `${user.name} was marked as rejected.`));
          await refreshData();
          return;
        }
        const nowIso = new Date().toISOString();
        const raw = user.raw || {};
        const payload: Record<string, unknown> = {};
        if (mapping.userFields.status) payload[mapping.userFields.status] = 'rejected';
        if (mapping.userFields.rejectedAt) payload[mapping.userFields.rejectedAt] = nowIso;
        if (mapping.userFields.rejectionReason) payload[mapping.userFields.rejectionReason] = reason || '';
        if (mapping.userFields.isActive) payload[mapping.userFields.isActive] = false;
        for (const col of ['account_status', 'approval_status', 'status', 'registration_status']) {
          if (col in raw && !(col in payload)) payload[col] = 'rejected';
        }
        for (const col of ['is_approved', 'approved', 'admin_approved', 'is_active']) {
          if (col in raw && !(col in payload)) payload[col] = false;
        }

        if (Object.keys(payload).length === 0) {
          showToast(
            t(
              'ইউজার টেবিলে স্ট্যাটাস কলাম ম্যাপ করা নেই।',
              'No status columns mapped on your users table. Update mapping in Schema Inspector.'
            ),
            'error'
          );
          return;
        }
        const res = await persistUserUpdate(user, payload, {
          account_status: 'rejected',
          approval_status: 'rejected',
          is_approved: false,
          approved: false,
          is_active: false,
          rejected_at: nowIso,
          rejection_reason: reason || '',
        });
        if (!res.ok) {
          showToast(formatUpdateError(res, 'অ্যাকাউন্ট বাতিল করা যায়নি।', 'Failed to reject account.'), 'error');
          return;
        }
        await logAudit(user.id, 'Account Rejected', reason || 'No reason provided.');
        showToast(t(`${user.name} বাতিল করা হয়েছে।`, `${user.name} was marked as rejected.`));
        await refreshData();
      },
    });
  };

  const handleRecheckClick = (user: NormalizedUser) => {
    setConfirmState({
      open: true,
      title: t('রিচেক তালিকায় পাঠান', 'Move Account to Recheck'),
      description: t(
        `${user.name}-এর অ্যাকাউন্ট রিচেক স্ট্যাটাসে রাখা হবে।`,
        `Mark ${user.name}'s account as Recheck for further verification.`
      ),
      confirmLabel: t('রিচেক নিশ্চিত করুন', 'Confirm Recheck'),
      variant: 'primary',
      requireReason: true,
      reasonLabel: t('রিচেক নোট (ঐচ্ছিক)', 'Recheck note (optional)'),
      reasonPlaceholder: t('কী যাচাই করতে হবে লিখুন', 'What needs to be verified'),
      onConfirm: async (reason) => {
        if (!credentials) return;
        if (serverAdminEnabled && adminSession?.token) {
          const syncRes = await syncApprovalViaServerAdmin(adminSession.token, {
            userId: user.id,
            businessId: user.businessId,
            action: 'recheck',
            reason,
          });
          if (!syncRes.ok) {
            showToast(formatUpdateError(syncRes, 'রিচেক আপডেট করা যায়নি।', 'Failed to mark as recheck.'), 'error');
            return;
          }
          showToast(t(`${user.name} রিচেকে পাঠানো হয়েছে।`, `${user.name} moved to Recheck.`));
          await refreshData();
          return;
        }
        const raw = user.raw || {};
        const payload: Record<string, unknown> = {};
        if (mapping.userFields.status) payload[mapping.userFields.status] = 'recheck';
        if (mapping.userFields.rejectionReason && reason) payload[mapping.userFields.rejectionReason] = reason;
        if (mapping.userFields.isActive) payload[mapping.userFields.isActive] = false;
        for (const col of ['account_status', 'approval_status', 'status', 'registration_status']) {
          if (col in raw && !(col in payload)) payload[col] = 'recheck';
        }
        for (const col of ['is_approved', 'approved', 'admin_approved', 'is_active']) {
          if (col in raw && !(col in payload)) payload[col] = false;
        }

        if (Object.keys(payload).length === 0) {
          showToast(t('স্ট্যাটাস কলাম ম্যাপ করা নেই।', 'No status column mapped.'), 'error');
          return;
        }
        const res = await persistUserUpdate(user, payload, {
          account_status: 'recheck',
          approval_status: 'recheck',
          is_approved: false,
          approved: false,
          is_active: false,
          ...(reason ? { recheck_note: reason } : {}),
        });
        if (!res.ok) {
          showToast(formatUpdateError(res, 'রিচেক আপডেট করা যায়নি।', 'Failed to mark as recheck.'), 'error');
          return;
        }
        await logAudit(user.id, 'Account Recheck', reason || 'Sent for recheck.');
        showToast(t(`${user.name} রিচেকে পাঠানো হয়েছে।`, `${user.name} moved to Recheck.`));
        await refreshData();
      },
    });
  };

  const handleCancelClick = (user: NormalizedUser) => {
    setConfirmState({
      open: true,
      title: t('অ্যাকাউন্ট ক্যান্সেল করুন', 'Cancel Account'),
      description: t(
        `${user.name}-এর অ্যাকাউন্ট ক্যান্সেলড হিসেবে চিহ্নিত করা হবে।`,
        `Mark ${user.name}'s account as cancelled.`
      ),
      confirmLabel: t('ক্যান্সেল নিশ্চিত করুন', 'Confirm Cancel'),
      variant: 'danger',
      requireReason: true,
      reasonLabel: t('কারণ', 'Reason'),
      reasonPlaceholder: t('কেন ক্যান্সেল করা হচ্ছে লিখুন', 'Reason for cancellation'),
      onConfirm: async (reason) => {
        if (!credentials) return;
        if (serverAdminEnabled && adminSession?.token) {
          const syncRes = await syncApprovalViaServerAdmin(adminSession.token, {
            userId: user.id,
            businessId: user.businessId,
            action: 'cancel',
            reason,
          });
          if (!syncRes.ok) {
            showToast(formatUpdateError(syncRes, 'ক্যান্সেল করা যায়নি।', 'Failed to cancel account.'), 'error');
            return;
          }
          showToast(t(`${user.name} ক্যান্সেল করা হয়েছে।`, `${user.name} marked as cancelled.`));
          await refreshData();
          return;
        }
        const raw = user.raw || {};
        const payload: Record<string, unknown> = {};
        if (mapping.userFields.status) payload[mapping.userFields.status] = 'cancelled';
        if (mapping.userFields.rejectionReason && reason) payload[mapping.userFields.rejectionReason] = reason;
        if (mapping.userFields.isActive) payload[mapping.userFields.isActive] = false;
        for (const col of ['account_status', 'approval_status', 'status', 'registration_status']) {
          if (col in raw && !(col in payload)) payload[col] = 'cancelled';
        }
        for (const col of ['is_approved', 'approved', 'admin_approved', 'is_active']) {
          if (col in raw && !(col in payload)) payload[col] = false;
        }

        if (Object.keys(payload).length === 0) {
          showToast(t('স্ট্যাটাস কলাম ম্যাপ করা নেই।', 'No status column mapped.'), 'error');
          return;
        }
        const res = await persistUserUpdate(user, payload, {
          account_status: 'cancelled',
          approval_status: 'cancelled',
          is_approved: false,
          approved: false,
          is_active: false,
          ...(reason ? { cancel_reason: reason } : {}),
        });
        if (!res.ok) {
          showToast(formatUpdateError(res, 'ক্যান্সেল করা যায়নি।', 'Failed to cancel account.'), 'error');
          return;
        }
        await logAudit(user.id, 'Account Cancelled', reason || 'Cancelled by admin.');
        showToast(t(`${user.name} ক্যান্সেল করা হয়েছে।`, `${user.name} marked as cancelled.`));
        await refreshData();
      },
    });
  };

  const handleToggleBlockClick = (user: NormalizedUser) => {
    const nextBlocked = !user.isBlocked;
    setConfirmState({
      open: true,
      title: nextBlocked
        ? t('ইউজার অ্যাকাউন্ট ব্লক করুন', 'Block User Account')
        : t('ইউজার অ্যাকাউন্ট আনব্লক করুন', 'Unblock User Account'),
      description: nextBlocked
        ? t(
            `${user.name}-কে ব্লক করলে তার অ্যাক্সেস বন্ধ হয়ে যাবে।`,
            `Blocking ${user.name} updates their status in Supabase and invokes your configured auth ban Edge Function if deployed.`
          )
        : t(
            `${user.name}-এর অ্যাক্সেস পুনরায় চালু করা হবে।`,
            `Restore access for ${user.name} in your database and auth service.`
          ),
      confirmLabel: nextBlocked ? t('ব্লক করুন', 'Block Account') : t('আনব্লক করুন', 'Unblock Account'),
      variant: nextBlocked ? 'danger' : 'primary',
      onConfirm: async () => {
        if (!credentials) return;
        if (serverAdminEnabled && adminSession?.token) {
          const syncRes = await syncApprovalViaServerAdmin(adminSession.token, {
            userId: user.id,
            businessId: user.businessId,
            action: nextBlocked ? 'block' : 'unblock',
          });
          if (!syncRes.ok) {
            showToast(formatUpdateError(syncRes, 'ব্লক স্ট্যাটাস আপডেট করা যায়নি।', 'Unable to update blocked status.'), 'error');
            return;
          }
        } else {
          const payload: Record<string, unknown> = {};
          if (mapping.userFields.isBlocked) payload[mapping.userFields.isBlocked] = nextBlocked;
          if (mapping.userFields.status) {
            payload[mapping.userFields.status] = nextBlocked ? 'blocked' : 'approved';
          }
          if (mapping.userFields.isActive) payload[mapping.userFields.isActive] = !nextBlocked;

          if (Object.keys(payload).length > 0) {
            const res = await persistUserUpdate(user, payload, {
              account_status: nextBlocked ? 'blocked' : 'approved',
              is_blocked: nextBlocked,
              is_active: !nextBlocked,
            });
            if (!res.ok) {
              showToast(formatUpdateError(res, 'ব্লক স্ট্যাটাস আপডেট করা যায়নি।', 'Unable to update blocked status.'), 'error');
              return;
            }
          }
        }

        if (preferences.edgeFunctionBlockUser) {
          await invokeAdminEdgeFunction(credentials, preferences.edgeFunctionBlockUser, {
            userId: user.id,
            blocked: nextBlocked,
          });
        }

        await logAudit(
          user.id,
          nextBlocked ? 'User Blocked' : 'User Unblocked',
          nextBlocked ? 'Access revoked by admin.' : 'Access restored by admin.'
        );
        showToast(
          nextBlocked
            ? t(`${user.name} ব্লক করা হয়েছে।`, `${user.name} blocked.`)
            : t(`${user.name} আনব্লক করা হয়েছে।`, `${user.name} unblocked.`)
        );
        await refreshData();
      },
    });
  };

  const handleToggleActive = async (user: NormalizedUser) => {
    if (!credentials) return;
    const nextActive = !user.isActive;
    const payload: Record<string, unknown> = {};
    if (mapping.userFields.isActive) payload[mapping.userFields.isActive] = nextActive;
    if (Object.keys(payload).length === 0 && !serverAdminEnabled) {
      showToast(
        t('সক্রিয় ফ্ল্যাগ কলাম ম্যাপ করা নেই।', 'No active flag column is mapped on your users table.'),
        'error'
      );
      return;
    }
    const res = await persistUserUpdate(user, payload, { is_active: nextActive });
    if (!res.ok) {
      showToast(formatUpdateError(res, 'অ্যাকাউন্ট স্ট্যাটাস আপডেট করা যায়নি।', 'Unable to update account state.'), 'error');
      return;
    }
    await logAudit(user.id, nextActive ? 'Account Activated' : 'Account Deactivated', 'Updated from profile view.');
    showToast(
      nextActive
        ? t(`${user.name} সক্রিয় করা হয়েছে।`, `${user.name} activated.`)
        : t(`${user.name} নিষ্ক্রিয় করা হয়েছে।`, `${user.name} deactivated.`)
    );
    await refreshData();
  };

  const handleEditUserSubmit = async (
    user: NormalizedUser,
    updates: { name: string; shopName: string; phone: string; email: string }
  ) => {
    if (!credentials) return;
    const payload: Record<string, unknown> = {};
    if (mapping.userFields.name && updates.name) payload[mapping.userFields.name] = updates.name;
    if (mapping.userFields.shopName) payload[mapping.userFields.shopName] = updates.shopName;
    if (mapping.userFields.phone) payload[mapping.userFields.phone] = updates.phone;
    if (mapping.userFields.email && updates.email) payload[mapping.userFields.email] = updates.email;
    if (Object.keys(payload).length === 0 && !serverAdminEnabled) {
      showToast(
        t('এডিট করার মতো কলাম ম্যাপ করা নেই।', 'No editable columns are mapped on your users table.'),
        'error'
      );
      return;
    }
    const res = await persistUserUpdate(user, payload, {
      ...(updates.name ? { full_name: updates.name, name: updates.name } : {}),
      ...(updates.shopName ? { shop_name: updates.shopName } : {}),
      ...(updates.phone ? { phone: updates.phone } : {}),
    });
    if (!res.ok) {
      showToast(formatUpdateError(res, 'তথ্য আপডেট করা যায়নি।', 'Unable to update user information.'), 'error');
      return;
    }
    await logAudit(user.id, 'Profile Updated', `Updated name/contact details for ${updates.name || user.name}.`);
    showToast(t(`${user.name}-এর তথ্য সেভ হয়েছে।`, `Saved changes for ${user.name}.`));
    await refreshData();
  };

  const handleSubscriptionSubmit = async (
    user: NormalizedUser,
    options: { planType: string; status: string; durationDays: number; paymentStatus: string }
  ) => {
    if (!credentials) return;
    const start = new Date();
    const end = new Date(start.getTime() + options.durationDays * 86400000);
    const res = await persistSubscriptionUpdate(
      user,
      options.planType,
      options.status,
      start.toISOString(),
      end.toISOString(),
      options.paymentStatus
    );
    if (!res.ok) {
      showToast(res.error || t('সাবস্ক্রিপশন আপডেট করা যায়নি।', 'Failed to update subscription.'), 'error');
      return;
    }
    await logAudit(
      user.id,
      'Subscription Updated',
      `Set plan "${options.planType}" (${options.status}, ${options.durationDays} days).`
    );
    showToast(t(`${user.name}-এর সাবস্ক্রিপশন আপডেট হয়েছে।`, `Subscription updated for ${user.name}.`));
    await refreshData();
  };

  const handleQuickSubStatus = (
    user: NormalizedUser,
    nextStatus: 'suspended' | 'cancelled' | 'active'
  ) => {
    const statusLabel =
      nextStatus === 'active'
        ? t('সক্রিয়', 'Active')
        : nextStatus === 'suspended'
        ? t('স্থগিত', 'Suspended')
        : t('বাতিল', 'Cancelled');
    setConfirmState({
      open: true,
      title: t(`সাবস্ক্রিপশন ${statusLabel} করুন`, `Mark Subscription ${statusLabel}`),
      description: t(
        `${user.name}-এর বর্তমান সাবস্ক্রিপশন স্ট্যাটাস পরিবর্তন হবে।`,
        `Update ${user.name}'s current subscription status to "${nextStatus}".`
      ),
      confirmLabel: t('নিশ্চিত করুন', 'Confirm Change'),
      variant: nextStatus === 'active' ? 'primary' : 'danger',
      onConfirm: async () => {
        if (!credentials || !user.subscription) return;
        const res = await persistSubscriptionUpdate(
          user,
          user.subscription.planType,
          nextStatus,
          user.subscription.startDate || new Date().toISOString(),
          user.subscription.endDate || new Date().toISOString(),
          user.subscription.paymentStatus || undefined
        );
        if (!res.ok) {
          showToast(res.error || t('সাবস্ক্রিপশন স্ট্যাটাস আপডেট করা যায়নি।', 'Unable to update subscription status.'), 'error');
          return;
        }
        await logAudit(user.id, 'Subscription Status Changed', `Changed status to ${nextStatus}.`);
        showToast(t(`সাবস্ক্রিপশন ${statusLabel} করা হয়েছে।`, `Subscription marked as ${statusLabel}.`));
        await refreshData();
      },
    });
  };

  const handleResetPasswordLink = async (
    user: NormalizedUser
  ): Promise<{ ok?: boolean; actionLink?: string | null }> => {
    if (!credentials) return { ok: false };
    if (serverAdminEnabled && adminSession?.token) {
      if (!user.email) {
        showToast(
          t('রিসেট লিংকের জন্য ইউজারের ইমেইল থাকা প্রয়োজন।', 'User email is required to generate a reset link.'),
          'error'
        );
        return { ok: false };
      }
      const res = await generateResetLinkViaServerAdmin(adminSession.token, user.id, user.email);
      if (!res.ok) {
        showToast(res.error || t('রিসেট লিংক তৈরি করা যায়নি।', 'Unable to generate reset link.'), 'error');
        return { ok: false };
      }
      await logAudit(user.id, 'Password Reset Link Generated', `Generated recovery link for ${user.email}.`);
      showToast(t(`${user.name}-এর রিসেট লিংক তৈরি হয়েছে।`, `Reset link generated for ${user.name}.`));
      return { ok: true, actionLink: res.actionLink || null };
    }
    const res = await invokeAdminEdgeFunction(credentials, preferences.edgeFunctionResetPassword, {
      userId: user.id,
      email: user.email,
    });
    if (!res.ok) {
      showToast(res.error || t('পাসওয়ার্ড রিসেটের জন্য Edge Function প্রয়োজন।', 'Edge Function required for password reset.'), 'error');
      return { ok: false };
    }
    await logAudit(user.id, 'Password Reset Sent', `Triggered via ${preferences.edgeFunctionResetPassword}.`);
    showToast(t(`${user.name}-এর পাসওয়ার্ড রিসেট পাঠানো হয়েছে।`, `Password reset triggered for ${user.name}.`));
    return { ok: true };
  };

  const handleSetPassword = async (
    user: NormalizedUser,
    newPassword: string
  ): Promise<boolean> => {
    if (!credentials) return false;
    if (serverAdminEnabled && adminSession?.token) {
      const res = await setPasswordViaServerAdmin(adminSession.token, user.id, newPassword);
      if (!res.ok) {
        showToast(res.error || t('পাসওয়ার্ড পরিবর্তন করা যায়নি।', 'Unable to set new password.'), 'error');
        return false;
      }
      await logAudit(user.id, 'Password Updated', 'Password directly reset by admin.');
      showToast(t(`${user.name}-এর নতুন পাসওয়ার্ড সেট হয়েছে।`, `Password updated for ${user.name}.`));
      return true;
    }
    const res = await invokeAdminEdgeFunction(credentials, preferences.edgeFunctionSetPassword, {
      userId: user.id,
      newPassword,
    });
    if (!res.ok) {
      showToast(res.error || t('পাসওয়ার্ড পরিবর্তনের জন্য Edge Function প্রয়োজন।', 'Edge Function required to set user passwords.'), 'error');
      return false;
    }
    await logAudit(user.id, 'Password Updated', `Updated via ${preferences.edgeFunctionSetPassword}.`);
    showToast(t(`${user.name}-এর পাসওয়ার্ড পরিবর্তন হয়েছে।`, `Password updated for ${user.name}.`));
    return true;
  };

  const handleSavePreferences = (next: AdminPreferences) => {
    setPreferences(next);
    setLanguage(next.language);
    localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    showToast(
      next.language === 'bn' ? 'সেটিংস সংরক্ষিত হয়েছে।' : 'Preferences saved.'
    );
  };

  // Compute real-time metrics from actual loaded records
  const metrics = useMemo<DashboardMetrics>(() => {
    const users = data.users;
    const hasUsage = users.some((u) => u.dataUsageBytes !== null);
    const hasStorage = users.some((u) => u.storageUsageBytes !== null);

    return {
      totalUsers: users.length,
      activeUsers: users.filter((u) => u.isActive && !u.isBlocked).length,
      pendingAccounts: users.filter((u) => u.accountStatus === 'pending').length,
      approvedAccounts: users.filter((u) => u.accountStatus === 'approved').length,
      recheckAccounts: users.filter((u) => u.accountStatus === 'recheck').length,
      rejectedAccounts: users.filter((u) => u.accountStatus === 'rejected').length,
      cancelledAccounts: users.filter((u) => u.accountStatus === 'cancelled').length,
      blockedAccounts: users.filter((u) => u.isBlocked || u.accountStatus === 'blocked').length,
      trialUsers: users.filter(
        (u) => u.subscription && (u.subscription.isTrial || u.subscription.status === 'trial')
      ).length,
      paidSubscriptions: users.filter(
        (u) => u.subscription && !u.subscription.isTrial && u.subscription.status === 'active'
      ).length,
      expiringSoon: users.filter(
        (u) =>
          u.subscription &&
          u.subscription.remainingDays !== null &&
          u.subscription.remainingDays > 0 &&
          u.subscription.remainingDays <= preferences.expiringAlertDays
      ).length,
      expiredSubscriptions: users.filter((u) => u.subscription?.status === 'expired').length,
      newRegistrationsToday: users.filter((u) => isToday(u.createdAt)).length,
      totalDataUsageBytes: hasUsage
        ? users.reduce((sum, u) => sum + (u.dataUsageBytes || 0), 0)
        : null,
      totalStorageUsageBytes: hasStorage
        ? users.reduce((sum, u) => sum + (u.storageUsageBytes || 0), 0)
        : null,
    };
  }, [data.users, preferences.expiringAlertDays]);

  // Combine real database notifications with live derived notifications from actual user states
  const notifications = useMemo<NormalizedNotification[]>(() => {
    const derived: NormalizedNotification[] = [];
    if (preferences.notifyOnNewRegistration) {
      for (const u of data.users.filter((x) => x.accountStatus === 'pending').slice(0, 20)) {
        derived.push({
          id: `derived-pending-${u.id}`,
          title: t('অ্যাকাউন্ট অনুমোদন অপেক্ষায়', 'Pending account approval'),
          message: t(
            `${u.name}${u.phone ? ` (${u.phone})` : ''} অনুমোদনের অপেক্ষায় আছে।`,
            `${u.name}${u.phone ? ` (${u.phone})` : ''} is waiting for review.`
          ),
          category: 'approval',
          createdAt: u.createdAt || new Date().toISOString(),
          read: readNotificationIds.has(`derived-pending-${u.id}`),
          userId: u.id,
          source: 'derived',
        });
      }
    }
    if (preferences.notifyOnExpiringSoon) {
      for (const u of data.users
        .filter(
          (x) =>
            x.subscription &&
            x.subscription.remainingDays !== null &&
            x.subscription.remainingDays > 0 &&
            x.subscription.remainingDays <= preferences.expiringAlertDays
        )
        .slice(0, 20)) {
        const key = `derived-exp-${u.id}`;
        derived.push({
          id: key,
          title: u.subscription?.isTrial
            ? t('ট্রায়ালের মেয়াদ শেষ হচ্ছে', 'Trial expiring soon')
            : t('সাবস্ক্রিপশন শেষ হচ্ছে', 'Subscription expiring soon'),
          message: t(
            `${u.name}-এর মেয়াদ আর ${u.subscription?.remainingDays} দিন বাকি।`,
            `${u.name}'s plan expires in ${u.subscription?.remainingDays} day(s).`
          ),
          category: u.subscription?.isTrial ? 'trial' : 'subscription',
          createdAt: u.subscription?.endDate || new Date().toISOString(),
          read: readNotificationIds.has(key),
          userId: u.id,
          source: 'derived',
        });
      }
    }
    if (preferences.notifyOnBlockedUser) {
      for (const u of data.users.filter((x) => x.isBlocked).slice(0, 10)) {
        const key = `derived-blocked-${u.id}`;
        derived.push({
          id: key,
          title: t('ব্লকড অ্যাকাউন্ট', 'Blocked account'),
          message: t(
            `${u.name} বর্তমানে ব্লক করা আছে।`,
            `${u.name} is currently blocked from protected access.`
          ),
          category: 'blocked',
          createdAt: u.updatedAt || u.createdAt || new Date().toISOString(),
          read: readNotificationIds.has(key),
          userId: u.id,
          source: 'derived',
        });
      }
    }

    const dbMapped = data.dbNotifications.map((n) => ({
      ...n,
      read: n.read || readNotificationIds.has(n.id),
    }));

    return [...dbMapped, ...derived].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }, [data.dbNotifications, data.users, preferences, readNotificationIds, t]);

  const unreadNotifications = notifications.filter((n) => !n.read).length;

  const markNotificationRead = useCallback(
    (id: string) => {
      setReadNotificationIds((prev) => {
        const next = new Set(prev);
        next.add(id);
        persistReadNotificationIds(next);
        return next;
      });
      setData((prev) => ({
        ...prev,
        dbNotifications: prev.dbNotifications.map((n) =>
          n.id === id ? { ...n, read: true } : n
        ),
      }));
      if (serverAdminEnabled && adminSession?.token && !id.startsWith('derived-')) {
        void markNotificationsReadViaServerAdmin(adminSession.token, { id });
      }
    },
    [serverAdminEnabled, adminSession?.token]
  );

  const markAllNotificationsRead = useCallback(() => {
    setReadNotificationIds((prev) => {
      const next = new Set(prev);
      for (const n of notifications) next.add(n.id);
      persistReadNotificationIds(next);
      return next;
    });
    setData((prev) => ({
      ...prev,
      dbNotifications: prev.dbNotifications.map((n) => ({ ...n, read: true })),
    }));
    if (serverAdminEnabled && adminSession?.token) {
      void markNotificationsReadViaServerAdmin(adminSession.token, { markAll: true });
    }
  }, [notifications, serverAdminEnabled, adminSession?.token]);

  const navigateToSection = useCallback(
    (section: NavSectionId) => {
      setSelectedUserId(null);
      setActiveSection(section);
      if (section === 'notifications') {
        markAllNotificationsRead();
      }
    },
    [markAllNotificationsRead]
  );

  const sidebarCounts = useMemo<Partial<Record<NavSectionId, number>>>(
    () => ({
      'all-users': metrics.totalUsers,
      'new-requests': metrics.newRegistrationsToday,
      'pending-approvals': metrics.pendingAccounts,
      'approved-accounts': metrics.approvedAccounts,
      'recheck-accounts': metrics.recheckAccounts,
      'rejected-accounts': metrics.rejectedAccounts,
      'cancelled-accounts': metrics.cancelledAccounts,
      'active-users': metrics.activeUsers,
      'trial-users': metrics.trialUsers,
      'expiring-subscriptions': metrics.expiringSoon,
      'expired-accounts': metrics.expiredSubscriptions,
      'blocked-users': metrics.blockedAccounts,
      subscriptions: metrics.paidSubscriptions,
      'mobile-catalog': mobileBrandsCount,
    }),
    [metrics, mobileBrandsCount]
  );

  const combinedAudits = useMemo<AuditLogEntry[]>(
    () => [...sessionAudits, ...data.dbAuditLogs],
    [sessionAudits, data.dbAuditLogs]
  );

  const selectedUser = useMemo(
    () => (selectedUserId ? data.users.find((u) => u.id === selectedUserId) || null : null),
    [selectedUserId, data.users]
  );

  const modalUser = useMemo(
    () => (modalUserId ? data.users.find((u) => u.id === modalUserId) || null : null),
    [modalUserId, data.users]
  );

  const openSchemaInspector = () => {
    setReturnStageFromSchema(stage);
    setStage('schema');
  };

  if (stage === 'setup' || !credentials) {
    return (
      <SetupScreen
        initialCredentials={credentials}
        onConnect={handleConnect}
        loading={loadingConnect}
        error={connectError}
      />
    );
  }

  if (stage === 'schema' && inspection) {
    return (
      <SchemaInspectorView
        inspection={inspection}
        mapping={mapping}
        preferences={preferences}
        adminEmail={adminSession?.admin.email || null}
        onUpdateMapping={(next) => setMapping(next)}
        onReconnect={handleReconnectAndAutoSetup}
        onContinue={() => {
          setStage(adminSession ? 'dashboard' : 'login');
          if (adminSession) {
            void refreshData();
          }
        }}
        continueLabel={
          adminSession
            ? t('ড্যাশবোর্ডে যান', 'Go to Dashboard')
            : t('লগইন পেজে যান', 'Go to Login')
        }
        onBack={() => setStage(returnStageFromSchema)}
      />
    );
  }

  if (stage === 'login' || !adminSession) {
    return (
      <LoginScreen
        credentials={credentials}
        tableCount={inspection?.tables.length || 0}
        authInitialized={authInitialized}
        authStatusLoading={authStatusLoading}
        configuredAdminEmail={configuredAdminEmail}
        isEnvConfigured={isEnvConfigured}
        onLogin={handleLogin}
        onSetupAdmin={handleSetupAdmin}
        onReconnect={handleReconnectAndAutoSetup}
        onOpenSchema={() => {
          if (inspection) {
            openSchemaInspector();
          } else {
            void handleConnect(credentials);
          }
        }}
        onDisconnect={() => void handleDisconnect()}
      />
    );
  }

  const currentNavMeta = NAV_TITLES[activeSection];
  const currentNavLabel = currentNavMeta
    ? language === 'bn'
      ? currentNavMeta.bn
      : currentNavMeta.en
    : t('ড্যাশবোর্ড', 'Dashboard');

  const renderMainContent = () => {
    if (selectedUser) {
      return (
        <UserDetailView
          user={selectedUser}
          content={data.userContent[selectedUser.id]}
          activities={data.activities}
          payments={data.payments}
          auditLogs={combinedAudits}
          onBack={() => setSelectedUserId(null)}
          onEdit={setEditModalUser}
          onApprove={setApproveModalUser}
          onRecheck={handleRecheckClick}
          onReject={handleRejectClick}
          onCancel={handleCancelClick}
          onManageSub={setSubModalUser}
          onPasswordAction={setPasswordModalUser}
          onToggleBlock={handleToggleBlockClick}
          onToggleActive={(u) => void handleToggleActive(u)}
        />
      );
    }

    switch (activeSection) {
      case 'dashboard':
        return (
          <DashboardOverview
            metrics={metrics}
            users={data.users}
            usersTableMapped={Boolean(mapping.usersTable)}
            unreadNotifications={unreadNotifications}
            loadingData={loadingData}
            mobileBrandsCount={mobileBrandsCount}
            mobileModelsCount={mobileModelsCount}
            onNavigate={navigateToSection}
            onViewUser={(u) => setModalUserId(u.id)}
            onApproveUser={setApproveModalUser}
            onRecheckUser={handleRecheckClick}
            onRejectUser={handleRejectClick}
            onOpenSchema={openSchemaInspector}
            onReconnect={async () => {
              await handleReconnectAndAutoSetup();
            }}
          />
        );
      case 'all-users':
        return (
          <UsersTableView
            title="সকল ইউজার"
            enTitle="All Users"
            users={data.users}
            exportFilename="hisabnexa-all-users"
            globalQuery={globalQuery}
            showSubscriptionProgress
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'new-requests':
        return (
          <UsersTableView
            title="আজকে নতুন"
            enTitle="New Today"
            users={data.users.filter((u) => isToday(u.createdAt))}
            exportFilename="hisabnexa-new-today"
            globalQuery={globalQuery}
            showApprovalActions
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'pending-approvals':
        return (
          <UsersTableView
            title="পেন্ডিং রিকোয়েস্ট"
            enTitle="Pending Approvals"
            users={data.users.filter((u) => u.accountStatus === 'pending')}
            exportFilename="hisabnexa-pending-approvals"
            globalQuery={globalQuery}
            showApprovalActions
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'approved-accounts':
        return (
          <UsersTableView
            title="অ্যাপ্রুভড অ্যাকাউন্ট"
            enTitle="Approved Accounts"
            users={data.users.filter((u) => u.accountStatus === 'approved')}
            exportFilename="hisabnexa-approved-accounts"
            globalQuery={globalQuery}
            showSubscriptionProgress
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'recheck-accounts':
        return (
          <UsersTableView
            title="রিচেক অ্যাকাউন্ট"
            enTitle="Recheck Accounts"
            users={data.users.filter((u) => u.accountStatus === 'recheck')}
            exportFilename="hisabnexa-recheck-accounts"
            globalQuery={globalQuery}
            showApprovalActions
            showRejectionReason
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'rejected-accounts':
        return (
          <UsersTableView
            title="রিজেক্টেড অ্যাকাউন্ট"
            enTitle="Rejected Accounts"
            users={data.users.filter((u) => u.accountStatus === 'rejected')}
            exportFilename="hisabnexa-rejected-accounts"
            globalQuery={globalQuery}
            showRejectionReason
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'cancelled-accounts':
        return (
          <UsersTableView
            title="ক্যান্সেলড অ্যাকাউন্ট"
            enTitle="Cancelled Accounts"
            users={data.users.filter((u) => u.accountStatus === 'cancelled')}
            exportFilename="hisabnexa-cancelled-accounts"
            globalQuery={globalQuery}
            showRejectionReason
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'active-users':
        return (
          <UsersTableView
            title="সক্রিয় ইউজার"
            enTitle="Active Users"
            users={data.users.filter((u) => u.isActive && !u.isBlocked)}
            exportFilename="hisabnexa-active-users"
            globalQuery={globalQuery}
            showSubscriptionProgress
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'trial-users':
        return (
          <SubscriptionsView
            mode="trial"
            users={data.users}
            globalQuery={globalQuery}
            onViewUser={(u) => setModalUserId(u.id)}
            onManageSub={setSubModalUser}
            onQuickStatusChange={handleQuickSubStatus}
            onOpenAppControl={() => navigateToSection('app-control')}
          />
        );
      case 'subscriptions':
        return (
          <SubscriptionsView
            mode="all"
            users={data.users}
            globalQuery={globalQuery}
            onViewUser={(u) => setModalUserId(u.id)}
            onManageSub={setSubModalUser}
            onQuickStatusChange={handleQuickSubStatus}
            onOpenAppControl={() => navigateToSection('app-control')}
          />
        );
      case 'expiring-subscriptions':
        return (
          <SubscriptionsView
            mode="expiring"
            users={data.users}
            globalQuery={globalQuery}
            onViewUser={(u) => setModalUserId(u.id)}
            onManageSub={setSubModalUser}
            onQuickStatusChange={handleQuickSubStatus}
            onOpenAppControl={() => navigateToSection('app-control')}
          />
        );
      case 'expired-accounts':
        return (
          <UsersTableView
            title="মেয়াদোত্তীর্ণ অ্যাকাউন্ট"
            enTitle="Expired Accounts"
            users={data.users.filter((u) => u.subscription?.status === 'expired')}
            exportFilename="hisabnexa-expired-accounts"
            globalQuery={globalQuery}
            showSubscriptionProgress
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'blocked-users':
        return (
          <UsersTableView
            title="ব্লকড ইউজার"
            enTitle="Blocked Users"
            users={data.users.filter((u) => u.isBlocked || u.accountStatus === 'blocked')}
            exportFilename="hisabnexa-blocked-users"
            globalQuery={globalQuery}
            onViewUser={(u) => setModalUserId(u.id)}
            onApprove={setApproveModalUser}
            onReject={handleRejectClick}
            onEdit={setEditModalUser}
            onPasswordAction={setPasswordModalUser}
            onToggleBlock={handleToggleBlockClick}
            onManageSub={setSubModalUser}
          />
        );
      case 'activity-analytics':
        return (
          <ActivityAndUsageView
            mode="activity"
            users={data.users}
            activities={data.activities}
            activityTableMapped={Boolean(mapping.activityTable)}
            onViewUser={(u) => setModalUserId(u.id)}
            onOpenSchema={openSchemaInspector}
          />
        );
      case 'data-usage':
        return (
          <ActivityAndUsageView
            mode="usage"
            users={data.users}
            activities={data.activities}
            activityTableMapped={Boolean(mapping.activityTable)}
            onViewUser={(u) => setModalUserId(u.id)}
            onOpenSchema={openSchemaInspector}
          />
        );
      case 'app-control':
        return (
          <AppControlView
            adminToken={adminSession.token}
            users={data.users}
            onToast={showToast}
            onRefreshUsers={async () => {
              await refreshData();
            }}
          />
        );
      case 'mobile-catalog':
        return (
          <MobileCatalogView
            adminToken={adminSession.token}
            onCatalogUpdated={handleCatalogUpdated}
          />
        );
      case 'notifications':
        return (
          <NotificationsView
            notifications={notifications}
            onMarkRead={markNotificationRead}
            onMarkAllRead={markAllNotificationsRead}
            onInspectUser={(uid) => {
              setModalUserId(uid);
            }}
          />
        );
      case 'reports':
        return <ReportsView metrics={metrics} users={data.users} />;
      case 'settings':
        return (
          <SettingsView
            preferences={preferences}
            credentials={credentials}
            adminEmail={adminSession.admin.email}
            isEnvConfigured={isEnvConfigured}
            envManagedAdmin={authEnvManaged}
            onChangeCredentials={handleChangeCredentials}
            onSavePreferences={handleSavePreferences}
            onOpenSchema={openSchemaInspector}
            onDisconnect={() => void handleDisconnect()}
          />
        );
      default:
        return null;
    }
  };

  const errorEntries = Object.entries(data.tableErrors);

  return (
    <div className="h-screen w-full flex overflow-hidden bg-[#050505] text-white">
      <Sidebar
        activeSection={activeSection}
        onSelectSection={navigateToSection}
        counts={sidebarCounts}
        unreadNotifications={unreadNotifications}
        adminEmail={adminSession.admin.email}
        onOpenSchema={openSchemaInspector}
        onSignOut={() => void handleSignOut()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <header className="h-16 px-4 lg:px-8 bg-black border-b border-zinc-900 flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-zinc-800 bg-[#0e0e10] text-zinc-300 hover:text-white"
              aria-label={t('মেনু খুলুন', 'Open menu')}
            >
              <Menu className="w-4 h-4" />
            </button>
            <h1 className="font-display text-sm sm:text-base font-semibold text-white truncate">
              {selectedUser ? selectedUser.name : currentNavLabel}
            </h1>
          </div>

          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <div className="relative hidden sm:block w-52 md:w-64">
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalQuery}
                onChange={(e) => setGlobalQuery(e.target.value)}
                placeholder={t('খুঁজুন...', 'Search...')}
                aria-label={t('সার্চ', 'Global search')}
                className="w-full pl-9 pr-3 py-1.5 text-xs rounded-lg bg-[#0e0e10] border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none transition-colors"
              />
            </div>

            <button
              type="button"
              onClick={() => {
                const nextLang = language === 'bn' ? 'en' : 'bn';
                handleSavePreferences({ ...preferences, language: nextLang });
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 hover:border-zinc-500 transition-colors whitespace-nowrap"
              aria-label={t('ভাষা পরিবর্তন', 'Switch language')}
              title={t('English এ দেখুন', 'Switch to বাংলা')}
            >
              <Languages className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{language === 'bn' ? 'বাংলা' : 'EN'}</span>
            </button>

            <button
              type="button"
              onClick={() => void refreshData()}
              disabled={loadingData}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 hover:border-zinc-500 transition-colors whitespace-nowrap"
              aria-label={t('সিঙ্ক', 'Sync')}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">{t('সিঙ্ক', 'Sync')}</span>
            </button>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto scroll-pane px-4 lg:px-8 py-5 space-y-6 bg-black">
          {serverAdminChecked && !serverAdminEnabled && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-950/25 px-4 py-2.5 text-xs text-amber-200 leading-relaxed">
              {t(
                'সরাসরি অ্যাপ্রুভ ও Auth ফোন নাম্বার সিঙ্ক চালু করতে AI Studio → Settings → Secrets এ SUPABASE_URL এবং SUPABASE_SERVICE_ROLE_KEY যোগ করুন।',
                'Add SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in AI Studio → Settings → Secrets to enable direct approval sync and Auth phone numbers.'
              )}
            </div>
          )}

          {errorEntries.length > 0 && (
            <div className="floating-card border-zinc-600 px-5 py-3.5 text-xs space-y-1">
              <p className="font-semibold text-white">
                {t('কিছু টেবিল অ্যাক্সেস করা যায়নি', 'Some tables could not be accessed')}
              </p>
              {errorEntries.map(([table, msg]) => (
                <p key={table} className="text-zinc-400 font-mono">
                  {table}: {msg}
                </p>
              ))}
            </div>
          )}

          {renderMainContent()}
        </main>

        {/* Mobile bottom navigation bar matching reference screenshot */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#0b0b0d]/95 backdrop-blur border-t border-zinc-800/90 px-2 py-2 flex items-center justify-around"
        >
          {(
            [
              { id: 'dashboard' as NavSectionId, label: t('হোম', 'Home'), icon: LayoutGrid, badge: 0 },
              { id: 'notifications' as NavSectionId, label: t('ইনবক্স', 'Inbox'), icon: Inbox, badge: unreadNotifications },
              { id: 'pending-approvals' as NavSectionId, label: t('পেন্ডিং', 'Pending'), icon: Clock, badge: metrics.pendingAccounts },
              { id: 'all-users' as NavSectionId, label: t('ইউজার', 'Users'), icon: Users, badge: 0 },
              { id: 'settings' as NavSectionId, label: t('সেটিংস', 'Settings'), icon: SettingsIcon, badge: 0 },
            ]
          ).map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id && !selectedUser;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateToSection(item.id)}
                className="flex flex-col items-center gap-0.5 min-w-[56px] relative"
              >
                <span
                  className={`px-4 py-1.5 rounded-full transition-colors relative ${
                    active ? 'bg-white text-black' : 'text-zinc-400'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.badge > 0 && !active && (
                    <span className="absolute top-0.5 right-2 w-2 h-2 rounded-full bg-amber-400" />
                  )}
                </span>
                <span className={`text-[10px] font-medium ${active ? 'text-white' : 'text-zinc-500'}`}>
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {toast && (
        <div
          role="status"
          className={`fixed bottom-20 lg:bottom-5 right-5 z-50 max-w-sm px-4 py-3 text-xs rounded-lg border shadow-2xl flex items-start justify-between gap-3 ${
            toast.type === 'error'
              ? 'bg-zinc-900 text-white border-zinc-500'
              : 'bg-white text-black border-white'
          }`}
        >
          <span className="leading-relaxed">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="opacity-70 hover:opacity-100 shrink-0"
            aria-label="Dismiss"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />

      <UserDetailModal
        user={modalUser}
        content={modalUser ? data.userContent[modalUser.id] : undefined}
        onClose={() => setModalUserId(null)}
        onOpenFullPage={(u) => setSelectedUserId(u.id)}
        onApprove={setApproveModalUser}
        onRecheck={handleRecheckClick}
        onReject={handleRejectClick}
        onToggleBlock={handleToggleBlockClick}
        onManageSub={setSubModalUser}
        onEdit={setEditModalUser}
        onPasswordAction={setPasswordModalUser}
      />

      <ApproveUserModal
        user={approveModalUser}
        preferences={preferences}
        onClose={() => setApproveModalUser(null)}
        onSubmit={handleApproveSubmit}
      />

      {editModalUser && (
        <EditUserModal
          key={editModalUser.id}
          user={editModalUser}
          onClose={() => setEditModalUser(null)}
          onSubmit={handleEditUserSubmit}
        />
      )}

      {subModalUser && (
        <ManageSubscriptionModal
          key={subModalUser.id}
          user={subModalUser}
          onClose={() => setSubModalUser(null)}
          onSubmit={handleSubscriptionSubmit}
        />
      )}

      <PasswordActionModal
        user={passwordModalUser}
        onClose={() => setPasswordModalUser(null)}
        onResetLink={handleResetPasswordLink}
        onSetPassword={handleSetPassword}
      />
    </div>
  );
}

export default function App() {
  return (
    <LanguageProvider initialLanguage={getInitialLanguage()}>
      <AdminApp />
      <QuickInstallBanner />
    </LanguageProvider>
  );
}
