.PHONY: contracts test-sim
contracts:
	mkdir -p build/proto
	python3 -m grpc_tools.protoc -Iproto --python_out=build/proto --grpc_python_out=build/proto proto/edge.proto

test-sim: contracts
	PYTHONPATH=build/proto python3 -m unittest discover -s sim -v
