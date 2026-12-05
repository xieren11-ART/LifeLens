"""命令行入口：python -m knowledge "要检索的文字"。"""

import sys

from .search import main

sys.exit(main())
