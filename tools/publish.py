"""Build the theme and sync it into the Millennium marketplace repo (Fisnetia/lumina).

  python tools/publish.py <version>          build, sync, commit
  python tools/publish.py <version> --push   also push and tag v<version> (never forced)
  -m "<summary>"                             subject of the version commit
                                             (default: Version <version>)

The marketplace repo holds the built theme at its root; Millennium installs it
into themes/lumina and updates users on every commit to main. Its READMEs and
.github/ are kept; everything else is replaced by dist/.

Changes are committed one source commit at a time, so each file in that repo
shows what changed it: a changed file goes with the latest commit in this
repo since the last publish that touched its src/ counterpart, under that
commit's subject. skin.json and anything left over (uncommitted work, build
output that changed on its own) go into a final version commit, which records
this repo's HEAD as "Source: <hash>" for the next publish. Without that record
everything goes into the version commit.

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


def git(*args, repo=REPO):
    return subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True, text=True).stdout.strip()


def src_git(*args):
    return git(*args, repo=ROOT)


def last_source():
    """The commit of this repo the marketplace repo was last published from."""
    body = git("log", "-1", "--format=%B", "--grep=^Source: [0-9a-f]")
    for line in body.splitlines():
        if line.startswith("Source: "):
            h = line.split()[1]
            try:
                src_git("cat-file", "-e", h + "^{commit}")
                return h
            except subprocess.CalledProcessError:
                return None
    return None


def changed_paths():
    out = subprocess.run(["git", "-C", REPO, "status", "--porcelain", "-z", "--untracked-files=all", "--no-renames"],
                         check=True, capture_output=True, text=True).stdout
    return [e[3:] for e in out.split("\0") if e]


def commit_changes(version, summary):
    """One commit per source commit, then the version commit; returns how many were made."""
    head = src_git("rev-parse", "HEAD")
    base = last_source()
    paths = changed_paths()
    groups = {}
    if base:
        for p in paths:
            if p == "skin.json":
                continue
            h = src_git("log", "-1", "--format=%H", f"{base}..{head}", "--", f"src/{p}")
            if h:
                groups.setdefault(h, []).append(p)
    else:
        print("no Source record in the marketplace repo: one version commit")
    made = 0
    for h in src_git("rev-list", "--reverse", f"{base}..{head}").split() if base else []:
        if h not in groups:
            continue
        git("add", "-A", "--", *groups[h])
        git("commit", "-q", "-m", src_git("log", "-1", "--format=%s", h))
        print("committed", git("log", "-1", "--format=%h %s"))
        made += 1
    if src_git("status", "--porcelain", "--", "src"):
        print("note: uncommitted changes in src/ go into the version commit")
    git("add", "-A")
    if made or git("status", "--porcelain"):
        msg = ["-m", summary, "-m", f"Version {version}"] if summary else ["-m", f"Version {version}"]
        git("commit", "-q", "--allow-empty", *msg, "-m", f"Source: {head}")
        print("committed", git("log", "-1", "--format=%h %s"))
        made += 1
    return made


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
    version, rest = sys.argv[1], sys.argv[2:]
    push = "--push" in rest
    summary = None
    if "-m" in rest:
        i = rest.index("-m")
        if i + 1 >= len(rest) or not rest[i + 1].strip():
            sys.exit("-m needs a summary")
        summary = rest[i + 1].strip()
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

    if not commit_changes(version, summary):
        print("no changes")
    if push:
        git("tag", f"v{version}")
        git("push", "-q", "origin", "main")
        git("push", "-q", "origin", f"v{version}")
        print("pushed main and", f"v{version}")


if __name__ == "__main__":
    main()
