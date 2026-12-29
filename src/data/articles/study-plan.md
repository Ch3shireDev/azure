# AI-200: a 56-day study plan

## The exam in numbers

AI-200 is the successor of AZ-204 (retired on July 31, 2026[^](https://learn.microsoft.com/credentials/certifications/exams/az-204)): a backend developer exam with AI in the name, but no model training. It asks where to keep embeddings, how to push them through a queue, and how to debug all of it at 3 a.m.

- 120 minutes[^](https://learn.microsoft.com/credentials/certifications/exams/ai-200/), passing score 700/1000[^](https://learn.microsoft.com/credentials/certifications/resources/study-guides/ai-200), proctored, possibly with interactive items.
- Microsoft explicitly lists **Python** as a required skill, not C#.[^](https://learn.microsoft.com/credentials/certifications/resources/study-guides/ai-200#audience-profile) It is not confirmed which language the exam snippets use, so do the SDK labs in Python and read the .NET equivalents alongside.
- Dropped from AZ-204: Blob SDK, MSAL/Graph, SAS, API Management, Event Hubs, Container Instances. Added: AKS, PostgreSQL with pgvector, Azure Managed Redis, OpenTelemetry.

| Domain | Weight | What exactly |
|---|---|---|
| AI solutions on data services | 25–30% | Cosmos DB for NoSQL (SDK, RUs, indexing, consistency, vectors, change feed), PostgreSQL + pgvector (schema, indexes, compute, RAG with metadata filtering, connection pooling), Managed Redis (cache, TTL, invalidation, vector index) |
| Containerization | 20–25% | ACR + ACR Tasks, App Service with containers (env vars, secrets), Container Apps (revisions, KEDA), AKS from manifests, logs and troubleshooting on AKS/ACA |
| Connecting services | 20–25% | Service Bus (queues, topics, subscriptions, DLQ), Event Grid (filters, custom events, retry), Azure Functions (triggers, bindings, deployment) |
| Security and monitoring | 20–25% | Key Vault (rotation, retrieval), App Configuration, OpenTelemetry SDK, KQL |

Source: skills measured[^](https://learn.microsoft.com/credentials/certifications/resources/study-guides/ai-200#skills-measured).

The official course [AI-200T00](https://learn.microsoft.com/training/courses/ai-200t00) has 9 learning paths in the same order as the table (containers, Container Apps, AKS, Cosmos, PostgreSQL, Redis, backend integration, secrets and configuration, observability). The plan below follows that order.

## Where the gaps usually are

The biggest gap for most backend developers is data (25–30% of the exam), so it gets the most hours. Containers and messaging are often partly familiar; there you mostly learn what Azure calls things you already know. Good news: the exam does not ask you to design architecture, only to know which service and which parameter to pick in a given scenario. That is memorizing plus clicking.

| Area | Risk | Hours |
|---|---|---|
| Cosmos DB, PostgreSQL/pgvector, Redis | High | 28 |
| Containers: ACR, App Service, Container Apps, AKS | Medium (KEDA, ACA revisions, Container Insights) | 18 |
| Service Bus, Event Grid, Functions | Medium | 15 |
| Key Vault, App Config, OpenTelemetry, KQL | Medium (KQL and OTel are pure memorization) | 13 |
| Practice assessment, reviews, buffer | – | 26 |
| **Total** | | **100** |

Map new things onto what you know:

- The **outbox pattern** is exactly the problem that the Cosmos change feed and Service Bus solve. Peek-lock is an ack in RabbitMQ, a topic with subscriptions is a fanout exchange with filters, and a DLQ is a DLQ.
- If you know Kubernetes, AKS is mostly `az aks` plus the Azure integrations (ACR attach, workload identity, Container Insights), not learning Kubernetes from scratch.
- If you know .NET, `DefaultAzureCredential`, `IConfiguration` with App Configuration and `ActivitySource` in OpenTelemetry will read without a dictionary.

## Services and keywords to remember

The services in scope, grouped by the study guide domains, with the keywords the exam actually asks about.

### Data for AI (25–30%)

- **Azure Cosmos DB for NoSQL**: partition key (hot partition, cross-partition query), RU/s (provisioned, autoscale, serverless), 5 consistency levels (Strong, Bounded Staleness, Session as the default, Consistent Prefix, Eventual), indexing policy (included/excluded paths, composite index), change feed processor with a lease container, vector embedding policy with `VectorDistance()`. See the [Cosmos DB article](#/article/cosmos-db).
- **Azure Database for PostgreSQL Flexible Server**: the pgvector extension (allow-list in `azure.extensions`), operators `<->` L2, `<=>` cosine, `<#>` inner product, HNSW (`m`, `ef_construction`, `ef_search`) vs IVFFlat (`lists`, `probes`), PgBouncer on port 6432, Burstable/General Purpose/Memory Optimized tiers, RAG with metadata filtering. See the [pgvector article](#/article/pgvector).
- **Azure Managed Redis**: cache-aside, TTL/`EXPIRE`, invalidation, eviction policy, Pub/Sub vs Streams (consumer groups), vector index via `FT.CREATE` (HNSW/FLAT), tiers.

### Containers (20–25%)

- **Azure Container Registry**: `az acr build`, ACR Tasks (triggers: commit, base image update, timer), tag vs digest, Basic/Standard/Premium SKUs (geo-replication only in Premium), the AcrPull role through a managed identity.
- **Azure App Service (containers)**: app settings as env vars, Key Vault references `@Microsoft.KeyVault(...)`, `WEBSITES_PORT`, deployment slots, continuous deployment.
- **Azure Container Apps**: environment, revisions (single/multiple), traffic splitting, ingress, KEDA scale rules (http, azure-servicebus), scale to zero, secrets, Dapr.
- **Azure Kubernetes Service**: manifests (Deployment, Service, ConfigMap), `kubectl apply/logs/describe/get events`, `az aks get-credentials`, `--attach-acr`, workload identity, Container Insights with `ContainerLogV2`.

### Connecting services (20–25%)

- **Azure Service Bus**: queue vs topic with subscriptions, SQL/correlation filters, peek-lock vs receive-and-delete, DLQ (MaxDeliveryCount, TTL), sessions (FIFO), duplicate detection.
- **Azure Event Grid**: system topic vs custom topic, event subscriptions, filters (subject begins/ends with, advanced), retry policy, dead-lettering to Blob storage, CloudEvents schema, push (Event Grid) vs pull (Service Bus).
- **Azure Functions**: trigger vs input/output binding, the Python v2 programming model (decorators), Flex Consumption/Premium/Dedicated plans, `host.json` and `local.settings.json`, app settings, deployment with `func azure functionapp publish`.

### Security and monitoring (20–25%)

- **Azure Key Vault**: secrets/keys/certificates, RBAC vs access policies, secret versions, rotation policy (near-expiry event through Event Grid), soft delete and purge protection.
- **Azure App Configuration**: key-values with labels, feature flags, Key Vault references, refresh through a sentinel key, snapshots.
- **Managed identity** (everywhere): system- vs user-assigned, `DefaultAzureCredential`, RBAC role assignments.
- **Application Insights + OpenTelemetry**: Microsoft OpenTelemetry Distro, span kinds, spans (`ActivitySource`), metrics (`Meter`), `traceparent` propagation, sampling.
- **Log Analytics + KQL**: `where`, `project`, `summarize count() by bin(timestamp, 5m)`, `join`, `render`, tables `requests`, `dependencies`, `traces`, `exceptions`, `ContainerLogV2`.

Out of scope, so don't waste time on it: Blob SDK, MSAL/Graph, SAS, API Management, Event Hubs, Container Instances.

## Week-by-week plan

Eight weeks, 100 hours, on average 12–13 hours a week: about 2 hours on weekdays plus one longer block at the weekend. The holiday weeks are lighter (10 hours), because nobody learns KQL over Christmas dinner. Each week is about 40% theory from Learn and 60% lab. Without the lab, this knowledge evaporates by Monday.

| Week | Dates | Topic | Hours |
|---|---|---|---|
| 1 | Dec 7–13 | Setup, cold practice test, ACR, App Service | 12 |
| 2 | Dec 14–20 | Container Apps, KEDA, AKS, start Cosmos | 12 |
| 3 | Dec 21–27 | Cosmos DB for NoSQL | 10 |
| 4 | Dec 28–Jan 3 | PostgreSQL + pgvector | 10 |
| 5 | Jan 4–10 | Managed Redis, Service Bus, Event Grid | 13 |
| 6 | Jan 11–17 | Azure Functions, Key Vault, App Configuration | 13 |
| 7 | Jan 18–24 | OpenTelemetry, KQL, mini-project, practice assessment #2 | 14 |
| 8 | Jan 25–Feb 1 | Reviews, practice assessment on repeat, buffer | 16 |

### Week 1 (Dec 7–13): setup and container registries, 12 h

- Practice assessment cold, with no preparation (1 h). The score is supposed to be bad; the point is a map of gaps and the question style.
- The exam sandbox, to see the interface and question types (0.5 h).
- Setup: Azure CLI, VS Code with the Azure extension, Python 3.12 + venv, Docker; a budget alert at 20 USD on the subscription (1.5 h).
- Learn: "Implement container application hosting on Azure" (3 h).
- Lab: `az acr build` from a small FastAPI app, tagging and versioning, an ACR Task triggered by a commit or a timer (3 h).
- Lab: deploy the image to App Service for Containers, app settings as env vars, a secret as a Key Vault reference, pull from ACR through a managed identity (3 h).

### Week 2 (Dec 14–20): Container Apps and AKS, 12 h

- Learn: "Deploy and manage apps on Azure Container Apps" (2 h).
- ACA lab: environment, two revisions, an 80/20 traffic split, secrets, KEDA scaling (HTTP and queue) (3 h).
- Learn: "Deploy and monitor applications on Azure Kubernetes Service" (2 h). Focus on what is Azure-specific: ACR attach, workload identity, Container Insights.
- AKS lab: a 1-node cluster, deploy from a manifest, `kubectl logs/describe/events`, break something on purpose (a wrong image tag, a wrong port) and find it. Delete the cluster the same day (2 h).
- Start Cosmos: data model, partition key, RUs, the 5 consistency levels, understood rather than memorized (3 h).

### Week 3 (Dec 21–27): Cosmos DB for NoSQL, 10 h

- Learn: "Develop AI solutions with Azure Cosmos DB for NoSQL" (3 h).
- Lab with the Python SDK: CRUD, SQL-like queries, reading the RU charge from headers, comparing a point read with a cross-partition query (2 h).
- Lab: indexing policy (include/exclude paths, composite index), measure the RU difference (1.5 h).
- Lab: vector embedding policy + vector index, `VectorDistance` in a query (2 h).
- Lab: change feed processor (lease container, what happens on restart). It is a managed outbox (1.5 h).

### Week 4 (Dec 28–Jan 3): PostgreSQL with pgvector, 10 h

- Learn: "Develop AI solutions with Azure Database for PostgreSQL" (3 h).
- Local lab: the `pgvector/pgvector` container, a table with a `vector(n)` column, the operators `<->`, `<=>`, `<#>`, queries with metadata filters (2 h).
- Lab: HNSW vs IVFFlat (when to use which, the parameters `m`, `ef_construction`, `lists`, `probes`), `EXPLAIN ANALYZE` (2 h).
- Azure lab: Flexible Server B1MS, the `vector` extension in the allow-list, PgBouncer, compute and storage settings for vectors (2 h).
- Mini-RAG: embeddings in Postgres, retrieval with a metadata filter, any model for generation (1 h).

### Week 5 (Jan 4–10): Redis and messaging, 13 h

- Learn: "Enhance AI solutions with Azure Managed Redis" (2 h).
- Local Redis lab (Redis Stack in Docker): cache-aside, TTL, invalidation, Pub/Sub vs Streams with consumer groups, a vector index via `FT.CREATE` (3 h). Spin up an Azure Managed Redis instance for an hour only and delete it, because it costs money.
- Learn: the Service Bus and Event Grid parts of "Integrate backend services for AI solutions" (3 h).
- Service Bus lab: a queue, a topic with two subscriptions and SQL filters, peek-lock vs receive-and-delete, force messages into the DLQ (max delivery count, TTL) and handle them (3 h).
- Event Grid lab: a custom topic, filters (subject, advanced), retry policy, dead-lettering to storage (2 h).

### Week 6 (Jan 11–17): Functions and secrets, 13 h

- Learn: the Functions part of the integration path (2 h). Hosting plans (Flex Consumption, Premium, Dedicated), triggers vs bindings.
- Lab: a Python Function App (v2 model): an HTTP API, a Service Bus trigger, an output binding to Cosmos, deployment with `func` and with the CLI, app settings (5 h).
- Learn: "Manage application secrets and configuration for AI solutions" (2 h).
- Lab: Key Vault with RBAC, managed identity + `DefaultAzureCredential`, secret versions, rotation policy, Key Vault references in App Service and Functions (2 h).
- Lab: App Configuration: labels, feature flags, Key Vault references, dynamic refresh through a sentinel key (2 h).

### Week 7 (Jan 18–24): observability and gluing it all together, 14 h

- Learn: "Observe and troubleshoot apps on Azure" (2 h).
- OTel lab: Microsoft OpenTelemetry Distro, custom spans and metrics, trace context propagation through Service Bus, sampling (2.5 h).
- KQL: `where`, `project`, `summarize`, `bin`, `join`, `render`, tables `requests`, `dependencies`, `traces`, `ContainerLogV2` (2.5 h). This is where people who think "it'll be fine" lose points.
- Mini-project: Container App → Service Bus → Function → Cosmos/Postgres with vectors → Redis cache, all with tracing, secrets in Key Vault (5 h). One end-to-end flow teaches more than five separate modules.
- Practice assessment #2 and a list of topics below 70% (2 h).

### Week 8 (Jan 25–Feb 1): reviews and buffer, 16 h

- Work through the weak-spot list: documentation plus a short lab, not rereading whole modules (8 h).
- Practice assessment 3–4 times, every wrong answer written down in notes with the "why" (4 h).
- A buffer for illness, a work deadline or an existential crisis about AI (4 h).
- The day before: at most 1 hour of light review, the Pearson VUE check-in test (camera, clean desk), sleep.

Exam day: you don't learn anything new in the morning.

## Labs without going bankrupt

A free Azure account gives 200 USD of credit for 30 days; after that you must switch to pay-as-you-go or everything stops ([source](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account)). Time it so the credit covers the most expensive weeks (AKS, Cosmos, Postgres, Redis); the ACR and App Service week fits in a few dollars or in the Learn sandboxes.

| Service | Free | Cheaper alternative |
|---|---|---|
| Cosmos DB | 1,000 RU/s and 25 GB always free (free tier, one per subscription) | The local Cosmos emulator in Docker |
| Azure Functions | 1 million executions, always | Locally with Core Tools |
| Container Apps | 180,000 vCPU-seconds and 2 million requests, always | – |
| PostgreSQL Flexible Server | 750 hours of B1MS for 12 months | `pgvector/pgvector` in Docker locally |
| AKS | Cluster management free, you pay for nodes | 1 node, deleted after the lab |
| Managed Redis | None | Redis Stack in Docker, Azure for one hour only |

Sources: free services[^](https://azure.microsoft.com/en-us/pricing/free-services) and the Cosmos DB free tier[^](https://learn.microsoft.com/azure/cosmos-db/free-tier).

Rules to avoid an invoice made of your own mistakes:

- Every lab in its own resource group, and after the lab `az group delete -n <rg> --yes --no-wait`. Every one, no exceptions.
- Budget alerts at 20 USD and 50 USD from day one.
- Check whether you have a Visual Studio subscription at work with a monthly Azure credit. In companies with MSDN it often sits unused.
- SDK labs in Python, because Microsoft lists it as required. Read the .NET code from the docs alongside.

## Practice assessment, reviews and exam day

The official [practice assessment](http://aka.ms/AI200-PA) is free and, according to Microsoft, the closest thing to the real exam, so it is your main gauge. The plan uses it three times: cold in week 1, as a checkpoint in week 7, and on repeat in week 8.

- Target before the exam: a steady 85% or more in three attempts in a row. At 70% you are playing the lottery.
- Questions repeat, so after the third attempt the score lies. Count only the questions where you can explain why the other answers are wrong.
- A 20-minute review every Sunday: go through the notes from previous weeks before starting a new topic. Without it, by week 8 December's Cosmos will be black magic.
- Keep one "traps" file: limits, defaults, SKU names, when X instead of Y (Service Bus or Event Grid, HNSW or IVFFlat, Strong or Session). That is your final review.
- Paid practice tests from Udemy and similar sites only as an extra. Quality varies, and the exam is new, so some of them are reworked AZ-204 questions.
- Before the exam, go through the [exam sandbox](https://aka.ms/examdemo), so case studies and interactive items don't surprise you on the clock.
- Online exam with Pearson VUE: a system test the day before, a clean desk, 30 minutes of slack for check-in.
- If you fail, a retake is possible after 24 hours.[^](https://learn.microsoft.com/credentials/certifications/exams/ai-200/) That is not an excuse to go in unprepared, just a reminder that the world doesn't end.

## Sources

- [AI-200 study guide (skills measured, domain weights)](https://learn.microsoft.com/credentials/certifications/resources/study-guides/ai-200)
- [AI-200 exam page](https://learn.microsoft.com/credentials/certifications/exams/ai-200/)
- [Azure AI Cloud Developer Associate certification](https://learn.microsoft.com/credentials/certifications/azure-ai-cloud-developer-associate/)
- [AI-200T00 course on Microsoft Learn](https://learn.microsoft.com/training/courses/ai-200t00)
- [From AZ-204 to AI-200: what changed (dev.to, unofficial)](https://dev.to/martin_oehlert/from-az-204-to-ai-200-what-changed-and-why-it-matters-5glh)
- [Free Azure account](https://azure.microsoft.com/en-us/pricing/purchase-options/azure-account)
- [Practice assessment](http://aka.ms/AI200-PA) · [Exam sandbox](https://aka.ms/examdemo) · [Exam prep videos](https://aka.ms/AI200-ExamPrep)
