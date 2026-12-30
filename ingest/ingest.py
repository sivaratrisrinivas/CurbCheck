"""NHTSA's complaint file -> 256-number vectors -> Postgres.

    curl -O https://static.nhtsa.gov/odi/ffdd/cmpl/FLAT_CMPL.zip
    python ingest/ingest.py FLAT_CMPL.zip --until 20261228

A complaint is written once, already carrying its vector, so stopping at any point is safe: the next run asks
the database what it has and does the rest. That also keeps the table free of dead rows, which matters on a
1 GB plan. --until pins the set, so "the most recent 500,000" means the same rows tomorrow.

The file is tab-delimited UTF-8 with no header and one row per *component*, so one owner's complaint can appear
several times. We fold those into one row per ODI number. Fields: https://static.nhtsa.gov/odi/ffdd/cmpl/CMPL.txt

EMBED_PROVIDER picks who makes the vectors; lib/embed.ts must use the same one.
  cloudflare  @cf/google/embeddinggemma-2     CLOUDFLARE_AI_TOKEN
  standin     word hashing, no model at all, for testing the plumbing on a local database only
"""
import argparse, hashlib, json, os, re, sys, threading, time, urllib.error, urllib.request, zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
import numpy as np, psycopg
from psycopg import sql

DIMS = 256
NEURONS_PER_TOKEN = 154 / 1e6  # Cloudflare's price list, 2026-12-30. The free plan has 10,000 neurons a day.
ODINO, MAKE, MODEL, YEAR, CRASH, FIRE, COMP, RECEIVED, MILES, TEXT, TYPE = 1, 3, 4, 5, 6, 8, 11, 16, 17, 19, 45

# NHTSA redacts personal details, but some slip through.
PRIVATE = [
    (re.compile(r"\b[\w.+-]+@[\w-]+\.[\w.]+\b"), "[email]"),
    (re.compile(r"(?<!\d)(?:\+?1[ .-]?)?\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}(?!\d)"), "[phone]"),
    (re.compile(r"\b(?=\w*\d)(?=\w*[A-Z])[A-HJ-NPR-Z0-9]{17}\b"), "[vin]"),
]


def clean(text):
    for pattern, mark in PRIVATE:
        text = pattern.sub(mark, text)
    return " ".join(text.split())


def rows(path):
    with zipfile.ZipFile(path) as z:
        name = next(n for n in z.namelist() if n.upper().endswith(".TXT"))
        for raw in z.open(name):
            f = raw.decode("utf-8", "replace").rstrip("\r\n").split("\t")
            if len(f) >= 49 and f[TYPE] == "V" and f[ODINO].isdigit() and f[YEAR].isdigit() and f[TEXT].strip():
                yield f


def collect(lines, limit, until, have=frozenset()):
    """The `limit` most recent complaints received by `until`, minus the ones we have. `lines` is called twice."""
    received = {}
    for f in lines():
        if 1980 <= int(f[YEAR]) <= 2030 and f[RECEIVED] <= until:
            received.setdefault(int(f[ODINO]), f[RECEIVED])
    keep = set(sorted(received, key=lambda i: (received[i], i), reverse=True)[:limit]) - have
    out = {}
    for f in lines():
        i = int(f[ODINO])
        if i not in keep:
            continue
        if i in out:
            if f[COMP] and f[COMP] not in out[i][4]:
                out[i][4].append(f[COMP])
            continue
        miles = int(f[MILES]) if f[MILES].isdigit() else 0
        out[i] = [i, f[MAKE].strip(), f[MODEL].strip(), int(f[YEAR]), [f[COMP]],
                  miles if 0 < miles <= 500_000 else None, received[i], f[CRASH] == "Y", f[FIRE] == "Y", clean(f[TEXT])]
    return sorted(([*r[:4], " | ".join(r[4]), *r[5:]] for r in out.values()), key=lambda r: (r[6], r[0]), reverse=True)


class OutOfQuota(Exception):
    pass


def call(url, body=None, tries=6):
    headers = {"authorization": f"Bearer {os.environ['CLOUDFLARE_AI_TOKEN']}", "content-type": "application/json", "user-agent": "curbcheck-ingest"}
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, body and json.dumps(body).encode(), headers), timeout=90) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            detail = e.read().decode("utf-8", "replace")[:300]
            if "daily free allocation" in detail or "neurons" in detail.lower():
                raise OutOfQuota(detail)
            if (e.code != 429 and e.code < 500) or attempt == tries - 1:
                raise RuntimeError(f"Cloudflare said HTTP {e.code}: {detail}")
        except (urllib.error.URLError, TimeoutError):
            if attempt == tries - 1:
                raise
        time.sleep(2 ** attempt)


