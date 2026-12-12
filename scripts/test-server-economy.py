#!/usr/bin/env python3
"""Run the economy migration in a disposable PostgreSQL 17 container."""
import concurrent.futures
import json
import pathlib
import subprocess
import time
import uuid

ROOT = pathlib.Path(__file__).resolve().parent.parent
MIGRATION = ROOT / "supabase/migrations/20261128180000_server_authoritative_economy.sql"
CONTAINER = f"fraktum-economy-test-{uuid.uuid4().hex[:12]}"
USER_A = str(uuid.uuid4())
USER_B = str(uuid.uuid4())


def psql(sql, expected_error=None, app=None):
    command = ["docker", "exec", "-i"]
    if app:
        command += ["-e", f"PGAPPNAME={app}"]
    command += [CONTAINER, "psql", "-U", "postgres", "-Atq", "-v", "ON_ERROR_STOP=1"]
    result = subprocess.run(command, input=sql, capture_output=True, text=True, timeout=35)
    if expected_error:
        assert result.returncode != 0 and expected_error in result.stderr, result
        return result.stderr
    assert result.returncode == 0, result.stderr
    return result.stdout.strip()


def as_user(user, sql):
    return f"set role authenticated; set request.jwt.claim.sub = '{user}';\n{sql}"


def rpc(user, call, error=None, app=None):
    raw = psql(as_user(user, f"select public.fraktum_economy({call});"), error, app)
    return raw if error else json.loads(raw)


def uuid_sql():
    return f"'{uuid.uuid4()}'"


def report(name):
    print(f"PASS {name}", flush=True)


