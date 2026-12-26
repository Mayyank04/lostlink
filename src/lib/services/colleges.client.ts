import { College, Campus } from '@/types/college';

/**
 * College & Campus Service
 */
export const CollegeService = {
  async getColleges(): Promise<College[]> {
    try {
      const res = await fetch('/api/colleges', { cache: 'no-store' });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.colleges)) {
          return data.colleges.map((c: any) => ({
            id: c.id,
            name: c.name,
            shortName: c.shortName || c.slug.toUpperCase(),
            slug: c.slug,
            domain: c.domain || c.emailDomains?.[0] || '',
            city: c.city || '',
            state: c.state || '',
            country: c.country || '',
            logoUrl: c.logoUrl || undefined,
            campuses: (c.campuses || []).map((camp: any) => ({
              id: camp.id,
              name: camp.name,
              code: camp.code,
              city: c.city || '',
              address: camp.addressLabel || '',
              lostFoundOffice: {
                room: camp.lostFoundDeskRoom || 'Campus Security Desk',
                contactEmail: camp.contactEmail || '',
                operatingHours: camp.operatingHours || '',
              },
              locations: camp.locations || [],
            })),
          }));
        }
      }
    } catch {
      // Ignore network error
    }
    if (process.env.NODE_ENV !== 'production' && process.env.NEXT_PUBLIC_DEMO_MODE === 'true') {
      const { MOCK_COLLEGES } = await import('@/data/colleges');
      return MOCK_COLLEGES;
    }
    return [];
  },

  async getCollegeById(id: string): Promise<College | null> {
    const colleges = await this.getColleges();
    return colleges.find((c) => c.id === id) || null;
  },

  async getCampuses(collegeId: string): Promise<Campus[]> {
    const college = await this.getCollegeById(collegeId);
    return college ? college.campuses : [];
  },
};
