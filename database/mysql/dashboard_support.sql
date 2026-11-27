-- Optional dashboard support tables. Review/apply explicitly after the canonical schema.
-- This file does not alter or seed canonical business data.
CREATE TABLE IF NOT EXISTS dashboard_users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(320) NOT NULL UNIQUE,
  display_name VARCHAR(180) NOT NULL,
  role VARCHAR(24) NOT NULL DEFAULT 'admin',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS activity_logs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  actor_user_id BIGINT UNSIGNED NULL,
  action VARCHAR(120) NOT NULL,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(255),
  details_json JSON,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS app_settings (
  setting_key VARCHAR(100) PRIMARY KEY,
  setting_value TEXT,
  updated_by_user_id BIGINT UNSIGNED,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS business_match_candidates (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  business_a_id BIGINT UNSIGNED NOT NULL,
  business_b_id BIGINT UNSIGNED NOT NULL,
  match_score DECIMAL(5,4),
  signals_json JSON,
  status VARCHAR(24) NOT NULL DEFAULT 'pending',
  reviewed_by_user_id BIGINT UNSIGNED,
  reviewed_at DATETIME,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY candidate_pair(business_a_id,business_b_id),
  FOREIGN KEY (business_a_id) REFERENCES businesses(id) ON DELETE CASCADE,
  FOREIGN KEY (business_b_id) REFERENCES businesses(id) ON DELETE CASCADE
);
CREATE TABLE IF NOT EXISTS data_issues (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  entity_type VARCHAR(80) NOT NULL,
  entity_id VARCHAR(255) NOT NULL,
  issue_type VARCHAR(100) NOT NULL,
  severity VARCHAR(20) NOT NULL,
  status VARCHAR(24) NOT NULL DEFAULT 'open',
  detected_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  resolved_at DATETIME,
  UNIQUE KEY issue_identity(entity_type,entity_id,issue_type)
);
CREATE TABLE IF NOT EXISTS business_attributes (
  business_id BIGINT UNSIGNED NOT NULL,
  attribute_key VARCHAR(180) NOT NULL,
  attribute_value TEXT,
  PRIMARY KEY(business_id,attribute_key),
  FOREIGN KEY (business_id) REFERENCES businesses(id) ON DELETE CASCADE
);
