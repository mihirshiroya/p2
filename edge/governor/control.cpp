#include "governor/control.hpp"
#include <cmath>
#include <fstream>
namespace ef {
void Governor::update(double value) {
  int index = static_cast<int>(state);
  while (index < 3 && value >= limits.thresholds[index])
    ++index;
  while (index > 0 && value < limits.thresholds[index - 1] - limits.hysteresis)
    --index;
  state = static_cast<Heat>(index);
}
bool Governor::allow(Priority priority, unsigned queued, double latency_us,
                     double energy_mj) const {
  if (priority == Priority::Critical)
    return true;
  if (state == Heat::Critical)
    return false;
  if (priority == Priority::Batch &&
      (state == Heat::Hot || (state == Heat::Warm && queued)))
    return false;
  if (state == Heat::Hot && queued)
    return false;
  return latency_us > 0 && 1000 * energy_mj <= latency_us * limits.watts;
}
static std::optional<double> read(const char *path, double divisor) {
  double raw;
  if (path && std::ifstream(path) >> raw && std::isfinite(raw))
    return raw / divisor;
  return {};
}
Sensors read_sensors() {
  auto temp = std::getenv("EF_TEMP_PATH");
  return {read(temp ? temp : "/sys/class/thermal/thermal_zone0/temp", 1000),
          read(std::getenv("EF_POWER_PATH"), 1000000)};
}
Governor configured_governor() {
  Governor g;
  if (auto b = std::getenv("EF_BOARD"); b && std::string_view(b) == "pi")
    g.limits.thresholds = {70, 78, 82};
  if (auto w = std::getenv("EF_WATTS")) {
    g.limits.watts = std::stod(w);
    if (!(g.limits.watts > 0 && std::isfinite(g.limits.watts)))
      throw std::invalid_argument("invalid power limit");
  }
  return g;
}
} // namespace ef
