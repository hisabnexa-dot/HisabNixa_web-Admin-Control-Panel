import { useState } from 'react';
import { ArrowLeft, Check, Copy, Database, RefreshCw } from 'lucide-react';
import type { AdminPreferences, SchemaInspectionResult, SchemaMapping, UserFieldMap } from '../types/admin';
import {
  generateEdgeFunctionTemplate,
  generateSafeMigrationSql,
  generateSchemaDiscoverySql,
} from '../lib/sqlMigrations';
import { copyToClipboard } from '../lib/formatters';
import { suggestUserFieldMapping } from '../lib/supabaseService';
import { useLanguage } from '../lib/i18n';
import { HisabnexaLogo } from './HisabnexaLogo';

export interface ReconnectSummary {
  ok: boolean;
  tablesFound: number;
  usersLoaded: number;
  syncedAuthUsers?: number;
  error?: string;
}

interface SchemaInspectorViewProps {
  inspection: SchemaInspectionResult;
  mapping: SchemaMapping;
  preferences: AdminPreferences;
  adminEmail?: string | null;
  onUpdateMapping: (next: SchemaMapping) => void;
  onReconnect: () => Promise<ReconnectSummary>;
  onContinue: () => void;
  continueLabel: string;
  onBack?: () => void;
}

type InspectorTab = 'tables' | 'mapping' | 'migrations' | 'functions';

