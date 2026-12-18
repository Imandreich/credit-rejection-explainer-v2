"""One local command for both processes. Requires Python 3.12/3.13 and Node 22+."""
import argparse
import os
from pathlib import Path
import secrets
import shutil
import signal
import socket
import subprocess
import sys
import time
import urllib.request
import webbrowser

ROOT = Path(__file__).resolve().parent
def check_port(port):
    with socket.socket() as sock:
        try:
            sock.bind(("127.0.0.1", port))
        except OSError as exc:
            raise SystemExit(f"Port {port} is already in use") from exc

def ready(url, proc):
    http = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    for _ in range(240):
        if proc.poll() is not None:
            raise SystemExit(f"Startup failed: {url}")
        try:
            with http.open(url, timeout=1) as response:
                if response.status == 200:
                    return
        except OSError:
            time.sleep(.25)
    raise SystemExit(f"Timed out: {url}")

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--open", action="store_true")
    parser.add_argument("--test", action="store_true")
    args = parser.parse_args()
    node = shutil.which("node")
    if not node or int(subprocess.check_output([node, "-p", "process.versions.node.split('.')[0]"], text=True)) < 22:
        raise SystemExit("Install Node.js 22+")
    env = os.environ.copy()
    env["ML_INTERNAL_TOKEN"] = secrets.token_hex(32)
    port = int(env.get("PORT", "3641"))
    ml_port = int(env.get("ML_PORT", "8001"))
    if port == ml_port:
        raise SystemExit("Use two distinct ports")
    for number in [port, ml_port]:
        check_port(number)
    env["ML_SERVICE_URL"] = f"http://127.0.0.1:{ml_port}"
    env["PORT"] = str(port)
    env["PYTHONUTF8"] = "1"
    if args.test:
        env["GIGACHAT_MODE"] = "mock"
        import tempfile
        storage = tempfile.TemporaryDirectory()
        env["NEYASNO_DATA_DIR"] = storage.name
    children = []
    def stop(*_):
        raise KeyboardInterrupt
    signal.signal(signal.SIGTERM, stop)
    try:
        children.append(subprocess.Popen([sys.executable,"-m","uvicorn","app:app","--host","127.0.0.1","--port",str(ml_port),"--no-access-log"],cwd=ROOT/"credit_ml_v2",env=env))
        ready(env["ML_SERVICE_URL"]+"/health", children[0])
        children.append(subprocess.Popen([node,"server.mjs"],cwd=ROOT/"frontend",env=env))
        url = f"http://127.0.0.1:{port}/"
        ready(url + ("healthz" if env.get("NEYASNO_HOSTED") == "1" else ""), children[1])
        if args.test:
            subprocess.run([node,"--test","tests/service.test.mjs","tests/gigachat.test.mjs"],cwd=ROOT/"frontend",env=env,check=True)
            subprocess.run([sys.executable,"-m","unittest","-v","test_model.py"],cwd=ROOT/"credit_ml_v2",env=env,check=True)
            return
        if args.open:
            webbrowser.open(url)
        while children[1].poll() is None:
            if children[0].poll() is not None:
                raise SystemExit("ML service stopped. Restart run.py")
            time.sleep(.5)
        raise SystemExit(children[1].returncode)
    except KeyboardInterrupt:
        pass
    finally:
        for proc in reversed(children):
            if proc.poll() is None:
                proc.terminate()
                try:
                    proc.wait(5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    proc.wait()
        if args.test:
            storage.cleanup()

if __name__ == "__main__":
    main()
