# Contributing

Thanks for contributing to Gateway Forge.

## Contribution model

All changes must go through pull requests and maintainer review.
Direct pushes to `main` are not part of this workflow.
Nothing is merged automatically without explicit maintainer approval.

## Setup

```bash
npm ci
npm run dev
```

## Before opening a PR

1. Keep changes focused and small.
2. Verify renderer build succeeds:
   ```bash
   npm run build:renderer
   ```
3. Confirm the app still works offline/local-first.
4. Avoid reintroducing auth, cloud sync, or server-only flows.

## Pull request process

1. Create a branch from `main` (or use your fork).
2. Make focused changes.
3. Run required checks locally.
4. Open a pull request to `main`.
5. Wait for maintainer review and CI checks.
6. Address review feedback, then request re-review.
7. A maintainer tests and approves before merge.

## Required PR content

- Clear PR title and summary
- Why the change is needed
- What behavior changed
- Screenshots for UI changes (if applicable)
- Any manual test notes

## Review and merge policy

- At least one maintainer approval is required.
- Required status checks must pass before merge.
- Maintainers may request changes before approval.
- Maintainers perform final merge decisions manually.
