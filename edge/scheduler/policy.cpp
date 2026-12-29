#include "scheduler/policy.hpp"
#include <iostream>
namespace ef {
Decision select(const Request &req, std::span<const Profile> profiles,
                Clock::time_point now, const Governor &gov) {
  double budget = us(now, req.deadline);
  if (budget <= 0)
    return {{}, "stale"};
  const Profile *best = nullptr, *fastest = nullptr;
  for (auto &p : profiles) {
    if (!p.healthy || p.model != req.model || p.accuracy < req.min_accuracy)
      continue;
    if (!gov.allow(req.priority, p.queued, p.p99_us, p.energy_mj))
      continue;
    // Keep one of four queue slots for critical work. Bound non-preemptible
    // blocking.
    if (req.priority != Priority::Critical &&
        (p.queued >= 3 ||
         (req.priority == Priority::Batch && p.p99_us > 10000)))
      continue;
    if (p.queued >= 4)
      continue;
    if (!fastest || p.finish() < fastest->finish())
      fastest = &p;
    if (p.finish() > budget)
      continue;
    if (gov.state >= Heat::Warm && best) {
      if (p.energy_mj < best->energy_mj)
        best = &p;
      continue;
    }
    if (!best || p.accuracy > best->accuracy + 0.001 ||
        (std::abs(p.accuracy - best->accuracy) <= 0.001 &&
         std::pair{p.energy_mj, p.finish()} <
             std::pair{best->energy_mj, best->finish()}))
      best = &p;
  }
  if (best)
    return {*best, "admitted"};
  if (fastest && req.priority == Priority::Critical)
    return {*fastest, "critical-best-effort"};
  return {{}, fastest ? "deadline" : "unavailable"};
}
void schedule_demo() {
  using namespace std::chrono_literals;
  auto now = Clock::now();
  ReadyQueue queue;
  auto governor = configured_governor();
  if (auto t = read_sensors().temperature)
    governor.update(*t);
  for (int i = 0; i < 20; ++i)
    queue.push({"zone", {}, Priority::Batch, now + 40ms});
  queue.push({"zone", {}, Priority::Critical, now + 10ms});
  std::array<Profile, 2> table{{{"zone", "full", "gpu", .95, 14000, 500, 15},
                                {"zone", "small", "cpu", .87, 4000, 0, 8}}};
  while (!queue.empty()) {
    auto q = queue.top();
    queue.pop();
    auto d = select(q, table, now, governor);
    if (d.placement)
      for (auto &p : table)
        if (p.variant == d.placement->variant)
          ++p.queued;
    std::cout << "{\"priority\":" << int(q.priority) << ",\"variant\":\""
              << (d.placement ? d.placement->variant : "none")
              << "\",\"reason\":\"" << d.reason << "\"}\n";
  }
}
} // namespace ef
