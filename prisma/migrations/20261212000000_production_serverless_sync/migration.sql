-- CreateEnum
CREATE TYPE "DomainStatus" AS ENUM ('VERIFIED', 'PENDING_VERIFICATION', 'REJECTED', 'REVOKED');

-- AlterTable
ALTER TABLE "College" ADD COLUMN     "domainMetadata" TEXT,
ADD COLUMN     "domainVerificationStatus" TEXT NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "pendingDomains" TEXT[] DEFAULT ARRAY[]::TEXT[],
ALTER COLUMN "status" SET DEFAULT 'PENDING';

-- AlterTable
ALTER TABLE "CollegeMembership" ADD COLUMN     "verificationNotes" TEXT;

-- AlterTable
ALTER TABLE "Conversation" ADD COLUMN     "collegeId" TEXT;

-- AlterTable
ALTER TABLE "ConversationParticipant" ADD COLUMN     "isBlocked" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "ItemImage" ADD COLUMN     "collegeId" TEXT,
ADD COLUMN     "uploaderId" TEXT;

-- AlterTable
ALTER TABLE "PasswordResetToken" ADD COLUMN     "consumedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "isDemoUser" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "isOnboarded" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastLoginAt" TIMESTAMP(3),
ADD COLUMN     "mustChangePassword" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "VerificationToken" ADD COLUMN     "attempts" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "collegeId" TEXT,
ADD COLUMN     "consumedAt" TIMESTAMP(3),
ADD COLUMN     "maxAttempts" INTEGER NOT NULL DEFAULT 5,
ADD COLUMN     "purpose" TEXT NOT NULL DEFAULT 'EMAIL_VERIFICATION',
ADD COLUMN     "userId" TEXT;

-- CreateTable
CREATE TABLE "CollegeEmailDomain" (
    "id" TEXT NOT NULL,
    "collegeId" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "verificationStatus" "DomainStatus" NOT NULL DEFAULT 'PENDING_VERIFICATION',
    "verifiedAt" TIMESTAMP(3),
    "verificationSource" TEXT,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CollegeEmailDomain_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StudentProfile" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "studentIdNumber" TEXT,
    "course" TEXT NOT NULL,
    "department" TEXT NOT NULL,
    "batch" TEXT NOT NULL,
    "admissionYear" INTEGER NOT NULL,
    "currentYear" INTEGER NOT NULL,
    "section" TEXT,
    "semester" INTEGER,
    "phoneNumber" TEXT,
    "avatarUrl" TEXT,
    "isOnboardingDone" BOOLEAN NOT NULL DEFAULT false,
    "completedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StudentProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoredFile" (
    "id" TEXT NOT NULL,
    "objectKey" TEXT NOT NULL,
    "bucket" TEXT NOT NULL,
    "visibility" TEXT NOT NULL DEFAULT 'PUBLIC',
    "contentType" TEXT NOT NULL,
    "fileSize" INTEGER NOT NULL DEFAULT 0,
    "collegeId" TEXT,
    "uploaderId" TEXT NOT NULL,
    "itemId" TEXT,
    "claimId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'UPLOADED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoredFile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RateLimitBucket" (
    "key" TEXT NOT NULL,
    "points" INTEGER NOT NULL DEFAULT 1,
    "expireAt" TIMESTAMP(3) NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RateLimitBucket_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "CollegeEmailDomain_domain_key" ON "CollegeEmailDomain"("domain");

-- CreateIndex
CREATE INDEX "CollegeEmailDomain_domain_idx" ON "CollegeEmailDomain"("domain");

-- CreateIndex
CREATE INDEX "CollegeEmailDomain_collegeId_idx" ON "CollegeEmailDomain"("collegeId");

-- CreateIndex
CREATE INDEX "CollegeEmailDomain_verificationStatus_idx" ON "CollegeEmailDomain"("verificationStatus");

-- CreateIndex
CREATE UNIQUE INDEX "StudentProfile_userId_key" ON "StudentProfile"("userId");

-- CreateIndex
CREATE INDEX "StudentProfile_userId_idx" ON "StudentProfile"("userId");

-- CreateIndex
CREATE INDEX "StudentProfile_course_idx" ON "StudentProfile"("course");

-- CreateIndex
CREATE INDEX "StudentProfile_department_idx" ON "StudentProfile"("department");

-- CreateIndex
CREATE INDEX "StudentProfile_batch_idx" ON "StudentProfile"("batch");

-- CreateIndex
CREATE UNIQUE INDEX "StoredFile_objectKey_key" ON "StoredFile"("objectKey");

-- CreateIndex
CREATE INDEX "StoredFile_uploaderId_idx" ON "StoredFile"("uploaderId");

-- CreateIndex
CREATE INDEX "StoredFile_collegeId_idx" ON "StoredFile"("collegeId");

-- CreateIndex
CREATE INDEX "StoredFile_itemId_idx" ON "StoredFile"("itemId");

-- CreateIndex
CREATE INDEX "StoredFile_claimId_idx" ON "StoredFile"("claimId");

-- CreateIndex
CREATE INDEX "StoredFile_status_createdAt_idx" ON "StoredFile"("status", "createdAt");

-- CreateIndex
CREATE INDEX "RateLimitBucket_expireAt_idx" ON "RateLimitBucket"("expireAt");

-- CreateIndex
CREATE INDEX "Claim_itemId_status_idx" ON "Claim"("itemId", "status");

-- CreateIndex
CREATE INDEX "Claim_claimantId_status_idx" ON "Claim"("claimantId", "status");

-- CreateIndex
CREATE INDEX "Conversation_collegeId_idx" ON "Conversation"("collegeId");

-- CreateIndex
CREATE INDEX "Conversation_updatedAt_idx" ON "Conversation"("updatedAt");

-- CreateIndex
CREATE INDEX "Item_reporterId_idx" ON "Item"("reporterId");

-- CreateIndex
CREATE INDEX "Item_collegeId_type_status_isArchived_idx" ON "Item"("collegeId", "type", "status", "isArchived");

-- CreateIndex
CREATE INDEX "Item_collegeId_createdAt_idx" ON "Item"("collegeId", "createdAt");

-- CreateIndex
CREATE INDEX "ItemImage_objectKey_idx" ON "ItemImage"("objectKey");

-- CreateIndex
CREATE INDEX "ItemImage_collegeId_idx" ON "ItemImage"("collegeId");

-- CreateIndex
CREATE INDEX "MatchingJob_status_leaseExpiresAt_idx" ON "MatchingJob"("status", "leaseExpiresAt");

-- CreateIndex
CREATE INDEX "Message_conversationId_createdAt_idx" ON "Message"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_isRead_createdAt_idx" ON "Notification"("userId", "isRead", "createdAt");

-- CreateIndex
CREATE INDEX "PasswordResetToken_expiresAt_idx" ON "PasswordResetToken"("expiresAt");

-- CreateIndex
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");

-- CreateIndex
CREATE INDEX "VerificationToken_identifier_collegeId_idx" ON "VerificationToken"("identifier", "collegeId");

-- CreateIndex
CREATE INDEX "VerificationToken_identifier_purpose_idx" ON "VerificationToken"("identifier", "purpose");

-- CreateIndex
CREATE INDEX "VerificationToken_expiresAt_idx" ON "VerificationToken"("expiresAt");

-- AddForeignKey
ALTER TABLE "CollegeEmailDomain" ADD CONSTRAINT "CollegeEmailDomain_collegeId_fkey" FOREIGN KEY ("collegeId") REFERENCES "College"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StudentProfile" ADD CONSTRAINT "StudentProfile_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

