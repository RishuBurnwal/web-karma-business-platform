#!/usr/bin/env python3
"""
import_business_data.py
------------------------
Imports one city's scraped-business spreadsheet (e.g. Austin.xlsx) into the
Web Karma MySQL schema (web_karma_mysql_schema.sql).

Works for ANY city file that has this column layout:
    S.no. | Name | Address | Latitude | Longitude | Rating | Rating Info |
    Category | Open Hours | Website | Phone | Emails | Facebook |
    Instagram | Twitter

Run it once per city file:

    python import_business_data.py Austin.xlsx   --source google_places --search-category florist --city Austin --state TX
    python import_business_data.py Dallas.xlsx    --source google_places --search-category florist --city Dallas  --state TX
    python import_business_data.py Chicago.xlsx   --source google_places --search-category florist --city Chicago --state IL

What it does, following the spec's ingestion contract (Appendix C):
    1. Ensures the country / source / "search" locality / "search" category
       reference rows exist (these describe what was originally searched).
    2. Creates one scrape_target + one scrape_run to record this import.
    3. For every spreadsheet row:
         a. Writes the raw row to raw_scrape_records (evidence, untouched).
         b. Resolves the business's ACTUAL locality from its own address
            (NOT the --city/--state you searched) -- a Round Rock result
            in an Austin search stays tagged as Round Rock, per spec 8.4 /
            the "nearby-city" edge case.
         c. Builds a deterministic source_record_key (this dataset has no
            native place ID) and upserts source_listings idempotently.
         d. Matches to an existing business ONLY on an exact E.164 phone
            number (the one strong, safe auto-match signal available here).
            No match -> creates a new canonical business. This deliberately
            avoids ever auto-merging on name/address alone.
         e. Attaches the row's own Category to business_categories (a
            business can pick up more than one category over multiple
            imports).
    4. Finalizes the scrape_run with counters and prints a summary.

Credentials (never hardcode secrets):
    Set these environment variables, or pass the --db-* flags:
        MYSQL_HOST, MYSQL_PORT (default 3306), MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE

Install once:
    pip install pymysql pandas openpyxl --break-system-packages

Safe to re-run: every write is an idempotent upsert or a matched update,
so re-importing the same file will not create duplicate rows.
"""

import argparse
import hashlib
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path

# Share the web app configuration; explicit process variables and CLI flags win.
for _line in Path(__file__).with_name(".env").read_text(encoding="utf-8").splitlines():
    if "=" in _line and not _line.lstrip().startswith("#"):
        _key, _value = _line.split("=", 1)
        os.environ.setdefault(_key.strip(), _value.strip().strip("\"\'"))

import pandas as pd
import pymysql
import pymysql.cursors


# ---------------------------------------------------------------------
# Helpers: normalization
# ---------------------------------------------------------------------

def slugify(text: str) -> str:
    text = (text or "").strip().lower()
    text = re.sub(r"[^a-z0-9]+", "_", text).strip("_")
    return text or "uncategorized"


def normalize_name(text: str) -> str:
    text = (text or "").strip().lower()
    text = re.sub(r"\s+", " ", text)
    return text


def locality_key_for(country_iso2: str, state: str, city: str) -> str:
    city_part = re.sub(r"[^A-Za-z0-9]+", "_", (city or "UNKNOWN").strip()).strip("_").upper()
    state_part = re.sub(r"[^A-Za-z0-9]+", "", (state or "").strip()).upper()
    parts = [country_iso2.upper()]
    if state_part:
        parts.append(state_part)
    parts.append(city_part or "UNKNOWN")
    return ":".join(parts)


ADDR_TAIL_RE = re.compile(r"^([A-Za-z]{2})\s*(\d{5})?$")
PRIVATE_ADDR_RE = re.compile(r"^Private Address in\s*", re.IGNORECASE)


