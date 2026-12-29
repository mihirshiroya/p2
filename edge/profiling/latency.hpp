#pragma once
#include <algorithm>
#include <array>
#include <cmath>
#include <span>
#include <stdexcept>
#include <string>
namespace ef {
inline double p99(std::span<double> data) {
  if (data.empty())
    throw std::invalid_argument("empty sample");
  auto kth =
      data.begin() + static_cast<size_t>(std::ceil(0.99 * data.size())) - 1;
  std::nth_element(data.begin(), kth, data.end());
  return *kth;
}
class RollingLatency {
  std::array<double, 128> window{};
  size_t samples = 0;

public:
  double update(double measured) {
    window[samples++ % window.size()] = measured;
    auto copy = window;
    return p99(std::span(copy).first(std::min(samples, copy.size())));
  }
};
void partition(int iterations, const std::string &first);
} // namespace ef
