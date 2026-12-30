#include "core/api.hpp"
#include <gtest/gtest.h>
using namespace ef;
TEST(Cpu, DetectsBrightRegion) {
  auto backend = cpu();
  auto input = std::make_shared<Image>();
  Request req{"zone", input};
  EXPECT_THROW(backend->submit(req), std::invalid_argument);
  backend->load(manifest());
  ASSERT_TRUE(backend->healthy());
  EXPECT_EQ(backend->submit(req).get(), 0);
  for (int y = 0; y < 8; ++y)
    std::fill_n(input->data() + 32 * y, 8, 1.f);
  EXPECT_EQ(backend->submit(req).get(), 1);
}
TEST(Cpu, RejectsMissingVariant) {
  EXPECT_THROW(manifest("unknown"), std::runtime_error);
}
TEST(Backends, Conformance) {
  for (auto name : {"cpu", "gpu", "npu"}) {
    std::unique_ptr<IBackend> backend;
    try {
      backend = open_backend(name);
    } catch (const std::invalid_argument &) {
      continue;
    }
    if (!backend->probe().available)
      continue;
    backend->load(manifest(name));
    for (int n = 0; n < 200; n++) {
      auto image = std::make_shared<Image>();
      image->fill(n / 200.f);
      EXPECT_NEAR(backend->submit({"zone", image}).get(), n / 200.f, 0.02)
          << name;
    }
  }
}
TEST(Cpu, DrainsAcceptedWorkAndDropsStaleRequests) {
  auto backend = cpu();
  backend->load(manifest());
  auto image = std::make_shared<Image>();
  image->fill(.5f);
  auto stale = backend->submit({"zone", image, Priority::Batch, Clock::now()});
  std::array<std::future<float>, 3> results;
  for (auto &r : results)
    r = backend->submit({"zone", image});
  backend.reset();
  EXPECT_THROW(stale.get(), std::runtime_error);
  for (auto &r : results)
    EXPECT_EQ(r.get(), .5f);
}
