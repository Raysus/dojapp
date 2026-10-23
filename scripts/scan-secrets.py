#!/usr/bin/env python3
"""Scan versioned/new source files; never copy ignored local credentials or caches."""
import argparse
import json
import pathlib
import shutil
import subprocess
import tempfile

IMAGE = 'ghcr.io/gitleaks/gitleaks@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f'

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--self-test', action='store_true')
    args = parser.parse_args()
    root = pathlib.Path(__file__).resolve().parents[1]
    with tempfile.TemporaryDirectory(prefix='dojirapp-secrets-') as directory:
        work = pathlib.Path(directory)
        source = work / 'source'
        source.mkdir()
        shutil.copyfile(root / '.gitleaks.toml', source / '.gitleaks.toml')
        if args.self_test:
            # Synthetic, nonfunctional PAT; assembled so the scanner does not flag its own test.
            (source / 'synthetic.txt').write_text('GITHUB_TOKEN=' + 'ghp_' + 'Ab3dE5gH7jK9mN1pQ3sT5vW7yZ9aB1cD3eF5')
        else:
            result = subprocess.run(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z'], cwd=root, check=True, capture_output=True)
            for name in set(result.stdout.decode().split('\0')) - {''}:
                file = root / name
                if file.is_symlink() or not file.is_file():
                    continue
                target = source / name
                target.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(file, target)
        result = subprocess.run(['docker', 'run', '--rm', '-v', f'{source}:/scan:ro', '-v', f'{work}:/report', IMAGE,
            'dir', '/scan', '--config', '/scan/.gitleaks.toml', '--redact', '--no-banner', '--report-format', 'json', '--report-path', '/report/findings.json'], capture_output=True, text=True)
        report = work / 'findings.json'
        if result.returncode not in (0, 1) or not report.exists():
            print('Secret scan could not complete; check Docker availability and image download.')
            return 2
        findings = json.loads(report.read_text()) or []
        if args.self_test:
            if result.returncode != 1 or not any(f['RuleID'] == 'github-pat' for f in findings):
                print('Secret scanner self-test failed: synthetic PAT not detected.')
                return 2
            print('Secret scanner self-test passed; synthetic PAT detected.')
            return 0
        for finding in findings:
            # Never display Secret or Finding, even if an upstream flag changes.
            print(f"{finding['File']}:{finding['StartLine']}: {finding['RuleID']}")
        print(f'Secret scan: {len(findings)} findings.')
        return 1 if findings else 0

if __name__ == '__main__':
    raise SystemExit(main())
