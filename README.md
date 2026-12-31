# Disaster Lodging Management

A web app for running the housing side of a disaster response: who needs a room, which hotels can provide it, what has been
contracted and what it will cost.

Everything is organized by **Disaster Response**. Staff record requests for clients and responders, find hotels, put them under
contract, send the contracts for signature and follow the figures on a dashboard and in reports.

## What it does

- **Disaster Responses, clients and hotels:** one place for each operation, the people being housed and a hotel directory with
  location search and a map.
- **Lodging requests:** new requests, extensions, cancellations and moves, entered in the app or imported from email. DR users
  get their own simple view to submit and follow requests.
- **Contracts:** versioned amendments, taxes and fees, documents, e-signature through PandaDoc or DocuSign and a reservation report to
  download or email.
- **Reports:** built-in accrual, cumulative reservation and site reports, plus embedded Power BI reports.
- **Access and accountability:** sign in with Microsoft or an emailed code, role-based permissions, field-level change history,
  security logs and recovery of deleted records.

The [feature guides](docs/features/README.md) describe each screen.

## Built with

React and Fluent UI, an ASP.NET Core API, and SQL Server, deployed to Azure.

## Getting started

Install [Task](https://taskfile.dev) once (`winget install Task.Task` or `brew install go-task`), open a new terminal, then from
the repository root:

```bash
task setup          # install missing tools and dependencies
task stack:start    # SQL Server, API and web app
```

Open <http://localhost:5173>.

| Document | Contents |
|---|---|
| [Developer setup](docs/setup.md) | Prerequisites, configuration and troubleshooting |
| [Running and testing](docs/running.md) | Run modes, sample data and tests |
| [Architecture](docs/architecture.md) | Project layout, data model and business rules |
| [Deployment](docs/deployment.md) and [infrastructure](infra/README.md) | Step-by-step setup, CI/CD pipeline and Azure resources |

Review the Azure network and database settings before storing production data.

## Deployment

To run your own copy in Azure, follow the [step-by-step deployment instructions](docs/deployment.md#deploy-it-step-by-step).

Only the repository owner can deploy from this repository. Deploy your own copy from a fork.

## Contributing

Changes are welcome through pull requests. See the [contributor guide](CONTRIBUTING.md).

## License

[MIT](LICENSE)
