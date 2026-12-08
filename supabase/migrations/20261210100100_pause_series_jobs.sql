-- Pause our scheduled series jobs while the database recovers (they start Edge Functions that
-- query the catalogue). Turn them back on at night with:
--   select cron.alter_job(jobid, active := true) from cron.job where jobname in (...the names below...);
select cron.alter_job(jobid, active := false)
from cron.job
where jobname in ('series-misses-weekly', 'series-coverage-weekly', 'series-gaps-daily',
                  'series-new-releases-daily', 'series-hardcover-daily');
