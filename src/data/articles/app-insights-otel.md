# Application Insights and OpenTelemetry for AI-200: survival course

> As of December 2026, in Python. Application Insights stores and visualizes telemetry, and **OpenTelemetry** (OTel) is the vendor-neutral way to produce it. The exam wants you to know which table a span lands in, how a trace crosses services, and how sampling changes your numbers.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Distro | OTel SDK + instrumentations + exporter | one call at startup |
| Connection string | where telemetry goes | `APPLICATIONINSIGHTS_CONNECTION_STRING` |
| Trace | one whole operation across services | `operation_Id` |
| Span | one step in a trace | `id`, parent in `operation_ParentId` |
| `traceparent` | W3C header with the trace context | must be propagated |
| `service.name` | name of the service | becomes `cloud_RoleName` |
| Sampling | keeping only some traces | count with `sum(itemCount)` |
| Live Metrics | about one-second latency | nothing is stored |

## Getting started

### Enabling the distro

```python
from microsoft.opentelemetry import use_microsoft_opentelemetry
from opentelemetry import trace

use_microsoft_opentelemetry(enable_azure_monitor=True)   # once, before creating the app
tracer = trace.get_tracer(__name__)
```

Install the **Microsoft OpenTelemetry Distro** (`microsoft-opentelemetry`) and call `use_microsoft_opentelemetry()` at startup. That covers requests, dependencies, logs, exceptions and metrics.

> Older material, and possibly older exam questions, use the previous **Azure Monitor OpenTelemetry Distro**: `azure-monitor-opentelemetry` with `configure_azure_monitor()`. Existing apps can keep it. Use the new distro for new apps, and never initialize both in one app. The concepts below are the same for both.

### Connection string

Without arguments, the distro reads the **`APPLICATIONINSIGHTS_CONNECTION_STRING`** environment variable:

```text
InstrumentationKey=...;IngestionEndpoint=https://westeurope-5.in.applicationinsights.azure.com/;LiveEndpoint=...
```

It contains the instrumentation key **and** the regional endpoints. An instrumentation key on its own is the legacy approach.

### What is collected automatically

The Python distro includes instrumentations for **Django, FastAPI, Flask, `requests`, `httpx`, `urllib`, `urllib3`, `psycopg2`** and the Azure SDK, plus AI libraries such as `openai` and `langchain`. A FastAPI app that calls a model with `requests` and queries PostgreSQL with `psycopg2` gets incoming requests and both kinds of dependencies with no extra code. For other libraries, add an OpenTelemetry contrib instrumentation or create spans by hand.

### Naming your services

Services without a name show up as `unknown_service` and merge into one node on the application map. Set the **`service.name`** resource attribute:

```bash
export OTEL_SERVICE_NAME=rag-api
```

It becomes **`cloud_RoleName`**. `service.instance.id` becomes the role instance. One shared Application Insights resource for all services is fine, and it makes end-to-end traces easier to read.

## Where telemetry is stored

### OpenTelemetry to table mapping

| OpenTelemetry | Application Insights table |
|---|---|
| span kind **SERVER**, **CONSUMER** | `requests` |
| span kind **CLIENT**, **PRODUCER**, **INTERNAL** | `dependencies` |
| log record (`logging`) | `traces` |
| exception | `exceptions` |
| custom metric | `customMetrics` |

Two traps: the **`traces`** table holds **logs**, not distributed traces. And a worker processing a Service Bus message creates a **CONSUMER** span, so it appears in **`requests`**, because it starts work just like an HTTP request does.

### Workspace-based resources

Application Insights stores its data in a linked **Log Analytics workspace**. Retention, access and price come from the workspace. The same data has two names:

| In Application Insights | In the workspace |
|---|---|
| `requests` | `AppRequests` |
| `dependencies` | `AppDependencies` |
| `traces` | `AppTraces` |
| `timestamp` | `TimeGenerated` |

## Custom telemetry

### Custom spans

```python
with tracer.start_as_current_span("embed") as span:
    span.set_attribute("chunks", len(chunks))
    vectors = embed(chunks)
```

The step appears under the current request with its own duration. Attributes land in `customDimensions`. A log line has a time but no duration, and a metric is not part of the trace.

### Custom metrics

| Instrument | Use it for |
|---|---|
| Counter | values that only grow: tokens used, documents processed |
| UpDownCounter | values that go up and down: active sessions |
| **Histogram** | **distributions**: latency, for p50 and p95 |
| Observable gauge | current value read on demand: queue length |

```python
from opentelemetry import metrics

latency = metrics.get_meter(__name__).create_histogram("retrieval.latency", unit="ms")
latency.record(elapsed_ms, {"index": "docs"})
```

Metrics are not sampled, so they are safe to alert on.

### Recording handled exceptions

An unhandled exception is recorded automatically. One you **catch** is invisible unless you record it on the current span:

```python
from opentelemetry.trace import Status, StatusCode

try:
    rerank(results)
except RerankError as e:
    span = trace.get_current_span()
    span.record_exception(e)
    span.set_status(Status(StatusCode.ERROR))
    results = fallback(results)
```

It then lands in `exceptions`, linked to the request by `operation_Id`.

## Distributed tracing

### The traceparent header

Services join the same trace through the W3C **`traceparent`** header:

