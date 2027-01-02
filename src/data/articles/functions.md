# Azure Functions for AI-200: survival course

> As of December 2026, Functions runtime 4.x and the Python v2 programming model. Azure Functions is event-driven compute: a **trigger** starts your code, **bindings** move data in and out, and the **hosting plan** decides how it scales, how long it may run and what you pay. The exam tests the plan table and `host.json` far more than your code.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Function app | the unit of deployment and scaling | all functions in it share a plan, `host.json` and app settings |
| Trigger | what starts a function | **exactly one** per function |
| Binding | declarative input/output | zero or more per function, no SDK code needed |
| Hosting plan | Flex Consumption, Premium, Dedicated, Container Apps, Consumption (legacy) | scale to zero, VNet, timeouts and cold start differ |
| `host.json` | runtime and extension settings for the **whole app** | `extensions.http`, `extensions.serviceBus`, `functionTimeout` |
| `local.settings.json` | local app settings for Core Tools | **never deployed** |
| App settings | environment variables in Azure | connections, `APPLICATIONINSIGHTS_CONNECTION_STRING` |
| Scale controller | watches event sources | adds and removes instances |
| Durable Functions | stateful orchestrations in code | fan-out/fan-in, async HTTP, human interaction |
| 230 seconds | max time an HTTP trigger can take to **respond** | independent of `functionTimeout` |

## Hosting plans

| | Flex Consumption | Premium | Dedicated | Container Apps | Consumption (legacy) |
|---|---|---|---|---|---|
| Scale to zero | yes | no (at least one warm instance) | no | yes, if min replicas is 0 | yes |
| VNet integration | **yes** | yes | yes | yes | **no** |
| Cold start | reduced, avoidable with **always-ready** instances | none (prewarmed) | none (always running) | when scaled to zero | yes |
| Default / max timeout | 30 min / unbounded | 30 min / unbounded | 30 min / unbounded (needs Always On) | 30 min / unbounded | **5 min / 10 min** |
| Max instances | 1000 (per function group) | 100 Windows, 20–100 Linux | 10–30 (100 in ASE) | 300–1000 | 200 Windows, 100 Linux |
| OS | **Linux only** | Windows, Linux | Windows, Linux | Linux containers | Windows, Linux |
| Billing | per execution (+ baseline for always-ready) | per core-second of running instances | App Service plan price | Container Apps price | per execution |

