# Security

Nightowl sits on the alert path — it sees payloads from every monitoring system you wire in,
holds user sessions, and can place calls (sms/voice/webhooks) on your behalf. If you find
a hole, please tell us privately first.

## reporting

Use **GitHub private vulnerability reporting**: Security tab → Advisories →
"Report a vulnerability" on this repository. That's the preferred channel — it stays
private until we agree on disclosure.

Please include:

- what you did and what happened (repro steps or a curl/payload)
- the version or commit you tested against
- impact: can you read someone else's alerts, act as another user, reach the DB?

If you can't use GitHub, open a private issue-free channel with the maintainer
(repo owner) directly.

## what counts

In scope:

- auth/session bypass, acting as another user or admin
- ingesting alerts with someone else's integration token
- stored/reflected XSS in the console or the public status page
- path traversal or data exfil via file attachments, imports, snippets
- SQL injection (we use parameterized queries — if one slipped through, show it)

Not really security bugs:

- alert/notification spam (it needs a valid token or login anyway)
- self-inflicted admin misconfiguration
- attacks that need shell access to the host already running the DB

## response

Best effort — this is a young open-source project, not a company SOC.
We aim to acknowledge within ~72 hours and to ship a fix or mitigation before
any public disclosure. We'll credit you in the advisory unless you'd rather stay anonymous.

## running it safely

- don't expose the port publicly without TLS in front — the API has auth,
  but give it a real proxy if it's off localhost
- rotate integration tokens like passwords; they're write keys into your queue
- `-files` attachment dir and the db are sensitive — same permissions as your DB
- keep `NIGHTOWL_*` secrets in env or a secrets manager, never in the repo
