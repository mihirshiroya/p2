#include "scheduler/policy.hpp"
#include <gtest/gtest.h>
using namespace ef;
using namespace std::chrono_literals;
TEST(Schedule, Overload) {
  auto t = Clock::now();
  ReadyQueue q;
  for (int i = 0; i < 100; ++i)
    q.push({"zone", {}, Priority::Batch, t + 20ms});
  q.push({"zone", {}, Priority::Critical, t + 15ms});
  q.push({"zone", {}, Priority::Critical, t + 10ms});
  EXPECT_EQ(q.top().deadline, t + 10ms);
  std::array<Profile, 1> p{{{"zone", "a", "cpu", .9, 4000, 0, 1}}};
  int drops = 0;
  while (!q.empty()) {
    auto d = ef::select(q.top(), p, t);
    if (q.top().priority == Priority::Critical)
      EXPECT_EQ(d.reason, "admitted");
    if (d.placement)
      ++p.front().queued;
    else
      ++drops;
    q.pop();
  }
  EXPECT_EQ(drops, 99);
}
TEST(Schedule, Constraints) {
  auto t = Clock::now();
  std::array<Profile, 2> p{{{"zone", "a", "cpu", .90, 4000, 0, 2},
                            {"zone", "b", "gpu", .95, 8000, 1000, 3}}};
  Request q{"zone", {}, Priority::RealTime, t + 10ms};
  EXPECT_EQ(ef::select(q, p, t).placement.value().variant, "b");
  p[1].queued = 1;
  EXPECT_EQ(ef::select(q, p, t).placement.value().variant, "a");
  q.min_accuracy = .93;
  EXPECT_EQ(ef::select(q, p, t).reason, "deadline");
  q.priority = Priority::Critical;
  EXPECT_EQ(ef::select(q, p, t).reason, "critical-best-effort");
  EXPECT_EQ(ef::select(q, p, t + 11ms).reason, "stale");
  p[1].healthy = false;
  EXPECT_FALSE(ef::select(q, p, t).placement);
}
