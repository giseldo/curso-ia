import torch_directml
device = torch_directml.device()
print(f"GPU DirectML: {torch_directml.device_name(0)}")
