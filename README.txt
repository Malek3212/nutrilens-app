NutriLens | PROJ-13 | 4 unit tests
Use Node 22.13+ and Git. Extract this ZIP outside the repository.
Run the following from the extracted folder in PowerShell. Use a fresh clone.

git clone https://github.com/Malek3212/nutrilens-app.git
cd nutrilens-app
git switch -c feature/PROJ-13-achievements-tests
npm ci
Copy-Item -LiteralPath ../server/test/achievements.test.ts -Destination server/test/achievements.test.ts -Force
node --import tsx --test server/test/achievements.test.ts
node --import tsx --test "server/test/*.test.ts"

Review the tests before committing. Prisma is mocked. Check the badge thresholds and skipDuplicates flag. Try adding a test for a streak across two months.
Run the tests again after editing. Describe your actual contribution in the PR.

git add -- server/test/achievements.test.ts
git diff --cached
git commit -m "PROJ-13 Cover achievements rules with unit tests"
git push -u origin feature/PROJ-13-achievements-tests

Open a pull request into main and request a teammate's approval.
Update Jira as the work progresses. Only stage the test file.
