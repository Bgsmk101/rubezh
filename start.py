from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import json
import sys
import webbrowser


ROOT = Path(__file__).resolve().parent
HOST, PORT = "127.0.0.1", 8767


def check_files():
    manifest = json.loads((ROOT / "assets/manifest.json").read_text(encoding="utf-8"))
    if (ROOT / "assets/models.bin").stat().st_size != manifest["bytes"]:
        raise ValueError("models.bin has the wrong size")
    required = ["index.html", "runtime/three.js", "runtime/game.js", "runtime/resources.js"]
    for group in ("textures", "modelFiles", "hangarPictures", "soundFiles"):
        required.extend(manifest[group].values())
    for filename in required:
        if not (ROOT / filename).is_file():
            raise FileNotFoundError(filename)


def main():
    try:
        check_files()
    except (OSError, ValueError, KeyError) as error:
        print(f"Распакуйте архив целиком. Проверьте файл {error}", file=sys.stderr)
        return 1
    if "--check" in sys.argv:
        print("Файлы архива на месте.")
        return 0
    try:
        server = ThreadingHTTPServer((HOST, PORT), partial(SimpleHTTPRequestHandler, directory=str(ROOT)))
    except OSError as error:
        print(f"Не удалось занять локальный порт {PORT}. Закройте предыдущий запуск и повторите. {error}", file=sys.stderr)
        return 1
    with server:
        address = f"http://{HOST}:{PORT}/"
        print(f"Рубеж открыт по адресу {address}", flush=True)
        print("Оставьте это окно открытым во время игры. Для выхода нажмите Ctrl+C.", flush=True)
        webbrowser.open(address)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
    return 0


if __name__ == "__main__":
    sys.exit(main())
