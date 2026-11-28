const SLUG = /^[a-z0-9-]{1,100}$/;

/** Slug de producto seguro para formar `/relojes/{slug}` (R11). */
export const isValidSlug = (value: string): boolean => typeof value === 'string' && SLUG.test(value);
