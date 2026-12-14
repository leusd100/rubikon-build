-- Read-only. Replace 0 with the last ID accounted for in the team's register.
-- Keep every lead, even if Telegram or the failure log itself was unavailable.
SELECT l.id AS lead_id, l.created_at AS received_utc, l.status,
       CASE WHEN EXISTS (
         SELECT 1 FROM lead_notify_failures AS f
         WHERE f.lead_id = l.id AND f.channel = 'telegram' AND f.retried_at IS NULL
       ) THEN 'check_telegram' ELSE 'verify_receipt' END AS follow_up
FROM leads AS l
WHERE l.id > 0
ORDER BY l.id
LIMIT 100;
