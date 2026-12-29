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
