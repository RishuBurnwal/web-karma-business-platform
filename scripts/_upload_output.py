import os
import sys
import paramiko
from pathlib import Path
from dotenv import dotenv_values

_CONFIG = dotenv_values(Path(__file__).resolve().parents[1] / ".env", interpolate=False)

LOCAL = r"C:\Users\rishu\Desktop\new task\Frontend\.output"
REMOTE = "/home/customer/www/anuranjanv11.sg-host.com/public_html/.output"
HOST = _CONFIG["SSH_HOST"]
PORT = int(_CONFIG["SSH_PORT"])
USER = _CONFIG["SSH_USER"]
KEY = _CONFIG["SSH_KEY_PATH"]
PASS = _CONFIG["SSH_KEY_PASSPHRASE"]


def load_key():
    for cls in (paramiko.RSAKey, paramiko.Ed25519Key, paramiko.ECDSAKey):
        try:
            return cls.from_private_key_file(KEY, password=PASS)
        except Exception:
            continue
    raise RuntimeError("no usable key type")


def rm_rf(sftp, path):
    try:
        st = sftp.stat(path)
    except IOError:
        return
    import stat as stmod
    if stmod.S_ISDIR(st.st_mode):
        for name in sftp.listdir(path):
            rm_rf(sftp, path + "/" + name)
        sftp.rmdir(path)
    else:
        sftp.remove(path)


def main():
    client = paramiko.SSHClient()
    client.load_host_keys(str(Path.home() / ".ssh" / "known_hosts"))
    client.connect(HOST, port=PORT, username=USER, pkey=load_key(), timeout=30, banner_timeout=30, auth_timeout=30)
    sftp = client.open_sftp()
    try:
        print("clearing remote .output ...")
        rm_rf(sftp, REMOTE)
        sftp.mkdir(REMOTE)
        count = 0
        total = 0
        for dp, dn, fn in os.walk(LOCAL):
            rel = os.path.relpath(dp, LOCAL)
            rdir = REMOTE if rel == "." else REMOTE + "/" + rel.replace("\\", "/")
            if rel != ".":
                sftp.mkdir(rdir)
            for f in fn:
                lp = os.path.join(dp, f)
                rp = rdir + "/" + f
                sftp.put(lp, rp)
                count += 1
                total += os.path.getsize(lp)
        print("UPLOADED", count, "files", round(total / 1048576, 2), "MB")
    finally:
        sftp.close()
        client.close()


if __name__ == "__main__":
    main()
