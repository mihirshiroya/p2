"""Deterministic brightness detector for pipeline tests, not a trained person detector."""
from pathlib import Path
import onnx
from onnx import TensorProto, helper as h

root = Path(__file__).parent
image = h.make_tensor_value_info("image", TensorProto.FLOAT, [1, 1, 32, 32])
score = h.make_tensor_value_info("score", TensorProto.FLOAT, [1, 1, 1, 1])
pool = h.make_node("AveragePool", ["image"], ["regions"], kernel_shape=[8,8], strides=[8,8])
peak = h.make_node("GlobalMaxPool", ["regions"], ["score"])


def export(name, nodes, source, target):
    graph = h.make_graph(nodes, name, [source], [target])
    model = h.make_model(graph, opset_imports=[h.make_opsetid("", 13)], ir_version=8)
    onnx.checker.check_model(model)
    onnx.save(model, root / (name + ".onnx"))


export("zone", [pool, peak], image, score)
regions = h.make_tensor_value_info("regions", TensorProto.FLOAT, [1, 1, 4, 4])
export("tiles", [pool], image, regions)
export("max", [peak], regions, score)
