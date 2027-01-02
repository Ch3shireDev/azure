# Azure App Service for AI-200: survival course

> As of December 2026, with the focus on **custom Linux containers**. App Service runs web apps and APIs without managing servers. The exam likes container startup, Key Vault references and deployment slots.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| App Service plan | the VMs that run your apps | all apps in a plan **share** its instances |
| App setting | environment variable | changing one restarts the app |
| `WEBSITES_PORT` | port your container listens on | default is 80 |
| Key Vault reference | `@Microsoft.KeyVault(...)` in a setting | needs a managed identity |
| Deployment slot | a live copy with its own host name | Standard tier or higher |
| Slot setting | a "sticky" setting | stays with the slot during a swap |
| VNet integration | **outbound** access to a VNet | inbound is a private endpoint |
| Health check | removes sick instances | needs two or more instances |

## App Service plans

A plan defines the region, operating system, tier, VM size and **number of instances**. Every app in the plan runs on all of its instances and shares their CPU and memory.

If one app takes 90% of the CPU, the others in the same plan **slow down too**. Deployment slots run on the same instances as well.[^](https://learn.microsoft.com/azure/app-service/overview-hosting-plans#considerations-for-running-and-scaling-an-app) Move a noisy or critical app to its own plan.

| Tier | Highlights |
|---|---|
| Free, Shared | shared VMs, CPU quotas, no scale-out |
| Basic | dedicated VMs, manual scale, **no slots, no autoscale rules** |
| Standard | autoscale, 5 slots |
| Premium v2 to v4 | faster VMs, more slots and instances |
| Isolated v2 | App Service Environment inside your VNet |

Source: pricing tiers[^](https://learn.microsoft.com/azure/app-service/overview-hosting-plans#pricing-tiers), slots per tier[^](https://learn.microsoft.com/azure/app-service/deploy-staging-slots).

## Scaling up and out

- **Scale up**: a bigger or higher tier.[^](https://learn.microsoft.com/azure/app-service/manage-scale-up) For apps that need more CPU or memory **per request**, or a feature of a higher tier.
- **Scale out**: more instances. For **many light requests**.

A growing request queue with 85% CPU on one instance is the textbook case for **scaling out with an autoscale rule** on CPU. Always pair a scale-out rule with a scale-in rule, and keep at least two instances in production.

## Custom containers

### Container port

App Service assumes the container listens on port **80**. For anything else, set `WEBSITES_PORT`[^](https://learn.microsoft.com/azure/app-service/configure-custom-container#configure-port-number):

```bash
az webapp config appsettings set -g rg-ai -n rag-web --settings WEBSITES_PORT=5000
```

The symptom of a wrong port: the container starts, "didn't respond to HTTP pings", and restarts in a loop. `EXPOSE` in the Dockerfile does not fix it. Only **one** HTTP port can be exposed[^](https://learn.microsoft.com/azure/app-service/configure-custom-container#configure-port-number), and the app must bind to `0.0.0.0`, not `127.0.0.1`.

### Slow-starting containers

After start, App Service pings the container and waits up to **`WEBSITES_CONTAINER_START_TIME_LIMIT`** seconds: **230 by default, 1800 at most**.[^](https://learn.microsoft.com/azure/app-service/reference-app-settings#app-environment) A container that loads a model for 6 minutes needs, for example, `600`.

Raising the limit is the quick fix. The better design starts listening immediately and loads the model in the background.

### Pulling from ACR with a managed identity

1. Enable a managed identity on the web app.
2. Grant it **AcrPull** on the registry.
3. Tell App Service to use it[^](https://learn.microsoft.com/azure/app-service/configure-custom-container#use-managed-identity-to-pull-an-image-from-azure-container-registry):

```bash
az webapp config set -g rg-ai -n rag-web \
  --generic-configurations '{"acrUseManagedIdentityCreds": true}'
```

For a user-assigned identity, also set `acrUserManagedIdentityID` to its **client ID**.[^](https://learn.microsoft.com/azure/app-service/configure-custom-container#use-managed-identity-to-pull-an-image-from-azure-container-registry) Then remove the `DOCKER_REGISTRY_SERVER_USERNAME` and `DOCKER_REGISTRY_SERVER_PASSWORD` settings.

### Continuous deployment

Turn on **continuous deployment** in the Deployment Center. App Service adds an **ACR webhook** that calls the app on every push to the tag[^](https://learn.microsoft.com/azure/app-service/deploy-ci-cd-custom-container#enable-cicd). With the CLI there are two steps: `az webapp deployment container config --enable-cd true` prints the webhook URL, and `az acr webhook create` registers it in the registry[^](https://learn.microsoft.com/azure/app-service/deploy-ci-cd-custom-container#automate-with-cli). It fits a stable tag such as `prod`, ideally aimed at a staging slot.

`az webapp config container set` changes the image once, in the production slot unless you add `--slot`.[^](https://learn.microsoft.com/cli/azure/webapp/config/container#az-webapp-config-container-set) Continuous deployment is a separate switch: `az webapp deployment container config --enable-cd true`.[^](https://learn.microsoft.com/cli/azure/webapp/deployment/container#az-webapp-deployment-container-config)

### Persistent storage

Files written inside a container disappear on restart. For **Linux custom containers**, `/home` is **not persisted by default**[^](https://learn.microsoft.com/azure/app-service/configure-custom-container#use-persistent-shared-storage):

```bash
az webapp config appsettings set -g rg-ai -n rag-web \
  --settings WEBSITES_ENABLE_APP_SERVICE_STORAGE=true
```

With `true`, `/home` survives restarts and is shared between instances. Everything outside `/home` is still temporary. Alternatives are mounting Azure Storage as a path or, best for user uploads, writing to Blob Storage directly.

### Container logs

```bash
az webapp log config -n rag-web -g rg-ai --docker-container-logging filesystem
az webapp log tail   -n rag-web -g rg-ai
```

The first command turns on collection of **stdout/stderr**, the second streams it.[^](https://learn.microsoft.com/azure/app-service/troubleshoot-diagnostic-logs#enable-application-logging-linuxcontainer) For long-term analysis, send the `AppServiceConsoleLogs` category to Log Analytics with a diagnostic setting.[^](https://learn.microsoft.com/azure/app-service/troubleshoot-diagnostic-logs#send-logs-to-azure-monitor)

## Configuration

### App settings

App settings are injected as **environment variables**, including into custom containers, and override values baked into the image. They are encrypted at rest. Changing one restarts the app, but never requires rebuilding the image.[^](https://learn.microsoft.com/azure/app-service/configure-common#configure-app-settings) For nested keys on Linux, write `Search__TopK` instead of `Search:TopK`.[^](https://learn.microsoft.com/azure/app-service/configure-common#configure-app-settings)

### Connection string prefixes

**Connection strings** are also exposed as environment variables, but with a **type prefix**[^](https://learn.microsoft.com/azure/app-service/configure-common#configure-connection-strings):

| Type | Variable for a string named `Catalog` |
|---|---|
| SQL Server | `SQLCONNSTR_Catalog` |
| Azure SQL | `SQLAZURECONNSTR_Catalog` |
| PostgreSQL | `POSTGRESQLCONNSTR_Catalog` |
| MySQL | `MYSQLCONNSTR_Catalog` |
| Custom | `CUSTOMCONNSTR_Catalog` |

Outside .NET, plain app settings are simpler.

### Certificates in application code

An uploaded certificate is not visible to your code until its thumbprint is in the **`WEBSITE_LOAD_CERTIFICATES`** app setting (`*` loads all).[^](https://learn.microsoft.com/azure/app-service/configure-ssl-certificate-in-code#make-the-certificate-accessible) Containers get the certificates as files.

## Key Vault references

Put a reference where the secret would be, and the code reads a normal environment variable[^](https://learn.microsoft.com/azure/app-service/app-service-key-vault-references#-understand-source-app-settings-from-key-vault):

```text
DB_PASSWORD = @Microsoft.KeyVault(SecretUri=https://kv-ai.vault.azure.net/secrets/DbPassword/)
DB_PASSWORD = @Microsoft.KeyVault(VaultName=kv-ai;SecretName=DbPassword)
```

Requirements: a managed identity, the **Key Vault Secrets User** role (or a Get access policy), and network access to the vault.[^](https://learn.microsoft.com/azure/app-service/app-service-key-vault-references#grant-your-app-access-to-a-key-vault)

### Rotation of referenced secrets

- URI **with** a version: pinned, never changes.
- URI **without** a version: the latest version, refetched **within 24 hours**. Any configuration change restarts the app and refetches immediately.[^](https://learn.microsoft.com/azure/app-service/app-service-key-vault-references#rotation)

### References with a user-assigned identity

References use the **system-assigned** identity unless told otherwise. With only a user-assigned identity, set the property to its **resource ID** (not the client ID)[^](https://learn.microsoft.com/azure/app-service/app-service-key-vault-references#access-vaults-with-a-user-assigned-identity):

```bash
az webapp update -g rg-ai -n rag-web --set keyVaultReferenceIdentity=<identity-resource-id>
```

`AZURE_CLIENT_ID` affects your code's `DefaultAzureCredential`, not Key Vault references.

## Deployment slots

### Slots and tiers

A slot is a live app with its own host name, such as `rag-web-staging.azurewebsites.net`. You deploy there, test, then **swap**. Slots need **Standard, Premium or Isolated**.[^](https://learn.microsoft.com/azure/app-service/deploy-staging-slots) On Basic you must scale up first. After a bad release, swap again to get the previous version back.[^](https://learn.microsoft.com/azure/app-service/deploy-staging-slots#roll-back-a-swap)

### Slot settings and swaps

| Moves with the app | Stays with the slot |
|---|---|
| code or image, language version | settings marked **deployment slot setting** |
| app settings and connection strings **not** marked as slot settings | custom domains, TLS certificates |
| WebJobs content | scale settings, IP restrictions, managed identities, VNet integration |

Source: which settings are swapped[^](https://learn.microsoft.com/azure/app-service/deploy-staging-slots#which-settings-are-swapped).

If production ends up on the test database after a swap, the connection string was not marked as a **slot setting**. Mark it in **both** slots.[^](https://learn.microsoft.com/azure/app-service/deploy-staging-slots#make-an-app-setting-unswappable)

### Swap with preview

A **multi-phase swap** pauses halfway[^](https://learn.microsoft.com/azure/app-service/deploy-staging-slots#swap-with-preview-multiple-phase-swap):

1. Production's slot settings are applied to staging, and staging restarts. Production traffic is untouched.
2. You test staging **with production settings**.
3. **Complete** the swap, or **cancel** it.

**Auto swap** does the opposite: it swaps after every push with no check, and it is **not supported on Linux** or for containers.[^](https://learn.microsoft.com/azure/app-service/deploy-staging-slots#configure-auto-swap)

### Swap warm-up

Before switching traffic, App Service warms up every instance of the source slot. By default it requests `/` and accepts any response.[^](https://learn.microsoft.com/azure/app-service/deploy-staging-slots#specify-custom-warm-up) Make it stricter:

- `WEBSITE_SWAP_WARMUP_PING_PATH=/ready`: which path to request,
- `WEBSITE_SWAP_WARMUP_PING_STATUSES=200`: which status codes count as ready.

Now the swap waits until the model is loaded. Set **both**: with the path alone, an error status also counts as a response.

## Health check

Give App Service a path such as `/healthz`. It pings every instance once a minute[^](https://learn.microsoft.com/azure/app-service/monitor-instances-health-check#how-health-check-works):

- after 10 failed pings (configurable, minimum 2) the instance is **removed from the load balancer**,
- it returns when it answers 200-299 again,
- after an hour of failures the instance is replaced.[^](https://learn.microsoft.com/azure/app-service/monitor-instances-health-check#how-health-check-works)

You need **two or more instances**[^](https://learn.microsoft.com/azure/app-service/monitor-instances-health-check#what-happens-if-my-app-runs-on-a-single-instance), otherwise there is nowhere to send the traffic. Check critical dependencies in the endpoint, but keep it fast.

## Networking

### VNet integration

| Direction | Feature |
|---|---|
| **Outbound**: the app calls a database with a private endpoint | **VNet integration** (delegated subnet) |
| **Inbound**: clients reach the app privately | private endpoint on the app |
| Inbound filtering | access restrictions |

A private endpoint **on the web app** does not help the app reach a database.[^](https://learn.microsoft.com/azure/app-service/overview-vnet-integration) With VNet integration, also make sure DNS resolves the database name to its private IP. The feature requires at least the Basic tier.[^](https://learn.microsoft.com/azure/app-service/overview-vnet-integration)

## Built-in authentication

**App Service authentication** ("Easy Auth") signs users in with Microsoft Entra ID **before the request reaches your code**.[^](https://learn.microsoft.com/azure/app-service/overview-authentication-authorization) Choose the Microsoft provider, limit it to your tenant and set "Require authentication".[^](https://learn.microsoft.com/azure/app-service/configure-authentication-provider-aad) Claims arrive in headers such as `X-MS-CLIENT-PRINCIPAL`. No code changes are required.

## Exam traps

- "Container didn't respond to pings", app on another port → `WEBSITES_PORT`. Slow start → `WEBSITES_CONTAINER_START_TIME_LIMIT`.
- "Slots on Basic" → scale up to Standard.
- "Test database in production after a swap" → slot setting.
- "Validate with production settings, then decide" → swap with preview, not auto swap.
- "Identity not found" for a Key Vault reference → `keyVaultReferenceIdentity`.
- "Call a private database" → VNet integration. "Reach the app privately" → private endpoint.
- "Files gone after restart" → `WEBSITES_ENABLE_APP_SERVICE_STORAGE`.

Further reading: [configure a custom container](https://learn.microsoft.com/azure/app-service/configure-custom-container), [deployment slots](https://learn.microsoft.com/azure/app-service/deploy-staging-slots), [Key Vault references](https://learn.microsoft.com/azure/app-service/app-service-key-vault-references), [health check](https://learn.microsoft.com/azure/app-service/monitor-instances-health-check), [App Service plans](https://learn.microsoft.com/azure/app-service/overview-hosting-plans).
