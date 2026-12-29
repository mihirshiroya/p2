CREATE TABLE variant (
    id VARCHAR(36) PRIMARY KEY, name VARCHAR(64) NOT NULL, revision INT NOT NULL,
    processor VARCHAR(64) NOT NULL, metadata TEXT NOT NULL, artifact BYTEA NOT NULL,
    UNIQUE(name,revision,processor)
);
CREATE TABLE deployment (
    id VARCHAR(36) PRIMARY KEY, model_id VARCHAR(36) NOT NULL REFERENCES variant,
    status VARCHAR(20) NOT NULL, ts BIGINT NOT NULL, changed BIGINT NOT NULL
);
CREATE TABLE deployment_target (
    rollout VARCHAR(36) NOT NULL REFERENCES deployment, device VARCHAR(64) NOT NULL REFERENCES device,
    stage INT NOT NULL, state VARCHAR(16) NOT NULL, PRIMARY KEY(rollout,device)
);
