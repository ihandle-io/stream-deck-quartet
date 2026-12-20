"""Assemble a release from committed files only. Does not publish or tag."""
import argparse
import hashlib
import io
import json
from pathlib import Path
import re
import subprocess
import sys
import tempfile
import zipfile

sys.dont_write_bytecode = True
from build import ROOT, archive, extract


def git(*args):
    return subprocess.check_output(['git', *args], cwd=ROOT)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cli', help='Path to Elgato Stream Deck CLI for validation')
    opts = parser.parse_args()
    if git('status', '--porcelain', '--untracked-files=normal'):
        sys.exit('Commit the intended changes or run from a clean checkout before packaging.')
    commit = git('rev-parse', 'HEAD').decode().strip()
    source = git('archive', '--format=zip', commit)
    dest = ROOT / 'dist' / 'release'
    dest.mkdir(parents=True, exist_ok=True)

    def save(name, files):
        path = dest / (name + '.zip')
        path.write_bytes(archive(files))
        if extract(path) != files:
            raise RuntimeError('Archive verification failed for ' + name)
        sha = hashlib.sha256(path.read_bytes()).hexdigest()
        return sha + '  ' + path.name + '\n'

    with tempfile.TemporaryDirectory() as temp:
        folder = Path(temp)
        src, built = folder / 'source', folder / 'build'
        with zipfile.ZipFile(io.BytesIO(source)) as z:
            z.extractall(src)
        version = json.loads((src / 'package.json').read_text(encoding='utf8'))['version']
        if not re.fullmatch(r'\d+\.\d+\.\d+', version):
            sys.exit('Expected a major.minor.patch project version.')
        lock = json.loads((src / 'package-lock.json').read_text(encoding='utf8'))
        if lock['version'] != version or lock['packages']['']['version'] != version:
            sys.exit('The package lock does not match package.json.')
        for manifest in (src / 'plugins').glob('*/manifest.json'):
            if json.loads(manifest.read_text(encoding='utf8'))['Version'] != version + '.0':
                sys.exit('Check the plugin version in ' + manifest.parent.name)
        print('Packaging v' + version + ' from ' + commit, flush=True)
        args = [sys.executable, str(src / 'tools' / 'build.py'), '--out', str(built)]
        if opts.cli:
            args += ['--cli', str(Path(opts.cli).resolve())]
        subprocess.run(args, cwd=src, check=True)
        prefix = 'Quartet-' + version + '-'
        checks = ''
        for kind, directory, name in [('Windows', built / 'Windows', 'Windows'),
                                      ('Mac', built / 'Mac', 'Mac'),
                                      ('Source', src, 'Stream-Deck-Quartet')]:
            files = {name + '/' + p.relative_to(directory).as_posix(): p.read_bytes()
                     for p in directory.rglob('*') if p.is_file()}
            checks += save(prefix + kind, files)
        (dest / (prefix + 'SHA256.txt')).write_bytes(checks.encode('ascii'))
        print(checks, end='')


if __name__ == '__main__':
    main()
