"""Build the theme and sync it into the Millennium marketplace repo (Fisnetia/lumina).

  python tools/publish.py <version>          build, sync, commit (theme only)
  python tools/publish.py <version> --push   also push and tag v<version> (never forced)
  python tools/publish.py --plugin [version] zip lumina-extended using its own version
  -m "<summary>"                             body of the version commit

The marketplace repo holds the built theme at its root; Millennium installs it
into themes/lumina and updates users on every commit to main. Its READMEs and
.github/ are kept; everything else is replaced by dist/.

Changes are committed one source commit at a time, so each commit there
holds exactly what one commit here changed, under its subject: every commit
since the last publish is built in a scratch worktree and the difference from
the previous build is committed. A commit and its revert, both in that range,
are skipped. The version bump and uncommitted work go into a final "v<version>" commit
(with the optional -m summary on the same line so Millennium displays it
cleanly). An annotated tag v<version> records this repo's HEAD as
"Source: <hash>" for the next publish, keeping internal metadata out of the
commit message. Without that record everything goes into the version commit.
Edits made in that repo itself (its READMEs) must be committed there first,
under their own subject.

The plugin is packaged separately with --plugin as
release/market/lumina-extended-<plugin-version>.zip using its own version in
plugin.json, for an independent plugin-v<plugin-version> release (--latest=false).
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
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


def _extract_source(text):
    for line in text.splitlines():
        if line.startswith("Source: "):
            h = line.split()[1]
            try:
                src_git("cat-file", "-e", h + "^{commit}")
                return h
            except subprocess.CalledProcessError:
                pass
    return None


def last_source():
    """The commit of this repo the marketplace repo was last published from."""
    tags = git("for-each-ref", "--merged", "HEAD", "--sort=-creatordate", "--format=%(contents)", "refs/tags")
    if h := _extract_source(tags):
        return h
    body = git("log", "-1", "--format=%B", "--grep=^Source: [0-9a-f]")
    return _extract_source(body)


def tag_commit(tag):
    try:
        return git("rev-parse", f"refs/tags/{tag}^{{commit}}")
    except subprocess.CalledProcessError:
        return None


def version_message(version, summary):
    if not summary:
        return f"v{version}"
    if "\n" not in summary:
        return f"v{version}: {summary}"
    return f"v{version}\n\n{summary}"


def sync(dist, version):
    """Replace the marketplace repo's theme files with dist/, keeping KEEP."""
    for name in os.listdir(REPO):
        if name in KEEP:
            continue
        path = os.path.join(REPO, name)
        shutil.rmtree(path) if os.path.isdir(path) else os.remove(path)
    for name in os.listdir(dist):
        if name == "skin.json":
            continue
        src, dst = os.path.join(dist, name), os.path.join(REPO, name)
        shutil.copytree(src, dst) if os.path.isdir(src) else shutil.copy2(src, dst)

    skin = json.load(open(os.path.join(dist, "skin.json"), encoding="utf-8"))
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


def build(root):
    cmd = [sys.executable, os.path.join(root, "tools", "build.py"), "--offline", "--no-install"]
    if subprocess.run(cmd, cwd=root, capture_output=True, text=True).returncode:
        sys.exit(f"build failed in {root}")
    return os.path.join(root, "dist")


def replayed(base, head):
    """Commits in base..head to replay: all but a commit and its revert when both are in range."""
    commits = src_git("rev-list", "--reverse", f"{base}..{head}").split()
    skip = set()
    for h in commits:
        m = re.search(r"This reverts commit ([0-9a-f]{40})", src_git("log", "-1", "--format=%B", h))
        if m and m.group(1) in commits:
            skip.update((h, m.group(1)))
    return [h for h in commits if h not in skip]


def theme_staged():
    """Stage theme files only; the marketplace repo's own files wait for the version commit."""
    git("add", "-A", "--", ".", *(f":!{k}" for k in KEEP if k != ".git"))
    return bool(git("diff", "--cached", "--name-only"))


def commit_changes(version, summary):
    """One commit per source commit, then the version commit and tag; returns how many were made."""
    tag = f"v{version}"
    existing = tag_commit(tag)
    if existing and existing != git("rev-parse", "HEAD"):
        sys.exit(f"tag {tag} already exists")
    head = src_git("rev-parse", "HEAD")
    base = last_source()
    current = json.load(open(os.path.join(REPO, "skin.json"), encoding="utf-8")).get("version", version)
    to_replay = replayed(base, head) if base else []
    if existing and (to_replay or src_git("status", "--porcelain", "--", "src") or current != version):
        sys.exit(f"tag {tag} already exists; bump the version")
    made = 0
    if base:
        tmp = tempfile.mkdtemp(prefix="lumina-replay-")
        work = os.path.join(tmp, "src")
        src_git("worktree", "add", "-q", "--detach", work, base)
        try:
            for h in to_replay:
                src_git("-C", work, "checkout", "-q", "--detach", h)
                shutil.copy2(os.path.join(ROOT, "tools", "classmap.json"), os.path.join(work, "tools", "classmap.json"))
                sync(build(work), current)
                if theme_staged():
                    git("commit", "-q", "-m", src_git("log", "-1", "--format=%s", h))
                    print("committed", git("log", "-1", "--format=%h %s"))
                    made += 1
        finally:
            src_git("worktree", "remove", "--force", work)
            shutil.rmtree(tmp, ignore_errors=True)
    else:
        print("no Source record in the marketplace repo: one version commit")
    if src_git("status", "--porcelain", "--", "src"):
        print("note: uncommitted changes in src/ go into the version commit")
    sync(build(ROOT), version)
    git("add", "-A")
    if made or git("status", "--porcelain"):
        git("commit", "-q", "--allow-empty", "-m", version_message(version, summary))
        print("committed", git("log", "-1", "--format=%h %s"))
        git("tag", "-a", tag, "-m", f"Source: {head}")
        print("tagged", tag)
        made += 1
    return made


def plugin_changed(base, head):
    """True if plugin/lumina-extended has uncommitted edits or diffs since base."""
    if src_git("status", "--porcelain", "--", "plugin/lumina-extended"):
        return True
    if not base:
        return True
    return subprocess.run(
        ["git", "-C", ROOT, "diff", "--quiet", f"{base}..{head}", "--", "plugin/lumina-extended"]
    ).returncode != 0


def plugin_version():
    return json.load(open(os.path.join(PLUGIN, "plugin.json"), encoding="utf-8"))["version"]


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
    if sys.argv[1] == "--plugin":
        ver = sys.argv[2] if len(sys.argv) >= 3 and not sys.argv[2].startswith("-") else plugin_version()
        out = zip_plugin(ver)
        print("plugin", out)
        print(f"release command: gh release create plugin-v{ver} \"{out}\" --repo {OWNER}/{NAME} --title \"Lumina Extended {ver}\" --latest=false")
        return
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
    own = git("status", "--porcelain", "--", *(k for k in KEEP if k != ".git"))
    if own:
        sys.exit(f"uncommitted changes to the marketplace repo's own files; commit them there first:\n{own}")
    if plugin_changed(last_source(), src_git("rev-parse", "HEAD")):
        print("note: plugin/lumina-extended has changes; package it separately with: python tools/publish.py --plugin")

    if not commit_changes(version, summary):
        print("no changes")
    if push:
        tag = f"v{version}"
        if not tag_commit(tag):
            git("tag", "-a", tag, "-m", f"Source: {src_git('rev-parse', 'HEAD')}")
        git("push", "-q", "origin", "main")
        git("push", "-q", "origin", tag)
        print("pushed main and", tag)


if __name__ == "__main__":
    main()
