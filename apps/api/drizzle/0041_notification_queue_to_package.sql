-- Moves the still-pending jobs of the old in-app queue into the package queue (notification.queue_jobs, created by the notification module migrations that run first).
-- The old table is kept (additive only); nothing reads it anymore and it can be dropped in a later migration with a rollback plan.
-- A job enqueued into the old table by a not-yet-restarted instance after this runs is covered by the stuck-delivery sweep (queued delivery without a pending job, after 10 minutes).
INSERT INTO "notification"."queue_jobs" ("delivery_id", "notification_id", "company_id", "channel", "attempt", "status", "run_at", "claims", "created_at", "updated_at")
SELECT "delivery_id", "notification_id", "company_id", "channel", "attempt", 'pending', "run_at", 0, "created_at", now()
FROM "notification_queue_jobs"
WHERE "status" = 'pending'
ON CONFLICT ("delivery_id", "attempt") DO NOTHING;
