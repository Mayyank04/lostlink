export const databaseConfig = {
  get url(): string | undefined {
    return process.env.DATABASE_URL;
  },
  get directUrl(): string | undefined {
    return process.env.DIRECT_URL || process.env.DATABASE_URL;
  },
  isProduction: process.env.NODE_ENV === 'production',
  logging: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
} as const;
