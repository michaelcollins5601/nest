"""Run a disposable copy of Nest. No access to a personal workspace."""
import os
from pathlib import Path
import runpy
import tempfile

with tempfile.TemporaryDirectory() as d:
    os.environ.update(NEST_DB_PATH=str(Path(d)/'test.db'), NEST_PORT='18436')
    root=Path(__file__).resolve().parents[2]
    os.chdir(root)
    import sys
    sys.path.insert(0,str(root))
    runpy.run_path(str(root/'main.py'),run_name='__main__')
