import os
import paramiko
from pathlib import Path
from dotenv import dotenv_values

_CONFIG = dotenv_values(Path(__file__).resolve().parents[1] / ".env", interpolate=False)

HOST = _CONFIG["SSH_HOST"]
PORT = int(_CONFIG["SSH_PORT"])
USER = _CONFIG["SSH_USER"]
KEY = _CONFIG["SSH_KEY_PATH"]
PASS = _CONFIG["SSH_KEY_PASSPHRASE"]
REMOTE_ROOT = "/home/customer/www/anuranjanv11.sg-host.com/public_html"
LOCAL_DEPLOY = r"C:\Users\rishu\Desktop\new task\Frontend\deploy"
LOCAL_PUB = r"C:\Users\rishu\Desktop\new task\Frontend\.output\public"


def load_key():
    for cls in (paramiko.RSAKey, paramiko.Ed25519Key, paramiko.ECDSAKey):
        try:
            return cls.from_private_key_file(KEY, password=PASS)
        except Exception:
            continue
    raise RuntimeError("no usable key type")


def rm_rf(sftp, path):
    import stat as stmod
    try:
        st = sftp.stat(path)
    except IOError:
        return
    if stmod.S_ISDIR(st.st_mode):
        for name in sftp.listdir(path):
            rm_rf(sftp, path + "/" + name)
        sftp.rmdir(path)
    else:
        sftp.remove(path)


def upload_tree(sftp, local_dir, remote_dir):
    count = 0
    for dp, dn, fn in os.walk(local_dir):
        rel = os.path.relpath(dp, local_dir)
        rdir = remote_dir if rel == "." else remote_dir + "/" + rel.replace("\\", "/")
        if rel != "." and not os.path.exists(rdir):
            try:
                sftp.stat(rdir)
            except IOError:
                sftp.mkdir(rdir)
        for f in fn:
            rp = rdir + "/" + f
            sftp.put(os.path.join(dp, f), rp)
            count += 1
    return count


def main():
    client = paramiko.SSHClient()
    client.load_host_keys(str(Path.home() / ".ssh" / "known_hosts"))
    client.connect(HOST, port=PORT, username=USER, pkey=load_key(), timeout=30, banner_timeout=30, auth_timeout=30)
    sftp = client.open_sftp()
    try:
        # 1) patch APP_ORIGIN in remote .env
        env_path = REMOTE_ROOT + "/.env"
        with sftp.open(env_path, "r") as fh:
            text = fh.read().decode("utf-8", "replace")
        new = text.replace("APP_ORIGIN=http://localhost:3000", "APP_ORIGIN=https://anuranjanv11.sg-host.com")
        if new != text:
            with sftp.open(env_path, "w") as fh:
                fh.write(new)
            print("ENV: APP_ORIGIN patched")
        else:
            print("ENV: already patched or pattern missing")

        # 2) upload index.php + .htaccess
        sftp.put(LOCAL_DEPLOY + "\\index.php", REMOTE_ROOT + "/index.php")
        sftp.put(LOCAL_DEPLOY + "\\.htaccess", REMOTE_ROOT + "/.htaccess")
        print("UPLOADED index.php, .htaccess")

        # 3) static assets: replace assets/ and root favicon/robots
        for name in ["assets", "favicon.ico", "robots.txt"]:
            rm_rf(sftp, REMOTE_ROOT + "/" + name)
        n = upload_tree(sftp, LOCAL_PUB, REMOTE_ROOT)
        print("STATIC UPLOADED", n, "files")
    finally:
        sftp.close()
        client.close()


if __name__ == "__main__":
    main()
