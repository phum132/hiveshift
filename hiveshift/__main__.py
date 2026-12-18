"""Start a loopback-only server and open the console when the socket is ready."""

import argparse
import socket
import webbrowser

import uvicorn


def main():
    options = argparse.ArgumentParser(description=__doc__)
    options.add_argument("--port", type=int, default=0, help="0 picks an available localhost port")
    options.add_argument("--no-browser", action="store_true")
    args = options.parse_args()
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", args.port))
        sock.listen(128)
        url = f"http://127.0.0.1:{sock.getsockname()[1]}/"
        print(f"HiveShift is listening at {url}", flush=True)
        if not args.no_browser:
            webbrowser.open(url)
        config = uvicorn.Config(
            "hiveshift.server:app", ws_max_size=4096, ws_max_queue=4, log_level="warning"
        )
        uvicorn.Server(config).run(sockets=[sock])


if __name__ == "__main__":
    main()
