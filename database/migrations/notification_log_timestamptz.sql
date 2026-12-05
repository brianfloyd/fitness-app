-- sent_at was TIMESTAMP (no zone). Railway stores that as UTC wall time.
-- Convert to timestamptz so "already sent today" can use the profile timezone:
--   (sent_at AT TIME ZONE '<profile tz>')::date
-- For timestamptz, AT TIME ZONE converts the instant into that zone.
-- Existing naive values are interpreted as UTC, which matches CURRENT_TIMESTAMP on Railway.

DO $$
BEGIN
  IF EXISTS (
    SELECT 1
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND table_name = 'notification_log'
      AND column_name = 'sent_at'
      AND data_type = 'timestamp without time zone'
  ) THEN
    ALTER TABLE notification_log
      ALTER COLUMN sent_at TYPE TIMESTAMPTZ
      USING sent_at AT TIME ZONE 'UTC';
  END IF;
END $$;
