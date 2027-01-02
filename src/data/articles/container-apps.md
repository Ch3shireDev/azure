# Azure Container Apps for AI-200: survival course

> As of December 2026. Azure Container Apps (ACA) runs containers on managed Kubernetes with **KEDA** for scaling, **Envoy** for ingress and optional **Dapr**, without giving you the cluster. The exam keeps asking three questions: what scales to zero, what creates a revision, and how a secret gets into a container.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Environment | secure boundary around apps and jobs | shared network and logs |
| Container app | a long-running service | HTTP API or background worker |
| Job | a task that runs and **ends** | manual, schedule, event |
| Revision | immutable snapshot of the template | image, env vars, scale and probes create one |
| Replica | a running instance of a revision | min 0, max 10 by default |
| Scale rule | HTTP, TCP or custom (KEDA) | CPU and memory cannot scale to zero |
| Ingress | none, internal, external | internal = same environment only |
| Secret | app-level value | changing it does **not** create a revision |

## Choosing a container service

Several Azure services run containers, and the exam likes to list them side by side. Look for the requirement that only one of them meets[^](https://learn.microsoft.com/azure/container-apps/compare-options):

| Service | Pick it when | Rule it out when |
|---|---|---|
| **Container Apps** | microservices, workers and jobs; service discovery, traffic splitting, KEDA, scale to zero | you need the Kubernetes API |
| AKS | you need the **Kubernetes API**, custom operators or full control of the cluster | nobody wants to run a cluster |
| Container Instances | one isolated container, started on demand | you need scaling, load balancing or revisions |
| App Service | a web app or web API, from code or a container | the app is a queue worker that should scale to zero |
| Azure Functions | short functions with triggers and bindings | you want to run any container without the functions model |

Example: "containerized background tasks, lowest cost, service discovery and traffic splitting, event-driven, **no need for the native Kubernetes API**".

- *Event-driven* and *lowest cost* point to scale to zero: Container Apps or Functions.
- *Service discovery* and *traffic splitting* between versions are built into Container Apps.
- *No Kubernetes API* removes the only reason to prefer AKS.

The answer is **Container Apps**. The two can also be combined: Container Apps can host Azure Functions as containers[^](https://learn.microsoft.com/azure/container-apps/functions-overview).

**Azure Spring Apps** still appears in older questions. It hosts only Java Spring applications and will be retired on March 31, 2028, with Container Apps as a recommended replacement[^](https://learn.microsoft.com/azure/spring-apps/basic-standard/retirement-announcement).

### From source code to a running app

`az containerapp up --source .` builds the image from the `Dockerfile`, pushes it, creates the missing resources and deploys the app.[^](https://learn.microsoft.com/azure/container-apps/quickstart-code-to-cloud) `az containerapp create --image` needs an image that is already in a registry.

## Environments

The hierarchy is **environment → container app → revision → replica**.

An environment is a **secure boundary**[^](https://learn.microsoft.com/azure/container-apps/environment): apps inside it share a virtual network, a logging destination and Dapr components. Put services that talk to each other in one environment, and separate prod from dev with different environments. It is not a resource group, not a cluster you manage, and not a set of environment variables.

## Ingress and service discovery

### Internal and external ingress

| Ingress | Who can reach the app |
|---|---|
| disabled | nobody over HTTP; right for queue workers |
| **internal** | only apps in the **same environment** |
| external | everything that can reach the environment's inbound IP |

Whether "external" means the public internet also depends on the environment. In an **internal environment**, an app with external ingress is reachable from the virtual network but not from the internet.[^](https://learn.microsoft.com/azure/container-apps/ingress-overview#external-and-internal-ingress)

Set `targetPort` to the port the container listens on. HTTP requests time out after **240 seconds**.[^](https://learn.microsoft.com/azure/container-apps/ingress-overview#http)

The **target port** is the port your container listens on. Callers use 443, whatever the target port is.[^](https://learn.microsoft.com/azure/container-apps/ingress-how-to)

### Calling another app by name

Inside one environment, an app is reachable by its **name**: `http://retriever`.[^](https://learn.microsoft.com/azure/container-apps/connect-apps) No port, no public address and no IP lookup are needed. It works with internal ingress. Replica IP addresses change all the time, so never use them.

### Session affinity

**Session affinity** (sticky sessions) sends all requests of one client to the **same replica**, using an HTTP cookie[^](https://learn.microsoft.com/azure/container-apps/sticky-sessions):

```bash
az containerapp ingress sticky-sessions set -n chat-api -g rg-ai --affinity sticky
```

It needs **HTTP ingress** and **single revision mode**. TCP ingress and multiple revision mode are not supported.[^](https://learn.microsoft.com/azure/container-apps/sticky-sessions) If the replica disappears, the client moves to another one, so keep important state in Redis or a database. Leave affinity off when you do not need it, because requests then spread more evenly.

### Custom domains and TLS

1. Enable ingress.
2. Create the DNS records.
3. Validate the domain and add it to the app.
4. Bind a certificate.

| Domain | Routing record | Ownership record |
|---|---|---|
| Subdomain, `api.contoso.com` | `CNAME` to the app's generated domain | `TXT` `asuid.api` with the verification code |
| Apex, `contoso.com` | `A` to the environment's IP address | `TXT` `asuid` with the verification code[^](https://learn.microsoft.com/azure/container-apps/custom-domains-managed-certificates#add-a-custom-domain-and-managed-certificate) |

The certificate can be your own or a **free managed certificate**, which renews automatically. A managed certificate requires HTTP ingress, an app that is publicly reachable, and a `CNAME` that points **directly** to the app, not through Traffic Manager or a similar service.[^](https://learn.microsoft.com/azure/container-apps/custom-domains-managed-certificates#free-certificate-requirements)

### Dapr

**Dapr** runs as a sidecar and hides infrastructure behind HTTP or gRPC APIs on `localhost:3500`: service invocation with retries and mTLS, **pub/sub**, state, bindings and secrets.[^](https://learn.microsoft.com/azure/container-apps/dapr-overview#building-block-apis)

```text
POST http://localhost:3500/v1.0/publish/orders-pubsub/new-orders
```

The code knows only the component name `orders-pubsub`. The **component**, defined on the environment, says it is Service Bus. Changing the broker means changing the component, not the code. That is the answer to "do not depend on a specific broker SDK".

## Scaling

### Scale rules and scale to zero

| Rule | Based on | Scale to zero |
|---|---|---|
| HTTP | concurrent requests (default 10 per replica) | yes |
| TCP | concurrent connections | yes |
| Custom, event-driven | Service Bus, Event Hubs, Kafka, Redis... | yes |
| Custom, **CPU or memory** | utilization | **no**[^](https://keda.sh/docs/latest/scalers/cpu/) |

Defaults: **min 0, max 10** replicas.[^](https://learn.microsoft.com/azure/container-apps/scale-app#scale-definition) An app with no ingress, min 0 and no custom rule scales to zero and never comes back, because nothing can wake it.[^](https://learn.microsoft.com/azure/container-apps/scale-app#scale-behavior)

### Scaling on Service Bus queue length

```bash
az containerapp update -n embedder -g rg-ai \
  --min-replicas 0 --max-replicas 20 \
  --scale-rule-name sb-queue --scale-rule-type azure-servicebus \
  --scale-rule-metadata queueName=embeddings namespace=sb-ai messageCount=5 \
  --scale-rule-identity system
```

`messageCount` is the target number of messages **per replica**: 100 waiting messages with `messageCount=5` ask for 20 replicas. An HTTP rule does nothing for a queue worker, because it receives no HTTP traffic.

### Scale rules with a managed identity

KEDA must read the queue length, so the **scale rule** needs its own authentication: a secret with a connection string, or a **managed identity** (`--scale-rule-identity system`, or a user-assigned identity's resource ID) with a Service Bus data role.[^](https://learn.microsoft.com/azure/container-apps/managed-identity#scale-rules)

The identity used by your *code* does not automatically authenticate the *scaler*. Configure both.

### Cold start

Scaling to zero costs nothing while idle, but the first request waits for a replica to start and load the model. If users need fast answers at all times, set **min replicas to 1**. An idle replica is billed at a reduced rate[^](https://learn.microsoft.com/azure/container-apps/billing), so this is usually the cheapest fix. More *maximum* replicas or bigger CPU limits do not help when the count is zero.

## Revisions and traffic

### Revision modes

| Mode | Behavior |
|---|---|
| **Single** (default) | the new revision becomes ready, takes all traffic, the old one is deactivated |
| **Multiple** | several revisions stay active; you control the traffic |

Source: revision modes[^](https://learn.microsoft.com/azure/container-apps/revisions#revision-modes).

In single mode, a new revision that fails to start gets no traffic, so the old one keeps serving.

### What creates a new revision

| Scope | Contains | New revision? |
|---|---|---|
| **Revision** (`properties.template`) | image, command, **environment variables**, CPU and memory, probes, scale rules, volumes | **yes** |
| **Application** (`properties.configuration`) | **secrets**, ingress, traffic weights, registries, Dapr, revision mode | **no** |

Source: change types[^](https://learn.microsoft.com/azure/container-apps/revisions#change-types).

### Traffic splitting

Canary and A/B releases need **multiple** mode and traffic **weights** that add up to 100[^](https://learn.microsoft.com/azure/container-apps/traffic-splitting):

```bash
az containerapp revision set-mode -n rag-api -g rg-ai --mode multiple
az containerapp ingress traffic set -n rag-api -g rg-ai \
  --revision-weight rag-api--v1=90 rag-api--v2=10
```

For a safe canary, first give **100% to the current revision by name**, then deploy, then move the weights.[^](https://learn.microsoft.com/azure/container-apps/blue-green-deployment) A rule for the *latest* revision would send everyone to the new one.

Rolling back is another weight change, with no new deployment. Two separate apps or replica counts do not give you a controlled 10%.

### Revision labels

A **label** gives a revision its own **stable URL**, independent of traffic weights.[^](https://learn.microsoft.com/azure/container-apps/revisions#labels) Deploy the candidate with 0% traffic, attach the label `next`, let testers use its URL, then move the label to the following candidate. The URL stays the same. Revision-specific URLs change with every revision.

## Secrets

### Defining and referencing secrets

A secret takes **two steps**: define it on the app, then reference it from an environment variable.[^](https://learn.microsoft.com/azure/container-apps/manage-secrets)

```bash
az containerapp secret set -n rag-api -g rg-ai \
  --secrets "openai-key=keyvaultref:https://kv-ai.vault.azure.net/secrets/openai-key,identityref:system"

az containerapp update -n rag-api -g rg-ai \
  --set-env-vars "OPENAI_API_KEY=secretref:openai-key"
```

`secretref:` points to a Container Apps **secret name**, never to a Key Vault URI. The `@Microsoft.KeyVault(...)` syntax belongs to App Service and does not work here.

### Secrets from Key Vault

The format is `keyvaultref:<secret URI>,identityref:<identity>`, where the identity is `system` or the **resource ID** of a user-assigned identity. That identity needs **Key Vault Secrets User**.[^](https://learn.microsoft.com/azure/container-apps/manage-secrets#reference-secret-from-key-vault)

With a **versionless** URI, Container Apps picks up a new version within about **30 minutes** and restarts active revisions that use the secret in an environment variable.[^](https://learn.microsoft.com/azure/container-apps/manage-secrets#key-vault-secret-uri-and-secret-rotation) A versioned URI stays pinned.

### Updating a secret

When you change the value of a secret stored in the app, running replicas **keep the old value**: secrets are application-scoped, so no revision is created.[^](https://learn.microsoft.com/azure/container-apps/manage-secrets) Then either:

- restart the revision: `az containerapp revision restart`, or
- deploy a new revision.

## Pulling images with a managed identity

```bash
az containerapp registry set -n api -g rg-ai \
  --server contosoai.azurecr.io --identity system
```

The identity needs **AcrPull**. Prefer a **user-assigned** identity[^](https://learn.microsoft.com/azure/container-apps/managed-identity-image-pull): it exists before the app, so the role can be granted before the first image pull. A system-assigned identity is created together with the app, too late for the first deployment.

## Health probes

| Probe | Question it answers | On failure |
|---|---|---|
| Startup | has the app finished starting? | other probes wait; eventually a restart |
| Liveness | is the app stuck? | the container restarts |
| **Readiness** | can it take traffic **now**? | the replica gets no traffic |

"Users get errors before the model is loaded" → a **readiness** probe on a path that returns 200 only after loading. Probes use HTTP(S) or TCP. `exec` and gRPC probes are not supported.[^](https://learn.microsoft.com/azure/container-apps/health-probes#restrictions)

## Jobs

### Job types

| Trigger | Use it for |
|---|---|
| Manual | on-demand tasks: `az containerapp job start` |
| **Schedule** | cron in **UTC**[^](https://learn.microsoft.com/azure/container-apps/jobs#scheduled-jobs): `0 1 * * *` is every night at 01:00 |
| **Event** | one execution per message or batch, driven by KEDA |

An **app** restarts its container when it exits. A **job** runs for a finite time and stops when it is done.[^](https://learn.microsoft.com/azure/container-apps/jobs#compare-container-apps-and-jobs) "Runs and then exits" is always a job.

### Event-driven jobs

For long, isolated units of work, such as a 30-minute document ingestion per message, use an **event** job with a Service Bus rule. Each execution gets its own replica and runs to completion[^](https://learn.microsoft.com/azure/container-apps/jobs#event-driven-jobs), and nothing runs while the queue is empty. Tune `replicaTimeout`, `replicaRetryLimit` and `parallelism`.

A scaled *app* is a worse fit here: scale-in can stop a replica in the middle of a long message.

## Logs

- **Console logs** are the stdout/stderr of your container: `az containerapp logs show -n api -g rg-ai --follow`, or the `ContainerAppConsoleLogs_CL` table.[^](https://learn.microsoft.com/azure/container-apps/log-monitoring#console-logs)
- **System logs** are platform events such as image pull errors and probe failures: `--type system`, or `ContainerAppSystemLogs_CL`.[^](https://learn.microsoft.com/azure/container-apps/log-monitoring#system-logs)

If the container never started, there are no console logs. Look at the system logs.

### Container console

Logs show what the app prints. To look around **inside** a running container, open a shell[^](https://learn.microsoft.com/azure/container-apps/container-console):

```bash
az containerapp exec -n api -g rg-ai
```

With several revisions, replicas or containers, add `--revision`, `--replica` and `--container`. The portal has the same under **Monitoring > Console**. Images without a shell ("distroless") need the separate debug console.

## Exam traps

- "Service discovery, traffic splitting, event-driven, no Kubernetes API needed" → Container Apps. "Needs the Kubernetes API" → AKS.
- "Scale to zero" + CPU rule → impossible.
- "Which change creates a revision?" → template changes (image, env vars, scale rules), not secrets or ingress.
- "Secret updated, old value still used" → restart the revision.
- "Only other apps in the environment" → internal ingress, then call `http://<app-name>`.
- "10% of traffic" → multiple revision mode + weights. "Stable test URL" → label.
- "Runs nightly and exits" → scheduled job. "30 minutes per message" → event job.
- "First request is slow" → min replicas 1.
- "Same client, same replica" → session affinity: HTTP ingress + single revision mode.
- "Watch the output" → log streaming. "Look inside the container" → `az containerapp exec`.

Further reading: [scaling](https://learn.microsoft.com/azure/container-apps/scale-app), [revisions](https://learn.microsoft.com/azure/container-apps/revisions), [secrets](https://learn.microsoft.com/azure/container-apps/manage-secrets), [jobs](https://learn.microsoft.com/azure/container-apps/jobs), [ingress](https://learn.microsoft.com/azure/container-apps/ingress-overview).
