export function isDesignSystemShowcaseAllowed(): boolean {
  if (process.env.VERCEL_ENV === 'production') {
    return false;
  }
  return (
    process.env.NODE_ENV !== 'production' ||
    process.env.ENABLE_DEV_DESIGN_SYSTEM === 'true'
  );
}
