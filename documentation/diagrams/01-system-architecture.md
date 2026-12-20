# System Architecture

MediReach follows a three-tier client–server architecture where PostgreSQL (with Row Level Security and `SECURITY DEFINER` RPCs) is the sole security authority.

```mermaid
flowchart LR
    subgraph Client["Tier 1: Presentation (Browser / PWA)"]
        PublicUI["Public Routes ((public): /, /doctors, /hospitals, /emergency)"]
        AuthUI["Auth & Booking (/login, /register, /book/[doctorId])"]
        RolePortals["Portals ((patient), (doctor), (admin), (app))"]
        GeoWebRTC["Browser Geolocation & WebRTC getUserMedia"]
    end

    subgraph AppServer["Tier 2: Application (Next.js 16 App Router)"]
        MW["Middleware (src/middleware.ts - session refresh)"]
        SC["Server Components & Route Handlers"]
        SA["Server Actions (src/services/*.actions.ts)"]
        Algo["Pure Algorithms & Zod Schemas (src/lib/)"]
    end

    subgraph DataTier["Tier 3: Data Authority (Supabase)"]
        Auth["Supabase Auth (auth.users + triggers)"]
        PG["PostgreSQL 15+ (RLS Policies, GiST EXCLUDE, RPCs)"]
        Storage["Storage Buckets (avatars, private doctor-credentials)"]
        RT["Supabase Realtime (messaging & notifications)"]
    end

    Client -->|"HTTPS / Cookies"| MW
    MW --> SC
    Client -->|"Server Actions"| SA
    SC --> Algo
    SA --> Algo
    SC -->|"Anon Key + User Session (RLS)"| PG
    SA -->|"User Session RPCs / Admin Client"| PG
    SA --> Auth
    SA --> Storage
    RolePortals <-->|"WebSocket"| RT
```
