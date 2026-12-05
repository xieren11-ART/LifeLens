"""knowledge/ 可检索资料：数据在 records.json，检索入口在 search.py。"""

from .search import get_record, load_records, search_records

__all__ = ["get_record", "load_records", "search_records"]
