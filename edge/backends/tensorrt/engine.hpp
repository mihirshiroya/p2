#pragma once
#include <NvInfer.h>
#include <cuda_runtime_api.h>
#include <fstream>
namespace ef {
struct TensorRT {
  struct Logger : nvinfer1::ILogger {
    void log(Severity s, const char *msg) noexcept override {
      if (s <= Severity::kWARNING)
        fprintf(stderr, "%s\n", msg);
    }
  } logger;
  std::unique_ptr<nvinfer1::IRuntime> runtime{
      nvinfer1::createInferRuntime(logger)};
  std::unique_ptr<nvinfer1::ICudaEngine> engine;
  std::unique_ptr<nvinfer1::IExecutionContext> context;
  static void check(cudaError_t err) {
    if (err != cudaSuccess)
      throw std::runtime_error(cudaGetErrorString(err));
  }
  struct DeviceBuffer {
    void *ptr{};
    explicit DeviceBuffer(size_t size) { check(cudaMalloc(&ptr, size)); }
    ~DeviceBuffer() { cudaFree(ptr); }
  };
  DeviceBuffer input{sizeof(Image)}, output{sizeof(float)};
  static Capabilities probe() {
    int n = 0;
    return {"gpu", "TensorRT", "fp16,int8",
            cudaGetDeviceCount(&n) == cudaSuccess && n > 0};
  }
  explicit TensorRT(const std::filesystem::path &file) {
    std::ifstream f(file, std::ios::binary);
    std::vector<char> data(std::istreambuf_iterator<char>(f), {});
    if (!runtime || data.empty())
      throw std::runtime_error("missing engine");
    engine.reset(runtime->deserializeCudaEngine(data.data(), data.size()));
    if (!engine || engine->getNbIOTensors() != 2)
      throw std::runtime_error("invalid engine");
    for (auto name : {"image", "score"}) {
      bool image = std::string_view(name) == "image";
      auto dims = engine->getTensorShape(name);
      auto side = image ? 32 : 1;
      if (engine->getTensorIOMode(name) !=
              (image ? nvinfer1::TensorIOMode::kINPUT
                     : nvinfer1::TensorIOMode::kOUTPUT) ||
          engine->getTensorFormat(name) != nvinfer1::TensorFormat::kLINEAR ||
          engine->getTensorDataType(name) != nvinfer1::DataType::kFLOAT ||
          dims.nbDims != 4 || dims.d[0] != 1 || dims.d[1] != 1 ||
          dims.d[2] != side || dims.d[3] != side)
        throw std::runtime_error("expected static FP32 IO");
    }
    context.reset(engine->createExecutionContext());
    if (!context || !context->setTensorAddress("image", input.ptr) ||
        !context->setTensorAddress("score", output.ptr))
      throw std::runtime_error("cannot bind engine");
  }
  float run(const Image &image) {
    check(cudaMemcpy(input.ptr, image.data(), sizeof(Image),
                     cudaMemcpyHostToDevice));
    if (!context->enqueueV3(nullptr))
      throw std::runtime_error("TensorRT launch failed");
    float score;
    check(
        cudaMemcpy(&score, output.ptr, sizeof(float), cudaMemcpyDeviceToHost));
    return score;
  }
};
} // namespace ef
