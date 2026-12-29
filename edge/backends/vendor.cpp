#include "core/api.hpp"
#include <mutex>
#ifdef EF_TRT
#include "tensorrt/engine.hpp"
#endif
#ifdef EF_HAILO
#include "hailo/engine.hpp"
#endif
namespace ef {
template <class Engine> struct Accelerator final : IBackend {
  struct State {
    std::mutex mutex;
    Engine engine;
    std::string name;
    explicit State(const Variant &v) : engine(v.artifact), name(v.model) {}
  };
  std::shared_ptr<State> state;
  Capabilities probe() const override { return Engine::probe(); }
  void load(const Variant &v) override {
    if (v.processor != probe().processor)
      throw std::invalid_argument("processor mismatch");
    state = std::make_shared<State>(v);
  }
  bool healthy() const override { return !!state; }
  std::future<float> submit(const Request &q) override {
    if (!q.input || !state || q.model != state->name)
      throw std::invalid_argument("invalid model or input");
    return std::async(std::launch::async, [s = state, image = q.input] {
      std::lock_guard guard(s->mutex);
      return s->engine.run(*image);
    });
  }
};
std::unique_ptr<IBackend> open_backend(const std::string &processor) {
  if (processor == "cpu")
    return cpu();
#ifdef EF_TRT
  if (processor == "gpu")
    return std::make_unique<Accelerator<TensorRT>>();
#endif
#ifdef EF_HAILO
  if (processor == "npu")
    return std::make_unique<Accelerator<Hailo>>();
#endif
  throw std::invalid_argument("backend not built: " + processor);
}
} // namespace ef
