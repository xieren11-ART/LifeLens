#!/bin/sh
cd "$(dirname "$0")" || exit 1
for python in python3.12 python3 python3.13 python3.14 python3.11 python3.10; do
    if command -v "$python" >/dev/null 2>&1 && "$python" -c 'import sys; sys.exit(sys.version_info < (3, 10))' 2>/dev/null; then
        "$python" start_lifelens.py "$@" && exit 0
        echo '启动失败，请查看上方提示。按回车关闭。'
        read -r answer
        exit 1
    fi
done
echo '请先安装 Python 3.12，然后重新双击本文件。下载地址 https://www.python.org/downloads/'
read -r answer
exit 1
