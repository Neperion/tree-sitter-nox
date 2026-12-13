"""Parses every .nox file of a checkout of the Nox repository with this
tree-sitter grammar and lists the files with syntax errors.

    python tools/tree_sitter_check.py PATH/TO/nox [--all]

Needs the tree-sitter CLI on the PATH and the parser generated
(`tree-sitter generate` in this repository). Files that are wrong
on purpose (tests/errors, tests/warnings, tests/panics, tests/ide/syntax.nox)
are left out unless --all is given.
"""
from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys

GRAMMAR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WRONG_ON_PURPOSE = ('tests/errors/', 'tests/warnings/', 'tests/panics/', 'tests/ide/syntax.nox')


def main() -> int:
    paths = [a for a in sys.argv[1:] if a != '--all']
    if len(paths) != 1 or not os.path.isdir(os.path.join(paths[0], 'compiler')):
        print('usage: python tools/tree_sitter_check.py PATH/TO/nox [--all]')
        return 2
    ROOT = os.path.abspath(paths[0])
    cli = shutil.which('tree-sitter')
    if cli is None:
        print('tree-sitter is not on the PATH (npm install -g tree-sitter-cli)')
        return 2
    files = []
    for top in ('lib', 'compiler', 'examples', 'tests', 'playground'):
        for dirpath, _, names in os.walk(os.path.join(ROOT, top)):
            for n in names:
                if n.endswith('.nox'):
                    path = os.path.join(dirpath, n)
                    rel = os.path.relpath(path, ROOT).replace(os.sep, '/')
                    if '--all' in sys.argv or not rel.startswith(WRONG_ON_PURPOSE):
                        files.append(path)
    r = subprocess.run([cli, 'parse', '--quiet', '--stat', *sorted(files)], cwd=GRAMMAR,
                       capture_output=True, text=True, encoding='utf-8', errors='replace')
    bad = 0
    for line in r.stdout.splitlines():
        m = re.match(r'(\S+)\s+Parse:.*\((ERROR|MISSING[^\[]*) \[(\d+), (\d+)\]', line)
        if m:
            bad += 1
            print(f'{os.path.relpath(m.group(1), ROOT)}:{int(m.group(3)) + 1}:{int(m.group(4)) + 1}: {m.group(2)}')
    print(f'{len(files) - bad} of {len(files)} files parse without errors')
    return 1 if bad else 0


if __name__ == '__main__':
    sys.exit(main())
