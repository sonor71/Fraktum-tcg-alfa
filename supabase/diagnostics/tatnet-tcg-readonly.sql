-- FRAKTUM TCG / этап 1: инвентаризация целевой базы TatNet Supabase.
-- Запускать только в проекте общей авторизации Fraktum Launcher
-- после проверки его имени в панели TatNet. Это один SELECT по pg_catalog.
-- Не читает строки игроков, значения токенов, пароли или ключи.
-- Не создаёт объекты и не меняет данные, политики, grants или публикации.
-- Результат: один JSON-объект. Наличие объекта не доказывает безопасность RLS
-- или корректность RPC; затем нужны тесты с двумя тестовыми аккаунтами.
--
-- Источники списка: src/services/{fraktumCloudSync,onlineMatchmaking,
-- onlineMatchActions,triadRooms}.ts в основной ветке Fraktum-tcg-alfa.
-- lit_profiles — прежняя необязательная зависимость; не переносить автоматически.
-- triad_* — отдельно от основного матча 1x1.
WITH expected_tables (table_name, purpose, required_columns) AS (
  VALUES
    ('profiles', 'launcher_identity', ARRAY['id','display_name','avatar_url']::text[]),
    ('game_profiles', 'game_identity', ARRAY['user_id','display_name','avatar_url','updated_at']),
    ('game_saves', 'legacy_cloud_save', ARRAY['user_id','revision','save_data','updated_at']),
    ('online_match_rooms', 'match_1v1', ARRAY['id','status','seed','player_a_user_id','player_b_user_id','player_a_snapshot','player_b_snapshot','player_a_ready','player_b_ready','match_state','last_action','winner','invite_code','created_at','updated_at']),
    ('online_match_events', 'match_1v1', ARRAY['id','room_id','actor_user_id','actor_seat','action','client_action_id','created_at']),
    ('triad_rooms', 'triad_optional', ARRAY['id','invite_code','seed','status','player_a','player_b','player_c','snapshot_a','snapshot_b','snapshot_c','created_at']),
    ('triad_match_events', 'triad_optional', ARRAY['id','room_id','actor','actor_user_id','action','client_action_id']),
    ('lit_profiles', 'legacy_literature_dependency_optional', ARRAY['id','username','nickname','first_name','last_name','account_role','author_verified','avatar_path'])
),
expected_rpcs (function_name, purpose, required_argument_names) AS (
  VALUES
    ('create_friend_match','match_1v1',ARRAY['player_snapshot']::text[]),
    ('join_friend_match','match_1v1',ARRAY['invite_code','player_snapshot']),
    ('join_online_matchmaking','match_1v1',ARRAY['player_snapshot']),
    ('cancel_online_matchmaking','match_1v1',ARRAY['room_id']),
    ('finish_online_match','match_1v1',ARRAY['room_id','winner_value']),
    ('create_triad_room','triad_optional',ARRAY['p_snapshot']),
    ('join_triad_room','triad_optional',ARRAY['p_code','p_snapshot']),
    ('triad_send_action','triad_optional',ARRAY['p_room_id','p_action','p_client_action_id'])
),
table_report AS (
  SELECT e.table_name, e.purpose,
    c.oid IS NOT NULL AS present,
    c.relkind AS relation_kind,
    c.relrowsecurity AS rls_enabled,
    c.relforcerowsecurity AS force_rls,
    ARRAY(
      SELECT required_col
      FROM unnest(e.required_columns) AS required(required_col)
      WHERE NOT EXISTS (
        SELECT 1 FROM pg_catalog.pg_attribute a
        WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
          AND a.attname=required_col
      )
      ORDER BY required_col
    ) AS missing_columns,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('name',a.attname,'type',pg_catalog.format_type(a.atttypid,a.atttypmod),'not_null',a.attnotnull) ORDER BY a.attnum)
      FROM pg_catalog.pg_attribute a
      WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped
    ),'[]'::jsonb) AS columns,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object('name',p.policyname,'command',p.cmd,'roles',p.roles,'permissive',p.permissive) ORDER BY p.policyname)
      FROM pg_catalog.pg_policies p
      WHERE p.schemaname='public' AND p.tablename=e.table_name
    ),'[]'::jsonb) AS policies,
    EXISTS (
      SELECT 1 FROM pg_catalog.pg_publication_tables p
      WHERE p.pubname='supabase_realtime' AND p.schemaname='public' AND p.tablename=e.table_name
    ) AS realtime_published
  FROM expected_tables e
  LEFT JOIN pg_catalog.pg_namespace n ON n.nspname='public'
  LEFT JOIN pg_catalog.pg_class c ON c.relnamespace=n.oid AND c.relname=e.table_name
    AND c.relkind IN ('r','p','v','m')
),
rpc_report AS (
  SELECT e.function_name,e.purpose,e.required_argument_names,
    EXISTS (
      SELECT 1 FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname=e.function_name AND p.prokind='f'
        AND e.required_argument_names <@ COALESCE(p.proargnames,ARRAY[]::text[])
    ) AS expected_argument_names_present,
    COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'arguments',pg_catalog.pg_get_function_identity_arguments(p.oid),
        'security_definer',p.prosecdef,
        'authenticated_execute',CASE WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='authenticated') THEN pg_catalog.has_function_privilege('authenticated',p.oid,'EXECUTE') END,
        'anon_execute',CASE WHEN EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname='anon') THEN pg_catalog.has_function_privilege('anon',p.oid,'EXECUTE') END
      ) ORDER BY p.oid)
      FROM pg_catalog.pg_proc p
      JOIN pg_catalog.pg_namespace n ON n.oid=p.pronamespace
      WHERE n.nspname='public' AND p.proname=e.function_name AND p.prokind='f'
    ),'[]'::jsonb) AS overloads
  FROM expected_rpcs e
)
SELECT jsonb_build_object(
  'database',current_database(),
  'postgres_version',current_setting('server_version'),
  'transaction_read_only',current_setting('transaction_read_only'),
  'auth_users_exists',to_regclass('auth.users') IS NOT NULL,
  'storage_buckets_exists',to_regclass('storage.buckets') IS NOT NULL,
  'supabase_realtime_exists',EXISTS (SELECT 1 FROM pg_catalog.pg_publication WHERE pubname='supabase_realtime'),
  'tables',(SELECT jsonb_agg(to_jsonb(t) ORDER BY t.purpose,t.table_name) FROM table_report t),
  'rpcs',(SELECT jsonb_agg(to_jsonb(r) ORDER BY r.purpose,r.function_name) FROM rpc_report r)
) AS fraktum_tcg_tatnet_audit;
