-- Read only. Replace YYYY-MM-DD with the UTC date of the approved test.
-- A missing or ambiguous match must never expose a candidate ID.
WITH run(day) AS (VALUES ('YYYY-MM-DD')),
     scenarios(label) AS (VALUES ('A'), ('B'))
SELECT s.label AS scenario, COUNT(l.id) AS matches,
       CASE WHEN COUNT(l.id) = 1 THEN MIN(l.id) END AS lead_id,
       CASE WHEN COUNT(l.id) = 1 THEN MIN(l.created_at) END AS received_utc
FROM scenarios AS s CROSS JOIN run AS r
LEFT JOIN leads AS l
  ON l.created_at >= datetime(r.day)
 AND l.created_at < datetime(r.day, '+1 day')
 AND l.name = 'QA RUBIKON ' || s.label
 AND CASE WHEN json_valid(l.details) THEN json_extract(l.details, '$.comment') END
     = 'QA RUBIKON — тест, не телефонувати. Перевірка ' || s.label || ' від ' || strftime('%d.%m.%Y', r.day) || '.'
GROUP BY s.label
ORDER BY s.label;
