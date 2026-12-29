#include "profiling/latency.hpp"
#include "scheduler/policy.hpp"
#include <iostream>
#include <onnxruntime_cxx_api.h>

namespace ef {
namespace {
Ort::Value run(Ort::Session &session, const char *in, const Ort::Value &input,
               const char *out) {
  auto values = session.Run(Ort::RunOptions{nullptr}, &in, &input, 1, &out, 1);
  return std::move(values.front());
}
float scalar(const Ort::Value &result) {
  auto info = result.GetTensorTypeAndShapeInfo();
  if (info.GetElementCount() != 1 ||
      info.GetElementType() != ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT)
    throw std::runtime_error("bad partition output");
  return *result.GetTensorData<float>();
}
} // namespace
void partition(int iterations, const std::string &first) {
  if (first != "cpu" && first != "gpu")
    throw std::invalid_argument("expected cpu or gpu");
  Ort::Env env{ORT_LOGGING_LEVEL_WARNING, "partition"};
  Ort::SessionOptions source, target;
  source.SetIntraOpNumThreads(1);
  target.SetIntraOpNumThreads(1);
  if (first == "gpu") {
    OrtCUDAProviderOptions cuda{};
    source.AppendExecutionProvider_CUDA(cuda);
    source.AddConfigEntry("session.disable_cpu_ep_fallback", "1");
  }
  auto path = manifest().artifact;
  Ort::Session whole(env, path.c_str(), source);
  Ort::Session tiles(env, (path.parent_path() / "tiles.onnx").c_str(), source);
  Ort::Session peak(env, (path.parent_path() / "max.onnx").c_str(), target);
  auto memory =
      Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
  constexpr int64_t dims[]{1, 1, 32, 32};
  Image image;
  auto input = Ort::Value::CreateTensor<float>(memory, image.data(),
                                               image.size(), dims, 4);
  std::vector<double> single, split;
  for (int i = -10; i < iterations; i++) {
    for (size_t j = 0; j < image.size(); j++)
      image[j] = ((j * 7 + i + 10) % 256) / 255.f;
    float scores[2]{};
    // Alternate the order to reduce cache and clock bias. Run returns host
    // tensors, so materialization and any GPU transfer are included in the
    // timed region.
    for (int pass = 0; pass < 2; pass++) {
      bool cut = (i + pass) % 2 != 0;
      auto start = Clock::now();
      if (cut) {
        auto intermediate = run(tiles, "image", input, "regions");
        scores[1] = scalar(run(peak, "regions", intermediate, "score"));
      } else
        scores[0] = scalar(run(whole, "image", input, "score"));
      auto end = Clock::now();
      if (i >= 0)
        (cut ? split : single).push_back(us(start, end));
    }
    if (!std::isfinite(scores[0]) || !std::isfinite(scores[1]) ||
        std::abs(scores[0] - scores[1]) > 1e-5)
      throw std::runtime_error("partition outputs disagree");
  }
  double direct = p99(single), cut = p99(split);
  std::array<Profile, 2> plans{
      {{"zone", "single", first, 1, direct, 0, 0},
       {"zone", "split", first + "+cpu", 1, cut, 0, 0, 0, cut < direct}}};
  auto selected = select({"zone", {}, Priority::Critical}, plans, Clock::now())
                      .placement.value();
  std::cout << "{\"samples\":" << iterations << ",\"warmup\":10,\"first\":\""
            << first << "\",\"single_p99_us\":" << direct
            << ",\"split_p99_us\":" << cut << ",\"selected\":\""
            << selected.variant << "\"}\n";
}
} // namespace ef
