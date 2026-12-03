"""Build the theme from src/ into dist/ and install it into Millennium.

{{Key}} or {{Anchor.Key}} in CSS/JS becomes Steam's hashed class (".hash", or
":is(...)" when several modules match); unknown names fail the build.
vendor/ is copied as is.

A readable module class written as ".Key" also fails the build: it only works
where Millennium appends readable names (Webpack builds), not in ESM builds.
Names Steam itself writes as plain strings (tools/literals.json) may stay.

  python tools/build.py               refresh the class map, build, install
  python tools/build.py --offline     reuse tools/classmap.json
  python tools/build.py --no-install  build only
  python tools/build.py --plugin      also install the lumina-extended plugin
"""
import json
import os
import re
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "src")
DIST = os.path.join(ROOT, "dist")
THEME_NAME = "lumina"
THEMES_DIR = r"C:\Program Files (x86)\Steam\millennium\themes"

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import classmap  # noqa: E402
import literals  # noqa: E402

PLACEHOLDER = re.compile(r"\{\{([A-Za-z_][\w-]*)(?:\.([A-Za-z_][\w-]*))?\}\}")
CSS_COMMENT = re.compile(r"/\*.*?\*/", re.S)
JS_STRING = re.compile(r'"(?:[^"\\\n]|\\.)*"|\'(?:[^\'\\\n]|\\.)*\'|`(?:[^`\\]|\\.)*`')
CLASS_REF = re.compile(r"(?<![\w-])\.([A-Za-z_][\w-]*)")


COMPOUND = re.compile(r"\{\{([A-Za-z_][\w-]*)(?:\.([A-Za-z_][\w-]*))?\}\}((?:\.[A-Za-z_][\w-]*)+)")
PLAIN_COMPOUND = re.compile(r"(?<![\w-])(?:\.[A-Za-z_][\w-]*){2,}")


def plain_refs(text, is_js, module_names, plain, modules):
    """(line, name, fix) for each readable module class written as ".name"."""
    plain_names, stateful = plain
    found = {}

    def same_module(a, b):
        return any(a in m["classes"] and b in m["classes"] for m in modules)

    def line_of(pos):
        return text.count("\n", 0, pos) + 1

    def scan(chunk, offset):
        # {{Anchor}}.State, State in the same module: {{Anchor.State}}, even
        # when Steam also writes State as a plain string elsewhere
        for m in COMPOUND.finditer(chunk):
            anchor, key = m.group(1), m.group(2) or m.group(1)
            own = set()
            for mod in modules:
                if anchor in mod["classes"] and key in mod["classes"]:
                    own.update(mod["classes"])
            for name in m.group(3)[1:].split("."):
                if name in own:
                    found[(line_of(offset + m.start()), name)] = "{{" + anchor + "." + name + "}}"
        chunk = PLACEHOLDER.sub(lambda m: " " * len(m.group(0)), chunk)
        # .Base.State where Steam writes Base as a string but adds State
        # from a module: {{Anchor.State}}
        for m in PLAIN_COMPOUND.finditer(chunk):
            names = m.group(0)[1:].split(".")
            for base in names:
                for name, anchor in stateful.get(base, {}).items():
                    if name in names and name != base and same_module(anchor, name):
                        found[(line_of(offset + m.start()), name)] = "{{" + anchor + "." + name + "}}"
        for m in CLASS_REF.finditer(chunk):
            name = m.group(1)
            if name in module_names and name not in plain_names:
                found.setdefault((line_of(offset + m.start()), name), "{{" + name + "}}")

    if is_js:
        for s in JS_STRING.finditer(text):
            scan(s.group(0), s.start())
    else:
        scan(CSS_COMMENT.sub(lambda m: re.sub(r"[^\n]", " ", m.group(0)), text), 0)
    return [(line, name, fix) for (line, name), fix in sorted(found.items())]


def resolver(modules):
    cache = {}

    def resolve(anchor, key):
        if (anchor, key) in cache:
            return cache[(anchor, key)]
        hashes = []
        for m in modules:
            cls = m["classes"]
            if key in cls and anchor in cls and cls[key] not in hashes:
                hashes.append(cls[key])
        cache[(anchor, key)] = hashes
        return hashes

    return resolve


def compile_css(text, resolve, where, errors, stats):
    def sub(match):
        first, second = match.group(1), match.group(2)
        anchor, key = (first, second) if second else (first, first)
        hashes = resolve(anchor, key)
        if not hashes:
            errors.append(f"{where}: {match.group(0)} not found in this Steam build")
            return match.group(0)
        stats["refs"] += 1
        if len(hashes) == 1:
            return "." + hashes[0]
        stats["multi"] += 1
        stats.setdefault("multi_names", set()).add(f"{match.group(0)} x{len(hashes)}")
        return ":is(" + ",".join("." + h for h in hashes) + ")"

    return PLACEHOLDER.sub(sub, text)


