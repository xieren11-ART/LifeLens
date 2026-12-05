"""Start the packaged React build and API together on this computer."""
import hashlib
import os
from pathlib import Path
import socket
import subprocess
import sys
import threading
import time
import webbrowser
from urllib.parse import urlsplit


ROOT = Path(__file__).resolve().parent
ENV = ROOT / ".lifelens-venv"


def start():
    if sys.version_info < (3, 10):
        sys.exit("LifeLens requires Python 3.10 or newer. Install Python 3.12 from python.org.")
    if not (ROOT / "frontend" / "dist" / "index.html").is_file():
        sys.exit("请先在 frontend 目录依次运行 npm ci 和 npm run build，或使用已构建的队友测试包。")
    if Path(sys.prefix).resolve() != ENV.resolve():
        python = ENV / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
        if not python.is_file():
            print("正在准备 LifeLens 的本地运行环境……", flush=True)
            subprocess.run([sys.executable, "-m", "venv", str(ENV)], check=True)
        requirements = ROOT / "backend" / "requirements.txt"
        fingerprint = hashlib.sha256(requirements.read_bytes()).hexdigest()
        stamp = ENV / ".requirements-installed"
        if not stamp.exists() or stamp.read_text() != fingerprint:
            print("正在安装依赖，首次启动需要联网。", flush=True)
            subprocess.run([str(python), "-m", "pip", "install", "--disable-pip-version-check",
                            "--quiet", "-r", str(requirements)], check=True)
            stamp.write_text(fingerprint)
        args = [str(python), str(Path(__file__).resolve()), *sys.argv[1:]]
        if os.name == "nt":
            return subprocess.call(args, cwd=ROOT)
        os.execv(str(python), args)

    import uvicorn
    from fastapi.staticfiles import StaticFiles
    sys.path.insert(0, str(ROOT / "backend"))
    from main import app
    from zhihu_oauth import DEFAULT_REDIRECT_URI

    app.mount("/", StaticFiles(directory=ROOT / "frontend" / "dist", html=True))
    callback = os.environ.get("ZHIHU_OAUTH_REDIRECT_URI") or (DEFAULT_REDIRECT_URI if os.environ.get("ZHIHU_APP_ID") else "")
    uri = urlsplit(callback)
    local_callback = uri.scheme == "http" and uri.hostname in ("localhost", "127.0.0.1")
    bind_port = (uri.port or 80) if local_callback else 0
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as listener:
        try:
            listener.bind(("127.0.0.1", bind_port))
        except OSError as exc:
            if local_callback:
                sys.exit(f"无法监听知乎回调端口 {bind_port}。请检查是否已启动 LifeLens，以及该端口是否可用。")
            raise exc
        port = listener.getsockname()[1]
        host = uri.hostname if local_callback else "127.0.0.1"
        url = f"http://{host}:{port}/?view=app"
        server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=port, access_log=False))

        def show_url():
            while not server.started:
                time.sleep(0.1)
            print(f"\nLifeLens 已启动。浏览器网址为\n{url}\n\n测试期间请保留这个窗口。按 Ctrl+C 停止。", flush=True)
            if "--no-browser" not in sys.argv:
                webbrowser.open(url)

        threading.Thread(target=show_url, daemon=True).start()
        server.run(sockets=[listener])
    return 0


if __name__ == "__main__":
    try:
        sys.exit(start())
    except KeyboardInterrupt:
        pass
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
