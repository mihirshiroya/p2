-- Device timestamps are Unix milliseconds. One UTC day per partition.
CREATE EXTENSION IF NOT EXISTS timescaledb;
SELECT create_hypertable('metric', 'ts', chunk_time_interval => 86400000::BIGINT, migrate_data => TRUE);
