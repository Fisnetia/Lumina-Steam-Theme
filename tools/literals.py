"""Class names Steam writes as plain strings, read from steamui/*.js.

Steam's own CSS-module classes are hashed; Millennium appends the readable
name to each hash in Webpack builds, so ".Field" works there, but not in ESM
builds, where the theme must use {{Field}}. Some names are also written as
plain strings (className:"DialogButton ...", cx(..., "ingame"),
classList.add("Active")); those stay valid as ".Name" in every build.

A plain name can still get its states from a module: cx(s.Button,
"RadioButton", on && s.Active) makes ".RadioButton.Active" fail in ESM
builds. Such pairs are kept as stateful[base][state] = anchor.

  python tools/literals.py build      write tools/literals.json
  python tools/literals.py has NAME   is NAME used as a plain string
"""
import glob
import json
import os
import re
import sys

STEAMUI = r"C:\Program Files (x86)\Steam\steamui"
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "literals.json")

TOKEN = re.compile(r"^[A-Za-z_][\w-]*$")
STRING = r'"([^"\\\n]*)"|\'([^\'\\\n]*)\'|`([^`\\$\n]*)`'
# className:"a b c"
CLASSNAME = re.compile(r"className:\s*(?:" + STRING + r")")
# classnames helper calls, (0,x.A)(...), except JSX calls: single-token string arguments
CALL = re.compile(r"\(0,\w+\.(?!jsxs?\b)\w+\)\(")
ARG = re.compile(r'["\'`]([A-Za-z_][\w-]*)["\'`]')
# s.Active, s().Active, {[s.Active]: on}
MEMBER = re.compile(r"(?<![\w$.])([\w$]+(?:\(\))?)\.([A-Za-z_][\w-]*)")
# el.classList.add("Active")
CLASSLIST = re.compile(r"classList\.(?:add|toggle|contains|remove)\(\s*[\"'`]([A-Za-z_][\w-]*)[\"'`]")


def call_args(src, start, limit=400):
    """Text of a call's arguments up to its closing parenthesis (or limit)."""
    depth, i, end = 1, start, min(len(src), start + limit)
    quote = None
    while i < end:
        c = src[i]
        if quote:
            if c == "\\":
                i += 1
            elif c == quote:
                quote = None
        elif c in "\"'`":
            quote = c
        elif c == "(":
            depth += 1
        elif c == ")":
            depth -= 1
            if not depth:
                break
        i += 1
    return src[start:i]


def build(steamui=STEAMUI):
    names, pairs = set(), []
    for path in glob.glob(os.path.join(steamui, "**", "*.js"), recursive=True):
        try:
            with open(path, encoding="utf-8", errors="ignore") as fh:
                src = fh.read()
        except OSError:
            continue
        for m in CLASSNAME.finditer(src):
            text = next(g for g in m.groups() if g is not None)
            names.update(t for t in text.split() if TOKEN.match(t))
        for m in CALL.finditer(src):
            args = call_args(src, m.end())
            plain = set(ARG.findall(args))
            names.update(plain)
            members = MEMBER.findall(re.sub(STRING, '""', args))
            for obj, state in members:
                if state in plain:
                    continue
                anchor = next((n for o, n in members if o == obj and n != state), state)
                pairs.extend((base, state, anchor) for base in plain)
        names.update(CLASSLIST.findall(src))
    stateful = {}
    for base, state, anchor in pairs:
        if state in names:
            stateful.setdefault(base, {}).setdefault(state, anchor)
    stateful = {b: dict(sorted(v.items())) for b, v in sorted(stateful.items())}
    with open(OUT, "w", encoding="utf-8", newline="\n") as fh:
        json.dump({"plain": sorted(names), "stateful": stateful}, fh, indent=0)
        fh.write("\n")
    return names, stateful


def load():
    """(plain names, stateful), or None when never built."""
    if not os.path.exists(OUT):
        return None
    with open(OUT, encoding="utf-8") as fh:
        data = json.load(fh)
    if not isinstance(data, dict):
        return None
    return set(data["plain"]), data["stateful"]


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "build":
        names, stateful = build()
        print(len(names), "plain class names,", len(stateful), "with module states ->", OUT)
    elif cmd == "has" and len(sys.argv) > 2:
        names = (load() or build())[0]
        for n in sys.argv[2:]:
            print(n, "plain" if n in names else "module only")
    else:
        sys.exit(__doc__)
