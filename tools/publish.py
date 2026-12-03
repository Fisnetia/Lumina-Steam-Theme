"""Build the theme and sync it into the Millennium marketplace repo (Fisnetia/lumina).

  python tools/publish.py <version>          build, sync, commit
  python tools/publish.py <version> --push   also push and tag v<version> (never forced)

The marketplace repo holds the built theme at its root; Millennium installs it
into themes/lumina and updates users on every commit to main. Its READMEs and
.github/ are kept; everything else is replaced by dist/.

The plugin is zipped as release/market/lumina-extended-<version>.zip for that
repo's release. Theme and plugin both carry the marketplace version there; the
versions in this repo are separate.
"""
import json
import os
import shutil
import subprocess
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
PLUGIN = os.path.join(ROOT, "plugin", "lumina-extended")
OUT_DIR = os.path.join(ROOT, "release", "market")
REPO = os.environ.get("LUMINA_MARKET_REPO", os.path.join(os.path.dirname(ROOT), "lumina-millennium"))
OWNER, NAME = "Fisnetia", "lumina"
COVER = f"https://raw.githubusercontent.com/{OWNER}/{NAME}/main/.github/cover.webp"
KEEP = {".git", ".github", "README.md", "README.zh-CN.md"}


def git(*args):
    return subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True, text=True).stdout.strip()


def zip_plugin(version):
    os.makedirs(OUT_DIR, exist_ok=True)
    out = os.path.join(OUT_DIR, f"lumina-extended-{version}.zip")
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for base, dirs, files in os.walk(PLUGIN):
            dirs[:] = [d for d in dirs if d != "__pycache__"]
            for f in files:
                path = os.path.join(base, f)
                arc = os.path.join("lumina-extended", os.path.relpath(path, PLUGIN))
                if os.path.relpath(path, PLUGIN) == "plugin.json":
                    meta = json.load(open(path, encoding="utf-8"))
                    meta["version"] = version
                    z.writestr(arc, json.dumps(meta, ensure_ascii=False, indent=2) + "\n")
                else:
                    z.write(path, arc)
    return out


def main():
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    version, push = sys.argv[1], "--push" in sys.argv[2:]
    if not os.path.isdir(os.path.join(REPO, ".git")):
        sys.exit(f"not a git repo: {REPO}")
    if subprocess.run([sys.executable, os.path.join(ROOT, "tools", "build.py"), "--offline", "--no-install"]).returncode:
        sys.exit("build failed")

    for name in os.listdir(REPO):
        if name in KEEP:
            continue
        path = os.path.join(REPO, name)
        shutil.rmtree(path) if os.path.isdir(path) else os.remove(path)
    for name in os.listdir(DIST):
        src, dst = os.path.join(DIST, name), os.path.join(REPO, name)
        if name == "skin.json":
            continue
        shutil.copytree(src, dst) if os.path.isdir(src) else shutil.copy2(src, dst)

    skin = json.load(open(os.path.join(DIST, "skin.json"), encoding="utf-8"))
    out = {}
    for k, v in skin.items():
        out[k] = version if k == "version" else v
        if k == "author":
            out["github"] = {"owner": OWNER, "repo_name": NAME}
        if k == "description":
            out["header_image"] = COVER
            out["splash_image"] = COVER
    with open(os.path.join(REPO, "skin.json"), "w", encoding="utf-8", newline="\n") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)
        f.write("\n")

    print("plugin", zip_plugin(version))

    git("add", "-A")
    if not git("status", "--porcelain"):
        print("no changes")
    else:
        git("commit", "-q", "-m", f"Version {version}")
        print("committed", git("log", "-1", "--format=%h %s"))
    if push:
        git("tag", f"v{version}")
        git("push", "-q", "origin", "main")
        git("push", "-q", "origin", f"v{version}")
        print("pushed main and", f"v{version}")


if __name__ == "__main__":
    main()
