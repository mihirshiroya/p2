#pragma once
#include <string>
namespace ef {
void pipeline(int count, std::string processor = "cpu", bool camera = false,
              int faults = 0, bool hang = false);
}
