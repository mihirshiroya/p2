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
TEST(Governor, Hysteresis) {
  Governor g;
  g.update(70);
  EXPECT_EQ(g.state, Heat::Warm);
  EXPECT_FALSE(g.allow(Priority::Batch, 1, 4000, 2));
  g.update(82);
  EXPECT_EQ(g.state, Heat::Hot);
  g.update(76);
  EXPECT_EQ(g.state, Heat::Hot);
  EXPECT_FALSE(g.allow(Priority::Batch, 0, 4000, 2));
  g.update(92);
  EXPECT_FALSE(g.allow(Priority::RealTime, 0, 4000, 2));
  EXPECT_TRUE(g.allow(Priority::Critical, 0, 4000, 2));
  g.update(64);
  EXPECT_EQ(g.state, Heat::Normal);
}
TEST(Governor, PowerBudget) {
  auto t = Clock::now();
  Governor g;
  std::array<Profile, 2> p{{{"zone", "a", "cpu", .90, 4000, 0, 2},
                            {"zone", "b", "gpu", .95, 8000, 1000, 100}}};
  Request q{"zone", {}, Priority::Interactive, t + 10ms};
  EXPECT_EQ(ef::select(q, p, t, g).placement.value().variant, "b");
  g.limits.watts = 7;
  EXPECT_EQ(ef::select(q, p, t, g).placement.value().variant, "a");
}
#include "profiling/latency.hpp"
TEST(Profiling, RollingP99) {
  RollingLatency latency;
  latency.update(5000);
  latency.update(4000);
  for (int i = 0; i < 125; ++i)
    latency.update(100);
  EXPECT_EQ(latency.update(100), 4000);
  EXPECT_EQ(latency.update(100), 100);
}
