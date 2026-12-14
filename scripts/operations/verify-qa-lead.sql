-- Read-only. Substitute the numeric D1 ID of the authorized QA submission only.
-- The default cannot select a lead. Compare the returned key privately with GA4.
SELECT id AS lead_id, created_at AS received_utc, submission_id AS lead_submission_id
FROM leads
WHERE id = 0 AND id > 0;
