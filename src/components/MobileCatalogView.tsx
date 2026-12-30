import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Smartphone,
  Trash2,
  X,
} from 'lucide-react';
import type { MobileBrandCatalogItem } from '../types/admin';
import {
  addMobileModelsViaServerAdmin,
  createMobileBrandViaServerAdmin,
  deleteMobileBrandViaServerAdmin,
  deleteMobileModelViaServerAdmin,
  fetchMobileCatalogViaServerAdmin,
  updateMobileBrandViaServerAdmin,
} from '../lib/adminSupabaseApi';
import { useLanguage } from '../lib/i18n';

interface MobileCatalogViewProps {
  adminToken: string;
  onCatalogUpdated?: (brandsCount: number, modelsCount: number) => void;
}

function splitModelInput(raw: string): string[] {
  return raw
    .split(/[\n,]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export function MobileCatalogView({ adminToken, onCatalogUpdated }: MobileCatalogViewProps) {
  const { t } = useLanguage();
  const [brands, setBrands] = useState<MobileBrandCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [syncedToSupabase, setSyncedToSupabase] = useState(false);
  const [publicJsonUrl, setPublicJsonUrl] = useState<string | null>(null);

  const [newBrandName, setNewBrandName] = useState('');
  const [newBrandModels, setNewBrandModels] = useState('');
  const [addingBrand, setAddingBrand] = useState(false);

  const [query, setQuery] = useState('');
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [modelDrafts, setModelDrafts] = useState<Record<string, string>>({});
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [confirmDeleteBrand, setConfirmDeleteBrand] = useState<MobileBrandCatalogItem | null>(null);

  const notifyCounts = useCallback(
    (list: MobileBrandCatalogItem[]) => {
      const totalModels = list.reduce((sum, b) => sum + b.models.length, 0);
      onCatalogUpdated?.(list.length, totalModels);
    },
    [onCatalogUpdated]
  );

  const flashSuccess = (msg: string) => {
    setSuccessMsg(msg);
    setError(null);
    window.setTimeout(() => setSuccessMsg((prev) => (prev === msg ? null : prev)), 3200);
  };

  const loadCatalog = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await fetchMobileCatalogViaServerAdmin(adminToken);
    if (res.ok && res.brands) {
      setBrands(res.brands);
      setSyncedToSupabase(Boolean(res.syncedToSupabase));
      setPublicJsonUrl(res.publicJsonUrl || null);
      notifyCounts(res.brands);
      setExpandedIds((prev) => {
        if (Object.keys(prev).length > 0) return prev;
        const first = res.brands?.[0];
        return first ? { [first.id]: true } : {};
      });
    } else {
      setError(res.error || t('মোবাইল তালিকা লোড করা যায়নি।', 'Failed to load mobile catalog.'));
    }
    setLoading(false);
  }, [adminToken, notifyCounts, t]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  const handleAddBrand = async (e: FormEvent) => {
    e.preventDefault();
    const name = newBrandName.trim();
    if (!name) return;
    setAddingBrand(true);
    setError(null);
    const models = splitModelInput(newBrandModels);
    const res = await createMobileBrandViaServerAdmin(adminToken, { name, models });
    if (res.ok && res.brands) {
      setBrands(res.brands);
      setSyncedToSupabase(Boolean(res.syncedToSupabase));
      if (res.publicJsonUrl !== undefined) setPublicJsonUrl(res.publicJsonUrl || null);
      notifyCounts(res.brands);
      const created = res.brands.find((b) => b.name.toLowerCase() === name.toLowerCase());
      if (created) setExpandedIds((prev) => ({ ...prev, [created.id]: true }));
      setNewBrandName('');
      setNewBrandModels('');
      flashSuccess(
        t(
          `"${name}" ব্র্যান্ড ও মডেল তালিকা আপডেট হয়েছে।`,
          `"${name}" brand & models saved.`
        )
      );
    } else {
      setError(res.error || t('ব্র্যান্ড যোগ করা যায়নি।', 'Could not add brand.'));
    }
    setAddingBrand(false);
  };

  const handleAddModels = async (brand: MobileBrandCatalogItem) => {
    const raw = modelDrafts[brand.id] || '';
    const models = splitModelInput(raw);
    if (models.length === 0) return;
    setBusyId(brand.id);
    setError(null);
    const res = await addMobileModelsViaServerAdmin(adminToken, brand.id, models);
    if (res.ok && res.brands) {
      setBrands(res.brands);
      setSyncedToSupabase(Boolean(res.syncedToSupabase));
      if (res.publicJsonUrl !== undefined) setPublicJsonUrl(res.publicJsonUrl || null);
      notifyCounts(res.brands);
      setModelDrafts((prev) => ({ ...prev, [brand.id]: '' }));
      setExpandedIds((prev) => ({ ...prev, [brand.id]: true }));
      flashSuccess(
        t(
          `${brand.name}-এ ${models.length} টি নতুন মডেল যোগ করা হয়েছে।`,
          `Added ${models.length} model(s) to ${brand.name}.`
        )
      );
    } else {
      setError(res.error || t('মডেল যোগ করা যায়নি।', 'Could not add model(s).'));
    }
    setBusyId(null);
  };

  const handleRemoveModel = async (brand: MobileBrandCatalogItem, model: string) => {
    setBusyId(brand.id);
    setError(null);
    const res = await deleteMobileModelViaServerAdmin(adminToken, brand.id, model);
    if (res.ok && res.brands) {
      setBrands(res.brands);
      setSyncedToSupabase(Boolean(res.syncedToSupabase));
      if (res.publicJsonUrl !== undefined) setPublicJsonUrl(res.publicJsonUrl || null);
      notifyCounts(res.brands);
    } else {
      setError(res.error || t('মডেল মুছে ফেলা যায়নি।', 'Could not remove model.'));
    }
    setBusyId(null);
  };

  const handleToggleBrandActive = async (brand: MobileBrandCatalogItem) => {
    setBusyId(brand.id);
    setError(null);
    const res = await updateMobileBrandViaServerAdmin(adminToken, brand.id, {
      isActive: !brand.isActive,
    });
    if (res.ok && res.brands) {
      setBrands(res.brands);
      setSyncedToSupabase(Boolean(res.syncedToSupabase));
      if (res.publicJsonUrl !== undefined) setPublicJsonUrl(res.publicJsonUrl || null);
      notifyCounts(res.brands);
    } else {
      setError(res.error || t('স্ট্যাটাস পরিবর্তন করা যায়নি।', 'Could not update status.'));
    }
    setBusyId(null);
  };

  const handleConfirmDeleteBrand = async () => {
    if (!confirmDeleteBrand) return;
    const brand = confirmDeleteBrand;
    setConfirmDeleteBrand(null);
    setBusyId(brand.id);
    const res = await deleteMobileBrandViaServerAdmin(adminToken, brand.id);
    if (res.ok && res.brands) {
      setBrands(res.brands);
      setSyncedToSupabase(Boolean(res.syncedToSupabase));
      if (res.publicJsonUrl !== undefined) setPublicJsonUrl(res.publicJsonUrl || null);
      notifyCounts(res.brands);
      flashSuccess(t(`"${brand.name}" মুছে ফেলা হয়েছে।`, `"${brand.name}" deleted.`));
    } else {
      setError(res.error || t('ব্র্যান্ড মুছে ফেলা যায়নি।', 'Could not delete brand.'));
    }
    setBusyId(null);
  };

  const totalModels = useMemo(
    () => brands.reduce((sum, b) => sum + b.models.length, 0),
    [brands]
  );
  const activeBrandsCount = useMemo(
    () => brands.filter((b) => b.isActive).length,
    [brands]
  );

  const filteredBrands = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return brands;
    return brands.filter(
      (b) =>
        b.name.toLowerCase().includes(q) ||
        b.models.some((m) => m.toLowerCase().includes(q))
    );
  }, [brands, query]);

  const publicApiUrl =
    publicJsonUrl ||
    (typeof window !== 'undefined'
      ? `${window.location.origin}/api/public/mobile-catalog`
      : '/api/public/mobile-catalog');

  const copyText = (text: string, onDone: () => void) => {
    navigator.clipboard?.writeText(text).then(onDone).catch(() => undefined);
  };

  return (
    <div className="space-y-6 pb-20 lg:pb-6 max-w-6xl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#a21caf]/25 border border-fuchsia-500/40 flex items-center justify-center text-fuchsia-300 shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="font-display text-lg font-semibold text-white">
              {t('মোবাইল ব্র্যান্ড ও মডেল তালিকা', 'Mobile Brands & Models')}
            </h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              {t(
                'এখান থেকে নতুন কোম্পানি বা লেটেস্ট মোবাইল মডেল যোগ করলে অ্যাপ ও ওয়েবসাইটে প্রোডাক্ট স্টক করার সময় সবগুলো সিলেক্টে দেখাবে।',
                'Add new mobile companies or latest models here so they appear in the stock dropdown across your app & website.'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadCatalog()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg bg-zinc-900 text-zinc-200 border border-zinc-700 hover:border-zinc-500 transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {t('রিফ্রেশ', 'Refresh')}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#0e0e10] border border-zinc-800 p-4">
          <p className="text-[11px] text-zinc-400">{t('মোট কোম্পানি', 'Total Brands')}</p>
          <p className="text-2xl font-bold text-white tabular-nums mt-1">{brands.length}</p>
        </div>
        <div className="rounded-xl bg-[#0e0e10] border border-zinc-800 p-4">
          <p className="text-[11px] text-zinc-400">{t('মোট মোবাইল মডেল', 'Total Models')}</p>
          <p className="text-2xl font-bold text-fuchsia-300 tabular-nums mt-1">{totalModels}</p>
        </div>
        <div className="rounded-xl bg-[#0e0e10] border border-zinc-800 p-4">
          <p className="text-[11px] text-zinc-400">{t('সক্রিয় ব্র্যান্ড', 'Active Brands')}</p>
          <p className="text-2xl font-bold text-emerald-400 tabular-nums mt-1">{activeBrandsCount}</p>
        </div>
        <div className="rounded-xl bg-[#0e0e10] border border-zinc-800 p-4">
          <p className="text-[11px] text-zinc-400">{t('অটো সিঙ্ক স্ট্যাটাস', 'Auto Sync Status')}</p>
          <p className="text-xs font-semibold mt-2 text-emerald-400">
            {syncedToSupabase
              ? t('Supabase-এ অটো লাইভ', 'Live in Supabase')
              : t('অটো সেভ চালু', 'Auto Save Active')}
          </p>
        </div>
      </div>

      {/* Status feedback */}
      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs text-rose-200">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs text-emerald-200">
          {successMsg}
        </div>
      )}

      {/* Add new brand + models form */}
      <form onSubmit={(e) => void handleAddBrand(e)} className="floating-card p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Plus className="w-4 h-4 text-fuchsia-300" />
          <h3 className="text-sm font-semibold text-white">
            {t('নতুন কোম্পানি / মডেল যোগ করুন', 'Add New Brand / Models')}
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4 space-y-1">
            <label htmlFor="new-brand-name" className="block text-[11px] text-zinc-400">
              {t('কোম্পানির নাম (যেমন: Oppo, Apple, Vivo)', 'Brand Name (e.g. Oppo, Apple, Vivo)')}
            </label>
            <input
              id="new-brand-name"
              type="text"
              required
              value={newBrandName}
              onChange={(e) => setNewBrandName(e.target.value)}
              placeholder={t('কোম্পানির নাম লিখুন', 'Enter brand name')}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
            />
          </div>

          <div className="md:col-span-6 space-y-1">
            <label htmlFor="new-brand-models" className="block text-[11px] text-zinc-400">
              {t('নতুন মডেলগুলো (কমা বা নতুন লাইনে লিখুন)', 'Models (comma or new line separated)')}
            </label>
            <input
              id="new-brand-models"
              type="text"
              value={newBrandModels}
              onChange={(e) => setNewBrandModels(e.target.value)}
              placeholder={t('যেমন: Reno 14 Pro, Reno 14, A5 Pro', 'e.g. Reno 14 Pro, Reno 14, A5 Pro')}
              className="w-full px-3.5 py-2.5 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
            />
          </div>

          <div className="md:col-span-2 flex items-end">
            <button
              type="submit"
              disabled={addingBrand}
              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold rounded-lg bg-white text-black hover:bg-zinc-200 transition-colors disabled:opacity-60"
            >
              {addingBrand ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
              {t('সাবমিট করুন', 'Save')}
            </button>
          </div>
        </div>
        <p className="text-[11px] text-zinc-500">
          {t(
            'একই কোম্পানির নাম আবার দিলে আগের মডেলগুলো থাকবে এবং নতুন মডেলগুলো অটোমেটিক তার সাথে যুক্ত হয়ে যাবে।',
            'Submitting an existing brand name safely merges new models without deleting older ones.'
          )}
        </p>
      </form>

      {/* Search bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-zinc-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t('কোম্পানি বা মডেলের নাম দিয়ে খুঁজুন...', 'Search brand or model name...')}
          className="w-full pl-10 pr-4 py-2.5 text-sm rounded-xl bg-[#0e0e10] border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-zinc-500 focus:outline-none"
        />
      </div>

      {/* Brands & Models list */}
      {loading && brands.length === 0 ? (
        <div className="floating-card p-12 flex flex-col items-center gap-3 text-zinc-400 text-xs">
          <Loader2 className="w-5 h-5 animate-spin text-white" />
          <span>{t('মোবাইল তালিকা লোড হচ্ছে...', 'Loading mobile brands & models...')}</span>
        </div>
      ) : filteredBrands.length === 0 ? (
        <div className="floating-card p-10 text-center text-xs text-zinc-500">
          {t('কোনো কোম্পানি বা মডেল পাওয়া যায়নি।', 'No matching brands or models found.')}
        </div>
      ) : (
        <div className="space-y-3">
          {filteredBrands.map((brand) => {
            const q = query.trim().toLowerCase();
            const isExpanded = Boolean(expandedIds[brand.id] || (q && brand.models.some((m) => m.toLowerCase().includes(q))));
            const isBusy = busyId === brand.id;
            const visibleModels = q
              ? brand.models.filter((m) => m.toLowerCase().includes(q) || brand.name.toLowerCase().includes(q))
              : brand.models;

            return (
              <div
                key={brand.id}
                className={`rounded-xl border transition-colors ${
                  brand.isActive
                    ? 'bg-[#0e0e10] border-zinc-800'
                    : 'bg-[#0a0a0c] border-zinc-900 opacity-70'
                }`}
              >
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedIds((prev) => ({ ...prev, [brand.id]: !isExpanded }))
                    }
                    className="flex-1 flex items-center gap-3 min-w-0 text-left"
                  >
                    <div className="w-9 h-9 rounded-lg bg-zinc-900 border border-zinc-700 flex items-center justify-center text-xs font-bold text-white shrink-0">
                      {brand.name.slice(0, 2).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-sm font-semibold text-white truncate">{brand.name}</p>
                        {!brand.isActive && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400">
                            {t('লুকানো', 'Hidden')}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-zinc-400 tabular-nums">
                        {brand.models.length} {t('টি মডেল', 'model(s)')}
                      </p>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleToggleBrandActive(brand)}
                      className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                      title={brand.isActive ? t('লুকিয়ে রাখুন', 'Hide') : t('দেখান', 'Show')}
                    >
                      {brand.isActive ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => setConfirmDeleteBrand(brand)}
                      className="p-2 rounded-lg text-zinc-500 hover:text-rose-400 hover:bg-zinc-800 transition-colors"
                      title={t('ব্র্যান্ড মুছে ফেলুন', 'Delete brand')}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedIds((prev) => ({ ...prev, [brand.id]: !isExpanded }))
                      }
                      className="p-2 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors"
                      aria-label="Toggle models"
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 pb-4 pt-3 border-t border-zinc-800/80 space-y-3">
                    {/* Quick inline add model(s) */}
                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={modelDrafts[brand.id] || ''}
                        onChange={(e) =>
                          setModelDrafts((prev) => ({ ...prev, [brand.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddModels(brand);
                          }
                        }}
                        placeholder={t(
                          `${brand.name}-এর নতুন মডেল লিখুন (একাধিক হলে কমা দিন)...`,
                          `Add new ${brand.name} model(s), comma-separated...`
                        )}
                        className="flex-1 px-3 py-2 text-xs rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={isBusy || !(modelDrafts[brand.id] || '').trim()}
                        onClick={() => void handleAddModels(brand)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg bg-white text-black hover:bg-zinc-200 transition-colors disabled:opacity-50 whitespace-nowrap"
                      >
                        {isBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Plus className="w-3.5 h-3.5" />}
                        {t('মডেল যোগ করুন', 'Add Model')}
                      </button>
                    </div>

                    {/* Models chip list */}
                    {visibleModels.length === 0 ? (
                      <p className="text-xs text-zinc-500">
                        {t('এখনো কোনো মডেল যোগ করা হয়নি।', 'No models added yet.')}
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {visibleModels.map((model) => (
                          <span
                            key={model}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black border border-zinc-800 text-xs text-zinc-100"
                          >
                            <span>{model}</span>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleRemoveModel(brand, model)}
                              className="text-zinc-500 hover:text-rose-400 transition-colors"
                              aria-label={`Remove ${model}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* App & Website Auto Live Sync Info (no SQL needed) */}
      <section className="rounded-xl bg-[#0e0e10] border border-zinc-800 p-4 space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-white">
            <Database className="w-4 h-4 text-emerald-400" />
            {t('অ্যাপ ও ওয়েবসাইটে অটো লাইভ সিঙ্ক চালু', 'Automatic Live Sync Active')}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                copyText(publicApiUrl, () => {
                  setCopiedUrl(true);
                  window.setTimeout(() => setCopiedUrl(false), 1800);
                })
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] rounded-lg bg-black border border-zinc-700 text-zinc-200 hover:border-zinc-500"
            >
              {copiedUrl ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedUrl ? t('কপি হয়েছে', 'Copied') : t('লাইভ লিংক কপি', 'Copy Live URL')}
            </button>
            <button
              type="button"
              onClick={() =>
                copyText(
                  `প্রোডাক্ট স্টক/অ্যাড করার সময় মোবাইল ব্র্যান্ড (কোম্পানি) এবং মডেলের ড্রপডাউন/সিলেক্ট লিস্টগুলো এই লাইভ Supabase URL থেকে fetch করে দেখাও (no auth needed):\n${publicApiUrl}?t=<timestamp>\n\nরেসপন্স ফরম্যাট: { "brands": [ { "id": "oppo", "name": "Oppo", "isActive": true, "models": ["..."] } ] }\n\n১. isActive !== false এমন সব ব্র্যান্ড নাম "ব্র্যান্ড" সিলেক্টে দেখাও (আগের ব্র্যান্ডের সাথে merge করে ডুপ্লিকেট বাদ দিয়ে)।\n২. যে ব্র্যান্ড সিলেক্ট করা হবে, সেই ব্র্যান্ডের models লিস্ট "মডেল" সিলেক্টে দেখাও।\n৩. প্রতিবার ফর্ম ওপেন করার সময় লাইভ ডেটা আনো যাতে অ্যাডমিন প্যানেল থেকে নতুন ব্র্যান্ড বা মডেল দিলেই সাথে সাথে অ্যাপ ও ওয়েবে শো করে।`,
                  () => {
                    setCopiedPrompt(true);
                    window.setTimeout(() => setCopiedPrompt(false), 2000);
                  }
                )
              }
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-lg bg-white text-black hover:bg-zinc-200"
            >
              {copiedPrompt ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedPrompt
                ? t('প্রম্পট কপি হয়েছে', 'Prompt Copied')
                : t('অ্যাপ/ওয়েব কানেক্ট প্রম্পট কপি', 'Copy App/Web Prompt')}
            </button>
          </div>
        </div>
        <p className="text-[11px] text-zinc-400 font-mono break-all">{publicApiUrl}</p>
      </section>

      {/* Delete brand confirmation modal */}
      {confirmDeleteBrand && (
        <div className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-[#0e0e10] border border-zinc-700 p-5 space-y-4">
            <h3 className="text-sm font-semibold text-white">
              {t('ব্র্যান্ড মুছে ফেলবেন?', 'Delete brand?')}
            </h3>
            <p className="text-xs text-zinc-400 leading-relaxed">
              {t(
                `"${confirmDeleteBrand.name}" এবং এর ${confirmDeleteBrand.models.length} টি মডেল তালিকা থেকে মুছে ফেলা হবে।`,
                `"${confirmDeleteBrand.name}" and its ${confirmDeleteBrand.models.length} model(s) will be removed from the catalog.`
              )}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteBrand(null)}
                className="px-3.5 py-2 text-xs rounded-lg bg-zinc-900 text-zinc-300 border border-zinc-700 hover:text-white"
              >
                {t('বাতিল', 'Cancel')}
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDeleteBrand()}
                className="px-3.5 py-2 text-xs font-semibold rounded-lg bg-rose-600 text-white hover:bg-rose-500"
              >
                {t('মুছে ফেলুন', 'Delete')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
