import {
  Ban,
  Bell,
  CalendarClock,
  CheckCircle2,
  Clock,
  CreditCard,
  Database,
  LayoutDashboard,
  LogOut,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Timer,
  TrendingUp,
  Users,
  X,
  XCircle,
  type LucideIcon,
} from 'lucide-react';
import type { NavSectionId } from '../types/admin';
import { useLanguage } from '../lib/i18n';
import { HisabnexaLogo } from './HisabnexaLogo';

export interface SidebarItem {
  id: NavSectionId;
  label: string;
  en: string;
  icon: LucideIcon;
}

export const SIDEBAR_ITEMS: SidebarItem[] = [
  { id: 'dashboard', label: 'ড্যাশবোর্ড', en: 'Dashboard', icon: LayoutDashboard },
  { id: 'pending-approvals', label: 'পেন্ডিং ইউজার', en: 'Pending Users', icon: Clock },
  { id: 'all-users', label: 'সকল ইউজার', en: 'All Users', icon: Users },
  { id: 'active-users', label: 'অ্যাক্টিভ ইউজার', en: 'Active Users', icon: CheckCircle2 },
  { id: 'blocked-users', label: 'ব্লকড ইউজার', en: 'Blocked Users', icon: Ban },
  { id: 'new-requests', label: 'আজকে নতুন', en: 'New Today', icon: TrendingUp },
  { id: 'trial-users', label: 'ট্রায়াল ইউজার', en: 'Trial Users', icon: Timer },
  { id: 'expiring-subscriptions', label: 'মেয়াদ শেষ হচ্ছে', en: 'Expiring Soon', icon: CalendarClock },
  { id: 'expired-accounts', label: 'মেয়াদোত্তীর্ণ', en: 'Expired Accounts', icon: XCircle },
  { id: 'subscriptions', label: 'সাবস্ক্রিপশন', en: 'Subscriptions', icon: CreditCard },
  { id: 'app-control', label: 'অ্যাপ কন্ট্রোল', en: 'App Control', icon: SlidersHorizontal },
  { id: 'mobile-catalog', label: 'মোবাইল ব্র্যান্ড ও মডেল', en: 'Mobile Brands & Models', icon: Smartphone },
  { id: 'notifications', label: 'নোটিফিকেশন', en: 'Notifications', icon: Bell },
  { id: 'settings', label: 'সেটিংস', en: 'Settings', icon: Settings },
];

export const NAV_TITLES: Record<NavSectionId, { bn: string; en: string }> = {
  dashboard: { bn: 'ড্যাশবোর্ড', en: 'Dashboard' },
  'all-users': { bn: 'সকল ইউজার', en: 'All Users' },
  'new-requests': { bn: 'আজকে নতুন', en: 'New Today' },
  'pending-approvals': { bn: 'পেন্ডিং ইউজার', en: 'Pending Users' },
  'approved-accounts': { bn: 'অ্যাপ্রুভড অ্যাকাউন্ট', en: 'Approved Accounts' },
  'recheck-accounts': { bn: 'রিচেক অ্যাকাউন্ট', en: 'Recheck Accounts' },
  'rejected-accounts': { bn: 'রিজেক্টেড অ্যাকাউন্ট', en: 'Rejected Accounts' },
  'cancelled-accounts': { bn: 'ক্যান্সেলড অ্যাকাউন্ট', en: 'Cancelled Accounts' },
  'active-users': { bn: 'অ্যাক্টিভ ইউজার', en: 'Active Users' },
  'trial-users': { bn: 'ট্রায়াল ইউজার', en: 'Trial Users' },
  subscriptions: { bn: 'সাবস্ক্রিপশন', en: 'Subscriptions' },
  'expiring-subscriptions': { bn: 'মেয়াদ শেষ হচ্ছে', en: 'Expiring Soon' },
  'expired-accounts': { bn: 'মেয়াদোত্তীর্ণ', en: 'Expired Accounts' },
  'blocked-users': { bn: 'ব্লকড ইউজার', en: 'Blocked Users' },
  'activity-analytics': { bn: 'অ্যাক্টিভিটি', en: 'Activity' },
  'data-usage': { bn: 'ডাটা ইউসেজ', en: 'Data Usage' },
  'app-control': { bn: 'অ্যাপ কন্ট্রোল', en: 'App Control' },
  'mobile-catalog': { bn: 'মোবাইল ব্র্যান্ড ও মডেল', en: 'Mobile Brands & Models' },
  notifications: { bn: 'নোটিফিকেশন', en: 'Notifications' },
  reports: { bn: 'রিপোর্ট', en: 'Reports' },
  settings: { bn: 'সেটিংস', en: 'Settings' },
};

interface SidebarProps {
  activeSection: NavSectionId;
  onSelectSection: (section: NavSectionId) => void;
  counts: Partial<Record<NavSectionId, number>>;
  unreadNotifications: number;
  adminEmail: string | null;
  onOpenSchema: () => void;
  onSignOut: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeSection,
  onSelectSection,
  counts,
  unreadNotifications,
  adminEmail,
  onOpenSchema,
  onSignOut,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const { language, t } = useLanguage();

  const navContent = (
    <div className="flex flex-col h-full bg-black text-white w-64 shrink-0 border-r border-zinc-900">
      <div className="px-5 py-5 border-b border-zinc-900 flex items-center justify-between gap-2 shrink-0">
        <HisabnexaLogo size="sm" />
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1 text-zinc-500 hover:text-white"
          aria-label={t('মেনু বন্ধ করুন', 'Close menu')}
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav
        aria-label="Admin navigation"
        className="flex-1 overflow-y-auto scroll-pane px-3 py-4 space-y-1"
      >
        {SIDEBAR_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const count =
            item.id === 'notifications' ? unreadNotifications : counts[item.id];
          const text = language === 'bn' ? item.label : item.en;

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectSection(item.id);
                onCloseMobile();
              }}
              className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-lg transition-colors text-left ${
                isActive
                  ? 'bg-white text-black'
                  : 'text-zinc-300 hover:text-white hover:bg-zinc-900'
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <Icon className="w-4 h-4 shrink-0" strokeWidth={1.75} />
                <span className="text-[13px] font-medium truncate">{text}</span>
              </span>
              {typeof count === 'number' && count > 0 && (
                <span
                  className={`font-mono tabular-nums text-[10px] px-1.5 py-0.5 rounded shrink-0 ${
                    isActive
                      ? 'bg-black text-white'
                      : 'bg-zinc-900 text-zinc-300 border border-zinc-800'
                  }`}
                >
                  {count > 999 ? '999+' : count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <div className="p-3 border-t border-zinc-900 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => {
            onOpenSchema();
            onCloseMobile();
          }}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-zinc-400 hover:text-white hover:bg-zinc-900 transition-colors"
        >
          <Database className="w-4 h-4 shrink-0" />
          <span className="truncate">{t('ডাটাবেস স্কিমা', 'Database Schema')}</span>
        </button>

        <button
          type="button"
          onClick={onSignOut}
          className="w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-zinc-900 transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span>{t('লগআউট', 'Sign Out')}</span>
        </button>

        {adminEmail && (
          <p className="px-3 pt-1.5 text-[10px] font-mono text-zinc-600 truncate">
            {adminEmail}
          </p>
        )}
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:flex h-screen sticky top-0 shrink-0">{navContent}</aside>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/75"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full flex">{navContent}</div>
        </div>
      )}
    </>
  );
}
