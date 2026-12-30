#pragma once
#include <array>
#include <chrono>
#include <filesystem>
#include <future>
#include <memory>
#include <string>
#include <vector>

namespace ef {
using Clock = std::chrono::steady_clock;
inline double us(Clock::time_point a, Clock::time_point b) {
  return std::chrono::duration<double, std::micro>(b - a).count();
}
using Image = std::array<float, 32 * 32>;
enum class Priority { Critical, RealTime, Interactive, Batch };
struct Request {
  std::string model;
  std::shared_ptr<const Image> input;
  Priority priority = Priority::Interactive;
  Clock::time_point deadline = Clock::time_point::max();
  float min_accuracy = 0;
};
struct Variant {
  std::string model, processor, precision;
  std::filesystem::path artifact;
  float threshold;
};
struct Capabilities {
  std::string processor, runtime, precision;
  bool available;
};
struct IBackend {
  virtual Capabilities probe() const = 0;
  virtual void load(const Variant &) = 0;
  virtual std::future<float> submit(const Request &) = 0;
  // A worker process is already asynchronous to its supervisor. Backends
  // with a native blocking call can avoid dispatching to another thread.
  virtual float execute(const Request &request) { return submit(request).get(); }
  virtual bool healthy() const = 0;
  virtual ~IBackend() = default;
};
Variant manifest(std::string processor = "cpu", std::string model = "zone");
std::unique_ptr<IBackend> cpu();
std::unique_ptr<IBackend> open_backend(const std::string &);
void probe();
void benchmark(int samples, int pixel, bool warmup,
               std::string processor = "cpu");
} // namespace ef
