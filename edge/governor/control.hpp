#pragma once
#include "core/api.hpp"
#include <optional>
namespace ef {
enum class Heat { Normal, Warm, Hot, Critical };
struct Limits {
  std::array<double, 3> thresholds{70, 80, 90};
  double hysteresis = 5;
  double watts = 15;
};
struct Governor {
  Limits limits;
  Heat state = Heat::Normal;
  void update(double celsius);
  bool allow(Priority priority, unsigned queued, double latency_us,
             double energy_mj) const;
};
struct Sensors {
  std::optional<double> temperature, watts;
};
Sensors read_sensors();
Governor configured_governor();
} // namespace ef