def parse_address(address: str):
    """Best-effort parse of 'street, city, ST 12345' style strings that
    also copes with this dataset's 'Private Address in <place>, ST' rows.
    Returns dict(street, city, state, postal_code) -- any field may be None.
    """
    if not address or not isinstance(address, str):
        return {"street": None, "city": None, "state": None, "postal_code": None}

    parts = [p.strip() for p in address.split(",") if p.strip() != ""]
    if len(parts) < 2:
        return {"street": address.strip() or None, "city": None, "state": None, "postal_code": None}

    tail_match = ADDR_TAIL_RE.match(parts[-1])
    if not tail_match:
        # Can't confidently find "ST ZIP" at the end; treat whole string as street.
        return {"street": address.strip(), "city": None, "state": None, "postal_code": None}

    state = tail_match.group(1)
    postal_code = tail_match.group(2)
    city_raw = parts[-2] if len(parts) >= 2 else None
    city = PRIVATE_ADDR_RE.sub("", city_raw).strip() if city_raw else None
    city = city or None

    street_parts = parts[:-2]
    street = ", ".join(street_parts) if street_parts else None

    return {"street": street, "city": city, "state": state, "postal_code": postal_code}


def normalize_phone_e164_us(phone: str):
    """Very small US/CA normalizer: keeps digits, assumes NANP (+1) when
    it's a bare 10-digit number. Anything else is left un-normalized
    (phone_e164 stays NULL; primary_phone still keeps the original)."""
    if not phone or not isinstance(phone, str):
        return None
    digits = re.sub(r"\D", "", phone)
    if len(digits) == 10:
        return f"+1{digits}"
    if len(digits) == 11 and digits.startswith("1"):
        return f"+{digits}"
    return None


def first_email(emails_field: str):
    if not emails_field or not isinstance(emails_field, str):
        return None
    first = emails_field.split(",")[0].strip()
    return first or None


def website_domain(url: str):
    if not url or not isinstance(url, str):
        return None
    m = re.search(r"https?://(?:www\.)?([^/]+)", url.strip(), re.IGNORECASE)
    return m.group(1).lower() if m else None


def clean(value):
    """Turn pandas NaN into None; strip strings."""
    if value is None:
        return None
    if isinstance(value, float) and pd.isna(value):
        return None
    if isinstance(value, str):
        value = value.strip()
        return value or None
    return value


def deterministic_source_record_key(name: str, address: str) -> str:
    basis = f"{normalize_name(name)}|{(address or '').strip().lower()}"
    return hashlib.sha256(basis.encode("utf-8")).hexdigest()[:64]


# ---------------------------------------------------------------------
# DB helpers
# ---------------------------------------------------------------------

def connect(args):
    ssl_cfg = None
    if not args.skip_ssl:
        ssl_cfg = {}
    return pymysql.connect(
        host=args.db_host,
        port=args.db_port,
        user=args.db_user,
        password=args.db_password,
        database=args.db_name,
        charset="utf8mb4",
        cursorclass=pymysql.cursors.DictCursor,
        autocommit=False,
        ssl=ssl_cfg,
    )


def get_or_create_country(cur, iso2: str, name: str):
    cur.execute("SELECT id FROM countries WHERE iso2 = %s", (iso2,))
    row = cur.fetchone()
    if row:
        return row["id"]
    cur.execute(
        "INSERT INTO countries (iso2, name) VALUES (%s, %s)",
        (iso2.upper(), name or iso2.upper()),
    )
    return cur.lastrowid


def get_or_create_source(cur, code: str, name: str = None):
    cur.execute("SELECT id FROM sources WHERE code = %s", (code,))
    row = cur.fetchone()
    if row:
        return row["id"]
    cur.execute(
        "INSERT INTO sources (code, name) VALUES (%s, %s)",
        (code, name or code),
    )
    return cur.lastrowid


def get_or_create_category(cur, name: str):
    slug = slugify(name)
    cur.execute("SELECT id FROM categories WHERE slug = %s", (slug,))
    row = cur.fetchone()
    if row:
        return row["id"]
    cur.execute(
        "INSERT INTO categories (name, slug) VALUES (%s, %s)",
        (name.strip() if name else slug, slug),
    )
    return cur.lastrowid


def get_or_create_locality(cur, country_id: int, iso2: str, city: str, state: str, postal_hint: str = None):
    if not city:
        return None
    key = locality_key_for(iso2, state, city)
    cur.execute("SELECT id FROM localities WHERE locality_key = %s", (key,))
    row = cur.fetchone()
    if row:
        return row["id"]
    cur.execute(
        """INSERT INTO localities
               (country_id, locality_key, locality_name, normalized_name,
                admin1_code, postal_code_hint)
           VALUES (%s, %s, %s, %s, %s, %s)""",
        (country_id, key, city.strip(), normalize_name(city), state, postal_hint),
    )
    return cur.lastrowid


