#include "core/api.hpp"
#include <fstream>
#include <iostream>
#include <unistd.h>
namespace ef {
Variant manifest(std::string processor, std::string model) {
  auto override_path = std::getenv("EF_MODELS");
  std::filesystem::path root = override_path ? override_path : DEFAULT_MODELS;
  std::ifstream f(root / "manifest.txt");
  Variant v;
  while (f >> v.model >> v.processor >> v.precision >> v.artifact >>
         v.threshold) {
    if (v.model == model && v.processor == processor) {
      v.artifact = root / v.artifact;
      return v;
    }
  }
  throw std::runtime_error("no matching model in " +
                           (root / "manifest.txt").string());
}
void probe() {
  auto c = cpu()->probe();
  std::cout << "{\"cores\":" << sysconf(_SC_NPROCESSORS_ONLN)
            << ",\"memory_bytes\":"
            << sysconf(_SC_PHYS_PAGES) * sysconf(_SC_PAGESIZE)
            << ",\"cpu\":\"onnxruntime " << c.runtime << "\",\"precision\":\""
            << c.precision << "\",\"thermal\":"
            << (std::filesystem::exists("/sys/class/thermal/thermal_zone0/temp")
                    ? "true"
                    : "false");
  for (auto p : {"gpu", "npu"}) {
    bool available = false;
    try {
      available = open_backend(p)->probe().available;
    } catch (const std::invalid_argument &) {
    }
    std::cout << ",\"" << p << "\":" << std::boolalpha << available;
  }
  std::cout << "}\n";
}
void benchmark(int samples, int pixel, bool warmup, std::string processor) {
  auto backend = open_backend(processor);
  auto v = manifest(processor);
  backend->load(v);
  for (int i = warmup ? -10 : 0; i < samples; ++i) {
    auto t = Clock::now();
    auto input = std::make_shared<Image>();
    input->fill(pixel / 255.f);
    auto pre = Clock::now();
    float score = backend->submit({v.model, input}).get();
    auto infer = Clock::now();
    bool detected = score >= v.threshold;
    auto end = Clock::now();
    std::cout << std::boolalpha << "{\"sample\":" << i
              << ",\"warmup\":" << (i < 0) << ",\"pre_us\":" << us(t, pre)
              << ",\"infer_us\":" << us(pre, infer)
              << ",\"post_us\":" << us(infer, end)
              << ",\"total_us\":" << us(t, end) << ",\"score\":" << score
              << ",\"detected\":" << detected;
    std::cout << "}\n";
  }
}
} // namespace ef
