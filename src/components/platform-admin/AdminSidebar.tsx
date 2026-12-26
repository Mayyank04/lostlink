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
  pendingModerationCount?: number;
  embedded?: boolean;
}

export const NAV_ITEMS: {
  id: PlatformAdminSection;
  label: string;
  group: 'Governance' | 'Operations' | 'System';
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'overview', label: 'Overview', group: 'Governance', icon: LayoutDashboard },
  { id: 'colleges', label: 'Institutions', group: 'Governance', icon: Building2 },
  { id: 'add-college', label: 'Add institution', group: 'Governance', icon: PlusCircle },
  { id: 'applications', label: 'Applications', group: 'Governance', icon: FileCheck },
  { id: 'admins', label: 'Staff & invitations', group: 'Governance', icon: UserCheck },
  { id: 'students', label: 'Users & students', group: 'Governance', icon: Users },
  { id: 'reports', label: 'Reports', group: 'Operations', icon: FileText },
  { id: 'claims', label: 'Claims & disputes', group: 'Operations', icon: ShieldAlert },
  { id: 'moderation', label: 'Moderation', group: 'Operations', icon: Shield },
  { id: 'matching', label: 'Matching & queue', group: 'Operations', icon: GitCompare },
  { id: 'notifications', label: 'Announcements', group: 'Operations', icon: Bell },
  { id: 'analytics', label: 'Analytics', group: 'Operations', icon: BarChart3 },
  { id: 'infrastructure', label: 'Platform health', group: 'System', icon: Server },
  { id: 'audit', label: 'Audit logs', group: 'System', icon: ScrollText },
  { id: 'security', label: 'Security & RBAC', group: 'System', icon: Lock },
  { id: 'settings', label: 'Settings', group: 'System', icon: Settings },
];

export function AdminSidebar({
  currentSection,
  onSelectSection,
  pendingApplicationsCount = 0,
  pendingModerationCount = 0,
  embedded = false,
}: AdminSidebarProps) {
  const groups: Array<'Governance' | 'Operations' | 'System'> = [
    'Governance',
    'Operations',
    'System',
  ];

  const navContent = (
    <nav aria-label="Platform administration sections" className="space-y-5">
      {groups.map((group) => {
        const items = NAV_ITEMS.filter((item) => item.group === group);
        return (
          <div key={group} className="space-y-1">
            <p className="px-3 text-[12px] font-semibold text-[var(--ll-ink-subtle)]">
              {group}
            </p>
            {items.map((item) => {
              const Icon = item.icon;
              const isActive =
                currentSection === item.id ||
                (currentSection === 'workers' && item.id === 'matching');
              const badgeCount =
                item.id === 'applications'
                  ? pendingApplicationsCount
                  : item.id === 'moderation'
                  ? pendingModerationCount
                  : 0;

              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => onSelectSection(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`w-full flex items-center justify-between gap-2 px-3 py-2 min-h-[38px] rounded-xl text-[13.5px] font-medium transition-colors text-left ${
                    isActive
                      ? 'bg-[#163D30] text-white dark:bg-[#DAF69A] dark:text-[#102F25] font-semibold'
                      : 'text-[var(--ll-ink-muted)] hover:bg-[var(--ll-surface-subtle)] hover:text-[var(--ll-ink)]'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {badgeCount > 0 && (
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[12px] font-bold tabular-nums shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white dark:bg-[#102F25]/15 dark:text-[#102F25]'
                          : 'bg-[var(--ll-warning-bg)] text-[var(--ll-warning)]'
                      }`}
                    >
                      {badgeCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );

  if (embedded) {
    return navContent;
  }

  return (
    <aside className="w-full md:w-64 bg-[var(--ll-surface)] border border-[var(--ll-border)] rounded-2xl p-3.5 shrink-0">
      {navContent}
    </aside>
  );
}
