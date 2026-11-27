import sys
import paramiko
from pathlib import Path
from dotenv import dotenv_values

_CONFIG = dotenv_values(Path(__file__).resolve().parents[1] / ".env", interpolate=False)

HOST = _CONFIG["SSH_HOST"]
PORT = int(_CONFIG["SSH_PORT"])
USER = _CONFIG["SSH_USER"]
KEY = _CONFIG["SSH_KEY_PATH"]
PASS = _CONFIG["SSH_KEY_PASSPHRASE"]

def load_key():
    pw = PASS.encode() if isinstance(PASS, str) else PASS
    for cls in (paramiko.RSAKey, paramiko.Ed25519Key, paramiko.ECDSAKey):
        try:
            return cls.from_private_key_file(KEY, password=PASS)
        except Exception:
            continue
    raise RuntimeError("no usable key type")

def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    cmd_file = sys.argv[1]
    with open(cmd_file, encoding="utf-8") as fh:
        command = fh.read()
    client = paramiko.SSHClient()
    client.load_host_keys(str(Path.home() / ".ssh" / "known_hosts"))
    client.connect(HOST, port=PORT, username=USER, pkey=load_key(), timeout=30, banner_timeout=30, auth_timeout=30)
    try:
        stdin, stdout, stderr = client.exec_command(command, timeout=120)
        out = stdout.read().decode("utf-8", "replace")
        err = stderr.read().decode("utf-8", "replace")
        print("=== EXIT", stdout.channel.recv_exit_status(), "===")
        if out.strip():
            print("--- STDOUT ---")
            print(out)
        if err.strip():
            print("--- STDERR ---")
            print(err)
    finally:
        client.close()

if __name__ == "__main__":
    main()
