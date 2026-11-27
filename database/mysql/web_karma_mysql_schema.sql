-- =====================================================================
-- WEB KARMA — Scraped Business Data Platform
-- MySQL 8.0 Schema (converted from PostgreSQL V1 Physical Schema)
-- Source: Web_Karma_Scraped_Business_PostgreSQL_Architecture_v1_0.docx
--
-- Changes from the PostgreSQL baseline in this conversion:
--   1. All syntax converted to MySQL 8.0 (InnoDB, utf8mb4).
--   2. localities: added POPULATION column (requested).
--   3. businesses.primary_phone: added UNIQUE constraint (requested).
--
-- Notes on lossy conversions (things Postgres has that MySQL doesn't):
--   - GENERATED ALWAYS AS IDENTITY -> AUTO_INCREMENT
--   - TIMESTAMPTZ -> DATETIME (MySQL has no tz-aware timestamp type;
--     application must continue to write/read UTC values, same as spec).
--   - JSONB -> JSON
--   - pg_trgm GIN trigram indexes -> replaced with FULLTEXT indexes.
--     MySQL has no trigram similarity() / % operator; fuzzy name
--     matching (Appendix B.7) needs an application-side or FULLTEXT
--     (natural language / boolean mode) reimplementation.
--   - Partial indexes ("... WHERE col IS NOT NULL") are not supported
--     in MySQL, so those indexes are created as regular full indexes.
--   - CHECK constraints are kept as-is (enforced since MySQL 8.0.16).
-- =====================================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- ---------------------------------------------------------------------
-- 1. Countries
-- ---------------------------------------------------------------------
CREATE TABLE countries (
    id          SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    iso2        CHAR(2)      NOT NULL UNIQUE,
    iso3        CHAR(3)      UNIQUE,
    name        VARCHAR(120) NOT NULL,
    active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------
-- 2. Localities  (Population column added)
-- ---------------------------------------------------------------------
CREATE TABLE localities (
    id                BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    country_id        SMALLINT UNSIGNED NOT NULL,
    locality_key      VARCHAR(180) NOT NULL UNIQUE,
    locality_name     VARCHAR(180) NOT NULL,
    normalized_name   VARCHAR(180) NOT NULL,
    locality_type     VARCHAR(40)  NOT NULL DEFAULT 'city',
    admin1_name       VARCHAR(180),
    admin1_code       VARCHAR(40),
    admin2_name       VARCHAR(180),
    postal_code_hint  VARCHAR(32),
    latitude          DECIMAL(9,6),
    longitude         DECIMAL(9,6),
    timezone          VARCHAR(80),
    external_geo_id   VARCHAR(180),
    population        BIGINT UNSIGNED,               -- NEW: population of the locality
    active            BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at        DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_localities_country FOREIGN KEY (country_id) REFERENCES countries(id) ON DELETE RESTRICT,
    CONSTRAINT ck_localities_lat CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_localities_lon CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_localities_country_admin1_name ON localities(country_id, admin1_code, normalized_name);
CREATE FULLTEXT INDEX idx_localities_name_fulltext ON localities(normalized_name);

-- ---------------------------------------------------------------------
-- 3. Categories
-- ---------------------------------------------------------------------
CREATE TABLE categories (
    id          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    parent_id   BIGINT UNSIGNED,
    name        VARCHAR(180) NOT NULL,
    slug        VARCHAR(180) NOT NULL UNIQUE,
    active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_categories_parent FOREIGN KEY (parent_id) REFERENCES categories(id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------
-- 4. Sources
-- ---------------------------------------------------------------------
CREATE TABLE sources (
    id          SMALLINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    code        VARCHAR(60)  NOT NULL UNIQUE,
    name        VARCHAR(120) NOT NULL,
    active      BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- ---------------------------------------------------------------------
-- 5. Businesses: one row = one physical business location
--    (primary_phone made UNIQUE)
-- ---------------------------------------------------------------------
-- id is the primary key and the public business id. Live rows store a stable
-- 6-digit code (100000-999999), originally 100000 + MOD(serial_id * 7919, 900000).
-- trg_businesses_assign_public_id gives every new insert a free 6-digit id.
-- business_public_ids is only the allocator; it is not shown in the dashboard.
CREATE TABLE businesses (
    id                          BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    locality_id                 BIGINT UNSIGNED,
    canonical_name              VARCHAR(300) NOT NULL,
    normalized_name             VARCHAR(300) NOT NULL,
    address_line_1              VARCHAR(300),
    address_line_2              VARCHAR(300),
    postal_code                 VARCHAR(32),
    latitude                    DECIMAL(9,6),
    longitude                   DECIMAL(9,6),
    primary_phone               VARCHAR(80) UNIQUE,        -- CHANGED: now UNIQUE
    phone_e164                  VARCHAR(32),
    website_url                 TEXT,
    website_domain              VARCHAR(255),
    primary_email                VARCHAR(320),
    Google_Ratings               DECIMAL(3,2),          -- rating stored on the business
    Google_Review                INT,                   -- Google review count
    Yelp_Rating                  DECIMAL(3,2),
    Yelp_Review                  INT,                   -- Yelp review count
    Comments                     TEXT,
    row_highlight                VARCHAR(16),
    status                       VARCHAR(24)  NOT NULL DEFAULT 'unknown',
    locality_resolution_method  VARCHAR(40),
    locality_confidence         DECIMAL(5,4),
    first_seen_at                DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at                 DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    merged_into_business_id     BIGINT UNSIGNED,
    created_at                   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                   DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_businesses_locality FOREIGN KEY (locality_id) REFERENCES localities(id) ON DELETE RESTRICT,
    CONSTRAINT fk_businesses_merged_into FOREIGN KEY (merged_into_business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
    CONSTRAINT ck_businesses_status CHECK (status IN ('active','inactive','closed','unknown','merged')),
    CONSTRAINT ck_businesses_lat CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_businesses_lon CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
    CONSTRAINT ck_businesses_locality_conf CHECK (locality_confidence IS NULL OR locality_confidence BETWEEN 0 AND 1)
    -- NOTE: "merged_into_business_id <> id" was dropped from here on purpose.
    -- MariaDB rejects CHECK constraints that reference an AUTO_INCREMENT
    -- column (id), throwing error 1901. MySQL 8 would have allowed it.
    -- The same rule is enforced below by trigger instead, and the import
    -- script never sets a business's merged_into_business_id to itself.
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

DELIMITER //
CREATE TRIGGER trg_businesses_no_self_merge_ins
BEFORE INSERT ON businesses
FOR EACH ROW
BEGIN
    IF NEW.merged_into_business_id IS NOT NULL AND NEW.merged_into_business_id = NEW.id THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'businesses.merged_into_business_id cannot equal its own id';
    END IF;
END//

CREATE TRIGGER trg_businesses_no_self_merge_upd
BEFORE UPDATE ON businesses
FOR EACH ROW
BEGIN
    IF NEW.merged_into_business_id IS NOT NULL AND NEW.merged_into_business_id = NEW.id THEN
        SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'businesses.merged_into_business_id cannot equal its own id';
    END IF;
END//
DELIMITER ;

CREATE TABLE IF NOT EXISTS business_public_ids (
    id BIGINT UNSIGNED PRIMARY KEY
) ENGINE=InnoDB;

DELIMITER //
CREATE TRIGGER trg_businesses_assign_public_id
BEFORE INSERT ON businesses
FOR EACH ROW
BEGIN
    DECLARE candidate BIGINT UNSIGNED;
    DECLARE attempts INT DEFAULT 0;
    DECLARE inserted INT DEFAULT 0;
    IF NEW.id IS NULL OR NEW.id < 100000 OR NEW.id > 999999 THEN
        WHILE inserted = 0 AND attempts < 40 DO
            SET candidate = 100000 + FLOOR(RAND() * 900000);
            SET attempts = attempts + 1;
            INSERT IGNORE INTO business_public_ids (id) VALUES (candidate);
            IF ROW_COUNT() = 1 THEN
                SET NEW.id = candidate;
                SET inserted = 1;
            END IF;
        END WHILE;
        IF inserted = 0 THEN
            SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'could not allocate a 6-digit business id';
        END IF;
    ELSE
        INSERT IGNORE INTO business_public_ids (id) VALUES (NEW.id);
    END IF;
END//
DELIMITER ;

CREATE INDEX idx_businesses_locality ON businesses(locality_id);
CREATE INDEX idx_businesses_phone_e164 ON businesses(phone_e164);
CREATE INDEX idx_businesses_website_domain ON businesses(website_domain);
CREATE INDEX idx_businesses_postal_code ON businesses(postal_code);
CREATE INDEX idx_businesses_last_seen ON businesses(last_seen_at);
CREATE FULLTEXT INDEX idx_businesses_name_fulltext ON businesses(normalized_name);

-- ---------------------------------------------------------------------
-- 6. Business categories (many-to-many)
-- ---------------------------------------------------------------------
CREATE TABLE business_categories (
    business_id   BIGINT UNSIGNED NOT NULL,
    category_id   BIGINT UNSIGNED NOT NULL,
    confidence    DECIMAL(5,4),
    first_seen_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (business_id, category_id),
    CONSTRAINT fk_business_categories_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE,
    CONSTRAINT fk_business_categories_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
    CONSTRAINT ck_business_categories_conf CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_business_categories_category_business ON business_categories(category_id, business_id);

-- ---------------------------------------------------------------------
-- 7. Source listings: latest normalized state per external source listing
-- ---------------------------------------------------------------------
CREATE TABLE source_listings (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    source_id           SMALLINT UNSIGNED NOT NULL,
    business_id         BIGINT UNSIGNED,
    source_record_key   VARCHAR(255) NOT NULL,
    key_method          VARCHAR(40)  NOT NULL,
    external_id         VARCHAR(255),
    listing_url         TEXT,
    source_name         VARCHAR(300),
    source_address      TEXT,
    source_phone        VARCHAR(100),
    source_website       TEXT,
    source_postal_code   VARCHAR(32),
    source_latitude       DECIMAL(9,6),
    source_longitude      DECIMAL(9,6),
    rating               DECIMAL(3,2),
    review_count          INT,
    source_status          VARCHAR(40),
    match_status            VARCHAR(24)  NOT NULL DEFAULT 'unmatched',
    match_confidence         DECIMAL(5,4),
    matched_by                VARCHAR(40),
    first_seen_at               DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at                 DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_scraped_at               DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    raw_payload                     JSON,
    created_at                       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at                        DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_source_listings_source FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT,
    CONSTRAINT fk_source_listings_business FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE SET NULL,
    CONSTRAINT uq_source_listing UNIQUE (source_id, source_record_key),
    CONSTRAINT ck_source_listing_rating CHECK (rating IS NULL OR rating BETWEEN 0 AND 5),
    CONSTRAINT ck_source_listing_reviews CHECK (review_count IS NULL OR review_count >= 0),
    CONSTRAINT ck_source_listing_match_status CHECK (match_status IN ('unmatched','matched','review','ignored')),
    CONSTRAINT ck_source_listing_match_conf CHECK (match_confidence IS NULL OR match_confidence BETWEEN 0 AND 1),
    CONSTRAINT ck_source_listing_lat CHECK (source_latitude IS NULL OR source_latitude BETWEEN -90 AND 90),
    CONSTRAINT ck_source_listing_lon CHECK (source_longitude IS NULL OR source_longitude BETWEEN -180 AND 180)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_source_listings_business ON source_listings(business_id);
CREATE INDEX idx_source_listings_last_seen ON source_listings(last_seen_at);
CREATE INDEX idx_source_listings_match_status ON source_listings(match_status);
CREATE INDEX idx_source_listings_external_id ON source_listings(source_id, external_id);

-- ---------------------------------------------------------------------
-- 8. Scrape targets: what should be searched
-- ---------------------------------------------------------------------
CREATE TABLE scrape_targets (
    id               BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    source_id        SMALLINT UNSIGNED NOT NULL,
    category_id      BIGINT UNSIGNED NOT NULL,
    locality_id      BIGINT UNSIGNED NOT NULL,
    query_variant    VARCHAR(80) NOT NULL DEFAULT 'default',
    query_text       TEXT,
    priority         SMALLINT NOT NULL DEFAULT 50,
    enabled          BOOLEAN  NOT NULL DEFAULT TRUE,
    last_attempt_at  DATETIME,
    last_success_at  DATETIME,
    next_run_at      DATETIME,
    created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_scrape_targets_source FOREIGN KEY (source_id) REFERENCES sources(id) ON DELETE RESTRICT,
    CONSTRAINT fk_scrape_targets_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
    CONSTRAINT fk_scrape_targets_locality FOREIGN KEY (locality_id) REFERENCES localities(id) ON DELETE RESTRICT,
    CONSTRAINT uq_scrape_target UNIQUE (source_id, category_id, locality_id, query_variant),
    CONSTRAINT ck_scrape_target_priority CHECK (priority BETWEEN 1 AND 100)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_scrape_targets_due ON scrape_targets(enabled, next_run_at, priority);

-- ---------------------------------------------------------------------
-- 9. Scrape runs
-- ---------------------------------------------------------------------
CREATE TABLE scrape_runs (
    id                 BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    scrape_target_id   BIGINT UNSIGNED NOT NULL,
    status             VARCHAR(24) NOT NULL DEFAULT 'pending',
    started_at         DATETIME,
    completed_at       DATETIME,
    records_found      INT NOT NULL DEFAULT 0,
    records_inserted   INT NOT NULL DEFAULT 0,
    records_updated    INT NOT NULL DEFAULT 0,
    records_matched    INT NOT NULL DEFAULT 0,
    records_failed     INT NOT NULL DEFAULT 0,
    worker_name        VARCHAR(120),
    code_version       VARCHAR(120),
    parameters         JSON,
    error_message      TEXT,
    created_at         DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_scrape_runs_target FOREIGN KEY (scrape_target_id) REFERENCES scrape_targets(id) ON DELETE RESTRICT,
    CONSTRAINT ck_scrape_runs_status CHECK (status IN ('pending','running','succeeded','partial','failed','cancelled')),
    CONSTRAINT ck_scrape_runs_counts CHECK (
        records_found >= 0 AND records_inserted >= 0 AND records_updated >= 0
        AND records_matched >= 0 AND records_failed >= 0
    )
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_scrape_runs_target_started ON scrape_runs(scrape_target_id, started_at DESC);
CREATE INDEX idx_scrape_runs_status_started ON scrape_runs(status, started_at DESC);

-- ---------------------------------------------------------------------
-- 10. Raw scrape records: immutable-ish evidence per run
-- ---------------------------------------------------------------------
CREATE TABLE raw_scrape_records (
    id                  BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    scrape_run_id       BIGINT UNSIGNED NOT NULL,
    source_record_key   VARCHAR(255) NOT NULL,
    external_id         VARCHAR(255),
    raw_payload         JSON NOT NULL,
    parse_status        VARCHAR(24) NOT NULL DEFAULT 'pending',
    parse_error         TEXT,
    source_listing_id   BIGINT UNSIGNED,
    scraped_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at          DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_raw_records_run FOREIGN KEY (scrape_run_id) REFERENCES scrape_runs(id) ON DELETE RESTRICT,
    CONSTRAINT fk_raw_records_listing FOREIGN KEY (source_listing_id) REFERENCES source_listings(id) ON DELETE SET NULL,
    CONSTRAINT uq_raw_run_source_key UNIQUE (scrape_run_id, source_record_key),
    CONSTRAINT ck_raw_parse_status CHECK (parse_status IN ('pending','parsed','failed','ignored'))
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_raw_scrape_run ON raw_scrape_records(scrape_run_id);
CREATE INDEX idx_raw_parse_status ON raw_scrape_records(parse_status);
CREATE INDEX idx_raw_source_listing ON raw_scrape_records(source_listing_id);

-- ---------------------------------------------------------------------
-- 11. Canonical merge audit
-- ---------------------------------------------------------------------
CREATE TABLE business_merge_events (
    id                       BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    surviving_business_id    BIGINT UNSIGNED NOT NULL,
    merged_business_id       BIGINT UNSIGNED NOT NULL,
    match_score              DECIMAL(5,4),
    reason                   TEXT NOT NULL,
    merge_method             VARCHAR(40) NOT NULL,
    created_by               VARCHAR(120),
    created_at               DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT fk_merge_survivor FOREIGN KEY (surviving_business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
    CONSTRAINT fk_merge_merged FOREIGN KEY (merged_business_id) REFERENCES businesses(id) ON DELETE RESTRICT,
    CONSTRAINT ck_merge_not_self CHECK (surviving_business_id <> merged_business_id),
    CONSTRAINT ck_merge_score CHECK (match_score IS NULL OR match_score BETWEEN 0 AND 1)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE INDEX idx_merge_survivor ON business_merge_events(surviving_business_id);
CREATE INDEX idx_merge_merged ON business_merge_events(merged_business_id);

SET FOREIGN_KEY_CHECKS = 1;
