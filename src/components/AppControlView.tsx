import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  BellPlus,
  CheckCircle2,
  CreditCard,
  Phone,
  RefreshCw,
  Save,
  Send,
  Smartphone,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { NormalizedUser } from '../types/admin';
import {
  fetchAppSettingsViaServerAdmin,
  reviewPaymentRequestViaServerAdmin,
  saveAppSettingsViaServerAdmin,
  sendNotificationViaServerAdmin,
  syncApprovalViaServerAdmin,
  type ServerAppSettings,
  type ServerPaymentRequestRow,
} from '../lib/adminSupabaseApi';
import { formatDateTime } from '../lib/formatters';
import { useLanguage } from '../lib/i18n';

interface AppControlViewProps {
  adminToken: string;
  users: NormalizedUser[];
  onToast: (msg: string, type?: 'info' | 'error') => void;
  onRefreshUsers: () => Promise<void>;
}

type UnifiedRequest = ServerPaymentRequestRow & {
  sourceTable: 'subscription_requests' | 'payment_requests';
};

export function AppControlView({
  adminToken,
  users,
  onToast,
  onRefreshUsers,
}: AppControlViewProps) {
  const { language, t } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [sendingNotice, setSendingNotice] = useState(false);
  const [reviewingId, setReviewingId] = useState<string | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [settingsSavedMsg, setSettingsSavedMsg] = useState<string | null>(null);

  // app_settings form state
  const [appName, setAppName] = useState('HisabNexa');
  const [appTagline, setAppTagline] = useState('Smart Business Manager');
  const [subscriptionPrice, setSubscriptionPrice] = useState('1000');
  const [durationMonths, setDurationMonths] = useState('12');
  const [bkashNumber, setBkashNumber] = useState('');
  const [nagadNumber, setNagadNumber] = useState('');
  const [rocketNumber, setRocketNumber] = useState('');
  const [supportPhone, setSupportPhone] = useState('');
  const [paymentInstructions, setPaymentInstructions] = useState('');
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [apkDownloadUrl, setApkDownloadUrl] = useState('');
  const [apkReleaseNotes, setApkReleaseNotes] = useState('');

  // Send notification state
  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [noticeType, setNoticeType] = useState('announcement');
  const [noticeTarget, setNoticeTarget] = useState('all');

  // Pending subscription / payment requests
  const [requests, setRequests] = useState<UnifiedRequest[]>([]);

  const applySettings = (s: ServerAppSettings | null) => {
    if (!s) return;
    if (s.app_name !== null && s.app_name !== undefined) setAppName(s.app_name);
    if (s.app_tagline !== null && s.app_tagline !== undefined) setAppTagline(s.app_tagline);
    if (s.subscription_price !== null && s.subscription_price !== undefined) {
      setSubscriptionPrice(String(s.subscription_price));
    }
    if (s.subscription_duration_months !== null && s.subscription_duration_months !== undefined) {
      setDurationMonths(String(s.subscription_duration_months));
    }
    setBkashNumber(s.bkash_number || '');
    setNagadNumber(s.nagad_number || '');
    setRocketNumber(s.rocket_number || '');
    setPaymentInstructions(s.payment_instructions || '');
    setNotificationsEnabled(s.notifications_enabled !== false);
    setApkDownloadUrl(s.apk_download_url || '');
    setApkReleaseNotes(s.apk_release_notes || '');
  };

  const loadData = useCallback(async () => {
    setLoading(true);
    setSettingsError(null);
    try {
      const res = await fetchAppSettingsViaServerAdmin(adminToken);
      if (!res.ok) {
        const err = res.error || t('অ্যাপ সেটিংস লোড করা যায়নি।', 'Unable to load app settings.');
        setSettingsError(err);
        onToast(err, 'error');
        return;
      }
      applySettings(res.settings);
      const merged: UnifiedRequest[] = [
        ...res.subscriptionRequests.map((r) => ({
          ...r,
          sourceTable: 'subscription_requests' as const,
        })),
        ...res.paymentRequests.map((r) => ({
          ...r,
          sourceTable: 'payment_requests' as const,
        })),
      ].sort(
        (a, b) =>
          new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
      );
      setRequests(merged);
    } finally {
      setLoading(false);
    }
  }, [adminToken, onToast, t]);

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adminToken]);

  const buildBengaliContactTemplate = () => {
    const priceLabel = subscriptionPrice || '1000';
    const monthsLabel = durationMonths || '12';
    const lines = [
      `সাবস্ক্রিপশন ফি: ${monthsLabel} মাসের জন্য ৳${priceLabel}।`,
    ];
    if (bkashNumber.trim()) lines.push(`বিকাশ (bKash): ${bkashNumber.trim()}`);
    if (nagadNumber.trim()) lines.push(`নগদ (Nagad): ${nagadNumber.trim()}`);
    if (rocketNumber.trim()) lines.push(`রকেট (Rocket): ${rocketNumber.trim()}`);
    if (supportPhone.trim()) {
      lines.push(`সাবস্ক্রিপশন ও যেকোনো সাহায্যের জন্য যোগাযোগ করুন: ${supportPhone.trim()}`);
    } else if (bkashNumber.trim()) {
      lines.push(`সাবস্ক্রিপশন ও যেকোনো সাহায্যের জন্য যোগাযোগ করুন: ${bkashNumber.trim()}`);
    } else {
      lines.push('টাকা পাঠানোর পর আপনার Transaction ID দিয়ে সাবস্ক্রিপশনের জন্য যোগাযোগ করুন।');
    }
    return lines.join('\n');
  };

  const handleSaveSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    setSettingsError(null);
    setSettingsSavedMsg(null);
    try {
      const res = await saveAppSettingsViaServerAdmin(adminToken, {
        app_name: appName.trim() || 'HisabNexa',
        app_tagline: appTagline.trim(),
        subscription_price: Number(subscriptionPrice),
        subscription_duration_months: Number(durationMonths),
        bkash_number: bkashNumber.trim(),
        nagad_number: nagadNumber.trim(),
        rocket_number: rocketNumber.trim(),
        payment_instructions: paymentInstructions.trim(),
        notifications_enabled: notificationsEnabled,
        apk_download_url: apkDownloadUrl.trim(),
        apk_release_notes: apkReleaseNotes.trim(),
      });
      if (!res.ok) {
        const err = res.error || t('সেটিংস সেভ করা যায়নি।', 'Failed to save app settings.');
        setSettingsError(err);
        onToast(err, 'error');
        return;
      }
      if (res.settings) applySettings(res.settings);
      const okMsg = t(
        'অ্যাপের সাবস্ক্রিপশন ফি, বিকাশ/পেমেন্ট নম্বর ও যোগাযোগের টেক্সট সফলভাবে সেভ হয়েছে।',
        'Subscription fee, payment numbers, and contact text saved successfully.'
      );
      setSettingsSavedMsg(okMsg);
      onToast(okMsg);
    } finally {
      setSavingSettings(false);
    }
  };

  const handleSendNotice = async (e: FormEvent) => {
    e.preventDefault();
    if (!noticeTitle.trim() || !noticeMessage.trim()) {
      onToast(
        t('নোটিফিকেশনের শিরোনাম ও মেসেজ লিখুন।', 'Enter both title and message.'),
        'error'
      );
      return;
    }
    setSendingNotice(true);
    try {
      const targetUser =
        noticeTarget === 'all' ? null : users.find((u) => u.id === noticeTarget) || null;
      const res = await sendNotificationViaServerAdmin(adminToken, {
        title: noticeTitle.trim(),
        message: noticeMessage.trim(),
        type: noticeType,
        ...(targetUser
          ? { targetUserId: targetUser.id, targetBusinessId: targetUser.businessId }
          : {}),
      });
      if (!res.ok) {
        onToast(
          res.error || t('নোটিফিকেশন পাঠানো যায়নি।', 'Failed to send notification.'),
          'error'
        );
        return;
      }
      setNoticeTitle('');
      setNoticeMessage('');
      onToast(
        t(
          `নোটিফিকেশন সফলভাবে পাঠানো হয়েছে (${res.sentCount ?? 1} জন)।`,
          `Notification sent successfully (${res.sentCount ?? 1} recipient(s)).`
        )
      );
    } finally {
      setSendingNotice(false);
    }
  };

  const handleReviewRequest = async (
    reqItem: UnifiedRequest,
    decision: 'approved' | 'rejected'
  ) => {
    setReviewingId(reqItem.id);
    try {
      const res = await reviewPaymentRequestViaServerAdmin(adminToken, {
        table: reqItem.sourceTable,
        requestId: reqItem.id,
        decision,
      });
      if (!res.ok) {
        onToast(
          res.error || t('রিকোয়েস্ট আপডেট করা যায়নি।', 'Failed to update request.'),
          'error'
        );
        return;
      }

      if (decision === 'approved') {
        const matchedUser = users.find(
          (u) =>
            (reqItem.user_id && u.id === reqItem.user_id) ||
            (reqItem.business_id && u.businessId === reqItem.business_id)
        );
        const targetUserId = reqItem.user_id || matchedUser?.id || '';
        if (targetUserId) {
          const months = Math.max(1, Math.round(Number(durationMonths) || 12));
          const days = months === 12 ? 365 : months * 30;
          await syncApprovalViaServerAdmin(adminToken, {
            userId: targetUserId,
            businessId: reqItem.business_id || matchedUser?.businessId || null,
            action: 'approve',
            mode: 'paid',
            planType: `${months} Month${months === 1 ? '' : 's'} Plan`,
            durationDays: days,
            paymentStatus: 'paid',
          });
        }
      }

      setRequests((prev) =>
        prev.map((item) =>
          item.id === reqItem.id && item.sourceTable === reqItem.sourceTable
            ? { ...item, status: decision }
            : item
        )
      );
      onToast(
        decision === 'approved'
          ? t('পেমেন্ট রিকোয়েস্ট অনুমোদিত ও অ্যাকাউন্ট সক্রিয় করা হয়েছে।', 'Request approved and account activated.')
          : t('পেমেন্ট রিকোয়েস্ট বাতিল করা হয়েছে।', 'Request rejected.')
      );
      await onRefreshUsers();
    } finally {
      setReviewingId(null);
    }
  };

  const pendingRequests = requests.filter(
    (r) => !r.status || r.status.toLowerCase() === 'pending'
  );

  return (
    <div className="space-y-6 pb-20 lg:pb-6">
      {/* Header strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg font-semibold text-white">
            {t('অ্যাপ কন্ট্রোল (ফি, বিকাশ নম্বর ও নোটিশ)', 'App Control (Fee, bKash & Notice)')}
          </h2>
          <p className="text-xs text-zinc-500 mt-0.5">
            {t(
              'এখান থেকে ১২ মাসের ফি, বিকাশ/নগদ/রকেট নম্বর এবং সাবস্ক্রিপশন যোগাযোগের টেক্সট পরিবর্তন করলে অ্যাপে সাথে সাথে আপডেট হবে।',
              'Changes saved here update subscription fees, payment numbers, and contact text live in the app.'
            )}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg bg-[#0e0e10] border border-zinc-800 text-zinc-200 hover:border-zinc-500 disabled:opacity-50 self-start"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {t('রিফ্রেশ', 'Refresh')}
        </button>
      </div>

      {/* Section 1: Subscription Fee, bKash/Nagad/Rocket Numbers & Contact Text */}
      <form
        onSubmit={(e) => void handleSaveSettings(e)}
        className="rounded-2xl bg-[#0e0e10] border border-zinc-800/90 overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">
              {t('সাবস্ক্রিপশন ফি, বিকাশ নম্বর ও যোগাযোগের টেক্সট', 'Subscription Fee, Payment Numbers & Contact Text')}
            </h3>
          </div>
          <span className="text-xs font-mono tabular-nums px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
            {language === 'bn'
              ? `${durationMonths || 12} মাসে ৳${subscriptionPrice || 1000}`
              : `৳${subscriptionPrice || 1000} / ${durationMonths || 12} mo`}
          </span>
        </div>

        <div className="p-5 space-y-5">
          {settingsError && (
            <div className="rounded-xl border border-red-500/40 bg-red-950/30 px-4 py-2.5 text-xs text-red-200">
              {settingsError}
            </div>
          )}
          {settingsSavedMsg && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200">
              {settingsSavedMsg}
            </div>
          )}

          {/* Row 1: Fee & Duration & App Name */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-200">
                {t('সাবস্ক্রিপশন ফি (৳ টাকা)', 'Subscription Fee (BDT)')}
              </label>
              <input
                type="number"
                min={0}
                step="1"
                value={subscriptionPrice}
                onChange={(e) => setSubscriptionPrice(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-black border border-zinc-700 text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-zinc-200">
                {t('মেয়াদ (মাস)', 'Duration (Months)')}
              </label>
              <input
                type="number"
                min={1}
                max={120}
                value={durationMonths}
                onChange={(e) => setDurationMonths(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-black border border-zinc-700 text-white focus:border-emerald-400 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('অ্যাপের নাম', 'App Name')}
              </label>
              <input
                type="text"
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('ট্যাগলাইন / সাবটাইটেল', 'Tagline / Subtitle')}
              </label>
              <input
                type="text"
                value={appTagline}
                onChange={(e) => setAppTagline(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
              />
            </div>
          </div>

          {/* Row 2: Payment & Contact Phone Numbers */}
          <div className="pt-2 border-t border-zinc-800/80 space-y-3">
            <p className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
              <Phone className="w-3.5 h-3.5 text-pink-400" />
              {t('বিকাশ, নগদ, রকেট ও যোগাযোগের ফোন নম্বর', 'bKash, Nagad, Rocket & Contact Phone Numbers')}
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-1.5">
                <label className="block text-xs text-pink-300 font-medium">
                  {t('বিকাশ নম্বর (bKash)', 'bKash Number')}
                </label>
                <input
                  type="tel"
                  value={bkashNumber}
                  onChange={(e) => setBkashNumber(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-black border border-pink-500/40 text-white placeholder:text-zinc-600 focus:border-pink-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-orange-300 font-medium">
                  {t('নগদ নম্বর (Nagad)', 'Nagad Number')}
                </label>
                <input
                  type="tel"
                  value={nagadNumber}
                  onChange={(e) => setNagadNumber(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-black border border-orange-500/30 text-white placeholder:text-zinc-600 focus:border-orange-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-purple-300 font-medium">
                  {t('রকেট নম্বর (Rocket)', 'Rocket Number')}
                </label>
                <input
                  type="tel"
                  value={rocketNumber}
                  onChange={(e) => setRocketNumber(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-black border border-purple-500/30 text-white placeholder:text-zinc-600 focus:border-purple-400 focus:outline-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs text-zinc-300">
                  {t('যোগাযোগ / হেল্পলাইন (টেক্সটের জন্য)', 'Support Phone (for text)')}
                </label>
                <input
                  type="tel"
                  value={supportPhone}
                  onChange={(e) => setSupportPhone(e.target.value)}
                  placeholder="01XXXXXXXXX"
                  className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Row 3: Subscription Contact & Payment Instructions Text */}
          <div className="pt-2 border-t border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="block text-xs font-semibold text-zinc-200">
                {t(
                  'সাবস্ক্রিপশন ও যোগাযোগের টেক্সট (অ্যাপের পেমেন্ট স্ক্রিনে দেখা যাবে)',
                  'Subscription Contact & Payment Instructions (shown in app)'
                )}
              </label>
              <button
                type="button"
                onClick={() => setPaymentInstructions(buildBengaliContactTemplate())}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg bg-zinc-900 border border-zinc-700 text-zinc-200 hover:bg-zinc-800"
              >
                <Sparkles className="w-3 h-3 text-amber-400" />
                {t('নম্বরসহ বাংলা টেক্সট বসান', 'Insert Bengali Template')}
              </button>
            </div>
            <textarea
              rows={4}
              value={paymentInstructions}
              onChange={(e) => setPaymentInstructions(e.target.value)}
              placeholder={t(
                'যেমন: সাবস্ক্রিপশনের জন্য নিচের বিকাশ নম্বরে টাকা পাঠিয়ে আমাদের সাথে যোগাযোগ করুন...',
                'e.g. Send subscription fee via bKash/Nagad/Rocket and contact us...'
              )}
              className="w-full px-3.5 py-2.5 text-sm leading-relaxed rounded-lg bg-black border border-zinc-700 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none resize-y"
            />
          </div>

          {/* Live App Preview */}
          <div className="rounded-xl bg-black border border-zinc-800 p-4 space-y-2">
            <p className="text-[10px] uppercase tracking-wider text-zinc-500">
              {t('অ্যাপে যেভাবে দেখাবে (প্রিভিউ)', 'Live App Preview')}
            </p>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="font-semibold text-white">
                {appName || 'HisabNexa'}
              </span>
              <span className="text-zinc-500">•</span>
              <span className="font-mono text-emerald-400 font-semibold">
                {durationMonths || 12} {t('মাস', 'mo')} — ৳{subscriptionPrice || 1000}
              </span>
            </div>
            <div className="flex flex-wrap gap-3 text-[11px] font-mono">
              <span className="text-pink-300">
                bKash: {bkashNumber.trim() || t('(সেট করা নেই)', '(not set)')}
              </span>
              {nagadNumber.trim() && (
                <span className="text-orange-300">Nagad: {nagadNumber.trim()}</span>
              )}
              {rocketNumber.trim() && (
                <span className="text-purple-300">Rocket: {rocketNumber.trim()}</span>
              )}
            </div>
            <p className="text-xs text-zinc-300 whitespace-pre-line leading-relaxed pt-1 border-t border-zinc-900">
              {paymentInstructions.trim() || t('কোনো যোগাযোগের টেক্সট লেখা হয়নি।', 'No contact instructions entered.')}
            </p>
          </div>

          {/* Row 4: Optional APK & Notifications Toggle */}
          <div className="pt-2 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            <div className="sm:col-span-2 lg:col-span-3 flex items-center gap-2 text-xs text-zinc-400">
              <Smartphone className="w-3.5 h-3.5 text-zinc-400" />
              <span>{t('APK আপডেট ও নোটিফিকেশন সেটিংস (ঐচ্ছিক)', 'APK Update & Notification Settings (Optional)')}</span>
            </div>

            <div className="sm:col-span-2 space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('APK ডাউনলোড লিংক', 'APK Download URL')}
              </label>
              <input
                type="url"
                value={apkDownloadUrl}
                onChange={(e) => setApkDownloadUrl(e.target.value)}
                placeholder="https://..."
                className="w-full px-3 py-2 text-sm font-mono rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
              />
            </div>

            <div className="flex items-end pb-1">
              <label className="inline-flex items-center gap-2.5 text-xs text-zinc-200 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={notificationsEnabled}
                  onChange={(e) => setNotificationsEnabled(e.target.checked)}
                  className="w-4 h-4 rounded accent-emerald-500"
                />
                {t('অ্যাপে নোটিফিকেশন চালু রাখুন', 'Notifications enabled in app')}
              </label>
            </div>

            <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
              <label className="block text-xs text-zinc-300">
                {t('APK রিলিজ নোট', 'APK Release Notes')}
              </label>
              <textarea
                rows={2}
                value={apkReleaseNotes}
                onChange={(e) => setApkReleaseNotes(e.target.value)}
                placeholder={t('নতুন আপডেটে কী আছে লিখুন...', 'What is new in this release...')}
                className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none resize-none"
              />
            </div>
          </div>
        </div>

        <div className="px-5 py-3.5 bg-zinc-950 border-t border-zinc-800 flex items-center justify-end">
          <button
            type="submit"
            disabled={savingSettings || loading}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-white text-black hover:bg-zinc-200 disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {savingSettings
              ? t('সেভ হচ্ছে...', 'Saving...')
              : t('অ্যাপ সেটিংস সেভ করুন', 'Save App Settings')}
          </button>
        </div>
      </form>

      {/* Section 2: Send New Notification to App Users */}
      <form
        onSubmit={(e) => void handleSendNotice(e)}
        className="rounded-2xl bg-[#0e0e10] border border-zinc-800/90 overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center gap-2">
          <BellPlus className="w-4 h-4 text-amber-400" />
          <h3 className="text-sm font-semibold text-white">
            {t('নতুন নোটিফিকেশন পাঠান (অ্যাপে দেখা যাবে)', 'Send New Notification to App')}
          </h3>
        </div>

        <div className="p-5 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-xs text-zinc-300">
              {t('প্রাপক', 'Recipient')}
            </label>
            <select
              value={noticeTarget}
              onChange={(e) => setNoticeTarget(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
            >
              <option value="all">{t('সকল ইউজার (Broadcast)', 'All Users (Broadcast)')}</option>
              {users.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} {u.shopName ? `(${u.shopName})` : ''} {u.phone ? `· ${u.phone}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs text-zinc-300">
              {t('ধরন', 'Type')}
            </label>
            <select
              value={noticeType}
              onChange={(e) => setNoticeType(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white focus:border-white focus:outline-none"
            >
              <option value="announcement">{t('ঘোষণা (Announcement)', 'Announcement')}</option>
              <option value="info">{t('তথ্য (Info)', 'Info')}</option>
              <option value="warning">{t('সতর্কতা (Warning)', 'Warning')}</option>
              <option value="subscription">{t('সাবস্ক্রিপশন (Subscription)', 'Subscription')}</option>
            </select>
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <label className="block text-xs text-zinc-300">
              {t('শিরোনাম (Title)', 'Title')}
            </label>
            <input
              type="text"
              required
              value={noticeTitle}
              onChange={(e) => setNoticeTitle(e.target.value)}
              placeholder={t('যেমন: জরুরি বিজ্ঞপ্তি / নতুন অফার', 'e.g. Important update / New offer')}
              className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none"
            />
          </div>

          <div className="sm:col-span-2 space-y-1.5">
            <label className="block text-xs text-zinc-300">
              {t('মেসেজ (Message)', 'Message')}
            </label>
            <textarea
              rows={3}
              required
              value={noticeMessage}
              onChange={(e) => setNoticeMessage(e.target.value)}
              placeholder={t('ইউজারের অ্যাপে যে মেসেজটি দেখাতে চান লিখুন...', 'Write the message to display inside the app...')}
              className="w-full px-3 py-2 text-sm rounded-lg bg-black border border-zinc-800 text-white placeholder:text-zinc-600 focus:border-white focus:outline-none resize-none"
            />
          </div>
        </div>

        <div className="px-5 py-3.5 bg-zinc-950 border-t border-zinc-800 flex items-center justify-end">
          <button
            type="submit"
            disabled={sendingNotice}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-amber-500 text-black hover:bg-amber-400 disabled:opacity-50"
          >
            <Send className="w-3.5 h-3.5" />
            {sendingNotice
              ? t('পাঠানো হচ্ছে...', 'Sending...')
              : t('নোটিফিকেশন পাঠান', 'Send Notification')}
          </button>
        </div>
      </form>

      {/* Section 3: Pending Subscription & Payment Requests */}
      <div className="rounded-2xl bg-[#0e0e10] border border-zinc-800/90 overflow-hidden">
        <div className="px-5 py-4 border-b border-zinc-800 flex items-center justify-between gap-3">
          <h3 className="text-sm font-semibold text-white">
            {t('পেমেন্ট ও সাবস্ক্রিপশন রিকোয়েস্ট', 'Payment & Subscription Requests')}
          </h3>
          <span className="text-[11px] font-mono tabular-nums px-2 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-200">
            {t(`পেন্ডিং: ${pendingRequests.length}`, `Pending: ${pendingRequests.length}`)}
          </span>
        </div>

        {requests.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-zinc-500">
            {t('কোনো পেমেন্ট বা সাবস্ক্রিপশন রিকোয়েস্ট নেই।', 'No payment or subscription requests found.')}
          </div>
        ) : (
          <div className="divide-y divide-zinc-800/70">
            {requests.map((r) => {
              const linkedUser = users.find(
                (u) =>
                  (r.user_id && u.id === r.user_id) ||
                  (r.business_id && u.businessId === r.business_id)
              );
              const method = r.method || r.payment_method || '—';
              const sender = r.sender_phone || r.sender_number || '—';
              const trx = r.trx_id || r.transaction_id || '—';
              const st = (r.status || 'pending').toLowerCase();
              const isPending = st === 'pending';

              return (
                <div
                  key={`${r.sourceTable}-${r.id}`}
                  className="px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-900/40"
                >
                  <div className="min-w-0 space-y-1 text-xs">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-semibold text-white">
                        {linkedUser ? linkedUser.name : r.user_id || r.business_id || r.id}
                      </span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-zinc-900 border border-zinc-700 text-zinc-300 uppercase">
                        {method}
                      </span>
                      {r.amount !== null && r.amount !== undefined && (
                        <span className="text-[11px] font-mono text-emerald-400">
                          ৳ {r.amount}
                        </span>
                      )}
                      <span
                        className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${
                          st === 'approved'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : st === 'rejected'
                            ? 'bg-red-500/20 text-red-300'
                            : 'bg-amber-500/20 text-amber-300'
                        }`}
                      >
                        {st}
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400 font-mono">
                      {t('নম্বর:', 'Phone:')} {sender} · TrxID: {trx}
                    </p>
                    <p className="text-[10px] text-zinc-600 font-mono">
                      {formatDateTime(r.created_at)}
                    </p>
                  </div>

                  {isPending && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={reviewingId === r.id}
                        onClick={() => void handleReviewRequest(r, 'approved')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        {t('অ্যাপ্রুভ', 'Approve')}
                      </button>
                      <button
                        type="button"
                        disabled={reviewingId === r.id}
                        onClick={() => void handleReviewRequest(r, 'rejected')}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-red-950/60 border border-red-800/70 hover:bg-red-900/70 text-red-200 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        {t('রিজেক্ট', 'Reject')}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
