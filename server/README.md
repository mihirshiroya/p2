# EdgeFabric control plane

Use Maven 3.9 and JDK 25. The build also targets Java 21 bytecode. Run
`mvn verify` here to generate Java bindings from `../proto`, start a
temporary H2 database and exercise the REST service. Launch
`java -jar target/edgefabric.jar` with a private `EF_ADMIN_PASSWORD` for
first boot (12 characters minimum, 72 UTF-8 bytes maximum).

The default H2 database is in memory. For persistence set
`SPRING_DATASOURCE_URL` to a PostgreSQL JDBC URL,
`SPRING_DATASOURCE_USERNAME` and `SPRING_DATASOURCE_PASSWORD`.
For TimescaleDB also set
`SPRING_FLYWAY_LOCATIONS=classpath:db/migration,classpath:db/timescale`.
The optional migration partitions telemetry by day using Unix milliseconds.
Use a fresh disposable database for integration tests by setting
`EF_TEST_URL`, `EF_TEST_USER`, `EF_TEST_PASSWORD` and optionally
`EF_TEST_MIGRATIONS` with the same locations. Tests write users and data.

## Identity and transport

* Put port 8090 behind HTTPS for non-local use. Never expose the HTTP
  application directly to public networks. POST JSON with `username`
  (initially `admin`) and `password` to `/api/v1/auth`. Supply the returned
  JWT as an Authorization bearer header, including for the SSE stream.
  Tokens expire in an hour or on restart. The API description is available
  at `GET /api/v1/openapi` after login. The login limit is 20 requests per
  minute per connecting IP. Behind a proxy that limit is shared.
* Viewers can read operational information. Operators can upload artifacts,
  start and undo deployments, inject simulated faults and run benchmarks.
  Admins also enrol devices, pin client certificates, add accounts and
  inspect audit records. User tokens cannot submit device metrics.
* `EF_DEVICE_TOKEN` enables the trusted **local simulator only**. Use a
  random value of at least 24 characters. Any holder can impersonate an
  unpinned simulator and download artifacts. Leave this unset with physical
  devices. For device ingest use `EF_GRPC_CERT`, `EF_GRPC_KEY` and
  `EF_GRPC_CA` pointing to the PEM server certificate chain, unencrypted
  private key and trusted client CA respectively. The listener is disabled
  until configured. `EF_GRPC_PORT` defaults to 9090.
* POST `{id,name,board}` to `/api/v1/devices` as an admin. POST
  `{"sha256":"<lowercase hex of the DER certificate digest>"}` to
  `/api/v1/devices/{id}/certificate` to pin or rotate a leaf certificate.
  Use `"revoked"` in that field to disable ingestion for the device.
  The server checks pins on every message in the bidirectional gRPC stream.
  Provision client certificates and keys out of band.
* `EF_WEBHOOK` optionally receives JSON via HTTPS when an alert opens.
  Delivery is best effort. These notifications are outside the safety loop.

## Deployments and reports

Provide `EF_SIGNING_KEY` as base64 PKCS#8 DER and `EF_PUBLIC_KEY` as
base64 SubjectPublicKeyInfo DER from the same Ed25519 key pair. Pin the
public key on devices over a trusted channel. Without these settings
the local demo generates an ephemeral pair and loses it on restart.

An operator uploads model metadata and up to 100 MiB of bytes. The
server checks the filename extension and the profile ranges, stores
a SHA-256 checksum and issues signed commands bound to each device.
The first device is the canary. Subsequent devices wait until the
canary reports healthy. A failed install receipt or two minutes without
completing a rollout stage requests rollback on all attempted targets.
The server waits for successful rollback receipts before recording
`ROLLED_BACK`. The simulator handles the actual slot swap and model checks.

The browser playground validates the image header and gives a routing
estimate from recent telemetry. The benchmark API summarizes the last
120 reported windows and preserves their dates. Use the edge benchmark
suite for measured inference results. For history,
`/api/v1/metrics?device=ID&stride=N` samples every Nth observation,
where N ranges from 1 through 60. Replayed samples are deduplicated by
device and timestamp. Older observations cannot replace newer readings.
