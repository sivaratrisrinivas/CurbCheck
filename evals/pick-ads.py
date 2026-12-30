"""Pick 20 real used-car ads by a rule fixed before anyone read them. Prints them unscrubbed, so never commit its output as it is.

    python3 evals/pick-ads.py path/to/cocoa > /tmp/ads.txt          the first 20, used for development
    python3 evals/pick-ads.py path/to/cocoa fresh > /tmp/ads.txt    20 others, for the test of the second form
    python3 evals/pick-ads.py path/to/cocoa new > /tmp/ads.txt      20 more, for the test of the third
    python3 evals/pick-ads.py path/to/cocoa last > /tmp/ads.txt     and 20 more, for the test of the matcher

Source: craigslistbargain/scraper/data/negotiation/craigslist_car.json in github.com/stanfordnlp/cocoa at 52fb2d4 (MIT licence).
"""
import json, random, re, sys

SEED, WANT = 20261230, 20
ads = json.load(open(f"{sys.argv[1]}/craigslistbargain/scraper/data/negotiation/craigslist_car.json"))
MAKES = "acura audi bmw buick cadillac chevrolet chevy chrysler dodge fiat ford gmc honda hyundai infiniti jeep kia lexus lincoln mazda mercedes mini mitsubishi nissan pontiac ram saturn scion subaru toyota volkswagen vw volvo".split()

def text(ad):
    return " ".join(ad["description"]).strip()

def fits(ad):
    title, body = ad["title"].lower(), text(ad)
    year = re.search(r"\b(20(?:0[5-9]|1[0-8]))\b", title)      # new enough to turn up in complaints filed since 2019
    return bool(year) and any(re.search(rf"\b{m}\b", title) for m in MAKES) and 200 <= len(body) <= 1500 and ad["price"] >= 1000

seen, pool = set(), []
for ad in sorted(ads, key=lambda a: a["post_id"]):
    key = re.sub(r"\W+", "", text(ad).lower())[:120]           # dealers repost the same text
    if fits(ad) and key not in seen:
        seen.add(key); pool.append(ad)
used = set()
picked = random.Random(SEED).sample(pool, WANT)
for _ in range({"fresh": 1, "new": 2, "last": 3}.get("".join(sys.argv[2:]), 0)):
    used |= {ad["post_id"] for ad in picked}
    SEED += 1
    picked = random.Random(SEED).sample([ad for ad in pool if ad["post_id"] not in used], WANT)
print(f"{len(ads)} ads, {len(pool)} fit the rule, {WANT} picked with seed {SEED}", file=sys.stderr)
for ad in picked:
    facts = ", ".join(f"{k}: {v}" for k, v in sorted(ad["attrs"].items()) if v)
    print(f"{ad['title'].strip()}\n${ad['price']:,.0f}\n{facts}\n{text(ad)}\n---")
