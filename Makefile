.PHONY: contracts test-sim
contracts:
	mkdir -p build/proto
	python3 -m grpc_tools.protoc -Iproto --python_out=build/proto --grpc_python_out=build/proto proto/edge.proto

test-sim: contracts
	PYTHONPATH=build/proto python3 -m unittest discover -s sim -v

ORT_ROOT ?= $(CURDIR)/build/ort
.PHONY: test-edge
test-edge:
	cmake -S edge -B build/edge -UORT_LIBRARY -UORT_INCLUDE -DORT_ROOT=$(ORT_ROOT) -DCMAKE_BUILD_TYPE=Release
	cmake --build build/edge -j2
	ctest --test-dir build/edge --output-on-failure --no-tests=error

.PHONY: bench
bench:
	python3 bench/run.py $(OPTIONS)

.PHONY: setup demo
setup:
	tools/setup.sh
demo:
	tools/demo.sh
