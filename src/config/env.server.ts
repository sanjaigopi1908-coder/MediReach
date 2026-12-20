/**
 * Server-only environment. Importing this from a Client Component is a build
 * error, thanks to the `server-only` guard — which is the whole point: the
 * service-role key below bypasses Row Level Security entirely.
 */
import 'server-only';
import { z } from 'zod';

const serverSchema = z.object({
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(20).optional(),
  GOOGLE_MAPS_SERVER_API_KEY: z.string().optional(),
  DAILY_API_KEY: z.string().optional(),
  AGORA_APP_CERTIFICATE: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  TURN_URL: z.string().optional(),
  TURN_USERNAME: z.string().optional(),
  TURN_CREDENTIAL: z.string().optional(),
  ADMIN_BOOTSTRAP_EMAILS: z.string().optional().default(''),
});

export const serverEnv = serverSchema.parse({
  SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
  GOOGLE_MAPS_SERVER_API_KEY: process.env.GOOGLE_MAPS_SERVER_API_KEY,
  DAILY_API_KEY: process.env.DAILY_API_KEY,
  AGORA_APP_CERTIFICATE: process.env.AGORA_APP_CERTIFICATE,
  RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
  RAZORPAY_WEBHOOK_SECRET: process.env.RAZORPAY_WEBHOOK_SECRET,
  TURN_URL: process.env.TURN_URL,
  TURN_USERNAME: process.env.TURN_USERNAME,
  TURN_CREDENTIAL: process.env.TURN_CREDENTIAL,
  ADMIN_BOOTSTRAP_EMAILS: process.env.ADMIN_BOOTSTRAP_EMAILS,
});

/**
 * Service-role client availability. Almost nothing should need this: all
 * ordinary privileged work goes through SECURITY DEFINER RPCs, which keep the
 * authorization check in the database where RLS can still be reasoned about.
 */
export const hasServiceRole = Boolean(serverEnv.SUPABASE_SERVICE_ROLE_KEY);
