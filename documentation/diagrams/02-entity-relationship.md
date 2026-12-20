# Database Entity-Relationship Diagram

Schema defined in `database/migrations/0002_profiles.sql` through `0007_reviews_messaging_notifications.sql`.

```mermaid
erDiagram
    PROFILES ||--o| PATIENTS : "1:1 patient role"
    PROFILES ||--o| DOCTORS : "1:1 doctor role"
    PROFILES ||--o{ NOTIFICATIONS : "receives"
    PATIENTS ||--o{ EMERGENCY_CONTACTS : "has"
    SPECIALTIES ||--o{ DOCTORS : "categorizes"
    DOCTORS ||--o{ DOCTOR_CREDENTIALS : "uploads"
    DOCTORS ||--o{ DOCTOR_HOSPITALS : "practices at"
    HOSPITALS ||--o{ DOCTOR_HOSPITALS : "hosts"
    DOCTORS ||--o{ DOCTOR_AVAILABILITY : "defines weekly"
    DOCTORS ||--o{ AVAILABILITY_EXCEPTIONS : "blocks dates"
    DOCTORS ||--o{ AVAILABILITY_SLOTS : "publishes"
    DOCTOR_AVAILABILITY ||--o{ AVAILABILITY_SLOTS : "generates"
    PATIENTS ||--o{ APPOINTMENTS : "books"
    DOCTORS ||--o{ APPOINTMENTS : "serves"
    AVAILABILITY_SLOTS ||--o| APPOINTMENTS : "reserves"
    APPOINTMENTS ||--o| REVIEWS : "reviewed once"
    APPOINTMENTS ||--o| VIDEO_CONSULTATIONS : "hosts video room"
    PATIENTS ||--o{ CONVERSATIONS : "participates"
    DOCTORS ||--o{ CONVERSATIONS : "participates"
    CONVERSATIONS ||--o{ MESSAGES : "contains"

    PROFILES {
        uuid id PK
        user_role role
        text full_name
        text email
        account_status account_status
        boolean email_verified
    }

    PATIENTS {
        uuid id PK
        date date_of_birth
        text blood_group
        double latitude
        double longitude
    }

    DOCTORS {
        uuid id PK
        uuid specialty_id FK
        text registration_number
        numeric consultation_fee
        boolean offers_video
        verification_status verification_status
        numeric rating_average
        integer rating_count
    }

    HOSPITALS {
        uuid id PK
        text name
        hospital_type type
        double latitude
        double longitude
        boolean has_emergency
        boolean emergency_verified
        boolean is_active
    }

    AVAILABILITY_SLOTS {
        uuid id PK
        uuid doctor_id FK
        timestamptz starts_at
        timestamptz ends_at
        slot_status status
        uuid appointment_id FK
    }

    APPOINTMENTS {
        uuid id PK
        uuid patient_id FK
        uuid doctor_id FK
        uuid slot_id FK
        consultation_type consultation_type
        appointment_status status
        timestamptz scheduled_start
        timestamptz scheduled_end
        numeric fee_amount
    }

    REVIEWS {
        uuid id PK
        uuid appointment_id FK
        uuid patient_id FK
        uuid doctor_id FK
        smallint rating
        boolean is_hidden
    }

    CONVERSATIONS {
        uuid id PK
        uuid patient_id FK
        uuid doctor_id FK
        timestamptz last_message_at
    }

    MESSAGES {
        uuid id PK
        uuid conversation_id FK
        uuid sender_id FK
        text body
        timestamptz read_at
    }

    VIDEO_CONSULTATIONS {
        uuid id PK
        uuid appointment_id FK
        text room_name
        video_provider provider
        integer duration_seconds
    }
```
