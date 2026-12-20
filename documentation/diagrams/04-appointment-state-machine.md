# Appointment Lifecycle State Machine

Enforced at the PostgreSQL trigger layer by `guard_appointment_status()` and `sync_slot_with_appointment()` (`database/migrations/0005_appointments.sql`).

```mermaid
stateDiagram-v2
    [*] --> pending : "book_appointment() [slot -> booked]"

    pending --> confirmed : "Doctor confirms [sets confirmed_at]"
    pending --> rejected : "Doctor rejects with reason [releases slot -> open]"
    pending --> cancelled : "Patient/Doctor cancels [releases slot -> open]"

    confirmed --> completed : "Doctor marks completed [sets completed_at, enables review]"
    confirmed --> cancelled : "Patient/Doctor cancels [releases slot -> open]"
    confirmed --> no_show : "Doctor marks no-show [slot stays booked]"

    completed --> [*]
    rejected --> [*]
    cancelled --> [*]
    no_show --> [*]
```
