# Deploying MediReach to `*.web.app`

This puts the application on `https://<project-id>.web.app` with every server
feature working: middleware, the nine Server Action modules, per-request
Supabase auth, and PPR streaming.

Steps marked **[you]** need a browser and a Google account, and cannot be
scripted.

---

## Why it is two services, not one

Firebase Hosting on its own serves **static files**. MediReach cannot be
statically exported — it has `src/middleware.ts`, nine `'use server'` modules,
per-request Supabase auth, and `cacheComponents`/PPR turned on. All of that
needs a running Node server.

Firebase used to bridge that gap with a "web frameworks" Hosting integration
that deployed Next.js SSR to Cloud Functions behind `web.app`. That door is
shut: Firebase's own docs now say *"new participation in the Hosting frameworks
experiment has been closed permanently"* for Next.js developers, and point to
App Hosting instead.

App Hosting would work, but it serves on `backend--project.region.hosted.app`,
not `web.app`, and its Next.js adapter is only documented through **15.2.x**
while this project is on **16.5.3**.

So the layout is:

```
browser → Firebase Hosting  (<project-id>.web.app, TLS, CDN, public/ assets)
              └── rewrite ** → Cloud Run (the Next.js server, container)
                                   └── Supabase
```

Hosting keeps the domain, the certificate and the CDN. Cloud Run runs the app.

---

## 0. Prerequisites

Install both CLIs — neither is currently on this machine:

```powershell
npm install -g firebase-tools
```

Google Cloud CLI: download the installer from
<https://cloud.google.com/sdk/docs/install#windows>, then:

```powershell
gcloud --version
firebase --version
```

Docker is **not** needed. Cloud Build builds the image remotely.

---

## 1. Create the Firebase project **[you]**

1. <https://console.firebase.google.com> → **Create a project**.
2. Pick a project ID. It becomes your URL, so `medireach` gives
   `medireach.web.app`. The ID is global and permanent — if it is taken, try
   `medireach-app`, `medireach-health`, etc. **Write down what you chose.**
3. Google Analytics is optional; skip it.
4. **Upgrade to the Blaze plan.** Gear icon → **Usage and billing** → **Details
   and settings** → **Modify plan** → Blaze. This requires a card.

   Blaze is not optional: Cloud Run and Cloud Build do not exist on the free
   Spark plan. Cloud Run's free tier (2M requests/month) covers a project of
   this size, and `--min-instances 0` means it scales to zero and costs nothing
   while idle. Set a budget alert on the billing account to be safe.

## 2. Sign both CLIs in

```powershell
firebase login
gcloud auth login
gcloud config set project <project-id>
gcloud services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com
firebase use --add
```

`firebase use --add` writes `.firebaserc`, which is how `firebase deploy` knows
which project it is talking to.

## 3. Point the app at its real URL

In `.env.local`, change:

```
NEXT_PUBLIC_SITE_URL=https://<project-id>.web.app
```

This matters more than it looks. `NEXT_PUBLIC_SITE_URL` is **compiled into the
browser bundle** and drives auth redirects and e-mail links — build it with
`localhost:3000` and every signed-in user is bounced to a machine that is not
the server. `npm run deploy` refuses to build while it still says localhost.

## 4. Tell Supabase about the new origin **[you]**

Supabase dashboard → **Authentication** → **URL Configuration**:

- **Site URL** → `https://<project-id>.web.app`
- **Redirect URLs** → add `https://<project-id>.web.app/**`

Without this, login completes at Supabase and then fails on the callback,
because `src/app/auth/callback/route.ts` redirects to an origin Supabase has not
been told to trust.

If you restricted the Google Maps browser key by HTTP referrer, add
`https://<project-id>.web.app/*` there too.

## 5. Check the service name matches

`firebase.json` rewrites to a Cloud Run service called `medireach` in
`asia-south1`. The deploy script creates it under that exact name. If you want a
different region, change it in **both** places or the rewrite returns 404:

- `firebase.json` → `hosting.rewrites[0].run.region`
- `scripts/deploy-firebase.mjs` → `REGION`

`asia-south1` (Mumbai) is the default here because it is nearest to the likely
users and to an `ap-south-1` Supabase project. Firebase documents
`us-west1`, `us-central1`, `us-east1`, `europe-west1` and `asia-east1` as
colocated with Hosting, so those shave a hop off the Hosting→Run leg at the cost
of a longer Run→Supabase leg. Either is fine; do not split the difference by
changing only one of the two files.

## 6. Deploy

```powershell
npm run deploy:dry   # prints the exact commands, runs nothing
npm run deploy       # the real thing
```

First run takes 5–10 minutes: Cloud Build has to pull the base image and do a
cold `npm ci`. Later runs are faster.

