# Azure Event Grid for AI-200: survival course

> As of December 2026, with the focus on push delivery through topics (Event Grid basic). Event Grid tells interested parties that **something happened**. It pushes small events, filters them, retries, and forgets them. It is not a queue.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Event | a small fact, up to 1 MB[^](https://learn.microsoft.com/azure/event-grid/concepts#cloudevents) | "blob created", not the blob itself |
| System topic | events from an Azure service | Storage, Key Vault, ACR... |
| Custom topic | events from your app | publish with a key, SAS or Entra ID |
| Event domain | thousands of topics, one endpoint | multi-tenant SaaS |
| Event subscription | destination + filters + retry policy | everything is configured here |
| Handler | the destination | Functions, webhook, Service Bus... |
| Delivery | at-least-once, **no ordering** | handlers must be idempotent |
| Retry | 30 attempts or 24 hours | then the event is dropped |
| Dead-lettering | undelivered events go to Blob Storage | **off by default** |

## Event Grid or Service Bus

| | Event Grid | Service Bus |
|---|---|---|
| Carries | a notification: "a blob was created" | a message: "process this order" |
| Delivery | **push** to handlers | consumers **pull** |
| Fan-out | many handlers, filtering built in | topics and subscriptions |
| Ordering | no | yes, with sessions |
| Retention | up to 24 hours of retries | until consumed or expired |
| Transactions, sessions | no | yes |

Source: the messaging services compared[^](https://learn.microsoft.com/azure/service-bus-messaging/compare-messaging-services#choose-a-candidate-service).

Reacting to a fact in several places → Event Grid. Commands and work that must be completed, in order or in transactions → [Service Bus](#/article/service-bus). Continuous telemetry streams → Event Hubs.

## Topics and domains

### System topics and custom topics

- **System topic**: represents events raised by an **Azure service**. You do not publish to it, you only subscribe.[^](https://learn.microsoft.com/azure/event-grid/system-topics)
- **Custom topic**: an endpoint your **own application** publishes to.[^](https://learn.microsoft.com/azure/event-grid/concepts#custom-topics)
- **Partner topic**: events from a SaaS partner.[^](https://learn.microsoft.com/azure/event-grid/concepts#partners)

### Event domains

An **event domain** groups up to 100,000 **domain topics** behind **one publishing endpoint**.[^](https://learn.microsoft.com/azure/event-grid/event-domains)[^](https://learn.microsoft.com/azure/event-grid/quotas-limits) The publisher names the topic in each event, and every tenant subscribes only to its own domain topic, with Azure RBAC per topic.[^](https://learn.microsoft.com/azure/event-grid/event-domains#access-management-for-event-domains) One custom topic per tenant would mean thousands of endpoints and keys. One shared topic with filters would not isolate access.

## Event schemas

### Event Grid schema

```json
[{
  "id": "831e1650-001e-001b-66ab-eeb76e069631",
  "topic": "/subscriptions/.../storageAccounts/stdocs",
  "subject": "/blobServices/default/containers/documents/blobs/report.pdf",
  "eventType": "Microsoft.Storage.BlobCreated",
  "eventTime": "2026-12-01T10:15:00Z",
  "data": { "contentType": "application/pdf", "contentLength": 524288 },
  "dataVersion": "", "metadataVersion": "1"
}]
```

- **`eventType`** says **what happened**, and handlers route on it,
- `subject` says **to which object**,
- `topic` says which resource raised it,
- `data` holds the details, different for each event type.[^](https://learn.microsoft.com/azure/event-grid/event-schema#event-properties)

### CloudEvents

**CloudEvents 1.0** is the open CNCF standard[^](https://learn.microsoft.com/azure/event-grid/cloud-event-schema), and the answer to "vendor-neutral". The fields map almost one to one:

| Event Grid schema | CloudEvents 1.0 |
|---|---|
| `eventType` | `type` |
| `topic` | `source` |
| `eventTime` | `time` |
| `subject`, `id`, `data` | the same names |

The input schema of a custom topic is chosen when you create it.

## Filtering events

Filters belong to the **event subscription**, so unwanted events never reach (or bill) the handler.

| Filter | Example |
|---|---|
| Event type | `Microsoft.Storage.BlobCreated` |
| Subject begins with | `/blobServices/default/containers/documents/` |
| Subject ends with | `.pdf` |
| Advanced | `data.contentLength` `NumberGreaterThan` 1048576 |

Source: event filtering[^](https://learn.microsoft.com/azure/event-grid/event-filtering).

```bash
az eventgrid event-subscription create --name pdf-embeddings \
  --source-resource-id $STORAGE_ID --endpoint $FUNCTION_ID --endpoint-type azurefunction \
  --included-event-types Microsoft.Storage.BlobCreated \
  --subject-begins-with /blobServices/default/containers/documents/ \
  --subject-ends-with .pdf
```

Keep the full prefix with `/blobServices/default/containers/`, plus the **trailing slash**; without it, a `documents-old` container matches too. Subject filters are literal strings: `*.pdf` and regular expressions do not work.

## Event handlers

### Supported destinations

Webhooks (HTTPS), Azure Functions, Event Hubs, Service Bus queues and topics, Storage queues, Relay hybrid connections, namespace topics and Azure Monitor alerts (only for events from Key Vault). Logic Apps and Automation connect through webhooks.[^](https://learn.microsoft.com/azure/event-grid/event-handlers#supported-event-handlers)

**Databases are not handlers.** To write events to Cosmos DB, put a Function in between.

### Buffering through Service Bus

If consumers are offline longer than the retry window, push delivery loses events. Route the subscription to a **Service Bus queue**: Event Grid does the filtering and fan-out, and the queue holds messages until workers come back and **pull** at their own pace.

### Delivery with a managed identity

1. Enable a managed identity **on the topic** (system, custom) or domain.
2. Grant it a data role on the destination: **Azure Service Bus Data Sender**, Azure Event Hubs Data Sender or Storage Queue Data Message Sender.
3. Create the event subscription with managed identity delivery.[^](https://learn.microsoft.com/azure/event-grid/managed-service-identity)

The identity belongs to the **sender** of the event, not to the application that reads the queue.

## Webhook validation

Before delivering, Event Grid checks that you own the endpoint. Returning `200 OK` alone is not enough.

### Automatic handshake

With the **Event Grid schema**, the first POST is a `Microsoft.EventGrid.SubscriptionValidationEvent` with a `validationCode`.[^](https://learn.microsoft.com/azure/event-grid/end-point-validation-event-grid-events-schema) Echo it back:

```python
if event["eventType"] == "Microsoft.EventGrid.SubscriptionValidationEvent":
    return {"validationResponse": event["data"]["validationCode"]}
```

With **CloudEvents**, Event Grid sends an HTTP **OPTIONS** request with `WebHook-Request-Origin`, and the endpoint answers with the `WebHook-Allowed-Origin` header.[^](https://learn.microsoft.com/azure/event-grid/end-point-validation-cloud-events-schema)

Functions with an **Event Grid trigger**, and the Azure service destinations, need no validation code.

### Manual validation

If you cannot change the endpoint, take `validationUrl` from the same validation event and send a **GET** request to it (a browser is enough) within **10 minutes**.[^](https://learn.microsoft.com/azure/event-grid/end-point-validation-event-grid-events-schema)

## Delivery and retries

### Retry policy

Event Grid waits 30 seconds for a response, then retries with **exponential backoff** (10 seconds, 30 seconds, 1 minute, up to every 12 hours).[^](https://learn.microsoft.com/azure/event-grid/delivery-and-retry#retry-schedule) It stops at whichever limit comes first[^](https://learn.microsoft.com/azure/event-grid/delivery-and-retry#retry-policy):

| Setting | Range | Default |
|---|---|---|
| Max delivery attempts | 1-30 | **30** |
| Event time to live | 1-1440 minutes | **1440** (24 hours) |

After that the event is **dropped**, unless dead-lettering is configured.

### Errors that are not retried

| Response | What happens |
|---|---|
| 200-204 | delivered |
| **400**, **413** | no retry, **dead-lettered immediately** |
| 401 from a webhook, 403 from any endpoint | no retry |
| 408, 429, 503, timeouts | retried with backoff |

Sources: retry schedule[^](https://learn.microsoft.com/azure/event-grid/delivery-and-retry#retry-schedule) and failure codes[^](https://learn.microsoft.com/azure/event-grid/delivery-and-retry#failure-codes).

Return `400` only for events that can never be processed. If you need time, answer `429` or `503`.

### Dead-lettering

**Off by default.** Enable it per subscription and point it at a **blob container**[^](https://learn.microsoft.com/azure/event-grid/delivery-and-retry#dead-letter-events):

```bash
az eventgrid event-subscription create ... \
  --deadletter-endpoint $STORAGE_ID/blobServices/default/containers/deadletter
```

Unlike in Service Bus, there is no built-in dead-letter queue. You get JSON blobs and process them yourself. Dead-lettering cannot recover events that were dropped before you enabled it.

### Duplicates and idempotency

Delivery is **at-least-once** and unordered[^](https://learn.microsoft.com/azure/event-grid/delivery-and-retry), so the same event can arrive twice, for example when your response was lost. Make handlers **idempotent**: store the event **`id`** and skip known ones, or use upserts. No setting gives you exactly-once delivery.

### Batching

By default every request carries one event, already wrapped in an array. For busy endpoints, turn on **output batching** per subscription: up to **5,000** events and a preferred size of up to 1,024 KB.[^](https://learn.microsoft.com/azure/event-grid/delivery-and-retry#batching-policy) A batch succeeds or fails **as a whole**, so one failure resends every event in it.[^](https://learn.microsoft.com/azure/event-grid/delivery-and-retry#batching-behavior)

## Publishing to a custom topic

### Access keys

```bash
curl -X POST "https://<topic>.<region>-1.eventgrid.azure.net/api/events" \
  -H "aeg-sas-key: $KEY" -H "Content-Type: application/json" -d @events.json
```

The access key goes in the **`aeg-sas-key`** header and a SAS token in `aeg-sas-token`.[^](https://learn.microsoft.com/azure/event-grid/authenticate-with-access-keys-shared-access-signatures) `Ocp-Apim-Subscription-Key` belongs to other Azure APIs. The body is an **array** of events.

### Publishing with Entra ID

To avoid keys, give the app's managed identity the **EventGrid Data Sender** role on the topic[^](https://learn.microsoft.com/azure/event-grid/authenticate-with-microsoft-entra-id):

```python
from azure.eventgrid import EventGridPublisherClient
from azure.identity import DefaultAzureCredential

client = EventGridPublisherClient(topic_endpoint, DefaultAzureCredential())
client.send(events)
```

EventGrid Contributor manages topics but does not send events. Afterwards, disable local authentication on the topic.

## Reacting to Key Vault expiry

Key Vault raises **`Microsoft.KeyVault.SecretNearExpiry`** about **30 days** before a secret expires.[^](https://learn.microsoft.com/azure/event-grid/event-schema-key-vault#available-event-types) Subscribe a Function that creates a new credential and stores it as a new secret version. The secret **must have an expiration date**, or the event never fires. `SecretExpired` is too late, and `SecretNewVersionCreated` fires *after* a rotation. More in [the Key Vault article](#/article/key-vault/rotation).

## Exam traps

- "Endpoint returns 200 but validation fails" → echo `validationCode`. "Cannot change the endpoint" → GET `validationUrl`.
- "Events lost after a long outage" → dead-lettering, or a Service Bus queue as the destination.
- "HTTP 400" → no retries.
- "Same event twice" → idempotent handler.
- "Thousands of tenants, one endpoint" → event domain.
- "Vendor-neutral format" → CloudEvents 1.0.
- "Sessions, order, transactions" → Service Bus, not Event Grid.

Further reading: [concepts](https://learn.microsoft.com/azure/event-grid/concepts), [delivery and retry](https://learn.microsoft.com/azure/event-grid/delivery-and-retry), [event filtering](https://learn.microsoft.com/azure/event-grid/event-filtering), [webhook validation](https://learn.microsoft.com/azure/event-grid/webhook-event-delivery), [event handlers](https://learn.microsoft.com/azure/event-grid/event-handlers).