export function SchemaInspectorView({
  inspection,
  mapping,
  preferences,
  adminEmail,
  onUpdateMapping,
  onReconnect,
  onContinue,
  continueLabel,
  onBack,
}: SchemaInspectorViewProps) {
  const { language, t } = useLanguage();
  const [tab, setTab] = useState<InspectorTab>('tables');
  const [reconnecting, setReconnecting] = useState(false);
  const [lastSummary, setLastSummary] = useState<ReconnectSummary | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [selectedTableName, setSelectedTableName] = useState<string>(
    inspection.tables[0]?.name || ''
  );

  const handleCopy = async (id: string, text: string) => {
    const ok = await copyToClipboard(text);
    if (ok) {
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    }
  };

  const handleReconnect = async () => {
    setReconnecting(true);
    setLastSummary(null);
    try {
      const summary = await onReconnect();
      setLastSummary(summary);
    } finally {
      setReconnecting(false);
    }
  };

  const tableNames = inspection.tables.map((t) => t.name);
  const selectedTable = inspection.tables.find((t) => t.name === selectedTableName);
  const usersTableObj = inspection.tables.find((t) => t.name === mapping.usersTable);

  const handleTableRoleChange = (key: keyof Omit<SchemaMapping, 'userFields'>, value: string) => {
    const next: SchemaMapping = { ...mapping, [key]: value };
    if (key === 'usersTable') {
      const target = inspection.tables.find((t) => t.name === value);
      next.userFields = suggestUserFieldMapping(target);
    }
    onUpdateMapping(next);
  };

  const handleFieldChange = (fieldKey: keyof UserFieldMap, colName: string) => {
    onUpdateMapping({
      ...mapping,
      userFields: {
        ...mapping.userFields,
        [fieldKey]: colName,
      },
    });
  };

  const migrationSql = generateSafeMigrationSql(mapping, adminEmail);
  const discoverySql = generateSchemaDiscoverySql();
  const edgeFnCode = generateEdgeFunctionTemplate(preferences.edgeFunctionSetPassword || 'admin-set-password');

  return (
    <div className="min-h-screen bg-[#050505] text-white flex flex-col">
      <header className="flex items-center justify-between gap-4 px-6 lg:px-10 py-4 bg-black border-b border-zinc-900 sticky top-0 z-20">
        <div className="flex items-center gap-4 min-w-0">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="p-2 rounded-lg text-zinc-400 hover:text-white border border-zinc-800 bg-[#0e0e10] transition-colors"
              aria-label={t('পিছনে যান', 'Go back')}
            >
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <HisabnexaLogo size="sm" showSubtitle={false} />
          <span className="text-zinc-600">/</span>
          <span className="text-xs font-medium text-zinc-300 truncate">
            {t('ডাটাবেস স্কিমা', 'Database Schema')}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleReconnect()}
            disabled={reconnecting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg text-zinc-200 border border-zinc-700 bg-[#0e0e10] hover:bg-zinc-900 whitespace-nowrap disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
            <span>{reconnecting ? t('কানেক্ট হচ্ছে...', 'Connecting...') : t('অটো কানেক্ট', 'Auto Connect')}</span>
          </button>
          <button
            type="button"
            onClick={onContinue}
            className="px-4 py-2 text-xs font-medium rounded-lg text-black bg-white hover:bg-zinc-200 whitespace-nowrap"
          >
            {continueLabel}
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 lg:px-10 py-8 space-y-6">
        {lastSummary && (
          <div className="floating-card px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-zinc-500">
            <div className="space-y-1 text-xs">
              <p className="font-semibold text-white">
                {lastSummary.ok
                  ? language === 'bn'
                    ? `কানেক্ট সফল — ${lastSummary.usersLoaded} জন ইউজার লোড হয়েছে`
                    : `Connected — ${lastSummary.usersLoaded} users loaded`
                  : t('কানেক্টে সমস্যা হয়েছে', 'Connection issue')}
              </p>
              <p className="text-zinc-400 font-mono">
                {lastSummary.error
                  ? lastSummary.error
                  : `Tables: ${lastSummary.tablesFound} · Users: ${lastSummary.usersLoaded}${
                      typeof lastSummary.syncedAuthUsers === 'number'
                        ? ` · Synced from Auth: ${lastSummary.syncedAuthUsers}`
                        : ''
                    }`}
              </p>
            </div>
            {lastSummary.ok && (
              <button
                type="button"
                onClick={onContinue}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 whitespace-nowrap shrink-0"
              >
                {t('ড্যাশবোর্ডে যান →', 'Go to Dashboard →')}
              </button>
            )}
          </div>
        )}

        {inspection.warning && (
          <div className="floating-card px-5 py-4 border-zinc-700 text-xs text-zinc-300 leading-relaxed">
            {inspection.warning}
          </div>
        )}

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="floating-card p-5">
            <p className="text-xs text-zinc-400">{t('মোট টেবিল', 'Total Tables')}</p>
            <p className="text-2xl font-mono tabular-nums font-semibold text-white mt-1.5">
              {inspection.tables.length}
            </p>
          </div>
          <div className="floating-card p-5">
            <p className="text-xs text-zinc-400">{t('রিডেবল টেবিল', 'Readable Tables')}</p>
            <p className="text-2xl font-mono tabular-nums font-semibold text-white mt-1.5">
              {inspection.tables.filter((t) => t.readable).length}
            </p>
          </div>
          <div className="floating-card p-5">
            <p className="text-xs text-zinc-400">{t('ইউজার টেবিল', 'Users Table')}</p>
            <p className="text-sm font-mono font-medium text-white mt-2.5 truncate">
              {mapping.usersTable || '—'}
            </p>
          </div>
          <div className="floating-card p-5">
            <p className="text-xs text-zinc-400">{t('স্ট্যাটাস', 'Status')}</p>
            <p className="text-sm font-medium text-white mt-2.5">
              {inspection.openApiAvailable ? t('কানেক্টেড', 'Connected') : t('সীমিত', 'Limited')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0e0e10] border border-zinc-800 w-fit overflow-x-auto max-w-full">
          {(
            [
              ['tables', t('টেবিল সমূহ', 'Tables')],
              ['mapping', t('ম্যাপিং', 'Mapping')],
              ['migrations', t('ঐচ্ছিক SQL', 'Optional SQL')],
              ['functions', 'Edge Function'],
            ] as [InspectorTab, string][]
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`px-4 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === id ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === 'migrations' && (
          <div className="space-y-5">
            <div className="floating-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-white">
                  {t('বিদ্যমান টেবিল অটো-কানেক্ট হয়', 'Existing tables connect automatically')}
                </p>
                <p className="text-[11px] text-zinc-500">
                  {t(
                    'নতুন কলাম বা অ্যাডমিন পলিসি দরকার না হলে এই SQL রান করার প্রয়োজন নেই।',
                    'You only need this optional SQL if you want extra admin tracking columns or policies.'
                  )}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleReconnect()}
                disabled={reconnecting}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${reconnecting ? 'animate-spin' : ''}`} />
                <span>{reconnecting ? t('সিঙ্ক হচ্ছে...', 'Syncing...') : t('অটো কানেক্ট', 'Auto Connect')}</span>
              </button>
            </div>

            <div className="floating-card overflow-hidden">
              <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-zinc-800">
                <h3 className="text-sm font-semibold text-white">
                  {t('ঐচ্ছিক SQL মাইগ্রেশন', 'Optional Safe SQL Migration')}
                </h3>
                <button
                  type="button"
                  onClick={() => void handleCopy('migration-inline', migrationSql)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 whitespace-nowrap"
                >
                  {copiedId === 'migration-inline' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedId === 'migration-inline' ? t('কপি হয়েছে', 'Copied') : t('কপি SQL', 'Copy SQL')}</span>
                </button>
              </div>
              <pre className="p-5 text-xs font-mono text-zinc-300 bg-black overflow-x-auto leading-relaxed max-h-[520px] scroll-pane">
                {migrationSql}
              </pre>
            </div>
          </div>
        )}

        {tab === 'tables' && (
          <div className="space-y-6">
            {inspection.tables.length === 0 ? (
              <div className="floating-card p-8 space-y-4">
                <div className="flex items-center gap-2 text-white font-medium text-sm">
                  <Database className="w-4 h-4" />
                  <span>{t('কোনো রিডেবল টেবিল পাওয়া যায়নি', 'No readable tables found')}</span>
                </div>
                <p className="text-xs text-zinc-400">
                  {t(
                    'লগইন করে অটো কানেক্ট বাটনে ক্লিক করুন। নিচের SQL কোয়েরিটি শুধু ঐচ্ছিক।',
                    'Sign in and click Auto Connect. The SQL query below is optional.'
                  )}
                </p>
                <div className="rounded-lg border border-zinc-800 bg-black overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2.5 border-b border-zinc-800">
                    <span className="text-xs font-mono text-zinc-500">schema_discovery.sql</span>
                    <button
                      type="button"
                      onClick={() => void handleCopy('discovery', discoverySql)}
                      className="inline-flex items-center gap-1.5 text-xs text-white hover:underline"
                    >
                      {copiedId === 'discovery' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedId === 'discovery' ? t('কপি হয়েছে', 'Copied') : t('কপি', 'Copy')}</span>
                    </button>
                  </div>
                  <pre className="p-4 text-xs font-mono text-zinc-300 overflow-x-auto">{discoverySql}</pre>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 floating-card divide-y divide-zinc-800/60 overflow-hidden">
                  {inspection.tables.map((table) => (
                    <button
                      key={table.name}
                      type="button"
                      onClick={() => setSelectedTableName(table.name)}
                      className={`w-full text-left px-5 py-3.5 transition-colors flex items-center justify-between gap-3 ${
                        selectedTableName === table.name ? 'bg-white text-black' : 'hover:bg-zinc-900/70 text-white'
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-mono text-xs font-medium truncate">{table.name}</p>
                        <p
                          className={`text-[11px] mt-0.5 ${
                            selectedTableName === table.name ? 'text-zinc-600' : 'text-zinc-500'
                          }`}
                        >
                          {table.columns.length} {t('কলাম', 'cols')} · {table.detectedRole}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 ${
                          selectedTableName === table.name ? 'text-zinc-700' : 'text-zinc-400'
                        }`}
                      >
                        {table.readable ? `${table.rowCount ?? 0}` : 'RLS'}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="lg:col-span-7 floating-card overflow-hidden">
                  {selectedTable ? (
                    <>
                      <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-4">
                        <h3 className="font-mono text-sm font-semibold text-white">
                          public.{selectedTable.name}
                        </h3>
                        <span className="text-xs text-zinc-500 font-mono">
                          PK: {selectedTable.primaryKey || '—'}
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse">
                          <thead>
                            <tr className="border-b border-zinc-800 bg-zinc-950/80 text-[11px] font-medium text-zinc-400">
                              <th className="px-5 py-2.5">{t('কলাম', 'Column')}</th>
                              <th className="px-5 py-2.5">{t('টাইপ', 'Type')}</th>
                              <th className="px-5 py-2.5">{t('কী', 'Key')}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-800/60 text-xs">
                            {selectedTable.columns.map((col) => (
                              <tr key={col.name}>
                                <td className="px-5 py-2.5 font-mono text-white">{col.name}</td>
                                <td className="px-5 py-2.5 font-mono text-zinc-400">
                                  {col.format || col.type}
                                </td>
                                <td className="px-5 py-2.5 text-zinc-500 font-mono">
                                  {col.isPrimaryKey
                                    ? 'PK'
                                    : col.foreignKey
                                    ? `FK → ${col.foreignKey.table}`
                                    : '—'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </>
                  ) : (
                    <div className="p-8 text-xs text-zinc-500">
                      {t('একটি টেবিল সিলেক্ট করুন।', 'Select a table to inspect.')}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'mapping' && (
          <div className="space-y-5">
            <div className="floating-card p-6 space-y-5">
              <h3 className="text-sm font-semibold text-white">
                {t('টেবিল ম্যাপিং', 'Table Mapping')}
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {(
                  [
                    ['usersTable', t('ইউজার টেবিল', 'Users Table')],
                    ['subscriptionsTable', t('সাবস্ক্রিপশন', 'Subscriptions')],
                    ['activityTable', t('অ্যাক্টিভিটি', 'Activity')],
                    ['paymentsTable', t('পেমেন্ট', 'Payments')],
                    ['notificationsTable', t('নোটিফিকেশন', 'Notifications')],
                    ['auditLogsTable', t('অডিট লগ', 'Audit Logs')],
                  ] as [keyof Omit<SchemaMapping, 'userFields'>, string][]
                ).map(([key, label]) => (
                  <div key={key} className="space-y-1.5">
                    <label className="block text-xs text-zinc-300">{label}</label>
                    <select
                      value={mapping[key]}
                      onChange={(e) => handleTableRoleChange(key, e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
                    >
                      <option value="">{t('ম্যাপ করা হয়নি', 'Not mapped')}</option>
                      {tableNames.map((name) => (
                        <option key={name} value={name}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>

            {usersTableObj && (
              <div className="floating-card p-6 space-y-5">
                <h3 className="text-sm font-semibold text-white">
                  {t('কলাম ম্যাপিং', 'Column Mapping')} · <span className="font-mono">{usersTableObj.name}</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {(
                    [
                      ['id', t('ইউজার আইডি', 'User ID')],
                      ['name', t('নাম', 'Name')],
                      ['shopName', t('দোকানের নাম', 'Shop Name')],
                      ['email', t('ইমেইল', 'Email')],
                      ['phone', t('ফোন', 'Phone')],
                      ['status', t('স্ট্যাটাস', 'Status')],
                      ['role', t('রোল', 'Role')],
                      ['createdAt', t('তৈরির তারিখ', 'Created Date')],
                      ['approvedAt', t('অনুমোদনের তারিখ', 'Approved Date')],
                      ['rejectedAt', t('বাতিলের তারিখ', 'Rejected Date')],
                      ['rejectionReason', t('বাতিলের কারণ', 'Rejection Reason')],
                      ['isBlocked', t('ব্লক ফ্ল্যাগ', 'Blocked Flag')],
                      ['isActive', t('সক্রিয় ফ্ল্যাগ', 'Active Flag')],
                      ['lastLoginAt', t('সর্বশেষ লগইন', 'Last Login')],
                      ['lastActiveAt', t('সর্বশেষ অ্যাক্টিভ', 'Last Active')],
                      ['lastSyncAt', t('সর্বশেষ সিঙ্ক', 'Last Sync')],
                      ['loginCount', t('লগইন সংখ্যা', 'Login Count')],
                      ['dataUsageBytes', t('ডাটা ইউসেজ', 'Data Usage')],
                      ['storageUsageBytes', t('স্টোরেজ ইউসেজ', 'Storage Usage')],
                      ['subscriptionType', t('প্ল্যান টাইপ', 'Plan Type')],
                      ['subscriptionStatus', t('সাবস্ক্রিপশন স্ট্যাটাস', 'Sub Status')],
                      ['subscriptionEnd', t('মেয়াদ শেষ', 'Sub Expiry')],
                      ['trialEnd', t('ট্রায়াল শেষ', 'Trial Expiry')],
                    ] as [keyof UserFieldMap, string][]
                  ).map(([fieldKey, label]) => (
                    <div key={fieldKey} className="space-y-1">
                      <label className="block text-[11px] text-zinc-400">{label}</label>
                      <select
                        value={mapping.userFields[fieldKey] || ''}
                        onChange={(e) => handleFieldChange(fieldKey, e.target.value)}
                        className="w-full px-2.5 py-1.5 text-xs font-mono rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
                      >
                        <option value="">{t('ম্যাপ করা হয়নি', 'Not mapped')}</option>
                        {usersTableObj.columns.map((c) => (
                          <option key={c.name} value={c.name}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {tab === 'functions' && (
          <div className="floating-card overflow-hidden">
            <div className="flex items-center justify-between gap-4 px-5 py-4 border-b border-zinc-800">
              <h3 className="text-sm font-semibold text-white">
                {t('এজ ফাংশন টেমপ্লেট', 'Edge Function Template')}
              </h3>
              <button
                type="button"
                onClick={() => void handleCopy('edgefn', edgeFnCode)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-white text-black hover:bg-zinc-200 whitespace-nowrap"
              >
                {copiedId === 'edgefn' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'edgefn' ? t('কপি হয়েছে', 'Copied') : t('কপি কোড', 'Copy Code')}</span>
              </button>
            </div>
            <pre className="p-5 text-xs font-mono text-zinc-300 bg-black overflow-x-auto leading-relaxed">
              {edgeFnCode}
            </pre>
          </div>
        )}
      </main>
    </div>
  );
}
