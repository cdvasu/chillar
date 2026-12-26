# Chillar

A personal Android budget tracker. No login, no server, no ads, no paid service.

- **Budget:** a monthly amount (₹16,000 by default) split into pots. It resets on a chosen day (the 24th).
- **Daily pots:** whatever is unspent or overspent today is spread over the days left in the month.
- **Accounts:** Spend and Savings. The budget and all spending belong to Spend. Money goes in and out of Savings only by moving it from or to Spend. The monthly reset never touches account balances.

## Data

Everything is in one SQLite database in the app's private storage (`Db.java`).

- Balances are the sum of the entries, never stored separately, so they always match the history.
- Every change is one transaction, checked by the database's own rules.
- The app has no internet permission.
- Android's own backup includes the database when the phone can encrypt it. Plan > Save backup writes a file you control.

## Code

| Where | What |
|---|---|
| `app/src/main/assets` | Screens and budget maths |
| `app/src/main/java` | SQLite, the full-screen page, backup files |
| `app/src/test` | Database tests: `./gradlew test` |
| `test/ui.cjs` | Screen tests, needs Playwright: `node test/ui.cjs` |

## Building a signed APK

Put `chillar.jks` and `keystore.properties` in this folder (both are ignored by git), raise `versionCode` in `app/build.gradle`, then run `./gradlew assembleRelease`. Updates install over the old app only when signed with the same key.

`build-apk.sh` builds the same app without Gradle or the Android SDK.
