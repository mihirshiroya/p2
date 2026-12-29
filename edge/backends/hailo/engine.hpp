#pragma once
#include <hailo/hailort.hpp>
namespace ef {
struct Hailo {
  template <class T> static T require(hailort::Expected<T> result) {
    if (!result)
      throw std::runtime_error("HailoRT status " +
                               std::to_string(result.status()));
    return std::move(result.value());
  }
  std::unique_ptr<hailort::VDevice> device;
  std::shared_ptr<hailort::ConfiguredNetworkGroup> group;
  std::unique_ptr<hailort::InferVStreams> pipeline;
  std::string input, output;
  static Capabilities probe() {
    auto devices = hailort::Device::scan();
    return {"npu", "HailoRT", "int8", devices && !devices->empty()};
  }
  explicit Hailo(const std::filesystem::path &file) {
    using namespace hailort;
    device = require(VDevice::create());
    auto hef = require(Hef::create(file.string()));
    auto config = require(device->create_configure_params(hef));
    group = require(device->configure(hef, config)).at(0);
    auto in = require(group->make_input_vstream_params(
        {}, HAILO_FORMAT_TYPE_FLOAT32, HAILO_DEFAULT_VSTREAM_TIMEOUT_MS,
        HAILO_DEFAULT_VSTREAM_QUEUE_SIZE));
    auto out = require(group->make_output_vstream_params(
        {}, HAILO_FORMAT_TYPE_FLOAT32, HAILO_DEFAULT_VSTREAM_TIMEOUT_MS,
        HAILO_DEFAULT_VSTREAM_QUEUE_SIZE));
    pipeline = std::make_unique<InferVStreams>(
        require(InferVStreams::create(*group, in, out)));
    auto ins = pipeline->get_input_vstreams();
    auto outs = pipeline->get_output_vstreams();
    if (ins.size() != 1 || outs.size() != 1 ||
        ins[0].get().get_frame_size() != sizeof(Image) ||
        outs[0].get().get_frame_size() != sizeof(float))
      throw std::runtime_error("invalid HEF frame sizes");
    input = ins[0].get().name();
    output = outs[0].get().name();
  }
  float run(const Image &image) {
    float score;
    std::map<std::string, hailort::MemoryView> ins{
        {input, {const_cast<float *>(image.data()), sizeof(Image)}}},
        outs{{output, {&score, sizeof(float)}}};
    if (pipeline->infer(ins, outs, 1) != HAILO_SUCCESS)
      throw std::runtime_error("HailoRT inference failed");
    return score;
  }
};
} // namespace ef
