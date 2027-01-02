# Azure Container Registry for AI-200: survival course

> As of December 2026. Azure Container Registry (ACR) stores your images and can also **build** them. Exam questions circle around three things: ACR Tasks, who may pull or push, and what needs the Premium tier.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Login server | `<name>.azurecr.io` | part of every image reference |
| Tag vs digest | mutable name vs content hash | `@sha256:...` never changes |
| ACR Tasks | builds in the cloud | no local Docker needed |
| `az acr import` | server-side copy of an image | no `docker pull` / `docker push` |
| AcrPull / AcrPush | data roles | runtime pulls, CI pushes |
| Admin user | one shared account | testing only, disabled by default |
| Token + scope map | repository-scoped access without Entra | external partners |
| Premium | the top tier | geo-replication, private endpoints |

## Registry names and image references

The registry name is globally unique and becomes the **login server**:

```text
contosoai.azurecr.io / rag-api : 1.4.0
└── login server ──┘   └ repo ┘  └ tag ┘
```

Use the full reference in Kubernetes manifests, App Service and Container Apps. `rag-api:1.4.0` on its own means Docker Hub, and a portal or `management.azure.com` address is never an image reference.

### Repository namespaces

One registry can serve many teams. Give each a **namespace**, a prefix with slashes: `chat/api`, `billing/invoices/worker`.[^](https://learn.microsoft.com/azure/container-registry/container-registry-best-practices#repository-namespaces) The registry still manages every repository on its own.

## Service tiers

| | Basic | Standard | Premium |
|---|---|---|---|
| Included storage | 10 GiB | 100 GiB | 500 GiB |
| Webhooks | 2 | 10 | 500 |
| Tokens and scope maps | yes | yes | yes |
| Anonymous pull | no | yes | yes |
| **Geo-replication** | no | no | **yes** |
| **Private endpoints** | no | no | **yes** |
| Customer-managed keys, IP rules | no | no | **yes** |
| Retention policy for untagged manifests | no | no | yes (preview) |

Source: ACR tiers and limits[^](https://learn.microsoft.com/azure/container-registry/container-registry-skus#sku-features-and-limits).

You change the tier in place: `az acr update --name contosoai --sku Premium`.

### Geo-replication

One registry, several regions, **one name**. A cluster in East US pulls from `contosoai.azurecr.io` just like a cluster in West Europe, and Azure routes the request to the replica with the best network performance, usually the nearest one.[^](https://learn.microsoft.com/azure/container-registry/container-registry-geo-replication) You push once, and the images replicate to every region.

Premium registries can also enable **regional endpoints**, such as `contosoai.eastus.geo.azurecr.io`. They pin a client to one replica, for example to avoid replication lag in a pipeline.[^](https://learn.microsoft.com/azure/container-registry/container-registry-geo-replication#regional-endpoints-of-a-geo-replicated-registry) They do not fail over automatically,[^](https://learn.microsoft.com/azure/container-registry/container-registry-geo-replication#health-aware-failover) and the global name keeps working next to them.

### Private endpoints

"Reachable only from the virtual network through a private IP" means a **private endpoint**, which requires **Premium**.[^](https://learn.microsoft.com/azure/container-registry/container-registry-private-endpoints) On Basic or Standard the first step is always the upgrade. Then:

1. add the private endpoint,
2. configure private DNS (`privatelink.azurecr.io`) for both the login server and the data endpoint,[^](https://learn.microsoft.com/azure/container-registry/container-registry-private-endpoints#get-endpoint-ip-configuration)
3. disable public network access.

Remember that build agents outside the network, including default ACR Tasks agents, lose access too.

## Authentication and roles

### Roles for pull and push

| Role | Can do | Give it to |
|---|---|---|
| **AcrPull** | pull | AKS, App Service, Container Apps |
| **AcrPush** | pull and push | CI pipelines |
| AcrDelete | delete images | cleanup jobs |
| Contributor, Owner | manage the registry itself | administrators, not workloads |

Microsoft keeps a full list of ACR roles[^](https://learn.microsoft.com/azure/container-registry/container-registry-rbac-built-in-roles-overview).

The **AcrImageSigner** role belongs to Docker Content Trust. Content trust cannot be enabled on new registries since May 31, 2026, and it will be removed on March 31, 2028.[^](https://learn.microsoft.com/azure/container-registry/container-registry-content-trust) The Notary Project replaces it.

### Registries with ABAC permissions

A registry can use the permissions mode "RBAC Registry + **ABAC Repository Permissions**". Role assignments can then be limited to single repositories, but the classic roles are **not honored**[^](https://learn.microsoft.com/azure/container-registry/container-registry-rbac-abac-repository-permissions#effect-on-existing-role-assignments):

| Task | RBAC registry | ABAC-enabled registry |
|---|---|---|
| Pull | `AcrPull` | **Container Registry Repository Reader** |
| Push and pull | `AcrPush` | **Container Registry Repository Writer** |
| Push, pull and delete | `AcrPush` + `AcrDelete` | Container Registry Repository Contributor |

In this mode, `az aks update --attach-acr` is not supported[^](https://learn.microsoft.com/azure/aks/cluster-container-registry-integration), so assign the Reader role to the kubelet identity yourself. ACR Tasks and `az acr build` also lose their default access to the registry.[^](https://learn.microsoft.com/azure/container-registry/container-registry-rbac-abac-repository-permissions#effect-on-acr-tasks) Assign the new roles **before** you switch an existing registry.

### Attaching ACR to AKS

```bash
az aks update -n aks-ai -g rg-ai --attach-acr contosoai
```

The command assigns **AcrPull** to the cluster's **kubelet identity**, the managed identity the nodes use to pull images.[^](https://learn.microsoft.com/azure/aks/cluster-container-registry-integration) No `imagePullSecrets`, no stored password. You need permission to create role assignments (for example Owner) on the registry.[^](https://learn.microsoft.com/azure/aks/cluster-container-registry-integration#before-you-begin)

### The admin user

The admin user is a **single shared account** with full pull and push rights and two passwords. It is **disabled by default**, cannot be scoped to a repository, and hides who did what.[^](https://learn.microsoft.com/azure/container-registry/container-registry-authentication#admin-account) Use it for a quick test, never in production.

### Logging in without Docker

`az acr login` normally hands the credentials to the local Docker daemon. Without a daemon, ask for the token instead:

```bash
az acr login --name contosoai --expose-token
```

Pass the token to the tool (Kaniko, Buildah, ORAS, Helm) with the user name `00000000-0000-0000-0000-000000000000`. The token is valid for 3 hours.[^](https://learn.microsoft.com/azure/container-registry/container-registry-authentication#use-az-acr-login-without-docker-daemon)[^](https://learn.microsoft.com/azure/container-registry/container-registry-authentication#authenticate-with-microsoft-entra-id)

### Tokens and scope maps

For someone **outside your Entra tenant** who needs a single repository[^](https://learn.microsoft.com/azure/container-registry/container-registry-token-based-repository-permissions):

```bash
az acr token create --name partner --registry contosoai \
  --repository partner/models content/read metadata/read
```

- a **scope map** lists repositories and allowed actions (`content/read`, `content/write`, `content/delete`, `metadata/read`),
- a **token** is tied to a scope map and has its own passwords with optional expiry, usable with `docker login`.

`AcrPull` at registry scope would expose every repository, and it needs an Entra identity.

### Anonymous pull

`az acr update --name contosoai --anonymous-pull-enabled` lets anyone pull **without signing in**. It needs **Standard or Premium** and applies to the **whole registry**, not to one repository.[^](https://learn.microsoft.com/azure/container-registry/anonymous-pull-access) Keep public images in a dedicated registry.

## Building images with ACR Tasks

### Quick build with az acr build

```bash
az acr build --registry contosoai --image rag-api:1.4.0 .
```

The CLI uploads the current directory as build context, ACR builds the image in Azure and pushes it. Neither your laptop nor the CI agent needs Docker.[^](https://learn.microsoft.com/azure/container-registry/container-registry-tasks-overview#quick-tasks) The final `.` is the context and is easy to forget.

The last argument is the **build context**, the folder that is uploaded. `--file` is relative to **that folder**, not to the directory you are in[^](https://learn.microsoft.com/cli/azure/acr#az-acr-build), and `COPY` cannot reach outside it:

```bash
az acr build -r contosoai -t api:1.0 --file docker/Dockerfile ./api
```

### Automatic triggers

`az acr task create` defines a reusable task. It can start on:

- a **source commit** or pull request,
- a **base image update**,
- a **schedule**[^](https://learn.microsoft.com/azure/container-registry/container-registry-tasks-overview#automatically-triggered-tasks).

### Base image updates

A task tracks the image in the `FROM` line. When that base image changes, for example after a security patch, the task **rebuilds your image without a commit**. This is ACR's answer to OS and framework patching. Base images in an Azure container registry trigger right away, while public ones on Docker Hub or MCR are checked every 10 to 60 minutes.[^](https://learn.microsoft.com/azure/container-registry/container-registry-tasks-base-images#base-image-notifications)

### Scheduled tasks

```bash
az acr task create --registry contosoai --name nightly \
  --image rag-api:{{.Run.ID}} --context https://github.com/org/repo.git \
  --file Dockerfile --schedule "0 2 * * *" --commit-trigger-enabled false
```

The schedule is a **cron** expression in **UTC**[^](https://learn.microsoft.com/azure/container-registry/container-registry-tasks-scheduled#cron-expressions): `0 2 * * *` is every day at 02:00.

### Multi-step tasks

When you need build, test and push in one flow, describe it in YAML[^](https://learn.microsoft.com/azure/container-registry/container-registry-tasks-multi-step):

```yaml
version: v1.1.0
steps:
  - build: -t {{.Run.Registry}}/rag-api:{{.Run.ID}} .
  - cmd: "{{.Run.Registry}}/rag-api:{{.Run.ID}} pytest"
  - push: ["{{.Run.Registry}}/rag-api:{{.Run.ID}}"]
```

A failed `cmd` stops the task, so a broken image is **never pushed**. Run it once with `az acr run -f acr-task.yaml .` or add triggers with `az acr task create`.

### Tasks with a managed identity

A task that pushes to **another** registry should not store a password:

```bash
az acr task create ... --assign-identity
az role assignment create --assignee <principalId> --role AcrPush --scope <contosoprod-id>
az acr task credential add --name mytask --registry contosoai \
  --login-server contosoprod.azurecr.io --use-identity [system]
```

Identity, role on the target registry, credential entry: all three are needed.[^](https://learn.microsoft.com/azure/container-registry/container-registry-tasks-authentication-managed-identity)

## Bringing in external images

### az acr import

```bash
az acr import --name contosoai --source docker.io/library/redis:7.4 --image redis:7.4
```

The copy runs **server-side**, so no Docker is required. It works from Docker Hub, other public registries and other ACRs, including ones in other subscriptions or tenants.[^](https://learn.microsoft.com/azure/container-registry/container-registry-import-images)

### Controlling base images

Building directly from Docker Hub gives you rate limits and untested updates. The recommended pattern[^](https://learn.microsoft.com/azure/container-registry/container-registry-tasks-base-images#maintain-copies-of-base-images):

1. **Import** the public base image into your registry, for example as `base/python:3.12-slim`.
2. Test it there.
3. Build app images `FROM contosoai.azurecr.io/base/python:3.12-slim`.
4. A base image trigger rebuilds the apps when *your* copy changes.

**Artifact cache** is a related feature: cache rules pull upstream images through ACR on demand.[^](https://learn.microsoft.com/azure/container-registry/artifact-cache-overview) It solves rate limits, but it has no testing gate.

## Tags, digests and locking

### Tags vs digests

A **tag** is a movable label: pushing `1.4.0` again silently points it at new content. A **digest** is the hash of the manifest:

```text
contosoai.azurecr.io/rag-api@sha256:9f2c...
```

"Exactly the bytes that passed testing" means **deploy by digest**. Use stable tags (`3.12-slim`) for base images that receive patches, and unique tags for deployments. A **build ID** is the best one: a commit SHA repeats when a base image update rebuilds the same commit.[^](https://learn.microsoft.com/azure/container-registry/container-registry-image-tag-version) `latest` guarantees nothing.

### Locking images

```bash
az acr repository update --name contosoai --image rag-api:1.4.0 \
  --write-enabled false --delete-enabled false
```

`--write-enabled false` blocks overwriting, and either of the two blocks deletion.[^](https://learn.microsoft.com/azure/container-registry/container-registry-image-lock) Locking one **image** leaves the repository open for new tags; locking the **repository** does not.

## Cleaning up images

```bash
PURGE="acr purge --filter 'rag-api:.*' --ago 30d --min-tags 10 --untagged"
az acr task create --name weekly-purge --registry contosoai \
  --cmd "$PURGE" --schedule "0 1 * * Sun" --context /dev/null
```

- **`acr purge`** in a scheduled task deletes by age and pattern and can protect the newest N tags with `--min-tags`[^](https://learn.microsoft.com/azure/container-registry/container-registry-auto-purge). The command is still marked as preview. Try it with `--dry-run` first.
- The **retention policy** (Premium, preview) removes only **untagged** manifests after N days.[^](https://learn.microsoft.com/azure/container-registry/container-registry-retention-policy) It does not touch old tagged images.
- Locked images are skipped unless you add `--include-locked`.

Do not purge untagged manifests if you deploy by digest, because those may be exactly the images in use.[^](https://learn.microsoft.com/azure/container-registry/container-registry-retention-policy)

## Exam traps

- "No Docker on the agent" → `az acr build`. "Copy a public image without Docker" → `az acr import`.
- "Geo-replication", "private endpoint", "customer-managed key" → **Premium**.
- "Nearby replica" → the same login server everywhere. "Pin a client to one replica" → regional endpoint.
- "Rebuild when the base image is patched" → ACR Task with a base image trigger, not a schedule.
- "Pull from a cluster without credentials" → `--attach-acr` (AcrPull for kubelet).
- "`AcrPull` is assigned, but pulls are denied" → an ABAC registry, use Repository Reader.
- "Partner without an Entra account, one repository" → token + scope map.
- "Same bytes as tested" → digest. "Prevent overwriting" → lock.

Further reading: [ACR service tiers](https://learn.microsoft.com/azure/container-registry/container-registry-skus), [ACR Tasks overview](https://learn.microsoft.com/azure/container-registry/container-registry-tasks-overview), [roles and permissions](https://learn.microsoft.com/azure/container-registry/container-registry-rbac-built-in-roles-overview), [image tag best practices](https://learn.microsoft.com/azure/container-registry/container-registry-image-tag-version).
