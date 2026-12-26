'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { User, UserRole } from '@/types/user';
import { College, Campus } from '@/types/college';
import {
  initStore,
  getActiveUserId,
  setActiveUserId,
  getActiveCollegeId,
  setActiveCollegeId,
  clearActiveUserAndCollege,
  subscribeToStore,
  resetDemoStore,
} from '@/lib/storage/localStore';
import {
  setSyncUserScope,
  purgeAllClientUserState,
  notifySessionExpired,
  subscribeSyncEvents,
} from '@/lib/sync/clientSync';

const EMPTY_COLLEGE: College = {
  id: '',
  name: '',
  shortName: '',
  slug: '',
  domain: '',
  city: '',
  state: '',
  country: '',
  campuses: [],
};

interface AuthContextType {
  user: User | null;
  role: UserRole;
  activeCollege: College;
  activeCampus: Campus | null;
  allColleges: College[];
  institutionStatus: 'loading' | 'ready' | 'unavailable';
  isDemoMode: boolean;
  isLoadingSession: boolean;
  serverAuthenticated: boolean;
  switchUser: (userId: string) => void | Promise<void>;
  switchRole: (role: UserRole) => void;
  switchCollege: (collegeId: string) => void;
  switchCampus: (campusId: string) => void;
  loginAs: (email: string) => boolean;
  login: (
    email: string,
    password: string,
    options?: { totpCode?: string; mfaChallengeToken?: string; turnstileToken?: string }
  ) => Promise<{
    success: boolean;
    error?: string;
    mfaRequired?: boolean;
    mfaChallengeToken?: string;
    user?: any;
    redirectTo?: string;
  }>;
  loginWithOtp: (
    email: string,
    otp: string
  ) => Promise<{ success: boolean; error?: string; user?: any; redirectTo?: string }>;
  sendOtp: (email: string) => Promise<{
    success: boolean;
    error?: string;
    sandboxMode?: boolean;
    sandboxOtp?: string;
    college?: any;
  }>;
  register: (data: {
    name: string;
    email: string;
    password: string;
    collegeId?: string;
    studentId?: string;
    registrationMode?: 'university_email' | 'manual_review';
    manualVerification?: boolean;
    acceptedTerms?: boolean;
    turnstileToken?: string;
  }) => Promise<{
    success: boolean;
    error?: string;
    code?: string;
    suggestedMode?: 'university_email' | 'manual_review';
    user?: any;
    membershipStatus?: string;
    redirectTo?: string;
    emailDispatched?: boolean;
    emailError?: string;
    recovered?: boolean;
  }>;
  logout: (options?: { redirectTo?: string | null }) => Promise<void>;
  resetDemoData: () => void;
  refreshUser: () => Promise<boolean>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

const IS_DEMO_ALLOWED =
  process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true';

async function loadDemoFixtures(): Promise<{ users: User[]; colleges: College[] }> {
  if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
    const [{ MOCK_USERS }, { MOCK_COLLEGES }] = await Promise.all([
      import('@/data/mockData'),
      import('@/data/colleges'),
    ]);
    return { users: MOCK_USERS, colleges: MOCK_COLLEGES };
  }
  return { users: [], colleges: [] };
}

