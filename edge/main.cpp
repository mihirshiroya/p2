#include "core/api.hpp"
#include "ipc/pipeline.hpp"
#include "profiling/latency.hpp"
#include "scheduler/policy.hpp"
#include <iostream>
int main(int argc, char **argv) try {
  std::string cmd = argc > 1 ? argv[1] : "";
  int n = argc > 2 ? std::stoi(argv[2]) : (cmd == "infer" ? 200 : 100);
  if (cmd == "probe")
    ef::probe();
  else if (cmd == "infer" && n >= 0 && n <= 255)
    ef::benchmark(1, n, false, argc > 3 ? argv[3] : "cpu");
  else if (cmd == "bench" && n > 0)
    ef::benchmark(n, 200, true, argc > 3 ? argv[3] : "cpu");
  else if ((cmd == "pipeline" || cmd == "camera") && n > 0)
    ef::pipeline(n, argc > 3 ? argv[3] : "cpu", cmd == "camera");
  else if (cmd == "partition" && n > 0)
    ef::partition(n, argc > 3 ? argv[3] : "cpu");
  else if (cmd == "schedule")
    ef::schedule_demo();
  else if (cmd == "fault" || cmd == "hang" || cmd == "crash-loop")
    ef::pipeline(1, "cpu", false, cmd == "crash-loop" ? 3 : 1, cmd == "hang");
  else
    throw std::invalid_argument(
        "usage: edge-agent probe | infer [0..255] | bench [iterations] | "
        "pipeline [frames] | camera [frames] | schedule | fault | hang | "
        "crash-loop | partition [samples] [cpu|gpu]");
} catch (const std::exception &e) {
  std::cerr << e.what() << '\n';
  return 1;
}
