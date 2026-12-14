#!/usr/bin/env bash
# Copy downloaded artifact folders into the repo, rebuild the art index, commit and push (bot wins on conflicts).
set -u
for d in "$1"/*/; do if [ -d "$d/public" ] || [ -d "$d/art-src" ]; then cp -r "$d". .; else cp "$d"* public/art/; fi; done
index() { python3 -c "import json,pathlib;p=pathlib.Path('public/art');(p/'index.json').write_text(json.dumps({'files':sorted(x.stem for x in p.glob('*.webp'))}))"; }
index
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add public/art $( [ -d art-src ] && echo art-src )
git diff --cached --quiet && exit 0
git commit -q -m "$2"
for i in 1 2 3 4 5; do
  git fetch -q origin main && git rebase -q -X theirs origin/main && index && git add public/art/index.json && git commit -q --amend --no-edit && git push -q origin HEAD:main && exit 0
  git rebase --abort 2>/dev/null; sleep 5
done
exit 1