const PROTECTED_PREFIXES = [
  '/dashboard',
  '/campus/',
  '/discover',
  '/report/',
  '/items/',
  '/matches',
  '/claims',
  '/messages',
  '/notifications',
  '/profile',
  '/settings',
  '/college-admin',
  '/platform-admin',
];

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [collegesList, setCollegesList] = useState<College[]>([]);
  const [activeCollege, setActiveCollege] = useState<College>(EMPTY_COLLEGE);
  const [activeCampus, setActiveCampus] = useState<Campus | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [serverAuthenticated, setServerAuthenticated] = useState(false);
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [institutionStatus, setInstitutionStatus] = useState<'loading' | 'ready' | 'unavailable'>(
    'loading'
  );
  const wasAuthenticatedRef = useRef(false);
  const sessionExpiredRedirectedRef = useRef(false);
  const defaultCollegeRef = useRef<College | null>(null);

  const redirectToExpiredLogin = useCallback(() => {
    if (typeof window === 'undefined' || sessionExpiredRedirectedRef.current) return;
    const path = window.location.pathname;
    if (
      !PROTECTED_PREFIXES.some((prefix) => path.startsWith(prefix)) ||
      path.endsWith('/login')
    ) {
      return;
    }
    sessionExpiredRedirectedRef.current = true;
    if (path.startsWith('/platform-admin')) {
      window.location.href = '/platform-admin/login?reason=session_expired';
    } else if (path.startsWith('/college-admin') || path.startsWith('/admin')) {
      window.location.href = '/college-admin/login?reason=session_expired';
    } else {
      const fromTarget = `${path}${window.location.search || ''}`;
      window.location.href = `/login?reason=session_expired&from=${encodeURIComponent(fromTarget)}`;
    }
  }, []);

  const applyAuthenticatedUser = useCallback(
    (u: any, knownColleges?: College[], fallbackCollege?: College | null) => {
      const verifiedMemberships: Array<{
        status: string;
        role?: string | null;
        college?: any;
        collegeId?: string;
        studentIdentifier?: string | null;
      }> = (u.memberships || []).filter((m: { status: string }) => m.status === 'VERIFIED');
      const staffMembership =
        verifiedMemberships.find((m) => m.role === 'COLLEGE_ADMIN') ||
        verifiedMemberships.find((m) => m.role === 'COLLEGE_MODERATOR') ||
        verifiedMemberships.find((m) => m.role === 'CAMPUS_SECURITY');
      const verifiedMembership = staffMembership || verifiedMemberships[0] || u.memberships?.[0];
      const membershipCollege = verifiedMembership?.college;
      const effectiveRawRole =
        u.role === 'PLATFORM_ADMIN'
          ? 'PLATFORM_ADMIN'
          : staffMembership?.role || u.role;
      const catalog = knownColleges || [];
      const fallback = fallbackCollege ?? defaultCollegeRef.current;

      let foundCollege: College = EMPTY_COLLEGE;
      if (membershipCollege) {
        const enrichedFromCatalog =
          catalog.find((c) => c.id === membershipCollege.id) ||
          (fallback && fallback.id === membershipCollege.id ? fallback : null);
        const resolvedCampuses: Campus[] =
          membershipCollege.campuses?.length > 0
            ? membershipCollege.campuses
            : enrichedFromCatalog?.campuses || [];

        foundCollege = {
          id: membershipCollege.id,
          name: membershipCollege.name,
          shortName: membershipCollege.shortName || membershipCollege.name,
          slug: membershipCollege.slug,
          domain: membershipCollege.emailDomains?.[0] || membershipCollege.domain || '',
          logoUrl: membershipCollege.logoUrl,
          city: membershipCollege.city || '',
          state: membershipCollege.state || '',
          country: membershipCollege.country || '',
          campuses: resolvedCampuses,
        };
      } else if (catalog.length > 0) {
        foundCollege =
          catalog.find((c) => c.id === verifiedMembership?.collegeId) || catalog[0];
      } else if (fallback) {
        foundCollege = fallback;
      }

      wasAuthenticatedRef.current = true;
      sessionExpiredRedirectedRef.current = false;
      setSyncUserScope(u.id);
      setCurrentUser({
        id: u.id,
        name: u.name,
        email: u.email,
        avatarUrl: u.image || u.avatarUrl || u.studentProfile?.avatarUrl || undefined,
        role: (effectiveRawRole === 'PLATFORM_ADMIN'
          ? 'platform_admin'
          : effectiveRawRole === 'COLLEGE_ADMIN'
          ? 'college_admin'
          : effectiveRawRole === 'COLLEGE_MODERATOR'
          ? 'college_moderator'
          : effectiveRawRole === 'CAMPUS_SECURITY'
          ? 'campus_security'
          : 'student') as UserRole,
        mfaEnabled: Boolean(u.mfaEnabled),
        collegeId: foundCollege.id,
        campusId: foundCollege.campuses[0]?.id,
        studentIdNumber:
          u.studentProfile?.studentIdNumber ||
          verifiedMembership?.studentIdentifier ||
          undefined,
        department: u.studentProfile?.department || u.department || undefined,
        graduationYear: u.studentProfile
          ? u.studentProfile.admissionYear + 4
          : u.gradYear || undefined,
        phone: u.studentProfile?.phoneNumber || u.phone || undefined,
        isVerified: Boolean(u.emailVerified),
        membershipStatus: verifiedMembership?.status as
          | 'VERIFIED'
          | 'PENDING'
          | 'REJECTED'
          | 'SUSPENDED'
          | undefined,
        isOnboarded: Boolean(u.isOnboarded || u.studentProfile?.isOnboardingDone),
        studentProfile: u.studentProfile || null,
        joinedAt: u.createdAt || new Date().toISOString(),
      });
      setActiveCollege(foundCollege);
      setActiveCampus(foundCollege.campuses[0] || null);
      setIsDemoMode(false);
      setServerAuthenticated(true);
    },
    []
  );

  const checkServerSession = useCallback(
    async (knownColleges?: College[], fallbackCollege?: College | null): Promise<boolean> => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (data.user) {
            applyAuthenticatedUser(data.user, knownColleges, fallbackCollege);
            return true;
          }
          setSyncUserScope(null);
          setCurrentUser(null);
          setServerAuthenticated(false);
          if (wasAuthenticatedRef.current) {
            wasAuthenticatedRef.current = false;
            notifySessionExpired();
            redirectToExpiredLogin();
          }
          return false;
        }
        if (res.status === 401 || res.status === 403) {
          setSyncUserScope(null);
          setCurrentUser(null);
          setServerAuthenticated(false);
          if (wasAuthenticatedRef.current) {
            wasAuthenticatedRef.current = false;
            notifySessionExpired();
            redirectToExpiredLogin();
          }
          return false;
        }
      } catch {
        // Session unauthenticated or transient network issue
      }
      setServerAuthenticated(false);
      return false;
    },
    [applyAuthenticatedUser, redirectToExpiredLogin]
  );

  useEffect(() => {
    let active = true;

    if (IS_DEMO_ALLOWED) {
      initStore();
    } else if (typeof window !== 'undefined') {
      // Clear any leftover local demo session artifacts outside demo mode
      clearActiveUserAndCollege();
    }

    const updateFromStorage = () => {
      if (!IS_DEMO_ALLOWED) return;
      const uId = getActiveUserId();
      const cId = getActiveCollegeId();
      if (!uId) return;

      void loadDemoFixtures().then(({ users, colleges }) => {
        if (!active) return;
        const foundUser = users.find((u) => u.id === uId);
        if (!foundUser) return;
        const foundCollege = colleges.find((c) => c.id === cId) || colleges[0] || EMPTY_COLLEGE;

        setSyncUserScope(foundUser.id);
        setCurrentUser(foundUser);
        setActiveCollege(foundCollege);
        setIsDemoMode(true);

        if (foundUser.campusId) {
          const camp = foundCollege.campuses?.find((c) => c.id === foundUser.campusId);
          setActiveCampus(camp || foundCollege.campuses?.[0] || null);
        } else {
          setActiveCampus(foundCollege.campuses?.[0] || null);
        }
      });
    };

    const bootstrap = async () => {
      let loadedColleges: College[] = [];
      let publicDefaultCollege: College | null = null;
      let hasServerSession = false;
      const multiUniversity = process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true';

      try {
        const [cfgRes, meRes, colRes] = await Promise.all([
          fetch('/api/config/public', { cache: 'no-store' }).catch(() => null),
          fetch('/api/auth/me', { cache: 'no-store' }).catch(() => null),
          multiUniversity
            ? fetch('/api/colleges', { cache: 'no-store' }).catch(() => null)
            : Promise.resolve(null),
        ]);

        if (colRes && colRes.ok) {
          const data = await colRes.json().catch(() => null);
          if (Array.isArray(data?.colleges) && data.colleges.length > 0) {
            loadedColleges = data.colleges;
            if (active) {
              setCollegesList(loadedColleges);
            }
          }
        }

        if (cfgRes && cfgRes.ok) {
          const cfg = await cfgRes.json().catch(() => null);
          if (cfg?.defaultInstitution?.id) {
            const matchedFromList = loadedColleges.find((c) => c.id === cfg.defaultInstitution.id);
            const rawCampuses: Campus[] = Array.isArray(cfg.defaultInstitution.campuses)
              ? cfg.defaultInstitution.campuses.map((camp: any) => ({
                  id: camp.id,
                  name: camp.name,
                  code: camp.code || '',
                  lostFoundDeskRoom: camp.lostFoundDeskRoom || '',
                  operatingHours: camp.operatingHours || '',
                  locations: [],
                }))
              : [];
            publicDefaultCollege = matchedFromList || {
              id: cfg.defaultInstitution.id,
              name: cfg.defaultInstitution.name,
              shortName: cfg.defaultInstitution.shortName || cfg.defaultInstitution.name,
              slug: cfg.defaultInstitution.slug,
              domain: cfg.defaultInstitution.emailDomains?.[0] || '',
              city: cfg.defaultInstitution.city || '',
              state: cfg.defaultInstitution.state || '',
              country: cfg.defaultInstitution.country || '',
              campuses: rawCampuses,
            };
            defaultCollegeRef.current = publicDefaultCollege;
            if (!multiUniversity && loadedColleges.length === 0) {
              loadedColleges = [publicDefaultCollege];
              if (active) {
                setCollegesList(loadedColleges);
              }
            }
          }
        }

        if (meRes && meRes.ok) {
          const meData = await meRes.json().catch(() => null);
          if (meData?.user && active) {
            applyAuthenticatedUser(meData.user, loadedColleges, publicDefaultCollege);
            hasServerSession = true;
          }
        }
      } catch {
        // Handled explicitly via institutionStatus below
      }

      if (!active) return;

      if (!hasServerSession) {
        const preferredCollege =
          publicDefaultCollege ||
          (process.env.NEXT_PUBLIC_ENABLE_MULTI_UNIVERSITY === 'true'
            ? loadedColleges[0] || null
            : null);

        if (preferredCollege) {
          setActiveCollege(preferredCollege);
          setActiveCampus(preferredCollege.campuses?.[0] || null);
          setInstitutionStatus('ready');
        } else if (!IS_DEMO_ALLOWED) {
          setActiveCollege(EMPTY_COLLEGE);
          setActiveCampus(null);
          setInstitutionStatus('unavailable');
        }
        if (IS_DEMO_ALLOWED) {
          const { colleges: demoColleges } = await loadDemoFixtures();
          if (!active) return;
          if (loadedColleges.length === 0 && demoColleges.length > 0) {
            setCollegesList(demoColleges);
            if (!preferredCollege) {
              setActiveCollege(demoColleges[0]);
              setActiveCampus(demoColleges[0].campuses?.[0] || null);
              setInstitutionStatus('ready');
            }
          }
          const uId = getActiveUserId();
          if (uId) {
            updateFromStorage();
          } else {
            setCurrentUser(null);
            setIsDemoMode(false);
          }
        } else {
          setCurrentUser(null);
          setIsDemoMode(false);
          setServerAuthenticated(false);
        }
      } else {
        setInstitutionStatus('ready');
      }

      setIsLoadingSession(false);
    };

    bootstrap();

    const unsubscribeStore = IS_DEMO_ALLOWED ? subscribeToStore(updateFromStorage) : () => {};
    const unsubscribeSync = subscribeSyncEvents({
      onInvalidate: (tags) => {
        if (
          tags.includes('auth') ||
          tags.includes('membership') ||
          tags.includes('profile')
        ) {
          void checkServerSession();
        }
      },
      onLogout: () => {
        wasAuthenticatedRef.current = false;
        setCurrentUser(null);
        setServerAuthenticated(false);
        setIsDemoMode(false);
        if (typeof window !== 'undefined') {
          const path = window.location.pathname;
          if (
            PROTECTED_PREFIXES.some((prefix) => path.startsWith(prefix)) &&
            !path.endsWith('/login')
          ) {
            window.location.href = '/login';
          }
        }
      },
      onSessionExpired: () => {
        setCurrentUser(null);
        setServerAuthenticated(false);
        setIsDemoMode(false);
        redirectToExpiredLogin();
      },
    });

    const handleOnline = () => {
      void checkServerSession();
    };
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkServerSession();
      }
    };
    window.addEventListener('online', handleOnline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      active = false;
      unsubscribeStore();
      unsubscribeSync();
      window.removeEventListener('online', handleOnline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [applyAuthenticatedUser, checkServerSession, redirectToExpiredLogin]);

  const switchUser = async (userId: string) => {
    if (!IS_DEMO_ALLOWED) return;
    const { users, colleges } = await loadDemoFixtures();
    const targetUser = users.find((u) => u.id === userId);
    if (!targetUser) return;

    setSyncUserScope(targetUser.id);
    setActiveUserId(targetUser.id);
    setActiveCollegeId(targetUser.collegeId);
    setCurrentUser(targetUser);

    const targetCollege =
      collegesList.find((c) => c.id === targetUser.collegeId) ||
      colleges.find((c) => c.id === targetUser.collegeId) ||
      EMPTY_COLLEGE;
    setActiveCollege(targetCollege);
    if (targetUser.campusId) {
      const camp = targetCollege.campuses?.find((c) => c.id === targetUser.campusId);
      setActiveCampus(camp || targetCollege.campuses?.[0] || null);
    }
    setIsDemoMode(true);
    setServerAuthenticated(false);
  };

  const switchRole = (newRole: UserRole) => {
    if (!IS_DEMO_ALLOWED) return;
    void loadDemoFixtures().then(({ users }) => {
      const roleUser = users.find((u) => u.role === newRole);
      if (roleUser) {
        void switchUser(roleUser.id);
      }
    });
  };

  const switchCollege = (collegeId: string) => {
    const col = collegesList.find((c) => c.id === collegeId);
    if (col) {
      setActiveCollege(col);
      if (IS_DEMO_ALLOWED) {
        setActiveCollegeId(col.id);
      }
      setActiveCampus(col.campuses?.[0] || null);
    }
  };

  const switchCampus = (campusId: string) => {
    const camp = activeCollege.campuses?.find((c) => c.id === campusId);
    if (camp) {
      setActiveCampus(camp);
    }
  };

  const loginAs = (email: string) => {
    if (!IS_DEMO_ALLOWED) return false;
    void loadDemoFixtures().then(({ users }) => {
      const found = users.find((u) => u.email.toLowerCase() === email.toLowerCase());
      if (found) {
        void switchUser(found.id);
      }
    });
    return true;
  };

  const login = async (
    email: string,
    password: string,
    options?: { totpCode?: string; mfaChallengeToken?: string; turnstileToken?: string }
  ) => {
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          password,
          ...(options?.totpCode ? { totpCode: options.totpCode.trim() } : {}),
          ...(options?.mfaChallengeToken ? { mfaChallengeToken: options.mfaChallengeToken } : {}),
          ...(options?.turnstileToken ? { turnstileToken: options.turnstileToken } : {}),
        }),
      });

      const data = await res.json();
      if (!res.ok || data.mfaRequired) {
        return {
          success: false,
          mfaRequired: Boolean(data.mfaRequired),
          mfaChallengeToken: data.mfaChallengeToken,
          error: data.error || data.message || 'Sign-in failed',
        };
      }

      await checkServerSession(collegesList);
      return { success: true, user: data.user, redirectTo: data.redirectTo };
    } catch {
      return { success: false, error: 'Network error connecting to authentication service' };
    }
  };

  const sendOtp = async (email: string) => {
    try {
      const res = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Failed to send verification code' };
      }
      return {
        success: true,
        sandboxMode: data.sandboxMode,
        sandboxOtp: data.sandboxOtp,
        college: data.college,
      };
    } catch {
      return { success: false, error: 'Network error connecting to authentication service' };
    }
  };

  const loginWithOtp = async (email: string, otp: string) => {
    try {
      const res = await fetch('/api/auth/login-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim().toLowerCase(), otp: otp.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        return { success: false, error: data.error || 'Verification failed' };
      }
      await checkServerSession(collegesList);
      return { success: true, user: data.user, redirectTo: data.redirectTo };
    } catch {
      return { success: false, error: 'Network error connecting to authentication service' };
    }
  };

  const register = async (data: {
    name: string;
    email: string;
    password: string;
    collegeId?: string;
    studentId?: string;
    registrationMode?: 'university_email' | 'manual_review';
    manualVerification?: boolean;
    acceptedTerms?: boolean;
    turnstileToken?: string;
  }) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        return {
          success: false,
          error: resData.error || 'Registration failed',
          code: resData.code,
          suggestedMode: resData.suggestedMode,
        };
      }

      await checkServerSession(collegesList);
      return {
        success: true,
        user: resData.user,
        membershipStatus: resData.membershipStatus,
        redirectTo: resData.redirectTo,
        emailDispatched: resData.emailDispatched,
        emailError: resData.emailError,
        recovered: resData.recovered,
      };
    } catch {
      return { success: false, error: 'Network error connecting to authentication service' };
    }
  };

  const logout = async (options?: { redirectTo?: string | null }) => {
    wasAuthenticatedRef.current = false;
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // Proceed with local cleanup even if network fails
    }
    purgeAllClientUserState({ broadcastLogout: true });
    clearActiveUserAndCollege();
    setCurrentUser(null);
    setServerAuthenticated(false);
    setIsDemoMode(false);
    if (typeof window !== 'undefined' && options?.redirectTo !== null) {
      window.location.href = options?.redirectTo ?? '/login';
    }
  };

  const resetDemoData = () => {
    if (!IS_DEMO_ALLOWED) return;
    resetDemoStore();
  };

  return (
    <AuthContext.Provider
      value={{
        user: currentUser,
        role: currentUser?.role || 'student',
        activeCollege,
        activeCampus,
        allColleges: collegesList,
        institutionStatus,
        isDemoMode,
        isLoadingSession,
        serverAuthenticated,
        switchUser,
        switchRole,
        switchCollege,
        switchCampus,
        loginAs,
        login,
        loginWithOtp,
        sendOtp,
        register,
        logout,
        resetDemoData,
        refreshUser: () => checkServerSession(collegesList),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