def cloudflare():
    api = "https://api.cloudflare.com/client/v4/accounts"
    account = os.environ.get("CLOUDFLARE_ACCOUNT_ID") or (call(api).get("result") or [{}])[0].get("id")
    if not account:
        sys.exit("Cloudflare did not say which account this token belongs to; set CLOUDFLARE_ACCOUNT_ID")

    def embed(texts):
        r = call(f"{api}/{account}/ai/run/@cf/google/embeddinggemma-2", {"input": texts, "dimensions": DIMS})
        r = r.get("result", r)
        return [d["embedding"] for d in sorted(r["data"], key=lambda d: d["index"])], r["usage"]["prompt_tokens"]
    return embed


def standin():
    words = {}

    def embed(texts):
        out = []
        for t in texts:
            v = np.zeros(DIMS, "f4")
            for w in set(re.findall(r"[a-z]{3,}", t.lower())):
                if w not in words:
                    seed = int.from_bytes(hashlib.md5(w.encode()).digest()[:4], "little")
                    words[w] = np.random.RandomState(seed).randn(DIMS).astype("f4") * min(len(w), 9)
                v += words[w]
            out.append(v)
        return out, sum(len(t) // 4 for t in texts)
    return embed


def vector(v):
    v = np.asarray(v, "f4")
    assert v.shape == (DIMS,) and np.isfinite(v).all() and v.any(), "the provider returned a bad vector"
    return np.round(v / np.linalg.norm(v), 5)  # rounded here so the exact vector and its signs can't disagree


def main():
    p = argparse.ArgumentParser()
    p.add_argument("zip")
    p.add_argument("--until", required=True, help="YYYYMMDD; ignore complaints received later")
    p.add_argument("--limit", type=int, default=500_000)
    p.add_argument("--max-neurons", type=float, default=9_000, help="stop for today before the free 10,000 run out")
    p.add_argument("--max-rows", type=int, default=10**9, help="for a small first try")
    a = p.parse_args()
    url, provider = os.environ["DATABASE_URL"], os.environ.get("EMBED_PROVIDER", "cloudflare")
    if provider == "standin" and not re.search(r"@(localhost|127\.0\.0\.1)[:/]", url):
        sys.exit("Stand-in vectors only go into a local database.")

    with psycopg.connect(url) as db:
        db.execute(open(os.path.join(os.path.dirname(__file__), "../db/schema.sql")).read())
        stamp = f"vectors: {provider}"
        now = db.execute("select obj_description('complaints'::regclass)").fetchone()[0]
        if now and now != stamp:
            sys.exit(f"This database holds other vectors ({now}). Vectors from two models can't be compared.")
        db.execute(sql.SQL("comment on table complaints is {}").format(stamp))
        have = {r[0] for r in db.execute("select id from complaints")}
    todo = collect(lambda: rows(a.zip), a.limit, a.until, have)
    print(f"{len(have):,} already loaded, {len(todo):,} to go, using {provider}", flush=True)

    embed = {"cloudflare": cloudflare, "standin": standin}[provider]()
    size, workers = (2000, 4) if provider == "standin" else (100, 6)
    state, lock, start = {"tokens": 0, "rows": 0, "stop": None}, threading.Lock(), time.time()
    local = threading.local()

    def work(batch):
        if state["stop"]:
            return
        try:
            vecs, tokens = embed([f"title: {r[4]} | text: {r[9]}" for r in batch])
        except OutOfQuota:
            state["stop"] = "Cloudflare says today's free allowance is used up"
            return
        if getattr(local, "db", None) is None or local.db.closed:
            local.db = psycopg.connect(url, autocommit=True)
        with local.db.cursor() as cur, cur.copy("copy complaints (id, make, model, year, component, miles, received, crash, fire, body, vec, bits) from stdin") as copy:
            for r, v in zip(batch, vecs, strict=True):
                v = vector(v)
                copy.write_row((*r, "[" + ",".join(f"{x:.5f}" for x in v) + "]", "".join("1" if x > 0 else "0" for x in v)))
        with lock:
            state["tokens"] += tokens
            state["rows"] += len(batch)
            if provider == "cloudflare" and state["tokens"] * NEURONS_PER_TOKEN >= a.max_neurons:
                state["stop"] = "today's budget is spent"
            if state["rows"] % 20_000 < size:
                print(f"{state['rows']:,} rows, {state['tokens'] / 1e6:.1f}M tokens, {time.time() - start:.0f}s", flush=True)

    todo = todo[:a.max_rows]
    with ThreadPoolExecutor(workers) as pool:
        for f in as_completed([pool.submit(work, todo[i:i + size]) for i in range(0, len(todo), size)]):
            f.result()
    left = len(todo) - state["rows"]
    used = f", about {state['tokens'] * NEURONS_PER_TOKEN:,.0f} neurons" if provider == "cloudflare" else ""
    print(f"loaded {state['rows']:,} rows, {state['tokens']:,} tokens{used}. " + (f"Stopped: {state['stop']}. {left:,} left for tomorrow." if state["stop"] else "Nothing left."))


if __name__ == "__main__":
    main()