def test():
    psql("""
    create role anon;
    create role authenticated;
    create role service_role;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql stable
      as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table public.game_saves (user_id uuid primary key, save_data jsonb);
    grant select, insert, update, delete on public.game_saves to authenticated;
    """)
    psql(f"insert into auth.users values ('{USER_A}'), ('{USER_B}');")
    psql(MIGRATION.read_text())
    rpc(USER_A, "'state'", "ECONOMY_DISABLED")
    psql(as_user(USER_A, "update fraktum_econ.control set enabled=true"), "permission denied")
    psql("update fraktum_econ.control set enabled=true")
    report("server remains closed until an explicit operator cutover")
    assert rpc(USER_A, "'state'")["state"]["coins"] == 300
    rpc(USER_B, "'state'")

    # Two distinct requests compete for funds sufficient for exactly one.
    psql(f"update fraktum_econ.accounts set coins=80 where user_id='{USER_A}'")
    purchases = [f"'buy_pack', 'normal', {uuid_sql()}" for _ in range(2)]

    def buy(call):
        raw = psql(as_user(USER_A, f"""
        do $$ declare receipt jsonb;
        begin
          receipt := public.fraktum_economy({call});
          raise notice 'receipt: %', receipt;
        exception when raise_exception then
          if sqlerrm <> 'INSUFFICIENT_COINS' then raise; end if;
        end $$;
        select exists (select 1 where (public.fraktum_economy('state')->'state'->>'coins')::int < 0);
        """))
        assert raw == "f"

    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        list(pool.map(buy, purchases))
    current = rpc(USER_A, "'state'")["state"]
    assert current["coins"] == 0 and len(current["packs"]) == 1
    assert psql(f"select count(*) from fraktum_econ.ledger where owner_id='{USER_A}' and operation='buy_pack'") == "1"
    report("concurrent purchases with insufficient combined balance")

    pack = current["packs"][0]["id"]
    rpc(USER_B, f"'open_pack', p_id => '{pack}'", "PACK_NOT_AVAILABLE")
    report("foreign pack ownership")
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        replies = list(pool.map(lambda _: rpc(USER_A, f"'open_pack', p_id => '{pack}'"), range(2)))
    cards = replies[0]["result"]["cards"]
    assert replies[0]["result"] == replies[1]["result"]
    assert len({card["base_id"] for card in cards}) == len(cards) == len(replies[1]["state"]["cards"]) == 5
    assert not replies[1]["state"]["packs"]
    report("concurrent opening and receipt replay")

    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        claims = list(pool.map(lambda _: rpc(USER_A, "'claim_pass', p_level => 1"), range(2)))
    assert claims[0]["result"] == claims[1]["result"]
    assert claims[0]["state"]["coins"] == claims[1]["state"]["coins"] == 100
    rpc(USER_A, "'claim_pass', p_level => 30", "PASS_LEVEL_LOCKED")
    report("concurrent duplicate Pass claim and eligibility")

    before = int(psql("select last_serial from fraktum_econ.serial_counters where base_id='ice'"))
    with concurrent.futures.ThreadPoolExecutor(2) as pool:
        minted = list(pool.map(lambda user: json.loads(psql(
            f"select fraktum_econ.mint('{user}', 'ice', 'test')"
        )), [USER_A, USER_B]))
    assert {card["serial"] for card in minted} == {before + 1, before + 2}
    assert len({card["id"] for card in minted}) == 2
    assert len({card["serial_label"] for card in minted}) == 2
    psql(f"update fraktum_econ.card_instances set serial=99999 where id='{minted[0]['id']}'", "IMMUTABLE_CARD_IDENTITY")
    report("concurrent global serial issue and immutability")

    # The caller disconnects before COMMIT. PostgreSQL terminates that backend, rolling back the whole operation.
    lost = f"'buy_pack', 'normal', {uuid_sql()}"
    app = f"fraktum-test-drop-{uuid.uuid4().hex[:8]}"
    with concurrent.futures.ThreadPoolExecutor(1) as pool:
        waiter = pool.submit(psql, as_user(USER_B, f"""
        begin; select public.fraktum_economy({lost});
        select pg_sleep(20); commit;
        """), "terminating connection", app)
        for _ in range(100):
            active = psql(f"""
            select pg_terminate_backend(pid) from pg_stat_activity
            where application_name='{app}' and wait_event='PgSleep'
            """)
            if active == "t":
                break
            time.sleep(0.05)
        else:
            raise AssertionError("Test backend never reached the simulated drop")
        waiter.result()
    assert rpc(USER_B, "'state'")["state"]["coins"] == 300
    first = rpc(USER_B, lost)
    replay = rpc(USER_B, lost)
    assert first["state"]["coins"] == replay["state"]["coins"] == 220
    assert first["result"] == replay["result"] and len(replay["state"]["packs"]) == 1
    psql(as_user(USER_B, f"select public.fraktum_economy({lost.replace('normal', 'ice')})"), "IDEMPOTENCY_CONFLICT")
    report("lost connection before commit and replay after a lost response")

    psql(as_user(USER_B, "update fraktum_econ.accounts set premium=99999"), "permission denied")
    psql(as_user(USER_B, "insert into public.game_saves values (gen_random_uuid(), '{}')"), "permission denied")
    psql(as_user(USER_B, f"select public.fraktum_record_verified_match('{USER_B}', {uuid_sql()}, 'win')"), "permission denied")
    psql("set role anon; select public.fraktum_economy('state')", "permission denied")
    rpc(USER_B, f"'state', p_expected_user => '{USER_A}'", "AUTH_CHANGED")
    match = uuid_sql()
    for _ in range(2):
        psql(f"set role service_role; select public.fraktum_record_verified_match('{USER_B}', {match}, 'win')")
    psql(f"set role service_role; select public.fraktum_record_verified_match('{USER_B}', {match}, 'loss')", "MATCH_RESULT_CONFLICT")
    assert rpc(USER_B, "'state'")["state"]["pass_xp"] == 120
    report("direct write RBAC, anonymous access, trusted reward and spoofed account")

    prefs = "public.fraktum_preferences"
    device_a = json.loads(psql(as_user(USER_A, f"select {prefs}(0, '{{\"deckIds\":[]}}')")))
    device_b = json.loads(psql(as_user(USER_A, f"select {prefs}()")))
    assert device_a["revision"] == device_b["revision"] == 1
    psql(as_user(USER_A, f"select {prefs}(1, '{{\"playerName\":\"new\"}}')"))
    psql(as_user(USER_A, f"select {prefs}(1, '{{\"playerName\":\"stale\"}}')"), "SAVE_CONFLICT")
    psql(as_user(USER_A, f"select {prefs}(2, '{{\"coins\":10000000}}')"), "INVALID_PREFERENCES")
    assert json.loads(psql(as_user(USER_A, f"select {prefs}()")))["data"] == {"playerName": "new"}
    assert json.loads(psql(as_user(USER_B, f"select {prefs}()")))["revision"] == 0
    report("two devices, stale revision and economic payload rejection")

    # Force the disc branch in this disposable transaction only. Tests below read the committed production contract.
    psql(f"""
    begin;
    update fraktum_econ.accounts set pass_xp=1100 where user_id='{USER_A}';
    create or replace function fraktum_econ.roll(p_bound integer) returns integer
      language sql volatile set search_path='' as $$ select  CASE WHEN p_bound = 100 THEN 99 ELSE 0 END $$;
    set role authenticated;
    set request.jwt.claim.sub='{USER_A}';
    select public.fraktum_economy('claim_pass', p_level=>12);
    commit;
    """)
    first = rpc(USER_A, "'state'")["state"]
    second = rpc(USER_A, "'state'")["state"]
    assert first["discs"] == second["discs"] == [1]
    assert first["claims"]["12"]["chestDrop"] == second["claims"]["12"]["chestDrop"] == {"kind": "disc", "discId": 1}
    assert rpc(USER_A, "'claim_pass', p_level=>12")["state"]["discs"] == [1]
    report("chest outcome and unique music disc survive independent sessions")


if __name__ == "__main__":
    subprocess.run(
        ["docker", "run", "-d", "--rm", "--network", "none", "--name", CONTAINER,
         "-e", "POSTGRES_HOST_AUTH_METHOD=trust", "postgres:17"],
        stdout=subprocess.DEVNULL, check=True, timeout=90,
    )
    try:
        for _ in range(100):
            ready = subprocess.run(
                ["docker", "exec", CONTAINER, "psql", "-U", "postgres", "-Atqc", "select 1"],
                stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=5,
            )
            if ready.returncode == 0:
                break
            time.sleep(0.1)
        else:
            raise RuntimeError("PostgreSQL did not start")
        test()
    finally:
        subprocess.run(["docker", "stop", "-t", "1", CONTAINER], stdout=subprocess.DEVNULL, check=True)
