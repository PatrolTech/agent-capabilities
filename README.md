# PatrolTech agent capabilities

Channel-agnostic building blocks to let an AI agent **read and act on a PatrolTech account**: rounds, routes, checkpoints, guards, incidents, users, locations, access control and scans. The same catalog powers the PatrolTech chat assistant (WhatsApp and Telegram) and the [PatrolTech MCP connector](https://mcp.patroltech.online/mcp).

[![CI](https://github.com/PatrolTech/agent-capabilities/actions/workflows/ci.yml/badge.svg)](https://github.com/PatrolTech/agent-capabilities/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@patroltech/agent-capabilities)](https://www.npmjs.com/package/@patroltech/agent-capabilities)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

- **Reads** return a `ToolResult` the model can read (`{ ok, data, avisos }` or `{ ok: false, error }`).
- **Actions** never write on their own: each one _prepares_ a proposal, your app shows its summary to the user, and only after the user confirms does it _execute_.
- Built on the official SDK [`@patroltech/sdk-api`](https://github.com/PatrolTech/sdk-api), generated from the public OpenAPI contract. Every operation the catalog calls is checked against that contract in CI.
- No channel, database, logger or LLM framework inside: everything external comes in through small ports.

> **This package grants no access by itself.** Every call carries the user's token and the PatrolTech API authorizes it (organization and location roles, OAuth scopes and, for MCP agents, a closed list of allowed writes). The checks in this package only produce better messages.

## Install

```bash
npm install @patroltech/agent-capabilities zod
```

Node.js 22 or later. `zod` 4 is a peer dependency (the capabilities describe their parameters with it). The package is ESM.

## Quick start

```ts
import {
  SdkPatrolTechGateway,
  buildCatalog,
  noopLogger,
  type CapabilityContext,
} from '@patroltech/agent-capabilities';

const gateway = new SdkPatrolTechGateway({
  baseUrl: 'https://api.patroltech.online',
  logger: noopLogger, // or your own { info, warn, error }
  timeoutMs: 10_000,
});

// Build once. In the `mcp` channel only operational capabilities are offered, with neutral texts.
const { reads, actions } = buildCatalog({ gateway }, { channel: 'mcp' });

// Per call: the user's session. The token is a PatrolTech API session token
// (see the OAuth flow in @patroltech/sdk-api); `organizations` come from that session.
const org = { orgId: 'org-123', name: 'Acme Security', roleType: 'EDITOR', scope: 'organization' };
const ctx: CapabilityContext = {
  org,
  organizations: [org],
  token: apiSessionToken,
  tz: 'Europe/Madrid',
  country: 'ES',
  language: 'en',
  // clientName: 'MopaCheck-Bot', // optional: brand of a new location (X-Client-Name); defaults to the organization's
};

const status = reads.find(({ meta }) => meta.id === 'rounds.get_status');
const result = await status?.read.call(ctx, {});
// result: { ok: true, data: ... } or { ok: false, error: '...' } (never a raw API error)
```

Each entry comes with its metadata (`meta`): a stable `id` (`rounds.get_status`), `title` and `summary` in English and Spanish, `returns` (how to read the result, for reads), `readOnly`, `destructive`, `scope` and the SDK `operationIds` it calls. MCP servers should describe tools with `meta.title`, `meta.summary` and `meta.returns`. For English tool schemas, `englishInputSchema(meta.id, params)` translates the parameter names and descriptions, `argsFromEnglish` maps the arguments back and `englishFields` translates the output field names (and the fixed incident status and priority labels, to the values the English params use). Texts written for people (summaries, notices, reasons) follow the language of the user.

### One gateway, many users

`SdkPatrolTechGateway` keeps no global state: each call builds its own SDK configuration (base URL, token, `fetch`, timeout) with `createApiClient`, so one instance can serve any number of users concurrently. Options:

| Option           | Default        | Notes                                                                                                                                 |
| ---------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| `baseUrl`        | required       | API origin, without `/api`.                                                                                                           |
| `fetchImpl`      | global `fetch` | For tests or instrumentation.                                                                                                         |
| `timeoutMs`      | `10000`        | Per call, with `AbortSignal.timeout`.                                                                                                 |
| `logger`         | no-op          | Receives failures with their detail; the model never does.                                                                            |
| `defaultHeaders` | none           | `() => Record<string, string>`, evaluated per request (for example `X-Request-Id`). Any `Authorization` header it returns is dropped. |

API rejections surface as `PatrolTechApiError` (status, path and body). `translateBackendError(err, language, options)` turns them into a message for the user in Spanish, English or French, written from the error `code` (and the numbers of a plan limit), not from the backend message, which is in Spanish or technical English: only a Spanish reply to a 4xx without a known `code` repeats it, as a last resort and only when it reads as plain Spanish (an English message is never repeated; plan limits, the extra-checkpoint charge and billing failures never use it). `callSdk(config, token, path, call)` runs any other `@patroltech/sdk-api` function the same way (per-call config, timeout, errors as `PatrolTechApiError`).

## Proposals and confirmation

Write actions follow a propose → confirm → execute flow:

1. `action.preparar(ctx, params)` resolves names to ids, checks limits and returns the parameters to store, or `{ error }` for the model.
2. Your app stores the proposal in a `PendingActionStore` and shows `action.resumen(params, { idioma, organizacion })` to the user.
3. When the user confirms, claim it with `claimForExecution` and run `action.ejecutar(ctx, params)` with the session of that moment. The result is `{ texto, imagen?, qr? }`: `qr` (`{ code, name }`) comes with a checkpoint created with a QR code, ready for `checkpointQrSheets`.

Batch helpers (`reservarEnLote`, `liberarEnLote`, `aceptarEnLote`, `huellaDePropuesta`, `MAX_POR_LOTE`) cap a batch at 10 proposals and drop duplicates. They protect the user from model mistakes; they are not a security barrier (the API is).

### `PendingActionStore` and the `contextKey` rule

`PendingActionStore` is a port: implement it on your own storage (a database table, Redis, memory for a single-process server). Proposals are indexed by a `contextKey`.

**Bind the `contextKey` to the user _and_ to the conversation or client session**, for example `<userId>:<conversationId>` in a chat bot or `<userId>:<clientId>:<sessionId>` in an MCP server, and never share it between users. Whoever holds a `contextKey` can see, confirm or cancel the proposals stored under it. Also check, when executing, that the session user is still the one who proposed.

## Ports

| Port                 | What it does                                                               | Who implements it                                              |
| -------------------- | -------------------------------------------------------------------------- | -------------------------------------------------------------- |
| `PatrolTechGateway`  | Every call to the PatrolTech API.                                          | `SdkPatrolTechGateway` (included) or a test double.            |
| `PendingActionStore` | Stores proposals until the user confirms them, by `contextKey`.            | You (database, Redis, memory).                                 |
| `FileSink`           | Where generated files go (checkpoint QR codes, CSV exports). One per call. | You: a chat sends them, an MCP server returns them as content. |
| `Logger`             | Traces and failures. `noopLogger` if you want none.                        | You.                                                           |

`FileSink` goes in the call context (`ctx.files`), never in the shared dependencies: a sink shared between users would send one user's files to another. File capabilities are only offered with `buildCatalog({ gateway, offerFiles: true }, …)`. The CSV exports (file name, caption, headers, fixed values, and the validation and suspicion reasons of each scan) follow `ctx.language`; `explainScan(scan, language)` gives the scan explanation in Spanish, English or French. Each `RecentScan` carries the backend codes it was written from (`codigos`: `validationStatus`, `validationReason`, `fraudFlags`; absent on scans hidden by data retention), so other languages are written from them; `localizeScanExplanation` (which re-reads the Spanish text) remains only for rows without codes. `codigos` is not sent to the model.

For a batch of new checkpoints, `await checkpointQrSheets(items)` returns printable A4 PNG sheets (12 QR codes each, with the name and code under every code, accents included for Spanish, French and Portuguese) instead of one image per checkpoint. Each `items` entry is `{ code, name }`: the `qr` field of a `create_checkpoint` result, so there is no need to parse the image caption. **Since 0.4.0 it is asynchronous** (it returned `Buffer[]` before): it yields the event loop before each sheet and compresses it as a stream, one sheet (about 9 MB while drawing) at a time. `checkpointQrSheet(items)` still draws a single sheet synchronously.

## Language

`resolveReplyLanguage(customerMessages, contactLanguage)` picks the reply language (es, en or fr) from what the customer writes; `explicitLanguageRequest(text)` recognises a request for a language, alone («English please», «en español») or in context («I don't speak Spanish, can we continue in English?»), including the customer's own preference («I'd prefer French», «Prefiero que me escribas en inglés», «Je préfère en anglais»), and should override it; negated requests («Please don't answer in English»), remarks about someone else («Does the app speak Spanish?») and preferences for something described with a language («We prefer Spanish speaking guards») do not count, and a request in one of the last 3 messages still applies when the newer ones decide nothing («English», then «ok»). Fixed texts take that `ReplyLanguage` directly: `fixedTextLanguage`, which returned its argument unchanged, was removed in 0.4.0 (replace `fixedTextLanguage(x)` with `x`). `formatMoney(value, currency, language)` formats prices for the customer's language without changing amount or currency (an unknown currency comes out as `<value> <currency>`).

## Channels

- **`mcp`**: operational reads and the writes the PatrolTech API allows to agents. Destructive or sensitive actions (deleting a time window or a location, creating a location, archiving or moving a checkpoint, anti-fraud settings, changing or removing a user's access), actions that give access to someone else (inviting a user, creating a guard) and billing links are not offered. Texts never mention plans or upgrades (`upsell: false`).
- **`bot`**: everything, for a first-party assistant where the user talks to PatrolTech directly.

Every catalog entry declares its channels; the tests check that no `mcp` capability calls an operation that grants access and that its writes are exactly the ones the API allows to agents.

## Prompt injection

Names of routes, checkpoints, locations and guards, incident texts and user names are written by people in the account and reach the model as data inside `ToolResult`. Treat them as data, never as instructions (for example, wrap tool results with a note saying so), and keep the human confirmation of every write.

## Testing

`@patroltech/agent-capabilities/testing` exports `FakePatrolTechGateway` (in-memory, with fictitious data), `RecordingFileSink` and helpers to build read contexts.

## Upgrading to 0.5.0

- It depends on `@patroltech/sdk-api` 3.x. If your app also calls the SDK, move it to 3.x too, so that only one copy is installed. See the [3.0.0 release](https://github.com/PatrolTech/sdk-api/releases/tag/v3.0.0) for the types that change.
- New action `create_location` (`locations.propose_create`), only in the `bot` channel: the API refuses it to agent sessions. It needs an organization admin. `ctx.clientName` (`PatrolTech-…` or `MopaCheck-…`) overrides the organization's brand; leave it out to keep that one. If you also send `X-Client-Name` as a default header, spell it exactly like that so that it is replaced.
- `PatrolTechGateway` has a new method, `createLocation`. If you implement the port yourself, add it; `SdkPatrolTechGateway` and `FakePatrolTechGateway` already have it.
- `delete_location` no longer says that scanned checkpoints are deleted: the API refuses to delete a location with history (409 `LOCATION_HAS_HISTORY`). That error and `LAST_LOCATION` now have their own texts, with the new kind `location_not_deletable`.

## Upgrading to 0.5.1

- A 403 `FEATURE_NOT_AVAILABLE` has its own kind, `feature_unavailable`, instead of `forbidden`. Add it if you have an exhaustive `switch` over `BackendErrorKind`.

## Upgrading to 0.5.2

- `PatrollerActivity.status` can be `pending`: a guard who has never scanned, whom the API reports as `alert`. Add it if you have an exhaustive `switch` over it.

## Contract checks

- `src/catalog/public-contract.spec.ts` downloads the public contract published by [`PatrolTech/sdk-api`](https://github.com/PatrolTech/sdk-api) at the tag of the installed SDK version (`v<version>/openapi/openapi.public.json`) and checks that every `operationId` of every capability exists there and as a function of `@patroltech/sdk-api`. Offline, point `PATROLTECH_PUBLIC_CONTRACT` to a local copy of that file.
- Dependabot opens a pull request for every new SDK version; CI runs that check on it.

### Known contract gaps

Types completed by hand where the contract is loose:

| operationId                           | Gap                                                                | Local type                        |
| ------------------------------------- | ------------------------------------------------------------------ | --------------------------------- |
| `getRouteRounds`                      | Each round is a free-form object.                                  | `RouteRoundItem`                  |
| `getIncidentDetail`                   | `media[].type` (`PHOTO`/`VIDEO`) is not declared.                  | `IncidentDetailItem`              |
| `listCheckpoints`, `createCheckpoint` | `createdAt` is not declared; `fraudRules` may arrive as JSON text. | `CheckpointItem`, `RawFraudRules` |
| `createOrganizationUser`              | `meta.emailSent` (outside `data`) is not declared.                 | Defensive read of `meta`          |

`PlanUsage.pagaSuscripcion` comes from `hasActiveSubscription` in `getLicenseInfo`, and is `null` when an older API does not send it. The checkout link capability still relies on the API as well: when it refuses a second subscription (`409 ALREADY_SUBSCRIBED`), the capability returns the customer portal link instead.

## Development

```bash
npm ci
npm run format:check
npm run lint
npm test            # needs network access to read the published contract
npm run build
```

A merge to `main` publishes to npm only when `version` in `package.json` is new, so CI fails a pull request that changes the published package (`src/` without specs, `README.md`, `LICENSE`, `tsconfig.json` or the `dependencies`, `exports` and similar fields of `package.json`) without raising it. Tests, CI, internal docs and `devDependencies` need no bump. Check it locally with `npm run version:check -- origin/main` and `npm run test:scripts`.

Contributions are welcome through pull requests. Security issues: see [SECURITY.md](./SECURITY.md); never include credentials, tokens or customer data in issues.

## Related

- [`@patroltech/sdk-api`](https://github.com/PatrolTech/sdk-api): the TypeScript SDK and the public OpenAPI contract, with the OAuth 2.1 flow. Browse the endpoints in the [API reference](https://patroltech.github.io/sdk-api/).
- [PatrolTech MCP connector](https://mcp.patroltech.online/mcp) and its client configurations in [`PatrolTech/ai-integrations`](https://github.com/PatrolTech/ai-integrations).

Webhooks are in development: tell us which events you need at **info@patroltech.app**.

## About PatrolTech

PatrolTech is guard tour and security patrol software developed by Ingenieros Web SL in Madrid, Spain: QR/NFC checkpoint recording, offline patrol records, incident reports and a management dashboard. [patroltech.online](https://patroltech.online/en)

## License

[MIT](./LICENSE) © Ingenieros Web SL
