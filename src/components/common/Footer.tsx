'use client';

import React from 'react';
import Link from 'next/link';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';

export const Footer: React.FC = () => {
  const { allColleges, activeCollege, institutionStatus, user, serverAuthenticated, isDemoMode } =
    useAuth();
  const multiUniversityEnabled = process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true';
  const isSignedIn = Boolean(user && (serverAuthenticated || isDemoMode));
  const visibleColleges = allColleges.slice(0, 4);
  const verifiedCollegeName =
    activeCollege?.id && activeCollege.name ? activeCollege.name : null;

  return (
    <footer
      className={`border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 text-slate-600 dark:text-slate-400 text-xs ${
        isSignedIn ? 'pb-20 md:pb-0' : ''
      }`}
    >
      <div className="container mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-8">
          {/* Brand & Mission */}
          <div className="space-y-3">
            <Link href="/" className="inline-flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-brandTeal-700 text-white flex items-center justify-center font-display font-extrabold text-sm">
                L
              </div>
              <span className="font-display text-base font-bold text-slate-900 dark:text-white">
                LostLink
              </span>
            </Link>
            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              {multiUniversityEnabled
                ? 'Multi-college campus lost-and-found network connecting verified students and security desks through private ownership escrow.'
                : `Free campus lost-and-found Progressive Web App for ${
                    verifiedCollegeName || 'IILM University, Greater Noida'
                  }, built for private verification and safe desk handovers.`}
            </p>
            <div className="flex items-center gap-1.5 text-xs text-brandTeal-700 dark:text-brandTeal-400 font-medium">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Verified campus custody</span>
            </div>
          </div>

          {/* Student Services */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-200">
              Student Services
            </h3>
            <ul className="space-y-2">
              <li>
                <Link href="/register" prefetch={false} className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  Student Registration
                </Link>
              </li>
              <li>
                <Link href="/login" prefetch={false} className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  Sign In
                </Link>
              </li>
              <li>
                <Link href="/report/lost" prefetch={false} className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  Report Lost Item
                </Link>
              </li>
              <li>
                <Link href="/report/found" prefetch={false} className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  Report Found Property
                </Link>
              </li>
              <li>
                <Link href="/help" className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  Safe Handover Guide
                </Link>
              </li>
            </ul>
          </div>

          {/* Institutions */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-200">
              {multiUniversityEnabled ? 'Participating Campuses' : 'Campus Launch'}
            </h3>
            {multiUniversityEnabled ? (
              <>
                {visibleColleges.length > 0 ? (
                  <ul className="space-y-2">
                    {visibleColleges.map((college) => (
                      <li key={college.id} className="truncate text-slate-600 dark:text-slate-400">
                        {college.name}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Browse active colleges or apply to onboard your campus security desk.
                  </p>
                )}
                <div className="pt-1 space-y-1.5">
                  <div>
                    <Link
                      href="/colleges"
                      className="font-semibold text-brandTeal-700 dark:text-brandTeal-400 hover:underline"
                    >
                      College directory &amp; onboarding
                    </Link>
                  </div>
                  <div>
                    <Link
                      href="/college-admin/login"
                      className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors"
                    >
                      University Administrator Portal
                    </Link>
                  </div>
                </div>
              </>
            ) : (
              <>
                {verifiedCollegeName ? (
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    {verifiedCollegeName}
                    {activeCollege.city &&
                    !verifiedCollegeName.toLowerCase().includes(activeCollege.city.toLowerCase())
                      ? ` — ${activeCollege.city}`
                      : ''}
                    {activeCollege.country ? `, ${activeCollege.country}` : ''}.
                  </p>
                ) : institutionStatus === 'loading' ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                    Loading university configuration...
                  </p>
                ) : (
                  <p className="text-xs text-amber-700 dark:text-amber-400 leading-relaxed">
                    University configuration unavailable. An administrator must complete database setup.
                  </p>
                )}
                <div className="pt-1 space-y-1.5">
                  <div>
                    <Link
                      href="/college-admin/login"
                      className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors"
                    >
                      University Administrator Portal
                    </Link>
                  </div>
                  <div>
                    <Link
                      href="/platform-admin/login"
                      className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors"
                    >
                      Platform Administrator Portal
                    </Link>
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Governance & Support */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-200">
              Privacy &amp; Support
            </h3>
            <ul className="space-y-2">
              <li>
                <Link href="/privacy" className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  Privacy Policy
                </Link>
              </li>
              <li>
                <Link href="/terms" className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  Terms of Property Custody
                </Link>
              </li>
              <li>
                <Link href="/about" className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  About LostLink
                </Link>
              </li>
              <li>
                <Link href="/faq" className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  Frequently Asked Questions
                </Link>
              </li>
              <li>
                <Link href="/contact" className="hover:text-brandTeal-700 dark:hover:text-brandTeal-400 transition-colors">
                  Contact Support
                </Link>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <p>
            © {new Date().getFullYear()} LostLink (lostlink.cv). Campus lost-and-found service.
          </p>
          <p>
            Handovers should always take place at staffed campus security desks.
          </p>
        </div>
      </div>
    </footer>
  );
};
