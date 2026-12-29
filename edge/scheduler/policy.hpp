#pragma once
#include "core/api.hpp"
#include "governor/control.hpp"
#include <optional>
#include <queue>
#include <span>
namespace ef {
struct Before {
  bool operator()(const Request &a, const Request &b) const {
    return std::tie(a.priority, a.deadline) > std::tie(b.priority, b.deadline);
  }
};
using ReadyQueue = std::priority_queue<Request, std::vector<Request>, Before>;
struct Profile {
  std::string model, variant, processor;
  double accuracy, p99_us, transfer_us, energy_mj;
  unsigned queued = 0;
  bool healthy = true;
  double finish() const { return (1.0 + queued) * p99_us + transfer_us; }
};
struct Decision {
  std::optional<Profile> placement;
  std::string reason;
};
Decision select(const Request &, std::span<const Profile>,
                Clock::time_point now, const Governor &gov = {});
void schedule_demo();
} // namespace ef
