# Algorithm 8 — Three-Layer Role-Based Authorization

**Implementation:** `src/lib/algorithms/authorization.ts` and `database/migrations/0008_rls_policies.sql`  
**Unit tests:** `tests/unit/authorization.test.ts`

## Defence-in-Depth Architecture

1. **Layer 1 — PostgreSQL Row Level Security & `SECURITY DEFINER` RPCs (Authoritative):**
   - `is_admin()`, role checks, and ownership rules read directly from `public.profiles` keyed by `auth.uid()` (never from client-writable metadata or JWT claims).
   - `appointments` has **no** direct RLS `INSERT`/`UPDATE` policy; all state transitions go through `book_appointment()` and lifecycle RPCs.
2. **Layer 2 — Application Authorization (`src/lib/algorithms/authorization.ts`):**
   - Pure $O(1)$ guard functions called from Server Components, Server Actions, and Route Handlers to fail fast with accurate HTTP status codes (`401`, `403`, `404`).
3. **Layer 3 — UI Route & Component Guards (Cosmetic):**
   - Hides unavailable controls and redirects unauthenticated/unauthorized users to role homes or `/account-suspended`.

## Decision Rules

- **Baseline (`baseline`):**
  - Missing actor $\rightarrow$ `401 Unauthorized`
  - `accountStatus !== 'active'` $\rightarrow$ `403 Forbidden` (suspended/deleted)
- **Role Gate (`requireRole`):**
  - Checks `actor.role` against allowed roles; denies with `403`.
- **Ownership (`requireOwnership`, `canAccessAppointment`):**
  - Admins bypass ownership for moderation/verification.
  - Non-owners receive `404 Not Found` (rather than `403`) to avoid leaking resource existence via UUID enumeration.
- **Consultation Privacy (`canJoinConsultation`, `canAccessConversation`):**
  - **Admins are explicitly excluded** from live video rooms and private clinical messages.
  - Video rooms require `consultationType === 'video'`, `status === 'confirmed'`, and current time within `[scheduledStart - 10m, scheduledEnd + 30m]`.
- **Verified Doctor Gate (`requireVerifiedDoctor`):**
  - Enforces `actor.role === 'doctor'` and `actor.doctorVerified === true`.

## Complexity

- **Time:** $O(1)$ per authorization check.
- **Space:** $O(1)$.
