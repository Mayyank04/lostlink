'use client';

import React, { useState, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useAuth } from '@/context/AuthContext';
import {
  StudentWorkspace,
  WorkspaceCollegeOverride,
} from '@/components/dashboard/StudentWorkspace';
import { PageContainer } from '@/components/ui/PageShell';
import { AlertTriangle } from 'lucide-react';

export default function CampusDashboardPage() {
  const params = useParams();
  const slug = (params?.slug as string) || '';
  const router = useRouter();
  const { user, activeCollege } = useAuth();

  const [college, setCollege] = useState<WorkspaceCollegeOverride | null>(null);
  const [isVerifyingTenant, setIsVerifyingTenant] = useState(true);
  const [tenantViolation, setTenantViolation] = useState<string | null>(null);

  const userRole = user?.role?.toLowerCase();
  const userCollegeId = user?.collegeId;
  const activeSlug = activeCollege?.slug;

  useEffect(() => {
    if (!slug) {
      setIsVerifyingTenant(false);
      return;
    }

    let cancelled = false;
    let redirectTimer: ReturnType<typeof setTimeout> | null = null;

    fetch(`/api/colleges/search?slug=${encodeURIComponent(slug)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (data?.colleges && data.colleges.length > 0) {
          const targetCol = data.colleges[0] as WorkspaceCollegeOverride;
          setCollege(targetCol);

          if (userRole === 'student' && userCollegeId && userCollegeId !== targetCol.id) {
            setTenantViolation(
              'Your account belongs to a different verified institution. Redirecting you to your campus workspace.'
            );
            redirectTimer = setTimeout(() => {
              if (activeSlug && activeSlug !== slug) {
                router.replace(`/campus/${activeSlug}/dashboard`);
              } else {
                router.replace('/dashboard');
              }
            }, 1200);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsVerifyingTenant(false);
      });

    return () => {
      cancelled = true;
      if (redirectTimer) clearTimeout(redirectTimer);
    };
  }, [slug, userRole, userCollegeId, activeSlug, router]);

  if (tenantViolation) {
    return (
      <PageContainer size="narrow" className="py-16">
        <div className="rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] p-8 text-center space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[var(--ll-danger-bg)] text-[var(--ll-danger)] flex items-center justify-center mx-auto">
            <AlertTriangle className="w-6 h-6" aria-hidden="true" />
          </div>
          <h1 className="font-display text-[22px] font-bold text-[var(--ll-ink)]">
            Campus access restricted
          </h1>
          <p className="text-[14px] text-[var(--ll-ink-muted)] max-w-md mx-auto">
            {tenantViolation}
          </p>
        </div>
      </PageContainer>
    );
  }

  if (isVerifyingTenant && !college && !activeCollege?.id) {
    return (
      <PageContainer size="wide" className="py-10">
        <div className="h-44 rounded-2xl border border-[var(--ll-border)] bg-[var(--ll-surface)] animate-pulse" />
      </PageContainer>
    );
  }

  return <StudentWorkspace collegeOverride={college} />;
}
