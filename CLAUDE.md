# Rules for working on this project

## Tests
- Run `npm run check` before every commit. It checks types, style and all tests.
- After every push, look at the `check` workflow on GitHub. It runs the same on Windows, macOS and Linux, and tests often fail there first.
- A test that fails more than once, here or on GitHub, is diagnosed and fixed: find the cause, fix it, and tell the user what happened, why, and what changed.
- Fix the cause. Never delete, skip or weaken a test so that it passes. If the test itself is wrong, say so and correct it.
- Say where tests passed. "All tests pass" needs GitHub too, not only this computer.
- A test cleans up after itself, also when it fails, so that it can never block the others.

## Git
- Work on `testing-phase`. `main` is production and belongs to the user, as do merges and tags.
- One commit for each changed file, with a message that says what changed in it. Then one push.
- No keys, no personal data and nothing about one certain computer in the code.
