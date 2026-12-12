import { prisma } from '@/lib/db';
import { collegeRepository, CollegeFilters } from '../repositories/college.repository';
import { NotFoundError, ConflictError } from '@/lib/errors';
import { DomainStatus } from '@prisma/client';

export const collegeService = {
  async getColleges(filters: CollegeFilters) {
    const [colleges, total] = await Promise.all([
      collegeRepository.findMany(filters),
      collegeRepository.count(filters),
    ]);
    return { colleges, total };
  },

  async getCollegeById(id: string) {
    const college = await collegeRepository.findById(id);
    if (!college) {
      throw new NotFoundError('College not found');
    }
    return college;
  },

  async searchColleges(query: string, state?: string, limit = 20) {
    return collegeRepository.findMany({
      search: query,
      state,
      limit,
    });
  },

  async addDomain(
    collegeId: string,
    domain: string,
    verificationStatus: DomainStatus = DomainStatus.PENDING_VERIFICATION,
    verificationSource?: string,
    isPrimary = false
  ) {
    const normalized = domain.toLowerCase().trim();

    return prisma.$transaction(async (tx) => {
      const college = await tx.college.findUnique({ where: { id: collegeId } });
      if (!college) throw new NotFoundError('College not found');

      const existing = await tx.collegeEmailDomain.findUnique({
        where: { domain: normalized },
      });
      if (existing && existing.collegeId !== collegeId) {
        throw new ConflictError(`Domain "${normalized}" is already registered to another institution.`);
      }

      const record = existing
        ? await tx.collegeEmailDomain.update({
            where: { id: existing.id },
            data: {
              verificationStatus,
              verifiedAt: verificationStatus === DomainStatus.VERIFIED ? new Date() : null,
              verificationSource,
              isPrimary,
            },
          })
        : await tx.collegeEmailDomain.create({
            data: {
              collegeId,
              domain: normalized,
              verificationStatus,
              verifiedAt: verificationStatus === DomainStatus.VERIFIED ? new Date() : null,
              verificationSource,
              isPrimary,
            },
          });

      // Only add domain to verified emailDomains array when VERIFIED
      const verifiedDomains = new Set(college.emailDomains.map((d) => d.toLowerCase()));
      if (verificationStatus === DomainStatus.VERIFIED) {
        verifiedDomains.add(normalized);
      } else {
        verifiedDomains.delete(normalized);
      }

      await tx.college.update({
        where: { id: collegeId },
        data: {
          emailDomains: Array.from(verifiedDomains),
        },
      });

      return record;
    });
  },

  async updateDomainVerification(domainId: string, status: DomainStatus) {
    return prisma.$transaction(async (tx) => {
      const record = await tx.collegeEmailDomain.update({
        where: { id: domainId },
        data: {
          verificationStatus: status,
          verifiedAt: status === DomainStatus.VERIFIED ? new Date() : null,
        },
      });

      const college = await tx.college.findUnique({ where: { id: record.collegeId } });
      if (college) {
        const verifiedSet = new Set(college.emailDomains.map((d) => d.toLowerCase()));
        if (status === DomainStatus.VERIFIED) {
          verifiedSet.add(record.domain.toLowerCase());
        } else {
          verifiedSet.delete(record.domain.toLowerCase());
        }
        await tx.college.update({
          where: { id: college.id },
          data: { emailDomains: Array.from(verifiedSet) },
        });
      }

      return record;
    });
  },
};