def check_skin(skin):
    """Every file skin.json points at must exist in dist/."""
    missing = []

    def need(path):
        if path and not path.startswith("http") and not os.path.exists(os.path.join(DIST, path)):
            missing.append(path)

    for patch in skin.get("Patches", []):
        need(patch.get("TargetCss"))
        need(patch.get("TargetJs"))
    for cond in skin.get("Conditions", {}).values():
        for value in cond.get("values", {}).values():
            for target in ("TargetCss", "TargetJs"):
                if target in value:
                    need(value[target]["src"])
    for key in ("RootColors", "Steam-WebKit", "header_image", "splash_image"):
        need(skin.get(key))
    return missing


def build(offline=False, steamui=None):
    steamui = steamui or classmap.STEAMUI
    if not offline or not os.path.exists(classmap.OUT):
        classmap.build(steamui=steamui)
    modules = classmap.load()
    resolve = resolver(modules)
    module_names = {k for m in modules for k in m["classes"]}
    plain = literals.load()
    if (not offline or plain is None) and os.path.isdir(steamui):
        plain = literals.build(steamui)
    if plain is None:
        print("note: no tools/literals.json; readable class names are not checked")

    if os.path.isdir(DIST):
        shutil.rmtree(DIST)
    errors, stats = [], {"refs": 0, "multi": 0, "files": 0}
    for root, _, files in os.walk(SRC):
        for name in files:
            src_path = os.path.join(root, name)
            rel = os.path.relpath(src_path, SRC)
            out_path = os.path.join(DIST, rel)
            os.makedirs(os.path.dirname(out_path), exist_ok=True)
            # vendor/ is third-party: copied untouched
            vendored = rel.split(os.sep)[0] == "vendor"
            if name.endswith((".css", ".js")) and not vendored:
                with open(src_path, encoding="utf-8") as fh:
                    text = fh.read()
                if plain is not None:
                    for line, cls, fix in plain_refs(text, name.endswith(".js"), module_names, plain, modules):
                        errors.append(f"{rel}:{line}: .{cls} is a hashed module class; write {fix}")
                text = compile_css(text, resolve, rel, errors, stats)
                with open(out_path, "w", encoding="utf-8", newline="\n") as fh:
                    fh.write(text)
            else:
                shutil.copy2(src_path, out_path)
            stats["files"] += 1

    with open(os.path.join(DIST, "skin.json"), encoding="utf-8") as fh:
        skin = json.load(fh)
    for path in check_skin(skin):
        errors.append(f"skin.json: {path} does not exist")

    if errors:
        print("\n".join(errors))
        print(f"build FAILED with {len(errors)} error(s)")
        return False
    print(f"built {stats['files']} files into dist/ "
          f"({stats['refs']} class references, {stats['multi']} matched several modules)")
    for name in sorted(stats.get("multi_names", ())):
        print(f"  several modules: {name}")
    return True


MARKER = ".lumina-install"
PLUGIN_SRC = os.path.join(ROOT, "plugin", "lumina-extended")
PLUGINS_DIR = r"C:\Program Files (x86)\Steam\millennium\plugins"


def copy_into(src, target):
    """Copy src to target, replacing only a copy of ours (marker file) or a junction."""
    if os.path.isjunction(target) or os.path.islink(target):
        os.rmdir(target)  # removes the link only, never what it points to
        print(f"removed old link {target}")
    elif os.path.isdir(target):
        if not os.path.exists(os.path.join(target, MARKER)):
            print(f"{target} exists and was not installed by this script; leaving it alone")
            return False
        shutil.rmtree(target)
    shutil.copytree(src, target)
    open(os.path.join(target, MARKER), "w").close()
    print(f"installed into {target}")
    return True


# installs under old names (removed only if they carry our marker)
LEGACY = [
    (os.path.join(THEMES_DIR, "frost-glass"), ".frost-glass-install"),
    (os.path.join(PLUGINS_DIR, "frost-glass-we"), ".frost-glass-install"),
    (os.path.join(PLUGINS_DIR, "lumina-we"), MARKER),
]


def remove_legacy():
    for path, marker in LEGACY:
        if os.path.isdir(path) and os.path.exists(os.path.join(path, marker)):
            shutil.rmtree(path)
            print(f"removed old install {path}")


def install():
    remove_legacy()
    return copy_into(DIST, os.path.join(THEMES_DIR, THEME_NAME))


def install_plugin():
    """The optional lumina-extended plugin; enable it in Millennium's plugin list afterwards."""
    return copy_into(PLUGIN_SRC, os.path.join(PLUGINS_DIR, "lumina-extended"))


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    steamui = sys.argv[sys.argv.index("--steamui") + 1] if "--steamui" in sys.argv else None
    ok = build(offline="--offline" in sys.argv, steamui=steamui)
    if ok and "--no-install" not in sys.argv:
        ok = install()
        if ok and "--plugin" in sys.argv:
            ok = install_plugin()
    sys.exit(0 if ok else 1)