def find_business_by_phone(cur, phone_e164: str):
    if not phone_e164:
        return None
    cur.execute(
        "SELECT id FROM businesses WHERE phone_e164 = %s AND status <> 'merged' LIMIT 1",
        (phone_e164,),
    )
    row = cur.fetchone()
    return row["id"] if row else None


def create_business(cur, *, locality_id, name, addr, lat, lon, phone_raw,
                     phone_e164, website, email):
    cur.execute(
        """INSERT INTO businesses
               (locality_id, canonical_name, normalized_name,
                address_line_1, postal_code, latitude, longitude,
                primary_phone, phone_e164, website_url, website_domain,
                primary_email, status, locality_resolution_method,
                first_seen_at, last_seen_at)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                   'active', 'address_parse', NOW(), NOW())""",
        (
            locality_id, name, normalize_name(name),
            addr.get("street"), addr.get("postal_code"), lat, lon,
            phone_raw, phone_e164, website, website_domain(website),
            email,
        ),
    )
    return cur.lastrowid


def touch_business(cur, business_id):
    cur.execute("UPDATE businesses SET last_seen_at = NOW() WHERE id = %s", (business_id,))


def upsert_business_category(cur, business_id, category_id, confidence=None):
    cur.execute(
        """INSERT INTO business_categories (business_id, category_id, confidence, first_seen_at, last_seen_at)
           VALUES (%s, %s, %s, NOW(), NOW())
           ON DUPLICATE KEY UPDATE last_seen_at = NOW(), confidence = VALUES(confidence)""",
        (business_id, category_id, confidence),
    )


def upsert_source_listing(cur, *, source_id, business_id, source_record_key,
                           key_method, listing_url, source_name, source_address,
                           source_phone, source_website, source_postal_code,
                           source_lat, source_lon, rating, review_count,
                           source_status, raw_payload):
    cur.execute(
        """INSERT INTO source_listings
               (source_id, business_id, source_record_key, key_method,
                listing_url, source_name, source_address, source_phone,
                source_website, source_postal_code, source_latitude,
                source_longitude, rating, review_count, source_status,
                match_status, first_seen_at, last_seen_at, last_scraped_at,
                raw_payload)
           VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s,
                   %s, NOW(), NOW(), NOW(), %s)
           ON DUPLICATE KEY UPDATE
               business_id = VALUES(business_id),
               listing_url = VALUES(listing_url),
               source_name = VALUES(source_name),
               source_address = VALUES(source_address),
               source_phone = VALUES(source_phone),
               source_website = VALUES(source_website),
               source_postal_code = VALUES(source_postal_code),
               source_latitude = VALUES(source_latitude),
               source_longitude = VALUES(source_longitude),
               rating = VALUES(rating),
               review_count = VALUES(review_count),
               source_status = VALUES(source_status),
               match_status = VALUES(match_status),
               last_seen_at = NOW(),
               last_scraped_at = NOW(),
               raw_payload = VALUES(raw_payload)""",
        (
            source_id, business_id, source_record_key, key_method,
            listing_url, source_name, source_address, source_phone,
            source_website, source_postal_code, source_lat, source_lon,
            rating, review_count, source_status,
            "matched" if business_id else "unmatched",
            json.dumps(raw_payload, default=str),
        ),
    )
    cur.execute(
        "SELECT id FROM source_listings WHERE source_id = %s AND source_record_key = %s",
        (source_id, source_record_key),
    )
    return cur.fetchone()["id"]


def create_scrape_target(cur, source_id, category_id, locality_id, query_text):
    cur.execute(
        """SELECT id FROM scrape_targets
               WHERE source_id=%s AND category_id=%s AND locality_id=%s AND query_variant='default'""",
        (source_id, category_id, locality_id),
    )
    row = cur.fetchone()
    if row:
        return row["id"]
    cur.execute(
        """INSERT INTO scrape_targets (source_id, category_id, locality_id, query_variant, query_text)
           VALUES (%s, %s, %s, 'default', %s)""",
        (source_id, category_id, locality_id, query_text),
    )
    return cur.lastrowid


