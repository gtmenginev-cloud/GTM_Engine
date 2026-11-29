-- KPI panel numbers must match these SQL counts over events (BUILD_PLAN Phase 3).
select kind,
       count(*) filter (where (data->>'baseline')::boolean is true) as baseline,
       count(*) filter (where (data->>'baseline')::boolean is not true) as current
from public.events where kind like 'kpi.%' group by kind order by kind;
