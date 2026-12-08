# n8n-nodes-roofmanager

Use [Roof Manager](https://www.roofmanager.ca) in your [n8n](https://n8n.io) workflows. Order roof measurement reports and read their measurements. Keep your customers, leads and jobs in sync. Start a workflow when a report is delivered.

Roof Manager produces roof measurement reports for an address. Each report gives the total area, squares, pitch, eave/rake/ridge/hip/valley lengths, every roof face, waste and a material take-off. A person traces every roof from aerial imagery, so a live report is delivered within 3 hours.

- [Installation](#installation)
- [Credentials](#credentials)
- [Operations](#operations)
- [Trigger](#trigger)
- [Example workflows](#example-workflows)
- [Compatibility](#compatibility)
- [Resources](#resources)

## Installation

Follow the [community nodes installation guide](https://docs.n8n.io/integrations/community-nodes/installation/) in the n8n docs, and search for **Roof Manager**.

## Credentials

You need a Roof Manager account.

1. Sign in at [roofmanager.ca](https://www.roofmanager.ca) and open **Settings → API**.
2. Create an API key and tick the permissions your workflow needs: Roof reports, Customers, Leads, Jobs, and **Events & webhooks** for the trigger.
3. In n8n, create a **Roof Manager API** credential and paste the key.

There are two kinds of key:

| Key | What it does |
|---|---|
| `rm_test_…` | Returns free sample reports instantly. Use it to build and test workflows. |
| `rm_live_…` | Orders real reports, one report credit each. |

## Operations

**Roof Report**
- **Order**: order a report for an address in Canada or the United States.
  - The node checks the address first and orders at the building it finds. To choose the building yourself, add **Address Token** under *Additional Fields* and pass the token from *Address → Check*.
  - Set a **Client Reference** (for example your CRM job number). Then running the workflow again returns the existing report instead of ordering a second one.
- **Get**: get a report's status, and its summary and PDF link when it is ready.
- **Get Many**: list reports, filtered by status or client reference. Turn on **Return All** to get every report; the node reads all the pages.
- **Get Measurements**: get the summary. Under *Options*, choose other **Sections** (areas, edges, faces, materials, waste) and metric **Units**.
- **Cancel**: cancel a report that is still queued. The credit is returned.

**Address**
- **Check**: find the building an address lands on, free. It returns the resolved address, a map link and an address token.

**Customer**
- Create, Get, Get Many (search), Update, and Add Note (a call, text, email, meeting, site visit or note).
- Creating a customer whose email or phone already exists returns the existing customer, unless you set *Allow Duplicate*.

**Lead**
- Create, Get Many, Update.

**Job**
- Create, Get, Get Many.

Customer, Lead and Job **Get Many** have a **Limit** of up to 200 and no *Return All*, because the Roof Manager API does not page those lists. Use the filters to narrow them.

**Account**
- Get: the account name, its mode (live or test) and the report credit balance.

Every write sends an idempotency key. If n8n retries a failed item, Roof Manager returns the first result instead of ordering or writing twice.

The node can also be used as a **tool by n8n's AI Agent**.

Commercial, multi-family and extra-building orders are placed in Roof Manager itself, not through this node.

## Trigger

**Roof Manager Trigger** starts a workflow when something happens on the account. When you activate the workflow, it subscribes to the events you pick, and it removes the subscription when you deactivate it. Events include:
- Report Ready and Report Failed
- customer, lead, job, proposal, invoice and task changes
- door-to-door knocks and appointments.

Every delivery is signed ([Standard Webhooks](https://www.standardwebhooks.com)). The trigger rejects any request whose signature or timestamp does not match. Each event is a JSON object: `{ id, type, created_at, account_id, actor, data }`.

Roof Manager delivers only to public `https://` URLs. Run n8n on n8n Cloud or behind a public URL to use the trigger.

## Example workflows

- **New lead → roof report**: a form or CRM trigger feeds **Roof Manager → Order**, with the CRM record ID as Client Reference.
- **Report delivered → CRM**: **Roof Manager Trigger (Report Ready)** feeds **Roof Manager → Get Measurements** (summary, materials), then updates your CRM or sends the numbers to your estimator.
- **Daily check**: a schedule feeds **Roof Report → Get Many** (status Ready), then a Slack message.

## Compatibility

Tested with n8n 1.x. No runtime dependencies.

## Resources

- [Roof Manager API reference (OpenAPI)](https://www.roofmanager.ca/v1/openapi.json)
- [Roof Manager connector help](https://www.roofmanager.ca/ai-connector)
- [n8n community nodes documentation](https://docs.n8n.io/integrations/#community-nodes)
- Support: support@roofmanager.ca

## License

[MIT](LICENSE.md)
