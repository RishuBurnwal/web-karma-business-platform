"""One-command launcher for the Business Data Platform.

Usage:
  python main.py          # production build + server
  python main.py --dev    # Vite development server
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parent


def run(command: list[str], *, env: dict[str, str] | None = None) -> None:
    print(f"\n> {' '.join(command)}")
    subprocess.run(command, cwd=ROOT, env=env, check=True)


def require(command: str, help_text: str) -> str:
    executable = shutil.which(command)
    if executable:
        return executable
    raise SystemExit(f"Missing required command: {command}. {help_text}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Build and launch the complete project.")
    parser.add_argument("--dev", action="store_true", help="Run Vite's development server instead of production mode.")
    parser.add_argument("--skip-build", action="store_true", help="Skip the production build check.")
    parser.add_argument("--host", default="127.0.0.1", help="Server host (default: 127.0.0.1).")
    parser.add_argument("--port", default="3000", help="Server port (default: 3000).")
    args = parser.parse_args()

    npm = require("npm", "Install Node.js 24 or newer, then retry.")
    require("node", "Install Node.js 24 or newer, then retry.")

    if not (ROOT / "node_modules").is_dir():
        run([npm, "install", "--no-audit", "--no-fund"])

    # Use the exact same parser as npm start (quotes, comments and duplicates included).
    environment = json.loads(subprocess.check_output(
        [require("node", "Install Node.js."), "--env-file=.env", "-e", "process.stdout.write(JSON.stringify(process.env))"],
        cwd=ROOT, text=True,
    ))
    environment["HOST"] = args.host
    environment["PORT"] = str(args.port)
    required = ["MYSQL_HOST", "MYSQL_PORT", "MYSQL_USER", "MYSQL_PASSWORD", "MYSQL_DATABASE"]
    missing = [key for key in required if not environment.get(key)]
    if missing:
        raise SystemExit(f"Missing MySQL configuration: {', '.join(missing)}")
    from urllib.parse import urlparse
    if urlparse(environment.get("APP_ORIGIN", "")).hostname in {"localhost", "127.0.0.1", "::1"}:
        environment["APP_ORIGIN"] = f"http://{args.host}:{args.port}"
    try:
        run([npm, "run", "verify:mysql"], env=environment)
    except subprocess.CalledProcessError:
        print("Live MySQL is unavailable. Starting the UI so SQL Health can show the connection error. No fallback data is used.")

    if args.dev:
        print(f"Starting development server at http://{args.host}:{args.port}")
        run([npm, "run", "dev", "--", "--host", args.host, "--port", str(args.port), "--strictPort"], env=environment)
        return
    if not args.skip_build:
        run([npm, "run", "build"], env=environment)
    print(f"Starting production server at http://{args.host}:{args.port}")
    try:
        run([npm, "run", "start"], env=environment)
    except KeyboardInterrupt:
        print("\nServer stopped.")


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        raise SystemExit(f"Startup stopped: {error.cmd[0]} exited with status {error.returncode}. See the error above.") from None
