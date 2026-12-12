'use client';

import React from 'react';
import {
  LayoutDashboard,
  Building2,
  PlusCircle,
  FileCheck,
  UserCheck,
  Users,
  FileText,
  ShieldAlert,
  GitCompare,
  Bell,
  Shield,
  BarChart3,
  Server,
  Activity,
  ScrollText,
  Lock,
  Settings,
} from 'lucide-react';

export type PlatformAdminSection =
  | 'overview'
  | 'colleges'
  | 'add-college'
  | 'applications'
  | 'admins'
  | 'students'
  | 'reports'
  | 'matching'
  | 'claims'
  | 'moderation'
  | 'notifications'
  | 'analytics'
  | 'infrastructure'
  | 'workers'
  | 'audit'
  | 'security'
  | 'settings';

interface AdminSidebarProps {
  currentSection: PlatformAdminSection;
  onSelectSection: (section: PlatformAdminSection) => void;
  pendingApplicationsCount?: number;
}

export const NAV_ITEMS: { id: PlatformAdminSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'colleges', label: 'Institutions', icon: Building2 },
  { id: 'add-college', label: 'Add Institution', icon: PlusCircle },
  { id: 'applications', label: 'College Applications', icon: FileCheck },
  { id: 'admins', label: 'College Administrators', icon: UserCheck },
  { id: 'students', label: 'Users & Students', icon: Users },
  { id: 'reports', label: 'Lost & Found Reports', icon: FileText },
  { id: 'matching', label: 'Matching Operations', icon: GitCompare },
  { id: 'claims', label: 'Claims Oversight', icon: ShieldAlert },
  { id: 'moderation', label: 'Moderation', icon: Shield },
  { id: 'notifications', label: 'Announcements', icon: Bell },
  { id: 'analytics', label: 'Platform Analytics', icon: BarChart3 },
  { id: 'infrastructure', label: 'Runtime, Storage & Email', icon: Server },
  { id: 'workers', label: 'Queue & Optional Workers', icon: Activity },
  { id: 'audit', label: 'Audit Logs', icon: ScrollText },
  { id: 'security', label: 'Security', icon: Lock },
  { id: 'settings', label: 'Platform Settings', icon: Settings },
];

export function AdminSidebar({
  currentSection,
  onSelectSection,
  pendingApplicationsCount = 0,
}: AdminSidebarProps) {
  return (
    <aside className="w-full md:w-64 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-3 shrink-0">
      <div className="px-3 py-2 border-b border-slate-100 dark:border-slate-800 mb-2">
        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
          Governance Menu
        </p>
      </div>
      <nav aria-label="Platform administration sections" className="space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = currentSection === item.id;
          const hasBadge = item.id === 'applications' && pendingApplicationsCount > 0;

          return (
            <button
              type="button"
              key={item.id}
              onClick={() => onSelectSection(item.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`w-full flex items-center justify-between px-3 py-2 text-xs font-semibold rounded-lg transition-colors ${
                isActive
                  ? 'bg-brandTeal-700 text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <div className="flex items-center gap-2.5 truncate">
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </div>
              {hasBadge && (
                <span className="px-1.5 py-0.5 rounded-md text-[10px] font-bold bg-amber-500 text-white tabular-nums">
                  {pendingApplicationsCount}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </aside>
  );
}