```text
traceparent: 00-4bf92f3577b34da6a3ce929d0e0e4736-00f067aa0ba902b7-01
             version  trace ID                    parent span ID   flags (01 = sampled)
```

`tracestate` is an optional header for vendor data. `Request-Id` is the older proprietary format.

### Broken traces between services

If frontend and backend show **different `operation_Id`** values, the header was lost. Typical reasons: the HTTP client is not instrumented, a request is built by hand without headers, or a proxy removes them. Using the same Application Insights resource is **not** what links telemetry; the propagated context is.

### Tracing through Service Bus

A message has no HTTP headers, so the context travels in its **application properties** (`traceparent`, `Diagnostic-Id`). The Azure SDK adds it on send and links it on receive when tracing is enabled in both services. With a custom producer or consumer, do it yourself:

```python
from opentelemetry import propagate

carrier = {}
propagate.inject(carrier)                                  # producer
message = ServiceBusMessage(body, application_properties=carrier)

ctx = propagate.extract(carrier_from(message))             # consumer
with tracer.start_as_current_span("process", context=ctx, kind=SpanKind.CONSUMER):
    ...
```

Here `carrier_from` stands for your own helper that turns the message properties into a `dict[str, str]`.

### Correlation fields

| Field | Meaning |
|---|---|
| `operation_Id` | **trace ID**, shared by the whole transaction |
| `id` | **span ID** of this item |
| `operation_ParentId` | span ID of its **direct parent** |

Dependencies called **directly** by a request:

```kusto
requests
| where timestamp > ago(1h) and duration > 2000
| join kind=inner (dependencies) on $left.id == $right.operation_ParentId
| project name, duration, dependency = name1, dependencyMs = duration1
```

Joining on `operation_Id` returns every dependency in the whole trace, including those of other services.

## Sampling and cost

### Choosing a sampling method

| Method | Where | Note |
|---|---|---|
| **Fixed percentage** | in the app | `0.1` keeps about 10% of traces |
| **Rate-limited** | in the app | maximum traces per second |
| Ingestion sampling | in the service | fallback; can break traces |
| Daily cap | in the workspace | emergency brake; you go blind until the next day |

In Python, choose the sampler with environment variables:

```bash
export OTEL_TRACES_SAMPLER=microsoft.fixed_percentage
export OTEL_TRACES_SAMPLER_ARG=0.1
```

Set the method explicitly, because defaults differ between distros and versions. The Microsoft distro limits to **five traces per second** unless you change it. For a rate limit of your own, use `microsoft.rate_limited` with the number of traces per second. The `sampling_ratio` argument belongs to the older Azure Monitor distro.

### Consistent decisions across services

The decision is **derived from the trace ID**, not from a new random draw. Every service with the same ratio keeps the **same** traces, so transactions stay complete. Parent-based samplers get there through the `sampled` flag in `traceparent`.

### Counting sampled data

Each stored item carries **`itemCount`**, the number of originals it represents. At 20% sampling, 1,000 stored rows stand for about **5,000** requests:

```kusto
requests
| where timestamp > ago(1h)
| summarize RequestCount = sum(itemCount) by bin(timestamp, 5m)
```

`count()` returns stored rows only. Averages and percentiles need no correction.

### Dropping noise before export

Sampling thins out **everything**. If `/healthz` makes up 60% of the volume, remove only that: exclude the URL in the instrumentation, or drop the spans in a custom processor or sampler **before export**.

```bash
export OTEL_PYTHON_EXCLUDED_URLS="healthz"
```

Filtering in KQL only hides rows you have already paid for.

## Live Metrics

**Live Metrics** streams requests, failures and CPU with about **one second** of latency. It is for watching a deployment or an incident: data is **not stored**, it is free, and it flows only while the page is open. Tables have an ingestion delay of minutes, so use them for history, alerts and reports.

## Securing ingestion with Entra ID

A connection string is not a password, but anyone who has it can **send** fake telemetry. To accept only authenticated apps:

```python
from azure.identity import ManagedIdentityCredential

use_microsoft_opentelemetry(
    enable_azure_monitor=True,
    azure_monitor_exporter_credential=ManagedIdentityCredential(),
)
```

1. Grant the app's identity **Monitoring Metrics Publisher** on the Application Insights resource.
2. Pass the credential, as above.
3. **Disable local authentication** on the resource. Without this step, unauthenticated telemetry is still accepted.

## Exam traps

- "Logs from `logging`" → `traces`. "Service Bus consumer span" → `requests`.
- "Two unrelated operations" → `traceparent` not propagated. Over Service Bus → message properties.
- "Real request count with sampling" → `sum(itemCount)`.
- "Direct dependencies of a request" → `id == operation_ParentId`.
- "p95 without per-request spans" → histogram.
- "Watch the deployment now" → Live Metrics.
- "Drop only health probes" → filter before export, not sampling.

Further reading: [enable OpenTelemetry](https://learn.microsoft.com/azure/azure-monitor/app/opentelemetry-enable), [add and modify telemetry](https://learn.microsoft.com/azure/azure-monitor/app/opentelemetry-add-modify), [sampling](https://learn.microsoft.com/azure/azure-monitor/app/opentelemetry-sampling), [data model](https://learn.microsoft.com/azure/azure-monitor/app/data-model-complete), [Entra authentication](https://learn.microsoft.com/azure/azure-monitor/app/azure-ad-authentication).
