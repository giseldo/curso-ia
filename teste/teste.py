import sys
print(f"Python {sys.version}")

import numpy as np
print(f"NumPy {np.__version__}")
a = np.array([1, 2, 3])
print(f"Vetor: {a}, produto escalar por si mesmo: {np.dot(a, a)}")
