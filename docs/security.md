# Security boundaries and deployment checks

The single-machine demo uses loopback. Never publish the Vite server,
simulator token or H2 demo directly on a public network.

* **Identity.** Access tokens expire after one hour. The server issues them
  after local bcrypt password verification. An external OAuth provider,
  password resets, immediate session invalidation on role changes and
  distributed rate limiting remain production work. Browser session state
  stays in memory. Use a TLS reverse proxy with restricted origins and upload
  limits. The application counts attempts by the connecting IP.
* **Certificates.** Disable simulator access by omitting EF_DEVICE_TOKEN in
  the control plane. Use a private CA, separate per-device key material and
  the certificate pinning API. Rotate a pin or mark it revoked. The mTLS
  test creates short-lived certificates in a disposable directory.
  For a Linux device, generate bindings with `make contracts` and run
  `PYTHONPATH=build/proto python3 tools/uplink.py DEVICE HOST:9090 CREDENTIAL_DIR --once`
  after enrollment. The private directory contains ca.pem, device.pem and
  device.key and holds a bounded SQLite retry queue. Do not put it in Git.
  The optional systemd template assumes an edgefabric system user, installed
  tree in /opt/edgefabric, EF_ID and EF_ENDPOINT in /etc/edgefabric/uplink.env
  and credentials under /var/lib/edgefabric. This client sends measured CPU
  inference data only. It does not execute remote commands.
* **Deployment.** Provision an Ed25519 verification key out of band.
  The simulator checks a signature bound to the rollout ID, operation,
  artifact ID, name, version, processor, digest and device. It resumes a
  partial transfer with Range, checks SHA-256 and accepts only the known
  CPU fixture. If the locally built agent exists, it also runs dark and
  bright test inputs. A signed rollback restores the previous local slot
  without lowering the version floor. Device state must be kept private
  and persistent. An attacker able to replace slot metadata can defeat
  local replay protection. Hardware secure boot and monotonic counters
  are outside this demonstration.
* **Artifacts.** Registry metadata and file extensions alone do not make
  an uploaded model safe to execute. Keep operator accounts restricted.
  Never run untrusted artifacts in a privileged vendor process. A physical
  deployment needs a trusted build and calibration pipeline, enforced target
  compatibility, device-side verification and a verified boot chain. The
  simulator refuses arbitrary packages and STM32 images. There is no
  automatic MCU flashing path.
* **Availability.** Loss of the control plane leaves local inference
  independent. The bounded outboxes discard oldest measurements on overflow.
  An offline alert signals missing messages. Set retention rules for the
  database in a persistent deployment. A shared simulator token can affect
  any unpinned demo identity and must be kept out of the physical fleet.
