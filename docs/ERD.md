# Entity-relationship diagram (Phase 0 tables)

Canonical schema: `services/api/alembic/versions/0001_initial.py`. Remaining Section 9 tables are added
in the phases that need them.

```mermaid
erDiagram
    users ||--o| user_preferences : has
    users ||--o{ consents : grants
    users ||--o{ sessions : starts
    sign_languages ||--o{ signs : contains
    sign_languages ||--o{ sessions : "output language"
    sign_languages ||--o{ user_preferences : prefers
    signs ||--o{ sign_clips : "animated by"
    sessions ||--o{ transcripts : produces
    transcripts ||--o{ sign_scripts : "translated to"

    users {
        uuid id PK
        string email "nullable, unique"
        string display_name
        string auth_provider
        enum role "user|reviewer|admin|developer"
        string locale
        timestamptz deleted_at
    }
    user_preferences {
        uuid user_id PK
        int sign_language_id FK
        int caption_font_size
        float avatar_speed "0.5-1.5"
        jsonb avatar_position
        bool private_mode
        string ui_language "en|ur|ps"
    }
    consents {
        uuid id PK
        uuid user_id FK
        enum type "mic|camera|recording|data_improvement|analytics"
        bool granted
        string version
        timestamptz revoked_at
    }
    sign_languages {
        int id PK
        string code "ASL, PSL"
        string fingerspelling_set
    }
    signs {
        string id PK "e.g. psl_00026"
        int sign_language_id FK
        string gloss
        string lemma
        enum status "draft|in_review|validated|deprecated"
        vector embedding "768, HNSW"
    }
    sign_clips {
        uuid id PK
        string sign_id FK
        string avatar_rig_version
        string storage_key
        int duration_ms
    }
    sessions {
        uuid id PK
        uuid user_id FK
        enum mode "video|call|ar|counter|upload"
        jsonb model_versions
    }
    transcripts {
        uuid id PK
        uuid session_id FK
        int t_start_ms
        text text
    }
    sign_scripts {
        uuid id PK
        uuid transcript_id FK
        jsonb script "GIN"
        string rules_version
    }
    feature_flags {
        string key PK
        bool enabled
        int rollout_percent
        jsonb audience
    }
    media_cache {
        uuid id PK
        string fingerprint UK
    }
    audit_log {
        int id PK
        string action
        jsonb meta
    }
```
