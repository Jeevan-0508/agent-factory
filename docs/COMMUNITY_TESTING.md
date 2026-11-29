# Community testing: local-first workflow reproducibility

Independent reproduction and constructive criticism are welcome.

## Baseline path

The public Pages dashboard is static and is not part of execution testing. Use the local loopback runtime and the default `deterministic-local` provider; no live provider, Paperclip account, or paid service is required.

From the repository root:

```text
npm install
npm run test:runtime
npm run start:local
```

Open `http://127.0.0.1:8787/dashboard/`, establish the local session, and select **Execution console**. Create a synthetic task or bounded workflow, request approval, approve its immutable plan hash, execute it, and exercise cancellation. The expected task lifecycle is:

```text
DRAFT → VALIDATED → AWAITING_APPROVAL → APPROVED → RUNNING → terminal
```

Record the observed transitions, audit events, runtime version, and whether cancellation behaved as expected. Do not treat an automatically approved offline scenario as human authorization.

## Optional Paperclip check

Paperclip is disabled by default and is not needed for the baseline path. If you explicitly test the bridge, configure it only on the local server and limit your report to the documented read-only health and discovery behavior. The current bridge does not create tasks, cancel work, or execute provider operations. Do not include tokens, credentials, or private upstream responses in a report; see [provider adapters](provider-adapters.md) for the supported configuration and route boundary.

## Report format

- Commit SHA and environment
- Reproduction steps
- Expected and observed behavior
- Sanitized evidence or minimal fixture
- Suggested improvement (optional)

Open a focused issue at https://github.com/Jeevan-0508/agent-factory/issues/new after checking existing reports. For suspected security vulnerabilities, use the repository's private reporting channel if available; do not publish exploit details or secrets.

No stars, endorsements, or positive reviews are requested. Negative results are equally useful.
