# Concurrency-Safe Appointment Booking Sequence

Shows how `book_appointment()` (`database/migrations/0006_booking_functions.sql`) prevents double-booking across two simultaneous requests for the same slot.

```mermaid
sequenceDiagram
    actor P1 as "Patient 1"
    actor P2 as "Patient 2"
    participant UI as "BookingWizard + Server Action"
    participant DB as "PostgreSQL (book_appointment RPC)"

    P1->>UI: Select slot & submit booking
    P2->>UI: Select same slot & submit booking
    UI->>DB: Call book_appointment(doctorId, startsAt, type) [Tx 1]
    UI->>DB: Call book_appointment(doctorId, startsAt, type) [Tx 2]

    Note over DB: Tx 1 & Tx 2 verify active patient & verified doctor
    DB->>DB: Tx 1: ensure_slots_for_date()
    DB->>DB: Tx 1: SELECT ... FROM availability_slots FOR UPDATE (Lock acquired)
    DB->>DB: Tx 2: SELECT ... FROM availability_slots FOR UPDATE (Blocks waiting for Tx 1)

    DB->>DB: Tx 1: Verify slot.status = 'open'
    DB->>DB: Tx 1: INSERT INTO appointments (status = 'pending')
    Note over DB: GiST EXCLUDE constraint checks [scheduled_start, scheduled_end)
    DB->>DB: Tx 1: Trigger sync_slot_with_appointment -> slot.status = 'booked'
    DB->>DB: Tx 1: INSERT notification for doctor & COMMIT
    DB-->>P1: 200 OK (Appointment created)

    Note over DB: Tx 2 unblocks after Tx 1 commits
    DB->>DB: Tx 2: Inspects locked row -> slot.status = 'booked'
    DB-->>P2: Error (unique_violation: "Sorry, that slot has just been taken")
```