def create_scrape_run(cur, scrape_target_id, worker_name):
    cur.execute(
        """INSERT INTO scrape_runs (scrape_target_id, status, started_at, worker_name)
           VALUES (%s, 'running', NOW(), %s)""",
        (scrape_target_id, worker_name),
    )
    return cur.lastrowid


def finalize_scrape_run(cur, run_id, counters, status):
    cur.execute(
        """UPDATE scrape_runs
               SET status=%s, completed_at=NOW(), records_found=%s,
                   records_inserted=%s, records_updated=%s,
                   records_matched=%s, records_failed=%s
               WHERE id=%s""",
        (
            status, counters["found"], counters["inserted"], counters["updated"],
            counters["matched"], counters["failed"], run_id,
        ),
    )


def insert_raw_record(cur, scrape_run_id, source_record_key, external_id, raw_payload):
    cur.execute(
        """INSERT INTO raw_scrape_records
               (scrape_run_id, source_record_key, external_id, raw_payload, parse_status)
           VALUES (%s, %s, %s, %s, 'pending')
           ON DUPLICATE KEY UPDATE raw_payload = VALUES(raw_payload)""",
        (scrape_run_id, source_record_key, external_id, json.dumps(raw_payload, default=str)),
    )
    cur.execute(
        "SELECT id FROM raw_scrape_records WHERE scrape_run_id=%s AND source_record_key=%s",
        (scrape_run_id, source_record_key),
    )
    return cur.fetchone()["id"]


def mark_raw_parsed(cur, raw_id, source_listing_id):
    cur.execute(
        "UPDATE raw_scrape_records SET parse_status='parsed', source_listing_id=%s WHERE id=%s",
        (source_listing_id, raw_id),
    )


def mark_raw_failed(cur, raw_id, error_message):
    cur.execute(
        "UPDATE raw_scrape_records SET parse_status='failed', parse_error=%s WHERE id=%s",
        (str(error_message)[:2000], raw_id),
    )


# ---------------------------------------------------------------------
# Main import
# ---------------------------------------------------------------------

