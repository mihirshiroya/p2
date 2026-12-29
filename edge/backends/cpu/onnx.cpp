#include "core/api.hpp"
#include <onnxruntime_cxx_api.h>
namespace ef {
namespace {
struct Model {
  Ort::Env env{ORT_LOGGING_LEVEL_WARNING, "edge"};
  Ort::Session session;
  std::string name;
  Model(const Variant &v)
      : session(env, v.artifact.c_str(),
                [] {
                  Ort::SessionOptions opts;
                  opts.SetIntraOpNumThreads(1);
                  return opts;
                }()),
        name(v.model) {
    if (session.GetInputCount() != 1 || session.GetOutputCount() != 1 ||
        session.GetInputTypeInfo(0).GetTensorTypeAndShapeInfo().GetShape() !=
            std::vector<int64_t>{1, 1, 32, 32} ||
        session.GetOutputTypeInfo(0)
                .GetTensorTypeAndShapeInfo()
                .GetElementCount() != 1)
      throw std::invalid_argument("model shape mismatch");
  }
  float run(const Image &image) {
    auto memory =
        Ort::MemoryInfo::CreateCpu(OrtArenaAllocator, OrtMemTypeDefault);
    constexpr int64_t dims[]{1, 1, 32, 32};
    // ORT's non-owning input API needs a mutable pointer but Run reads this
    // tensor.
    auto input = Ort::Value::CreateTensor<float>(
        memory, const_cast<float *>(image.data()), image.size(), dims, 4);
    const char *in[] = {"image"}, *out[] = {"score"};
    auto result = session.Run(Ort::RunOptions{nullptr}, in, &input, 1, out, 1);
    if (result[0].GetTensorTypeAndShapeInfo().GetElementType() !=
        ONNX_TENSOR_ELEMENT_DATA_TYPE_FLOAT)
      throw std::runtime_error("expected FP32 score");
    return *result[0].GetTensorData<float>();
  }
};
struct Cpu final : IBackend {
  std::shared_ptr<Model> model;
  Capabilities probe() const override {
    return {"cpu", Ort::GetVersionString(), "fp32", true};
  }
  void load(const Variant &v) override {
    if (v.processor != "cpu" || v.precision != "fp32")
      throw std::invalid_argument("expected CPU fp32");
    model = std::make_shared<Model>(v);
  }
  bool healthy() const override { return !!model; }
  std::future<float> submit(const Request &req) override {
    if (!req.input || !healthy() || req.model != model->name)
      throw std::invalid_argument("invalid model or input");
    return std::async(std::launch::async,
                      [m = model, i = req.input] { return m->run(*i); });
  }
};
} // namespace
std::unique_ptr<IBackend> cpu() { return std::make_unique<Cpu>(); }
} // namespace ef
