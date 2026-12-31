"""Package the audited source on Intel when GitHub has no Apple Silicon capacity.

Reuse only the pinned production runtime, public encoder and Sparkle framework.
The owner must run the candidate's native smoke checks on arm64 before release.
"""
import hashlib
import os
from pathlib import Path
import plistlib
import shutil
import subprocess
import sys
import tempfile

from fetch_sparkle import PUBLIC_KEY, FEED

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = 'https://github.com/aneff8626/Bandstand/releases/download/v0.3.0-build600/Bandstand-0.3.0-build600-macos-arm64.zip'
DIGEST = 'd9c8c9c7eeb520239b8a6b5de00e29978a1c0df354ea3ec252efa9d77e3adb97'


def run(*args):
    subprocess.run(args, cwd=ROOT, check=True)


def main():
    number = os.environ['BANDSTAND_BUILD']
    if not number.isdecimal() or os.environ.get('BANDSTAND_UNSIGNED_BUILD') != '1':
        raise ValueError('Unsigned release candidate builds only')
    run(sys.executable, 'scripts/audit_release.py')
    source = ROOT / '.audit/source'
    out = ROOT / 'release'
    out.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory() as tmp:
        base = Path(tmp)
        package = base / 'runtime.zip'
        run('curl', '--fail', '--location', '--retry', '3', '-o', package, ARCHIVE)
        with package.open('rb') as f:
            if hashlib.file_digest(f, 'sha256').hexdigest() != DIGEST:
                raise ValueError('Unexpected runtime archive')
        run('ditto', '-x', '-k', package, base)
        old = base / 'Bandstand.app/Contents'
        run('codesign', '--verify', '--deep', '--strict', old.parent)
        if (old / 'Resources/app/bundled-requirements.txt').read_bytes() != (source / 'requirements.txt').read_bytes():
            raise ValueError('Runtime requirements changed. Rebuild on Apple Silicon.')
        app = base / 'candidate/Bandstand.app'
        contents = app / 'Contents'
        resources = contents / 'Resources'
        code = resources / 'app'
        code.mkdir(parents=True)
        for directory in ('Resources/python', 'Resources/app/models/all-MiniLM-L6-v2', 'Frameworks/Sparkle.framework'):
            shutil.copytree(old / directory, contents / directory, symlinks=True)
        shutil.copy2(old / 'Resources/MuseLab.icns', resources)
        for file in [*source.glob('*.py'), source / 'README.md', source / 'LICENSE']:
            shutil.copy2(file, code)
        shutil.copytree(source / 'web', code / 'web')
        (code / 'docs').mkdir()
        for file in (source / 'docs').glob('matrix-*.md'):
            shutil.copy2(file, code / 'docs')
        shutil.copy2(source / 'requirements.txt', code / 'bundled-requirements.txt')
        info = plistlib.loads((old / 'Info.plist').read_bytes())
        if info['SUPublicEDKey'] != PUBLIC_KEY or info['SUFeedURL'] != FEED or info['CFBundleShortVersionString'] != '0.3.0':
            raise ValueError('Incompatible base release')
        info['CFBundleShortVersionString'] = '0.4.0'
        info['CFBundleVersion'] = number
        (contents / 'Info.plist').write_bytes(plistlib.dumps(info))
        binary = contents / 'MacOS/MuseLab'
        binary.parent.mkdir()
        run('swiftc', '-target', 'arm64-apple-macosx14.0', 'native/Desktop.swift',
            'native/AppUpdates.swift', 'native/MuseTransport.swift', 'native/TypingMonitor.swift',
            '-F', contents / 'Frameworks', '-framework', 'Sparkle', '-Xlinker', '-rpath',
            '-Xlinker', '@executable_path/../Frameworks', '-framework', 'AppKit',
            '-framework', 'WebKit', '-framework', 'CoreBluetooth', '-framework',
            'ApplicationServices', '-framework', 'Carbon', '-o', binary)
        for exe in (binary, resources / 'python/bin/python3.12'):
            run('lipo', exe, '-verify_arch', 'arm64')
        run('ditto', '-c', '-k', '--sequesterRsrc', '--keepParent', app,
            out / f'UNSIGNED-Bandstand-0.4.0-build{number}-macos-arm64.zip')


if __name__ == '__main__':
    main()
