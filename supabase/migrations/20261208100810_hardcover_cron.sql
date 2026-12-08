-- Daily Hardcover sweep (each series is compared at most once a month, so most days do little).
select cron.schedule('series-hardcover-daily', '30 4 * * *', $job$
  select net.http_post(
    url := 'https://wmzxcghxqfsqvtxvlcqt.supabase.co/functions/v1/series-maintenance',
    body := '{"job":"hardcover"}'::jsonb,
    headers := '{"Content-Type":"application/json"}'::jsonb,
    timeout_milliseconds := 150000)
$job$);
