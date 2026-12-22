# Running MediReach against a hosted Supabase project

This is the no-Docker path. It gets the application running with populated
demonstration data, and lets the integration suite execute for the first time.

Everything on this page that needs a browser is marked **[you]** — those steps
need your Supabase account and cannot be scripted.

---

## 1. Create the project **[you]**

1. Sign up at <https://supabase.com/dashboard/sign-up> (the free tier is enough).
2. **New project.** Give it a name, choose the region nearest you, and let it
   generate a database password — **copy that password**, it is shown once.
3. Wait for provisioning (~2 minutes).

## 2. Collect four values **[you]**

| Value | Where |
|---|---|
| Project URL | Project Settings → API → *Project URL* |
| anon key | Project Settings → API → *anon* / *publishable* |
| service_role key | Project Settings → API → *service_role* (reveal it) |
| Connection string | **Connect** button, top bar → *Session pooler* |

In the connection string, replace `[YOUR-PASSWORD]` with the database password
from step 1.

Use the **Session pooler** string, not the direct one — direct connections to
new Supabase projects need IPv6, which most home networks do not have.

> The service_role key and the connection string are both full-access secrets.
> Paste them into your terminal only. `.env.local` is gitignored; nothing here
> commits them.

## 3. Run the setup

PowerShell, from the project root:

```powershell
$env:SUPABASE_URL="https://<ref>.supabase.co"
$env:SUPABASE_ANON_KEY="<anon key>"
$env:SUPABASE_SERVICE_ROLE_KEY="<service_role key>"
$env:SUPABASE_DB_URL="postgresql://postgres.<ref>:<password>@aws-0-<region>.pooler.supabase.com:5432/postgres"

npm run setup:hosted
```

That writes `.env.local`, applies all ten migrations plus the reference data,
and creates the demonstration accounts. It is safe to re-run: migrations are
recorded in `public.schema_migrations` and only pending ones execute.

To see what it would do without touching anything:

```powershell
node scripts/db-push.mjs --dry-run
```

## 4. Turn off e-mail confirmation **[you]**

Authentication → Sign In / Providers → Email → switch **Confirm email** off.

**This step is not optional if anyone will register through the UI.** It is the
single most common reason a fresh patient account cannot be created or signed
into, so it is worth being precise about what goes wrong when it is skipped.

With **Confirm email** on and no custom SMTP configured, every sign-up has to
send a message through Supabase's shared mail service. That service:

* allows only a couple of messages an hour across the whole project, and
* delivers only to addresses belonging to members of the Supabase
  organisation — mail to anyone else is accepted and dropped.

So the failure arrives in two stages. While the quota lasts, registration
succeeds and the confirmation link never arrives, leaving an account that
exists but cannot sign in. Once the quota is spent, sign-up itself returns

```
HTTP 429  {"error_code":"over_email_send_rate_limit"}
```

and **no account is created at all**. To check which state a project is in:

```powershell
curl "$env:NEXT_PUBLIC_SUPABASE_URL/auth/v1/settings" -H "apikey: $env:NEXT_PUBLIC_SUPABASE_ANON_KEY"
```

`"mailer_autoconfirm": false` means this step has not been done.

The seeded accounts in step 5 are created through the admin API with
`email_confirm: true`, so they work either way. This step is about accounts
registered through the form.

If you would rather keep confirmation on — which is the right choice for
anything carrying real patient data — configure a real provider under
Authentication → Emails → SMTP Settings instead of switching it off. The
application handles both: it tells the user which of the two happened and
offers to resend the link.

## 5. Start it

```powershell
npm run dev
```

<http://localhost:3000>

Sign in with any of these. **Every one is fictional** — the doctors carry a
`[DEMO]` prefix, their registration numbers match no medical council, and their
bios say so in the application itself.

| Role | E-mail | Password |
|---|---|---|
| Administrator | `admin@demo.medireach.test` | `MediReach-Demo-1!` |
| Doctor | `doctor1@demo.medireach.test` … `doctor6@…` | `MediReach-Demo-1!` |
| Patient | `patient1@demo.medireach.test`, `patient2@…` | `MediReach-Demo-1!` |

### Worth looking at

- `/doctors` — six verified demo doctors across four cities, filterable.
  Allow location access to exercise the Haversine distance ordering.
- Sign in as a patient → book an appointment. The wizard writes through
  `book_appointment()`, so the slot it takes genuinely disappears for everyone.
- Sign in as the administrator → doctor verification and review moderation.
- `/hospitals` with the emergency filter on — it returns **nothing**, and says
  so. That is correct: no demonstration hospital has a verified emergency
  department, and the filter refuses to guess.

---

## 6. Run the integration suite

This is the suite that had never executed. It needs the same project:

```powershell
$env:TEST_SUPABASE_URL=$env:SUPABASE_URL
$env:TEST_SUPABASE_ANON_KEY=$env:SUPABASE_ANON_KEY
$env:TEST_SUPABASE_SERVICE_ROLE_KEY=$env:SUPABASE_SERVICE_ROLE_KEY

npm run test:integration
```

Without those three variables the suite skips rather than passes.

It creates and deletes its own users on each run, with unique e-mails, so it
does not collide with the demo accounts. It does write to the database it is
pointed at — fine for this project, but do not point it at anything you care
about.

What it finally proves, rather than merely asserts:

- a patient cannot read another patient's appointments
- `appointments` refuses a direct client insert (`42501`)
- two concurrent bookings of one slot yield exactly one appointment
- the GiST exclusion constraint rejects overlapping appointments
- `verify_doctor`, `set_account_status` and `moderate_review` raise `42501`
  for a non-administrator

---

## Troubleshooting

| Symptom | Cause and fix |
|---|---|
| `getaddrinfo ENOTFOUND` | Wrong host, or you used the direct connection string on a network without IPv6. Use the Session pooler string. |
| `password authentication failed` | Project Settings → Database → reset the database password, rebuild the connection string. |
| `must be owner of table objects` on `0010_storage.sql` | The pooler role cannot own storage policies. Paste that one file into the dashboard SQL editor, then re-run `npm run db:push:seed`. |
| Every list is empty after login | The seed did not run. Check step 3's output for a `FAILED` line. |
| `Invalid login credentials` on a demo account | The demo seed did not complete. Re-run `npm run seed:demo -- --confirm-remote` with `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` set. |
| Registering a new account hangs on "check your inbox", and the link never arrives | Step 4 — e-mail confirmation is still on. The address is unconfirmed, so sign-in reports it and offers a new link. |
| Registering returns "we could not send the confirmation email … no account was created" | Step 4, and the project's hourly mail quota is now spent. Switching **Confirm email** off fixes it immediately; waiting an hour only buys two more attempts. |
| A password you know is correct is rejected at sign-in | If the message says the address is unconfirmed, that is step 4. If it says the email and password do not match, it really is one of those two — by design, the form will not say which. |

## Deleting it afterwards

The project is disposable. Dashboard → Project Settings → General → **Delete
project** removes the database, the auth users and the storage buckets.
