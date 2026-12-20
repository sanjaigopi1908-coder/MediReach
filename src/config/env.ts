/**
 * Environment access, validated once at module load.
 *
 * Why this file exists: a missing Supabase URL should fail loudly with a
 * message that says which variable to set, not surface later as an opaque
 * "fetch failed" inside a Server Action.
 *
 * SAFETY RULE
 *   Secrets live in env.server.ts, which carries an `import 'server-only'`
 *   guard. Nothing in this file is secret — every value here is compiled into
 *   the browser bundle.
 */
import { z } from 'zod';

const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.string().url('NEXT_PUBLIC_SUPABASE_URL must be a URL'),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(20, 'NEXT_PUBLIC_SUPABASE_ANON_KEY is missing'),
  NEXT_PUBLIC_SITE_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: z.string().optional().default(''),
  NEXT_PUBLIC_VIDEO_PROVIDER: z.enum(['demo', 'daily', 'agora']).default('demo'),
  NEXT_PUBLIC_RAZORPAY_KEY_ID: z.string().optional().default(''),
  NEXT_PUBLIC_STUN_URLS: z.string().optional().default('stun:stun.l.google.com:19302'),
});

type PublicEnv = z.infer<typeof publicSchema>;

/**
 * Next.js inlines `process.env.NEXT_PUBLIC_*` only for literal property
 * accesses, so each one is written out in full rather than looped over.
 */
const rawPublic = {
  NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
  NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY,
  NEXT_PUBLIC_VIDEO_PROVIDER: process.env.NEXT_PUBLIC_VIDEO_PROVIDER,
  NEXT_PUBLIC_RAZORPAY_KEY_ID: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
  NEXT_PUBLIC_STUN_URLS: process.env.NEXT_PUBLIC_STUN_URLS,
};

const parsed = publicSchema.safeParse(rawPublic);

/**
 * Escape hatch for builds with no credentials available — a CI type-check, a
 * container image built before environment injection, or `npm run build` on a
 * fresh clone. Set SKIP_ENV_VALIDATION=1 and the app compiles against
 * obviously non-functional placeholders.
 *
 * This does NOT make a misconfigured deployment work: the placeholder Supabase
 * host fails on the first request. It only moves the failure from build time
 * to run time, which is exactly what a credential-free build needs.
 */
const skipValidation = process.env.SKIP_ENV_VALIDATION === '1';

if (!parsed.success && !skipValidation) {
  const missing = parsed.error.issues
    .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
    .join('\n');

  throw new Error(
    [
      'MediReach is not configured. Copy .env.example to .env.local and fill in:',
      missing,
      '',
      'To build without credentials (CI, type-checking), set SKIP_ENV_VALIDATION=1.',
    ].join('\n'),
  );
}

const placeholders: PublicEnv = {
  NEXT_PUBLIC_SUPABASE_URL: 'https://not-configured.supabase.co',
  NEXT_PUBLIC_SUPABASE_ANON_KEY: 'not-configured-anon-key-placeholder',
  NEXT_PUBLIC_SITE_URL: 'http://localhost:3000',
  NEXT_PUBLIC_GOOGLE_MAPS_API_KEY: '',
  NEXT_PUBLIC_VIDEO_PROVIDER: 'demo',
  NEXT_PUBLIC_RAZORPAY_KEY_ID: '',
  NEXT_PUBLIC_STUN_URLS: 'stun:stun.l.google.com:19302',
};

export const env: PublicEnv = parsed.success ? parsed.data : placeholders;

/** True when real Supabase credentials are present. */
export const isConfigured = parsed.success;

/** True when a Google Maps browser key is configured. */
export const hasGoogleMaps = env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.length > 0;

/**
 * True when video consultations run against a real provider. When false the
 * app runs a clearly-labelled demo mode rather than pretending to connect.
 */
export const hasVideoProvider = env.NEXT_PUBLIC_VIDEO_PROVIDER !== 'demo';

/** True when Razorpay is configured; otherwise payment is simulated and labelled. */
export const hasPaymentProvider = env.NEXT_PUBLIC_RAZORPAY_KEY_ID.length > 0;
