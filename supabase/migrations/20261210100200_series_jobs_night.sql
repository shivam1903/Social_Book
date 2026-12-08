-- Series upkeep back on, at night in India (IST = UTC+5:30) and in light runs, after the
-- 2026-12-08 outage. The series-maintenance function now runs at most 60 s, adds at most 15
-- books, compares at most 20 series with Hardcover, adds books only under 420 MB (lookups still
-- run), and skips a run while another series job is still running (maintenance_runs.running_until).
--   series-gaps-daily          02:00 IST daily
--   series-hardcover-daily     02:30 IST daily
--   series-new-releases-daily  03:00 IST daily
--   series-coverage-weekly     03:30 IST Sunday (SQL only, 60 s statement limit)
--   series-misses-weekly       04:00 IST Sunday

alter table public.maintenance_runs add column if not exists running_until timestamptz;

select cron.alter_job(jobid, schedule := '30 20 * * *', active := true)
  from cron.job where jobname = 'series-gaps-daily';
select cron.alter_job(jobid, schedule := '0 21 * * *', active := true)
  from cron.job where jobname = 'series-hardcover-daily';
select cron.alter_job(jobid, schedule := '30 21 * * *', active := true)
  from cron.job where jobname = 'series-new-releases-daily';
select cron.alter_job(jobid, schedule := '0 22 * * 6', active := true,
                      command := $job$ set statement_timeout = '60s'; select public.refresh_series_coverage() $job$)
  from cron.job where jobname = 'series-coverage-weekly';
select cron.alter_job(jobid, schedule := '30 22 * * 6', active := true)
  from cron.job where jobname = 'series-misses-weekly';
