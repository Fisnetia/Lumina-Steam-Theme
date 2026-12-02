"""Build the theme and sync it into the Millennium marketplace repo (Fisnetia/lumina).

  python tools/publish.py <version>          build, sync, commit
  python tools/publish.py <version> --push   also push and tag v<version>

The marketplace repo holds the built theme at its root; Millennium installs it
into themes/lumina and updates users on every commit to main. Its READMEs and
.github/ are kept; everything else is replaced by dist/.
"""
import json
import os
import shutil
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST = os.path.join(ROOT, "dist")
REPO = os.environ.get("LUMINA_MARKET_REPO", os.path.join(os.path.dirname(ROOT), "lumina-millennium"))
OWNER, NAME = "Fisnetia", "lumina"
COVER = f"https://raw.githubusercontent.com/{OWNER}/{NAME}/main/.github/cover.webp"
KEEP = {".git", ".github", "README.md", "README.zh-CN.md"}


def git(*args):
    return subprocess.run(["git", "-C", REPO, *args], check=True, capture_output=True, text=True).stdout.strip()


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

    git("add", "-A")
    if not git("status", "--porcelain"):
        print("no changes")
    else:
        git("commit", "-q", "-m", f"Version {version}")
        print("committed", git("log", "-1", "--format=%h %s"))
    if push:
        git("tag", "-f", f"v{version}")
        git("push", "-q", "origin", "main")
        git("push", "-q", "-f", "origin", f"v{version}")
        print("pushed main and", f"v{version}")


if __name__ == "__main__":
    main()
