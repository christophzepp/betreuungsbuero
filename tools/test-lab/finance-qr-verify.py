"""Independent ZXing decoder for synthetic AP16 QR matrices. Test-only dependency."""
import json
import sys
from pathlib import Path
import numpy as np
import zxingcpp

fixtures = json.loads(Path(sys.argv[1]).read_text())
for fixture in fixtures:
    matrix = np.asarray(fixture['modules'], dtype=np.uint8)
    pixels = np.pad(255 - matrix * 255, 4, constant_values=255)
    pixels = np.repeat(np.repeat(pixels, 8, axis=0), 8, axis=1)
    result = zxingcpp.read_barcode(pixels)
    assert result is not None, fixture['name']
    assert result.bytes == fixture['payload'].encode('utf-8'), fixture['name']
print(json.dumps({'decoder': 'zxing-cpp 2.3.0', 'decodedExactly': len(fixtures)}))
