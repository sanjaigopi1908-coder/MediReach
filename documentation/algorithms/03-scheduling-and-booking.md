# Algorithms 4, 5 & 6 — Availability, Slot Allocation & Conflict Detection

**Implementation:** `src/lib/algorithms/scheduling.ts` and `database/migrations/0004_availability.sql`, `0005_appointments.sql`, `0006_booking_functions.sql`  
**Unit tests:** `tests/unit/scheduling.test.ts`, `tests/unit/booking.test.ts`

## Algorithm 6 — Conflict Detection (`intervalsOverlap` & `hasConflict`)

MediReach models every slot and appointment as a **half-open interval** $[start, end)$ in both TypeScript and PostgreSQL (`tstzrange(scheduled_start, scheduled_end, '[)')`). Back-to-back appointments (e.g. `10:00–10:30` and `10:30–11:00`) do not collide.

$$\text{overlap}(A, B) \iff A.\text{start} < B.\text{end} \;\land\; B.\text{start} < A.\text{end}$$

- `hasConflict` only checks appointments whose status holds the slot (`'pending'`, `'confirmed'`). Terminal appointments (`'cancelled'`, `'rejected'`, `'completed'`, `'no_show'`) release their slot.
- **Complexity:** $O(1)$ per interval pair; $O(A)$ over a doctor's appointments for the day.

## Algorithm 4 — Doctor Availability Checking (`getRulesForDate`, `isDoctorWorkingOn`)

1. Checks `availability_exceptions` for a full-day exception (`isFullDay === true`) on `YYYY-MM-DD`; if present, returns `[]`.
2. Filters `doctor_availability` rules where `isActive === true`, `weekday === date.getDay()`, and `consultationType` is compatible (`'both'` or matching type).

## Algorithm 5 — Slot Allocation (`generateSlotsForDate` & `findNextAvailableSlot`)

```mermaid
flowchart TD
    A["Input: date, rules, exceptions, appointments, now, leadTimeMinutes"] --> B["getRulesForDate(date)"]
    B --> C{"Any active rules?"}
    C -- "No (or full-day leave)" --> D["Return empty slot list"]
    C -- "Yes" --> E["Iterate cursor from startTime to endTime - slotDuration"]
    E --> F{"slotStart < now + leadTime?"}
    F -- "Yes" --> G["unavailableReason = 'past'"]
    F -- "No" --> H{"Overlaps rule break?"}
    H -- "Yes" --> I["unavailableReason = 'break'"]
    H -- "No" --> J{"Overlaps partial exception?"}
    J -- "Yes" --> K["unavailableReason = 'blocked'"]
    J -- "No" --> L{"hasConflict with pending/confirmed?"}
    L -- "Yes" --> M["unavailableReason = 'booked'"]
    L -- "No" --> N["isAvailable = true"]
    G & I & K & M & N --> O["Deduplicate by start time (prefer available) & sort ascending"]
```

- **Complexity:** $O(R \cdot S + S \cdot A)$ where $R$ is rules for the day, $S$ is slots generated, and $A$ is existing appointments.

## Server-Side Concurrency Control (`book_appointment`)

1. `UNIQUE (doctor_id, starts_at)` on `availability_slots` guarantees one inventory row per slot.
2. `SELECT ... FOR UPDATE` inside `book_appointment()` serializes concurrent requests for the same slot; the second request blocks until the first commits, then sees `status = 'booked'`.
3. GiST exclusion constraints (`appointments_no_doctor_overlap` and `appointments_no_patient_overlap`) enforce non-overlapping `[scheduled_start, scheduled_end)` ranges for `pending`/`confirmed` appointments at the PostgreSQL storage layer.
