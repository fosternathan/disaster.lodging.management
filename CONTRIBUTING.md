# Contributing

Thanks for helping with Disaster Lodging Management. Anyone can propose a change. Changes reach `main` only through a pull
request, and only the repository owner ([@fosternathan](https://github.com/fosternathan)) merges them and deploys from this repository.

| | Contributors | Owner |
|---|---|---|
| Fork, run locally, open a pull request | Yes | Yes |
| Push directly to `main` | No | No |
| Merge a pull request into `main` | No | Yes |
| Deploy from this repository | No | Yes |
| Deploy your own copy from your fork | Yes | Yes |

## Propose a change

1. For anything larger than a small fix, open an issue first so the approach can be agreed before you build it.
2. Fork the repository, clone your fork and create a branch from `main`:

   ```bash
   git clone https://github.com/<your-account>/disaster.lodging.management.git
   cd disaster.lodging.management
   git switch -c fix/short-description
   ```

3. Get the app running: `task setup`, then `task stack:start`. See [Developer setup](docs/setup.md) and
   [Running and testing](docs/running.md).
4. Make the change, with tests and documentation (below).
5. Run the checks, push the branch to your fork and open a pull request against `main` here.

Keep a pull request to one topic. Say what changed, why, and how you tested it, and add screenshots for anything visible.

## What a change needs

- **Tests** for new or changed behavior: Vitest next to the code in `web/`, xUnit in `api/LodgingOps.Tests`.
- **Documentation** in the same pull request when a screen, setting, permission or API route changes. Feature guides are in
  [docs/features](docs/features/README.md).
- **A migration** when the data model changes.
- **No secrets or real data.** This repository is public. Never commit passwords, keys, `.env` files, or information about real
  clients, hotels or contracts, and keep them out of issues and screenshots too.

The detailed standards for the API, screens, grids, migrations, tests and security are in [.claude/skills](.claude/skills). They are
written for a coding assistant, but they apply to every change.

## Checks before you push

From the repository root, with Docker running:

```bash
task validate
npm run lint --prefix web
npm run build --prefix web
dotnet format api/LodgingOps.slnx --verify-no-changes
```

The pull request runs these again, plus browser tests, infrastructure validation and a security scan. If you are new here, the
owner may have to approve the run before it starts. They must all pass before
the pull request can be merged.

## Review and merge

The owner reviews each pull request and may ask for changes, merge it or decline it. Nobody else can merge into `main`, including
people with write access.

## Deploying

Only the owner can deploy from this repository. Pull requests never deploy anything.

To deploy the code yourself, **fork the repository** and deploy from the fork, using your own Azure subscription, GitHub
environments and secrets. Follow [Deployment, step by step](docs/deployment.md#deploy-it-step-by-step). You pay for and are
responsible for what you deploy, and nothing in your fork can reach this project's environments.

Deploys run only when the person starting them owns the repository, so use a fork under your personal account. In a fork owned by an
organization, change the `github.triggering_actor` condition in `.github/workflows/deploy.yml`.

## Security problems

Do not open a public issue or pull request for a vulnerability. Contact the owner privately through their
[GitHub profile](https://github.com/fosternathan) first.

## License

The project is under the [MIT License](LICENSE). By contributing, you agree that your contribution is licensed under it too.
