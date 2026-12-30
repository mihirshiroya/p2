#include "ipc/pipeline.hpp"
#include "core/api.hpp"
#include "profiling/latency.hpp"
#include "scheduler/policy.hpp"
#include <atomic>
#include <iostream>
#include <poll.h>
#include <thread>
#include <sys/mman.h>
#include <sys/prctl.h>
#include <sys/socket.h>
#include <sys/wait.h>
#include <unistd.h>

namespace ef {
namespace {
enum State { Free, Ready, Reading, Done };
struct Slot {
  std::atomic<State> state{Free};
  int sequence;
  double scheduler_us, capture_us;
  Sensors sensors;
  Heat heat;
  Clock::time_point start, sent;
  std::array<unsigned char, 1920 * 1080 * 3> frame;
  Image tensor;
};
static_assert(std::atomic<State>::is_always_lock_free);
using Ring = std::array<Slot, 3>;
class Memory {
public:
  Ring *ring;
  Memory() {
    auto p = mmap(nullptr, sizeof(Ring), PROT_READ | PROT_WRITE,
                  MAP_SHARED | MAP_ANONYMOUS, -1, 0);
    if (p == MAP_FAILED)
      throw std::runtime_error("cannot map frame ring");
    ring = new (p) Ring;
  }
  ~Memory() { munmap(ring, sizeof(Ring)); }
};
struct Result {
  int sequence;
  float score;
  double handoff, pre, infer;
};
struct WorkerError : std::runtime_error {
  using std::runtime_error::runtime_error;
};
template <class T> void put(int fd, const T &msg) {
  if (send(fd, &msg, sizeof(msg), MSG_NOSIGNAL) != sizeof(msg))
    throw WorkerError("worker channel closed");
}
Result get(int fd, int timeout) {
  pollfd p{fd, POLLIN, 0};
  Result r;
  if (poll(&p, 1, timeout) <= 0 || recv(fd, &r, sizeof(r), 0) != sizeof(r))
    throw WorkerError("worker timed out or died");
  return r;
}
void run(int fd, Ring &ring, const Variant &v) {
  auto backend = open_backend(v.processor);
  backend->load(v);
  if (backend->execute({v.model, std::make_shared<Image>()}) != 0)
    throw std::runtime_error("worker warm-up failed");
  put(fd, Result{-1, 0, 0, 0, 0});
  int seq;
  while (recv(fd, &seq, sizeof(seq), 0) == sizeof(seq)) {
    auto received = Clock::now();
    put(fd, Result{-2, 0, 0, 0, 0}); // Liveness acknowledgment for this job.
    auto &s = ring.at(seq % ring.size());
    State expected = Ready;
    if (!s.state.compare_exchange_strong(expected, Reading) ||
        s.sequence != seq)
      throw std::runtime_error("invalid buffer ownership");
    // Nearest-neighbor RGB24 to normalized grayscale. No IPC payload pixels.
    for (size_t y = 0; y < 32; y++)
      for (size_t x = 0; x < 32; x++) {
        auto offset = (y * 1080 / 32 * 1920 + x * 1920 / 32) * 3;
        s.tensor[y * 32 + x] =
            (s.frame[offset] + s.frame[offset + 1] + s.frame[offset + 2]) /
            765.f;
      }
    auto ready = Clock::now();
    auto view = std::shared_ptr<const Image>(&s.tensor, [](auto *) {});
    float score = backend->execute({v.model, view});
    auto end = Clock::now();
    Result result{seq, score, us(s.sent, received), us(received, ready),
                  us(ready, end)};
    s.state.store(Done);
    put(fd, result);
  }
}
struct Worker {
  pid_t pid;
  int fd;
  Worker(Ring &ring, const Variant &v, std::initializer_list<int> siblings = {}) {
    int ends[2];
    if (socketpair(AF_UNIX, SOCK_SEQPACKET | SOCK_CLOEXEC, 0, ends))
      throw std::runtime_error("socketpair failed");
    const auto supervisor = getpid();
    pid = fork();
    if (pid == 0) {
      // A standby must not keep another worker's channel open or survive
      // termination of the supervisor, even if it is stopped during a drill.
      if (prctl(PR_SET_PDEATHSIG, SIGKILL) < 0 || getppid() != supervisor)
        _exit(2);
      for (int other : siblings)
        close(other);
      close(ends[0]);
      try {
        run(ends[1], ring, v);
        _exit(0);
      } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        _exit(2);
      }
    }
    close(ends[1]);
    fd = ends[0];
    if (pid < 0) {
      close(fd);
      throw std::runtime_error("fork failed");
    }
    try {
      get(fd, 30000);
    } catch (...) {
      stop();
      throw;
    }
  }
  void stop() {
    close(fd);
    kill(pid, SIGKILL);
    while (waitpid(pid, nullptr, 0) < 0 && errno == EINTR) {
    }
  }
  ~Worker() { stop(); }
};
} // namespace
void pipeline(int count, std::string processor, bool camera, int faults,
              bool hang) {
  Memory memory;
  auto &ring = *memory.ring;
  auto variant = manifest(processor);
  auto worker = std::make_unique<Worker>(ring, variant);
  // The breaker permits two retries. Warm exactly that many isolated CPU
  // workers before accepting frames so neither failover waits for model load.
  auto fallback = manifest("cpu");
  std::array<std::unique_ptr<Worker>, 2> standby;
  standby[0].reset(new Worker(ring, fallback, {worker->fd}));
  standby[1].reset(new Worker(ring, fallback, {worker->fd, standby[0]->fd}));
  std::array<Profile, 1> profiles{
      {{variant.model, variant.precision, processor, 1, 5000, 0, 0}}};
  RollingLatency latency;
  auto governor = configured_governor();
  // A paced source should return each decision immediately instead of blocking
  // on the next two captures. Leave the full ring in use for saturation tests.
  int interval = 0;
  if (const char *value = std::getenv("EF_FRAME_INTERVAL_US"))
    interval = std::stoi(value);
  if (interval < 0 || interval > 1000000)
    throw std::invalid_argument("invalid frame interval");
  auto next = Clock::now();
  auto drill_start = next;
  int drill_seconds = 0, injected = 0;
  if (!camera && interval && std::getenv("EF_SOAK_SECONDS")) {
    drill_seconds = std::stoi(std::getenv("EF_SOAK_SECONDS"));
    if (drill_seconds < 10)
      throw std::invalid_argument("soak must last at least ten seconds");
  }
  int depth = (interval || camera || count == 1) ? 1 : int(ring.size());
  Sensors sensors;
  auto next_sensor_read = Clock::time_point::min();
  int submitted = 0, completed = 0;
  size_t failures = 0;
  auto last_failure = Clock::now();
  const char *cause = "timeout_or_exit";
  std::optional<Clock::time_point> incident;
  double recovery_us = 0;
  while (completed < count) {
    try {
      while (submitted < count && submitted - completed < depth) {
        // Retire a finished frame before spending another capture interval
        // filling the ring. Keep capture concurrent while inference is active.
        if (submitted > completed && ring[completed % ring.size()].state.load() == Done)
          break;
        if (interval) {
          std::this_thread::sleep_until(next);
          next = Clock::now() + std::chrono::microseconds(interval);
        }
        auto &s = ring.at(submitted % ring.size());
        if (s.state.load() != Free)
          throw std::runtime_error("ring full");
        s.start = Clock::now();
        if (camera) {
          if (!std::cin.read(reinterpret_cast<char *>(s.frame.data()),
                             s.frame.size()))
            throw std::runtime_error("short RGB24 frame");
        } else
          s.frame.fill(submitted % 2 ? 200 : 50);
        s.capture_us = us(s.start, Clock::now());
        s.sequence = submitted;
        // Sample board monitors at most once per 10 ms instead of issuing
        // filesystem lookups for every synthetic frame under saturation.
        if (s.start >= next_sensor_read) {
          sensors = read_sensors();
          next_sensor_read = s.start + std::chrono::milliseconds(10);
        }
        s.sensors = sensors;
        if (s.sensors.temperature)
          governor.update(*s.sensors.temperature);
        s.heat = governor.state;
        auto decision_start = Clock::now();
        profiles[0].queued = submitted - completed;
        auto decision =
            select({variant.model,
                    {},
                    Priority::Critical,
                    decision_start + std::chrono::milliseconds(100)},
                   profiles, decision_start, governor);
        if (!decision.placement)
          throw std::runtime_error(decision.reason);
        s.sent = Clock::now();
        s.scheduler_us = us(decision_start, s.sent);
        s.state.store(Ready);
        int seq = submitted++;
        if (drill_seconds && injected < 2 &&
            us(drill_start, s.sent) >= drill_seconds * 1e6 * (injected + 1) / 3) {
          hang = injected++ == 1;
          faults = 1;
        }
        if (faults > 0) {
          --faults;
          cause = hang ? "SIGSTOP" : "SIGKILL";
          incident = Clock::now();
          if (kill(worker->pid, hang ? SIGSTOP : SIGKILL))
            throw WorkerError("fault injection failed");
        }
        put(worker->fd, seq);
      }
      // Keep time for the CPU retry inside the paced stream's 100 ms budget.
      // Saturated batch runs may queue multiple jobs and use a wider watchdog.
      if (get(worker->fd, depth == 1 ? 20 : 300).sequence != -2)
        throw WorkerError("missing heartbeat");
      auto result = get(worker->fd, depth == 1 ? 45 : 400);
      if (incident) {
        recovery_us = us(*incident, Clock::now());
        incident.reset();
      }

      auto &s = ring.at(completed % ring.size());
      if (result.sequence != completed || s.state.load() != Done)
        throw std::runtime_error("stale result");
      // Include preprocessing and a 10% margin for dispatch jitter.
      profiles[0].p99_us = latency.update(result.pre + result.infer) * 1.1;
      auto post = Clock::now();
      bool detected = result.score >= variant.threshold;
      auto end = Clock::now();
      std::cout << std::boolalpha << "{\"sample\":" << completed
                << ",\"warmup\":false,\"capture_us\":" << s.capture_us
                << ",\"handoff_us\":" << result.handoff
                << ",\"predicted_p99_us\":" << profiles[0].p99_us
                << ",\"recovery_us\":" << recovery_us
                << ",\"recovery_cause\":\"" << (recovery_us ? cause : "") << "\""
                << ",\"recovered\":" << (failures > 0) << ",\"processor\":\""
                << variant.processor << "\""
                << ",\"scheduler_us\":" << s.scheduler_us
                << ",\"pre_us\":" << result.pre
                << ",\"infer_us\":" << result.infer
                << ",\"heat\":" << int(s.heat) << ",\"energy_mj\":"
                << (s.sensors.watts
                        ? std::to_string(*s.sensors.watts * result.infer / 1000)
                        : "null")
                << ",\"post_us\":" << us(post, end)
                << ",\"total_us\":" << us(s.start, end)
                << ",\"score\":" << result.score << ",\"detected\":" << detected
                << "}\n";
      if (interval || camera) std::cout.flush();
      s.state.store(Free);
      ++completed;
      recovery_us = 0;
      cause = "timeout_or_exit";
      // Replenish after sustained healthy service. Repeated failures during
      // the cooldown still open the breaker, including failed warmups.
      if (failures && Clock::now() - last_failure >= std::chrono::seconds(60)) {
        if (failures == 2)
          standby[1].reset(new Worker(ring, fallback, {worker->fd}));
        standby[0].reset(new Worker(ring, fallback, {worker->fd, standby[1]->fd}));
        failures = 0;
      }
    } catch (const WorkerError &e) {
      if (!incident)
        incident = ring.at(completed % ring.size()).sent;
      last_failure = Clock::now();
      worker.reset(); // reap before reclaiming reader-owned slots
      if (failures == standby.size())
        throw std::runtime_error("worker circuit open");
      std::cerr << e.what() << ", quarantining " << variant.processor
                << ", retrying on CPU\n";
      variant = fallback;
      latency = RollingLatency{};
      profiles[0].p99_us = 5000;
      profiles[0].processor = variant.processor;
      profiles[0].variant = variant.precision;
      worker = std::move(standby[failures++]);
      if (faults > 0) {
        --faults;
        incident = Clock::now();
        if (kill(worker->pid, hang ? SIGSTOP : SIGKILL))
          throw WorkerError("fault injection failed");
      }
      for (int seq = completed; seq < submitted; seq++) {
        auto &slot = ring.at(seq % ring.size());
        slot.sent = Clock::now();
        slot.state.store(Ready);
        try {
          put(worker->fd, seq);
        } catch (const WorkerError &) {
          break;
        }
      }
    }
  }
}
} // namespace ef
