# Save site/data as the only commit on the data branch. Used by the workflows.
set -e
cd site/data
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git checkout -q --orphan next
git add -A
git commit -qm "News"
git push -qf origin next:data
rm -rf .git