The URL is live at `https://<project-id>.web.app`.

---

## What the deploy actually does

`scripts/deploy-firebase.mjs` runs two commands.

**1. `gcloud run deploy medireach --source .`** uploads the repo to Cloud Build,
which sees the `Dockerfile` and builds the three-stage image, then rolls out a
new Cloud Run revision.

Before uploading, the script writes `.env.production` from the `NEXT_PUBLIC_*`
values in `.env.local`. This is the only reliable way to get them into the
build: Next **inlines** `NEXT_PUBLIC_*` into the browser bundle at build time,
and `gcloud run deploy --source` has no documented path from
`--set-build-env-vars` to a Dockerfile `ARG`. `.env.production` is loaded by
Next itself, which is specified behaviour.

`.env.local` wins over `.env.production` in Next's precedence order, so
generating it does not change what `npm run dev` sees.

**2. `firebase deploy --only hosting`** uploads `public/` to the CDN and
installs the `**` → Cloud Run rewrite.

### Where each secret lives

| | Where it goes | Why |
|---|---|---|
| `NEXT_PUBLIC_*` | `.env.production`, baked into the image | inlined into the browser bundle at build time; public by definition |
| `SUPABASE_SERVICE_ROLE_KEY` and other secrets | `--set-env-vars` on the Cloud Run service | never enters an image layer |

`.dockerignore` and `.gcloudignore` both exclude `.env.local`. The
`.gcloudignore` is load-bearing: without it, `gcloud` falls back to
`.gitignore`, whose blanket `.env*` rule would strip `.env.production` and
silently ship a bundle with no Supabase URL in it.

Verified on this machine: `.env.production` is picked up when `.env.local` is
absent, its values reach `.next/static/chunks`, and the service-role key appears
in neither the client bundle nor the standalone output.

---

## Limits worth knowing before you rely on them

**60-second request ceiling.** Firebase Hosting times out at 60s and returns
`504`, whatever Cloud Run is set to. The Run timeout is pinned to 60s to match,
so nothing can hang past a point Hosting would abandon anyway. Long operations
need a background job, not a longer request.

**Hosting buffers the response — measured, not guessed.** The container
streams: the direct Cloud Run URL returns `Transfer-Encoding: chunked` on
`/hospitals`. The same route through `medireach-a2e71.web.app` comes back with
`Content-Length: 118277` and no chunking, so Hosting's CDN collects the whole
response before sending it.

PPR still renders correctly — the page is complete and returns 200. What is lost
is the progressive paint: per the Next.js docs, without streaming responses are
"buffered and sent as a whole, which still works but loses the streaming
performance benefit." So this is a performance ceiling, not a bug, and it is the
price of the `web.app` domain.

If progressive rendering matters more than the domain, the direct Cloud Run URL
streams properly and can take a custom domain of its own. Firebase App Hosting
also serves Next.js from Cloud Run behind its own CDN, though on `*.hosted.app`
and with an adapter that does not yet list Next 16.

**Ingress must stay `all`.** Firebase rewrites to Cloud Run fail with
`403 Forbidden` if ingress is set to internal. The script sets `all`
explicitly; do not tighten it in the console.

**WebSockets.** Not documented for Hosting→Run rewrites. The consultation
feature's Supabase Realtime connections go **browser → Supabase directly**, not
through Hosting, so they are unaffected. A self-hosted WebRTC signalling path
through this origin would need checking.

**Cold starts.** `--min-instances 0` trades a 1–3s cold start for zero idle
cost. If that is too slow, `--min-instances 1` keeps one warm — and bills for it
continuously.

---

## Routine use

```powershell
npm run deploy        # code change: new container + hosting
npm run deploy:host   # firebase.json change only, skips the build
```

Rolling back:

```powershell
gcloud run revisions list --service medireach --region asia-south1
gcloud run services update-traffic medireach --region asia-south1 --to-revisions <revision>=100
firebase hosting:rollback
```

Logs and troubleshooting:

```powershell
gcloud run services logs tail medireach --region asia-south1
gcloud run services describe medireach --region asia-south1 --format="value(status.url)"
```

That last command gives the direct `*.run.app` URL. Hitting it bypasses Hosting
entirely, which is the fastest way to tell a container problem from a rewrite
problem.

| Symptom | Likely cause |
|---|---|
| `404` on every route | `serviceId`/`region` in `firebase.json` do not match the deployed service |
| `403 Forbidden` | Cloud Run ingress is not `all` |
| `504` after a minute | the 60s Hosting ceiling |
| Blank page, console errors about Supabase | built without `.env.production` — check `.gcloudignore` |
| Login loops back to the form | step 4 skipped, or `NEXT_PUBLIC_SITE_URL` still localhost |
