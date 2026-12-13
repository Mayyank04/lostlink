export const storageConfig = {
  get provider(): string {
    return (
      process.env.STORAGE_PROVIDER ||
      process.env.STORAGE_DRIVER ||
      (process.env.NODE_ENV === 'production' ? 'supabase' : 'local')
    ).toLowerCase();
  },
  get bucketName(): string {
    return (
      process.env.STORAGE_BUCKET_NAME ||
      process.env.STORAGE_PUBLIC_BUCKET ||
      process.env.S3_BUCKET_NAME ||
      process.env.S3_BUCKET ||
      'lostlink-media'
    );
  },
  get privateBucketName(): string {
    return (
      process.env.STORAGE_PRIVATE_BUCKET_NAME ||
      process.env.STORAGE_PRIVATE_BUCKET ||
      'lostlink-private-evidence'
    );
  },
  maxUploadSizeBytes: 5 * 1024 * 1024, // 5MB max upload to protect free-tier storage & Vercel limits
  maxUserQuotaBytes: 25 * 1024 * 1024, // 25MB per student account
  maxCollegeQuotaBytes: 500 * 1024 * 1024, // 500MB per college soft quota
  allowedMimeTypes: ['image/jpeg', 'image/png', 'image/webp'] as const,
};