Sources: timeouts[^](https://learn.microsoft.com/azure/azure-functions/functions-scale#timeout), scale limits[^](https://learn.microsoft.com/azure/azure-functions/functions-scale#scale), cold start[^](https://learn.microsoft.com/azure/azure-functions/functions-scale#cold-start-behavior), networking[^](https://learn.microsoft.com/azure/azure-functions/functions-scale#networking-features) and billing[^](https://learn.microsoft.com/azure/azure-functions/functions-scale#billing).

Status of the plans, straight from Microsoft Learn:

- **Flex Consumption** is the recommended serverless plan for new apps.[^](https://learn.microsoft.com/azure/azure-functions/consumption-plan)
- **Consumption** is labeled **legacy**. Hosting on **Linux** in Consumption retires on **30 September 2028**.[^](https://learn.microsoft.com/azure/azure-functions/functions-scale#operating-systemruntime)
- **Premium** (Elastic Premium, `EP1`–`EP3`) is for apps that run continuously or nearly so and must never wait for a cold start.
- **Dedicated** runs on a normal App Service plan: predictable cost, manual or rule-based autoscale, and you can reuse spare capacity of an existing plan.

### Flex Consumption in detail

- **Instance memory**: 512 MB, 2048 MB (default) or 4096 MB.[^](https://learn.microsoft.com/azure/azure-functions/flex-consumption-plan#instance-sizes)
- **Always-ready instances**: a number of instances kept warm per function or per group, billed as a baseline. Default is 0. They do not count toward the maximum instance count.[^](https://learn.microsoft.com/azure/azure-functions/flex-consumption-plan#always-ready-instances)
- **Per-function scaling**: HTTP triggers scale together in the `http` group, blob (Event Grid) triggers in `blob`, Durable triggers in `durable`; every other function scales on its own.[^](https://learn.microsoft.com/azure/azure-functions/flex-consumption-plan#per-function-scaling)
- **Max instance count**: 1 to 1000, default 100.
- Not supported: **deployment slots**, Windows, the polling blob trigger (use `source = EventGrid`), more than one app per plan, in-place migration from another plan.[^](https://learn.microsoft.com/azure/azure-functions/flex-consumption-plan#considerations)

### Which plan when

| Requirement in the question | Plan |
|---|---|
| "Serverless", "scale to zero" **and** "VNet" or "private endpoint" | **Flex Consumption** |
| "Scale to zero" + "avoid cold start for baseline traffic" | Flex Consumption with **always-ready** instances |
| "No cold start ever", "runs continuously", "Windows + VNet" | **Premium** |
| "Existing App Service plan with spare capacity", "predictable monthly cost" | **Dedicated** |
| "Run functions as containers next to other microservices" | **Container Apps** |
| "Cheapest, small, no network isolation" (old exam wording) | Consumption |

## Scaling

The **scale controller** watches the event source of each trigger (queue length, HTTP traffic, partition lag) and adds or removes instances. For Service Bus, Storage queues, Event Hubs, Kafka and Cosmos DB it uses **target-based scaling**[^](https://learn.microsoft.com/azure/azure-functions/functions-target-based-scaling): it computes how many instances are needed from the backlog and the per-instance concurrency.

- In Consumption and Premium, new instances are added at most **once per second for HTTP** triggers and **once every 30 seconds for non-HTTP** triggers.[^](https://learn.microsoft.com/azure/azure-functions/event-driven-scaling#understanding-scaling-behaviors)
- Flex Consumption follows its own scale curve (fast at low counts, slower at high counts).[^](https://learn.microsoft.com/azure/azure-functions/flex-consumption-plan#scale-out-rate)
- Dedicated and Container Apps do not use the scale controller; App Service autoscale or Container Apps rules do the job.

### Limiting scale-out

Unlimited scale-out can flatten a downstream database or API. The levers[^](https://learn.microsoft.com/azure/azure-functions/event-driven-scaling#limit-scale-out):

| Plan | Setting |
|---|---|
| Consumption, Premium | `functionAppScaleLimit` (site config), e.g. `az resource update ... --set properties.functionAppScaleLimit=5` |
| Flex Consumption | maximum instance count, `az functionapp scale config set --maximum-instance-count 150` |
| any plan | per-instance concurrency in `host.json` (`maxConcurrentCalls`, `maxConcurrentRequests`, ...) |

Total concurrency = instances × per-instance concurrency. Cap one or both.

## Cold start

A cold start is the delay when a new instance must load the runtime and your code before handling the first event. It hurts most after an app has **scaled to zero**.

- **Consumption**: cold starts happen; prewarmed placeholders soften them.
- **Flex Consumption**: improved cold start; **always-ready** instances remove it for the baseline.
- **Premium**: always at least one warm instance plus prewarmed buffer instances, so no cold start[^](https://learn.microsoft.com/azure/azure-functions/functions-premium-plan).
- **Dedicated**: always running (turn on **Always On**, otherwise idle apps unload).[^](https://learn.microsoft.com/azure/azure-functions/dedicated-plan)

Code-side mitigations: keep the deployment package small, load heavy clients (SDK clients, models) once at module level instead of per invocation, and avoid huge dependency trees.

## Timeouts

`functionTimeout` in `host.json` sets the maximum duration of **every** function execution in the app:

```json
{ "version": "2.0", "functionTimeout": "00:10:00" }
```

| Plan | Default | Maximum |
|---|---|---|
| Consumption | 5 min | 10 min |
| Flex Consumption, Premium, Dedicated, Container Apps | 30 min | unbounded (`-1`) |

Even with "unbounded", Microsoft recommends a fixed upper limit.[^](https://learn.microsoft.com/azure/azure-functions/functions-host-json#functiontimeout) A 24-hour timeout is written `"1.00:00:00"`, not `"24:00:00"`.

### The 230-second HTTP limit

Regardless of `functionTimeout`, an **HTTP-triggered** function must **respond within 230 seconds**, because that is the idle timeout of the Azure Load Balancer in front of the app.[^](https://learn.microsoft.com/azure/azure-functions/functions-scale#timeout) A 10-minute job behind an HTTP trigger fails for the caller after about 4 minutes, on every plan.

Fix: the **async request-reply** pattern. Return `202 Accepted` with a status URL, do the work in the background (a queue-triggered function or Durable Functions), and let the client poll. Durable Functions gives you this out of the box with `create_check_status_response`.

## Triggers and bindings

- A **trigger** defines how a function is invoked. Every function has **exactly one**.[^](https://learn.microsoft.com/azure/azure-functions/functions-triggers-bindings)
- A **binding** connects the function to another resource declaratively. **Input** bindings read data, **output** bindings write it. A function can have several or none.
- The trigger's payload is also an input to the function.

| Trigger | Typical use | Notes |
|---|---|---|
| HTTP | APIs, webhooks | `auth_level`: `ANONYMOUS`, `FUNCTION`, `ADMIN` |
| Timer | scheduled jobs | NCRONTAB with **six** fields[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-timer#ncrontab-expressions): `0 */5 * * * *` = every 5 minutes; days of the week start with 0 = Sunday |
| Service Bus | reliable messaging | peek-lock; completes on success, abandons on exception |
| Storage queue | simple queues | poison messages go to `<queue>-poison` after 5 attempts[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-storage-queue-trigger) |
| Blob | new or changed blobs | use `source = EventGrid` (required on Flex) |
| Event Grid | reactive events | push delivery |
| Event Hubs | telemetry streams | checkpoints per partition |
| Cosmos DB | change feed | needs a **lease container** |

With `auth_level=FUNCTION`, the caller sends a function key in the `x-functions-key` header or the `code` query parameter. `ADMIN` requires the master key. Routes can have constraints: `{id:int}` takes only whole numbers, and `{id:int?}` is also optional.[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-http-webhook-trigger#customize-the-http-endpoint)[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-http-webhook-trigger#api-key-authorization)[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-http-webhook-trigger#http-auth)

### Cosmos DB trigger and output binding

The **trigger** reads the container's **change feed**: inserts and updates, but no deletes in the default mode.[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-cosmosdb-v2-trigger) It needs a **lease container** that stores a checkpoint per partition key range. If that container does not exist, the function never runs. The cleanest fix is one parameter:

```python
@app.cosmos_db_trigger(arg_name="docs", database_name="ai", container_name="chats",
                       connection="CosmosConnection", lease_container_name="leases",
                       create_lease_container_if_not_exists=True)
def on_change(docs: func.DocumentList): ...
```

The **output binding** (`@app.cosmos_db_output`) upserts documents without any Cosmos SDK code[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-cosmosdb-v2-output): set the document on the `func.Out` parameter, as in the example below. The **input binding** reads by ID and partition key, or with a query.

### Service Bus trigger: retries and sessions

The host receives messages in peek-lock mode and settles them for you (`autoCompleteMessages` is `true` by default)[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-service-bus-trigger#peeklock-behavior)[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-service-bus#hostjson-settings):

- the function returns normally: the message is **completed**,
- the function throws: the message is **abandoned**, delivered again, and after the queue's max delivery count (default 10) moved to the **dead-letter queue**.

A message can be processed more than once, so keep handlers idempotent.

If the queue has **sessions required**, a trigger without session support receives **nothing**. Set `is_sessions_enabled=True`:

```python
@app.service_bus_queue_trigger(arg_name="msg", queue_name="orders",
                               connection="ServiceBusConnection", is_sessions_enabled=True)
def process(msg: func.ServiceBusMessage): ...
```

### Blob trigger on Flex Consumption

The classic blob trigger **polls** the container and is not supported on Flex Consumption[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-storage-blob-trigger). Use the Event Grid-based version, which reacts to an event subscription on the storage account. It is also faster and scales better on the other plans:

```python
@app.blob_trigger(arg_name="blob", path="documents/{name}",
                  connection="StorageConnection", source="EventGrid")
def on_blob(blob: func.InputStream): ...
```

### RabbitMQ and hosting plans

RabbitMQ bindings work on the **Elastic Premium** and **Dedicated** plans, not on Flex Consumption or Consumption.[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-rabbitmq) There, pass work between functions through a Storage or Service Bus queue.

### Python v2 programming model

In the v2 model there are no `function.json` files. Triggers and bindings are **decorators** on a `func.FunctionApp()` instance in `function_app.py`; `func.Blueprint()` splits functions across files.[^](https://learn.microsoft.com/azure/azure-functions/functions-reference-python)

```python
import azure.functions as func

app = func.FunctionApp(http_auth_level=func.AuthLevel.FUNCTION)

@app.route(route="orders", methods=["POST"])
def place_order(req: func.HttpRequest) -> func.HttpResponse:
    return func.HttpResponse(status_code=202)

@app.service_bus_queue_trigger(arg_name="msg", queue_name="orders",
                               connection="ServiceBusConnection")
@app.cosmos_db_output(arg_name="out", database_name="shop",
                      container_name="orders", connection="CosmosConnection")
def store(msg: func.ServiceBusMessage, out: func.Out[func.Document]):
    out.set(func.Document.from_json(msg.get_body().decode()))

@app.timer_trigger(arg_name="timer", schedule="0 */5 * * * *")
def cleanup(timer: func.TimerRequest) -> None: ...
```

### Connections and identity

The `connection` parameter is **not** a connection string or a host name. It is the **name (prefix) of app settings**[^](https://learn.microsoft.com/azure/azure-functions/manage-connections):

| Setting | Meaning |
|---|---|
| `ServiceBusConnection` | a connection string (secret-based) |
| `ServiceBusConnection__fullyQualifiedNamespace` = `myns.servicebus.windows.net` | identity-based: the app's **managed identity** is used |
| `AzureWebJobsStorage__accountName` | identity-based connection for the host's own storage account |

With identity-based connections, give the managed identity the right data-plane role (for example **Azure Service Bus Data Receiver**). If the host storage account has its access keys disabled, `AzureWebJobsStorage` must switch to the identity-based form[^](https://learn.microsoft.com/azure/azure-functions/storage-considerations#storage-account-connection-setting), otherwise the host cannot start and timers never fire.

### local.settings.json vs app settings

- `local.settings.json` holds `Values` for local runs with Core Tools. It is in `.gitignore` and is **not deployed**.[^](https://learn.microsoft.com/azure/azure-functions/functions-develop-local#local-settings-file)
- In Azure the same values become **app settings** (environment variables), ideally with Key Vault references for secrets. Set up the identity and its role before you deploy the code, see [the deployment order](#/article/key-vault/deployment-order-for-apps-that-use-secrets).
- `APPLICATIONINSIGHTS_CONNECTION_STRING` connects the app to Application Insights.
- `AzureWebJobs.<function>.Disabled = true` disables one function without redeploying.[^](https://learn.microsoft.com/azure/azure-functions/disable-function)

## host.json

`host.json` sits in the project root and configures the runtime for **all functions in the app**.[^](https://learn.microsoft.com/azure/azure-functions/functions-host-json) Per-function behaviour comes from decorators; app-wide behaviour comes from here.

```json
{
  "version": "2.0",
  "functionTimeout": "00:10:00",
  "extensions": {
    "http": {
      "routePrefix": "api",
      "maxConcurrentRequests": 100,
      "maxOutstandingRequests": 200,
      "dynamicThrottlesEnabled": true,
      "hsts": { "isEnabled": true, "maxAge": "10" },
      "customHeaders": { "X-Content-Type-Options": "nosniff" }
    },
    "serviceBus": { "maxConcurrentCalls": 16, "prefetchCount": 0 }
  }
}
```

### HTTP settings

The `extensions.http` section has exactly six properties. This table is the one the exam is built on[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-http-webhook#hostjson-settings):

| Property | Default | What it does |
|---|---|---|
| `routePrefix` | `api` | prefix of every HTTP route (`/api/orders`); `""` removes it. Only changes URLs. |
| `maxConcurrentRequests` | **100** on Consumption, unbounded (`-1`) on Premium and Dedicated | max HTTP functions **executing in parallel** on one instance |
| `maxOutstandingRequests` | **200** on Consumption, unbounded (`-1`) on Premium and Dedicated | max requests **queued plus executing**; above it the host returns **429 Too Busy** |
| `dynamicThrottlesEnabled` | **true** on Consumption, false on Premium and Dedicated | the host checks system performance counters (connections, threads, processes, memory, CPU); if any is over **80%**, new requests get **429 Too Busy** until things calm down |
| `hsts` | not enabled | sends the HTTP Strict Transport Security header (`isEnabled`, `maxAge`, `includeSubDomains`, `preload`, `excludedHosts`) |
| `customHeaders` | none | headers added to **every** HTTP response, typically security headers |

How to read them:

- `maxConcurrentRequests` and `maxOutstandingRequests` are **fixed** limits you pick in advance.
- `dynamicThrottlesEnabled` is an **adaptive** limit: it reacts to how loaded the instance actually is. That makes it the answer when a question says "handle peak load **without compromising system performance**".
- A 429 from throttling is not a failure of the design. It tells clients to retry and tells the platform the instance is busy, while healthy instances keep their latency.
- `hsts` and `customHeaders` are **security**, not performance. `routePrefix` is **routing**, not performance.

### Service Bus and other extension settings

Each binding extension has its own block under `extensions`. For Service Bus (extension 5.x)[^](https://learn.microsoft.com/azure/azure-functions/functions-bindings-service-bus#hostjson-settings):

| Property | What it does |
|---|---|
| `maxConcurrentCalls` | concurrent messages **per instance** (non-session) |
| `maxConcurrentSessions` | concurrent sessions per instance |
| `prefetchCount` | messages buffered ahead by the client |
| `autoCompleteMessages` | complete on success, abandon on exception (default `true`) |
| `maxAutoLockRenewalDuration` | how long the host keeps renewing the message lock |

For a session-enabled queue, the trigger also needs `is_sessions_enabled=True`, otherwise it receives nothing.

### Dynamic concurrency

Instead of hand-tuning per-trigger limits, you can let the host learn them:

```json
{ "version": "2.0", "concurrency": { "dynamicConcurrencyEnabled": true, "snapshotPersistenceEnabled": true } }
```

It is **off by default**. With snapshot persistence (default `true`), learned values are saved to storage so new instances do not start from 1. Supported for Service Bus, Storage queues and blobs.[^](https://learn.microsoft.com/azure/azure-functions/functions-concurrency#dynamic-concurrency)

## Durable Functions

Durable Functions adds **stateful workflows written as code**. The orchestrator's progress is stored with **event sourcing**, so a workflow survives restarts, scale-in and long waits. The recommended backend is the **Durable Task Scheduler**[^](https://learn.microsoft.com/azure/durable-task/durable-functions/durable-functions-overview); Azure Storage is the classic default, and MSSQL is another option.

### Function types

| Type | Role | Python v2 decorator |
|---|---|---|
| Client | starts and queries orchestrations | `@app.durable_client_input(client_name="client")` |
| Orchestrator | defines the workflow, calls activities | `@app.orchestration_trigger(context_name="context")` |
| Activity | does the actual work (I/O, model calls) | `@app.activity_trigger(input_name="...")` |
| Entity | small piece of durable state with operations | `@app.entity_trigger(context_name="context")` |

```python
import azure.functions as func
import azure.durable_functions as df

app = df.DFApp(http_auth_level=func.AuthLevel.FUNCTION)

@app.route(route="ingest")
@app.durable_client_input(client_name="client")
async def start(req: func.HttpRequest, client) -> func.HttpResponse:
    instance_id = await client.start_new("ingest_doc", client_input=req.get_json())
    return client.create_check_status_response(req, instance_id)   # 202 + status URLs

@app.orchestration_trigger(context_name="context")
def ingest_doc(context: df.DurableOrchestrationContext):
    chunks = yield context.call_activity("split", context.get_input())
    vectors = yield context.task_all([context.call_activity("embed", c) for c in chunks])
    return len(vectors)

@app.activity_trigger(input_name="doc")
def split(doc: dict) -> list[str]: ...

@app.activity_trigger(input_name="chunk")
def embed(chunk: str) -> list[float]: ...
```

### Application patterns

| Pattern | Idea | Typical exam wording |
|---|---|---|
| Function chaining | A → B → C, output feeds the next | "steps in a fixed order" |
| **Fan-out/fan-in** | start many activities in parallel, wait for all (`task_all`), aggregate | "split into 200 chunks, process in parallel, combine" |
| **Async HTTP APIs** | 202 + status endpoint for long work | "operation takes longer than the HTTP timeout" |
| Monitor | a loop with durable timers polling a condition | "check every 5 minutes until the job finishes" |
| Human interaction | `wait_for_external_event` with a timeout timer | "wait for a manager's approval, escalate after 72 hours" |
| Aggregator | a durable **entity** accumulates events | "keep a running total per device" |

### Orchestrator rules

The orchestrator **replays** from history every time it wakes up, so its code must be **deterministic**[^](https://learn.microsoft.com/azure/durable-task/common/durable-task-code-constraints):

- no `datetime.now()`: use `context.current_utc_datetime`,
- no `uuid4()` or random numbers: use `context.new_guid()` or get them from an activity,
- no I/O, HTTP calls or bindings: put them in **activities**,
- no `time.sleep`: use `yield context.create_timer(fire_at)`,
- in Python, orchestrators are **generators** (`yield`), never `async def`.

## Monitoring with Application Insights

Set the app setting **`APPLICATIONINSIGHTS_CONNECTION_STRING`** and the host sends requests, dependencies, logs and exceptions to Application Insights.[^](https://learn.microsoft.com/azure/azure-functions/functions-monitoring) The older `APPINSIGHTS_INSTRUMENTATIONKEY` is legacy, and `AzureWebJobsStorage` is the host's own storage, not a telemetry setting. Log levels and sampling are configured in `host.json` under `logging`. Types listed in `excludedTypes` are left out of sampling, so they are **always kept**: `"Request;Exception"` keeps every execution and exception.[^](https://learn.microsoft.com/azure/azure-functions/configure-monitoring#configure-sampling) See [the Application Insights article](#/article/app-insights-otel) for tables and queries.

## Deployment

- `func azure functionapp publish <app-name>` deploys a local project with Core Tools.[^](https://learn.microsoft.com/azure/azure-functions/functions-run-local)
- `az functionapp deployment source config-zip` deploys a zip package; Flex Consumption deploys a package to a blob container behind the scenes.
- **Deployment slots** (staging, swap) exist on Premium and Dedicated (and Windows Consumption), **not on Flex Consumption**.[^](https://learn.microsoft.com/azure/azure-functions/functions-deployment-slots)[^](https://learn.microsoft.com/azure/azure-functions/flex-consumption-plan#considerations)
- Run from package (`WEBSITE_RUN_FROM_PACKAGE`) mounts the zip read-only, which is faster and atomic.[^](https://learn.microsoft.com/azure/azure-functions/run-functions-from-deployment-package)

## Exam questions walked through

### Handling a high volume of HTTP orders

> A company is developing a serverless application using Azure Functions to process orders from an e-commerce website. The application must respond to HTTP requests and integrate with external services via webhooks. You need to ensure that the Azure Functions app can handle a high volume of orders during peak times without compromising system performance or incurring unnecessary costs. What should you do?
>
> - Disable `hsts` to reduce the overhead of enforcing HTTP Strict Transport Security on all HTTP responses.
> - Enable `dynamicThrottlesEnabled` and configure `customHeaders` to improve security and performance.
> - Remove the `routePrefix` to allow direct access to the HTTP-triggered functions without a prefix.
> - Set `maxConcurrentRequests` to 100 and `maxOutstandingRequests` to 200 in the `host.json` file.

**Answer (Microsoft's key): enable `dynamicThrottlesEnabled` and configure `customHeaders`.**

The phrase to anchor on is "**without compromising system performance**". `dynamicThrottlesEnabled` is the only option that protects the instance **adaptively**: the host watches connections, threads, processes, memory and CPU, and when any counter passes 80% it answers new requests with 429 instead of letting every request slow down. Healthy instances stay fast, clients retry, and you are not paying for extra capacity you do not need. `customHeaders` is the security half of the answer (for example `X-Content-Type-Options`); it does not hurt and matches the "security and performance" wording.

- **Disable `hsts`**: HSTS is a single response header, its overhead is negligible, and turning it off weakens security. It is also not enabled by default, so there may be nothing to disable.
- **Remove `routePrefix`**: it only changes URLs from `/api/orders` to `/orders`. Zero effect on throughput.
- **`maxConcurrentRequests` 100 / `maxOutstandingRequests` 200**: tempting, and a reasonable idea in real life, but these are exactly the **defaults on the Consumption plan**, the typical "serverless" plan in the scenario. Writing the defaults into `host.json` changes nothing. They are also fixed numbers that do not react to the actual load, while the question asks for protection of system performance.

Mnemonic: **fixed numbers = defaults, adaptive = dynamic throttles**. `hsts`, `customHeaders` and `routePrefix` alone never answer a performance question.

### Long-running work behind an HTTP trigger

> An HTTP-triggered function on a Premium plan runs a 10-minute report. `functionTimeout` is 30 minutes, but callers time out after about 4 minutes. What should you do?

**Answer: switch to the async request-reply pattern**, for example with Durable Functions: return 202 with a status URL and finish the work in the background. The 230-second HTTP response limit comes from the load balancer and no plan or `host.json` setting raises it. Moving to Dedicated or raising `functionTimeout` does not help.

## Exam traps

- "Serverless + VNet" → **Flex Consumption**, not Consumption. "Never a cold start" → **Premium**.
- "Deployment slots" → not on Flex Consumption.
- "Runs 15 minutes on Consumption" → impossible, max is 10 minutes. Change the plan or split the work.
- "HTTP request takes longer than ~4 minutes" → 230-second limit, go async (Durable Functions).
- "Connection setting" → the **name of an app setting**, with `__fullyQualifiedNamespace` for managed identity.
- "Setting must not be deployed" → `local.settings.json`. "Applies to all functions" → `host.json`.
- "Limit messages per instance" → `maxConcurrentCalls` in `host.json`. "Limit instances" → `functionAppScaleLimit` or Flex maximum instance count.
- "Peak load without compromising performance" → `dynamicThrottlesEnabled`. `maxConcurrentRequests 100` / `maxOutstandingRequests 200` are the Consumption defaults.
- "Parallel processing then combine" → Durable **fan-out/fan-in**. "Wait for approval" → **human interaction** with external events.
- Orchestrator code calling `datetime.now()` or an HTTP API → non-deterministic, move it to an activity.

Further reading: [Hosting options](https://learn.microsoft.com/azure/azure-functions/functions-scale), [Flex Consumption plan](https://learn.microsoft.com/azure/azure-functions/flex-consumption-plan), [HTTP host.json settings](https://learn.microsoft.com/azure/azure-functions/functions-bindings-http-webhook#hostjson-settings), [host.json reference](https://learn.microsoft.com/azure/azure-functions/functions-host-json), [Durable Functions overview](https://learn.microsoft.com/azure/azure-functions/durable/durable-functions-overview).