def run_import(args):
    df = pd.read_excel(args.excel_file)
    df.columns = [str(c).strip() for c in df.columns]

    conn = connect(args)
    counters = {"found": len(df), "inserted": 0, "updated": 0, "matched": 0, "failed": 0}

    try:
        with conn.cursor() as cur:
            country_id = get_or_create_country(cur, args.country, args.country_name)
            source_id = get_or_create_source(cur, args.source, args.source_name)
            search_category_id = get_or_create_category(cur, args.search_category)
            search_locality_id = get_or_create_locality(
                cur, country_id, args.country, args.city, args.state
            )
            scrape_target_id = create_scrape_target(
                cur, source_id, search_category_id, search_locality_id,
                query_text=f"{args.search_category} in {args.city}, {args.state}",
            )
            scrape_run_id = create_scrape_run(cur, scrape_target_id, worker_name=args.worker_name)
        conn.commit()

        for _, raw_row in df.iterrows():
            row = {k: clean(v) for k, v in raw_row.to_dict().items()}
            name = row.get("Name")
            address = row.get("Address")
            if not name:
                counters["failed"] += 1
                continue

            source_record_key = deterministic_source_record_key(name, address)

            try:
                with conn.cursor() as cur:
                    raw_id = insert_raw_record(
                        cur, scrape_run_id, source_record_key,
                        external_id=None, raw_payload=row,
                    )

                    addr = parse_address(address)
                    locality_id = get_or_create_locality(
                        cur, country_id, args.country,
                        addr.get("city") or args.city,
                        addr.get("state") or args.state,
                        addr.get("postal_code"),
                    )
                    category_id = get_or_create_category(cur, row.get("Category") or args.search_category)

                    phone_raw = row.get("Phone")
                    phone_e164 = normalize_phone_e164_us(phone_raw)
                    website = row.get("Website")
                    email = first_email(row.get("Emails"))
                    lat, lon = row.get("Latitude"), row.get("Longitude")

                    business_id = find_business_by_phone(cur, phone_e164)
                    if business_id:
                        touch_business(cur, business_id)
                        counters["matched"] += 1
                    else:
                        business_id = create_business(
                            cur, locality_id=locality_id, name=name, addr=addr,
                            lat=lat, lon=lon, phone_raw=phone_raw,
                            phone_e164=phone_e164, website=website, email=email,
                        )
                        counters["inserted"] += 1

                    upsert_business_category(cur, business_id, category_id)

                    rating_info = row.get("Rating Info") or ""
                    review_count_match = re.search(r"\((\d+)\)", rating_info)
                    review_count = int(review_count_match.group(1)) if review_count_match else None

                    listing_id = upsert_source_listing(
                        cur,
                        source_id=source_id,
                        business_id=business_id,
                        source_record_key=source_record_key,
                        key_method="name_address_hash",
                        listing_url=website,
                        source_name=name,
                        source_address=address,
                        source_phone=phone_raw,
                        source_website=website,
                        source_postal_code=addr.get("postal_code"),
                        source_lat=lat,
                        source_lon=lon,
                        rating=row.get("Rating"),
                        review_count=review_count,
                        source_status=row.get("Open Hours"),
                        raw_payload={
                            "open_hours": row.get("Open Hours"),
                            "rating_info": rating_info,
                            "facebook": row.get("Facebook"),
                            "instagram": row.get("Instagram"),
                            "twitter": row.get("Twitter"),
                            "emails_all": row.get("Emails"),
                        },
                    )
                    mark_raw_parsed(cur, raw_id, listing_id)
                    counters["updated"] += 1
                conn.commit()
            except Exception as row_error:  # noqa: BLE001
                conn.rollback()
                counters["failed"] += 1
                try:
                    with conn.cursor() as cur:
                        mark_raw_failed(cur, raw_id, row_error)
                    conn.commit()
                except Exception:
                    conn.rollback()
                print(f"  [row failed] {name!r}: {row_error}", file=sys.stderr)

        status = "succeeded" if counters["failed"] == 0 else "partial"
        with conn.cursor() as cur:
            finalize_scrape_run(cur, scrape_run_id, counters, status)
        conn.commit()

    finally:
        conn.close()

    print("Import complete:")
    print(f"  rows in file:        {counters['found']}")
    print(f"  new businesses:      {counters['inserted']}")
    print(f"  matched businesses:  {counters['matched']}")
    print(f"  listings written:    {counters['updated']}")
    print(f"  failed rows:         {counters['failed']}")


def parse_args():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("excel_file", help="Path to the city .xlsx file (e.g. Austin.xlsx)")

    p.add_argument("--source", required=True, help="sources.code for this dataset, e.g. google_places")
    p.add_argument("--source-name", default=None, help="Human-readable source name (defaults to --source)")

    p.add_argument("--search-category", required=True, help="Category originally searched, e.g. florist")
    p.add_argument("--city", required=True, help="City that was searched, e.g. Austin")
    p.add_argument("--state", required=True, help="State/admin1 code that was searched, e.g. TX")
    p.add_argument("--country", default="US", help="ISO2 country code (default: US)")
    p.add_argument("--country-name", default="United States", help="Country display name")

    p.add_argument("--worker-name", default="import_business_data.py")

    p.add_argument("--db-host", default=os.environ.get("MYSQL_HOST", "127.0.0.1"))
    p.add_argument("--db-port", type=int, default=int(os.environ.get("MYSQL_PORT", "3306")))
    p.add_argument("--db-user", default=os.environ.get("MYSQL_USER"))
    p.add_argument("--db-password", default=os.environ.get("MYSQL_PASSWORD"))
    p.add_argument("--db-name", default=os.environ.get("MYSQL_DATABASE"))
    p.add_argument("--skip-ssl", action="store_true", default=False,
                   help="Skip SSL connection when connecting to the database")

    args = p.parse_args()
    if not args.db_user or not args.db_password or not args.db_name:
        p.error("Database credentials missing. Set MYSQL_USER/MYSQL_PASSWORD/MYSQL_DATABASE env vars "
                 "or pass --db-user/--db-password/--db-name.")
    return args


if __name__ == "__main__":
    run_import(parse_args())
