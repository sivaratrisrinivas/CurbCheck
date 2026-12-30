"""Look at what is loaded: are the rows whole, are the vectors real, and does search find sensible things?

Prints one line per check. In GitHub Actions each line is also a notice on the run.
"""
import os
import psycopg
from ingest import cloudflare, vector

# Failures these cars are widely known for. Reported as partial until everything is loaded.
CARS = [
    ("FORD", "FOCUS", 2014, "dual clutch transmission shudders and slips", "transmission|clutch"),
    ("BMW", "328I", 2013, "timing chain failure", "timing (chain|guide)"),
    ("NISSAN", "ALTIMA", 2013, "CVT transmission shakes and loses power", "transmission|cvt"),
    ("HYUNDAI", "SONATA", 2013, "engine knocking and seized, rod bearing failure", "engine|bearing|knock"),
    ("HONDA", "CR-V", 2018, "gas smell, fuel mixing into the engine oil", "oil|gas|fuel"),
]
QUERIES = ["sunroof shattered while driving", "car will not start, battery drains overnight", "brakes failed"]


def say(title, text):
    print(f"{title}: {text}")
    if os.environ.get("GITHUB_ACTIONS"):
        print(f"::notice title={title}::{text}".replace("\n", " "))


with psycopg.connect(os.environ["DATABASE_URL"]) as db:
    if not db.execute("select 1 from complaints limit 1").fetchone():
        raise SystemExit("Nothing is loaded yet.")
    one = lambda sql, *a: db.execute(sql, a).fetchone()
    n, vecs, agree, norm, distinct, lo, hi = one(
        """select count(*), count(vec), count(*) filter (where bits = binary_quantize(vec)::bit(256)),
                  avg(l2_norm(vec)), count(distinct bits), min(received)::text, max(received)::text from complaints""")
    size, note = one("select pg_size_pretty(pg_database_size(current_database())), obj_description('complaints'::regclass)")
    say("rows", f"{n:,} rows, {vecs:,} with vectors, {agree:,} whose signs match, {distinct:,} distinct, length {norm:.4f}, received {lo} to {hi}, {size}, {note}")
    embed = cloudflare()
    ask = lambda qs: ["[" + ",".join(f"{x:.5f}" for x in vector(v)) + "]" for v in embed([f"task: search result | query: {q}" for q in qs])[0]]
    for q, v in zip(QUERIES, ask(QUERIES)):
        rows = db.execute("select component, left(body, 90), round((1 - (vec <=> %s::halfvec))::numeric, 2) from complaints order by vec <=> %s::halfvec limit 3", (v, v)).fetchall()
        say(f"search {q}", " / ".join(f"[{s}] {c.split('|')[0].strip()}: {b}" for c, b, s in rows))
    for (make, model, year, q, words), v in zip(CARS, ask([c[3] for c in CARS])):
        total, base = one("select count(*), avg((body ~* %s)::int) from complaints where make=%s and model=%s and year=%s", words, make, model, year)
        if not total:
            say(f"{year} {make} {model}", "none loaded yet")
            continue
        hit, k = one("select count(*) filter (where body ~* %s), count(*) from (select body from complaints where make=%s and model=%s and year=%s order by vec <=> %s::halfvec limit 10) t", words, make, model, year, v)
        say(f"{year} {make} {model}", f"{total} loaded. '{q}': {hit} of the top {k} mention it, against {base:.0%} of all its complaints")
