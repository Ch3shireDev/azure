# Managed identities for AI-200: survival course

> As of December 2026. A managed identity lets code running in Azure sign in to other services **without any secret**. The topic returns in almost every other section: ACR pulls, Key Vault, Service Bus, Cosmos DB, AKS.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Managed identity | a service principal managed by Azure | no password to store or rotate |
| System-assigned | tied to one resource | deleted together with it |
| User-assigned | its own Azure resource | shared, created in advance |
| Role assignment | principal + role + scope | identity alone gives **no** access |
| `DefaultAzureCredential` | a chain of credentials | same code locally and in Azure |
| `AZURE_CLIENT_ID` | picks a user-assigned identity | needed when there are several |
| IMDS | `169.254.169.254` | token endpoint on VMs |
| Federated credential | trust in someone else's token | GitHub Actions, AKS |

## What a managed identity is

It is a special **service principal** in Microsoft Entra ID, attached to an Azure resource. Azure creates and rotates its credentials, and nobody can see them.[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/overview#what-are-managed-identities) Your code asks a **local endpoint** for a token and sends the token to the target service.

It solves **authentication** (who are you). **Authorization** (what may you do) still needs a role assignment on every target. Managed identities cost nothing and do not encrypt data or open network access.[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/overview#what-are-managed-identities)

## System-assigned vs user-assigned

| | System-assigned | User-assigned |
|---|---|---|
| Created | on the resource | as a separate resource |
| Lifecycle | **deleted with the resource** | independent |
| Sharing | one resource only | many resources |
| Roles before the app exists | no | **yes** |
| Best for | a single app that needs its own identity | shared permissions, frequent recreation, first deployment |

Source: the two types compared[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/overview#differences-between-system-assigned-and-user-assigned-managed-identities).

### System-assigned lifecycle

Delete the web app and its system-assigned identity goes too. Recreate the app **with the same name** and you get a **new** identity with a new principal ID, so every role must be assigned again.

### Sharing one user-assigned identity

Several apps with the **same permissions**, or apps that a pipeline keeps deleting and recreating: create one user-assigned identity, grant the roles **once**, attach it to all of them. The role assignments survive.[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/managed-identity-best-practice-recommendations#using-user-assigned-identities-to-reduce-administration)

The cost is isolation: every app with that identity has all of its permissions. Do not share it between apps with different needs.

### The first deployment problem

A Bicep template creates a container app that pulls from a private ACR with its **system-assigned** identity, and the first deployment fails. The identity does not exist until the app does, but the app needs AcrPull **while** it is being created.

Break the circle with a **user-assigned** identity: create the identity → assign AcrPull → create the app with it.[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/managed-identity-best-practice-recommendations#choosing-system-or-user-assigned-managed-identities) Retrying or adding `dependsOn` does not solve the order.

## Credentials in code

### DefaultAzureCredential

`DefaultAzureCredential` tries a list of credentials and uses the first one that works:

| Order | Credential | Works in |
|---|---|---|
| 1 | Environment variables | anywhere a service principal is configured |
| 2 | Workload identity | AKS |
| 3 | **Managed identity** | Azure hosts |
| 4+ | VS Code, **Azure CLI**, Azure PowerShell, Azure Developer CLI | developer machines |

Source: the full chain in the docs[^](https://learn.microsoft.com/azure/developer/python/sdk/authentication/credential-chains#defaultazurecredential-overview).

```python
from azure.identity import DefaultAzureCredential
from azure.storage.blob import BlobServiceClient

client = BlobServiceClient("https://stdocs.blob.core.windows.net", DefaultAzureCredential())
```

### Local development

A laptop has no managed identity, so the chain moves on to **your `az login`** (or another developer tool).[^](https://learn.microsoft.com/azure/developer/python/sdk/authentication/local-development-dev-accounts) The code does not change, but **you** need the same data roles in the dev environment as the app has in Azure. "Works in Azure, 403 locally" usually means your own account has no data role.

### Choosing between identities

With **several user-assigned** identities attached, the credential does not know which one to use. Name it by **client ID**:

```python
cred = DefaultAzureCredential(managed_identity_client_id="<client-id>")
```

or set the environment variable **`AZURE_CLIENT_ID`**, which needs no code change. Use the *client ID*, not the principal (object) ID and not the resource ID. Without it, the system-assigned identity is used, if there is one.[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/managed-identities-faq#what-identity-will-imds-default-to-if-i-dont-specify-the-identity-in-the-request)

### Production credentials

The chain is convenient but probes several sources and can silently pick the wrong one. In production, prefer something **deterministic** that fails at once[^](https://learn.microsoft.com/azure/developer/python/sdk/authentication/credential-chains#usage-guidance-for-defaultazurecredential):

- `ManagedIdentityCredential(client_id=...)`, or
- `ChainedTokenCredential(...)` with exactly the credentials you expect, or
- `AZURE_TOKEN_CREDENTIALS=prod`, which removes developer tools from the default chain.[^](https://learn.microsoft.com/azure/developer/python/sdk/authentication/credential-chains#exclude-a-credential-type-category)

## Identity-based connections in Functions

Triggers and bindings can use the identity too. `connection="SbConn"` is a **prefix** of app settings, with a **double underscore**:

| Service | App setting | Value |
|---|---|---|
| Service Bus, Event Hubs | `SbConn__fullyQualifiedNamespace` | `sb-ai.servicebus.windows.net` |
| Blob Storage | `StConn__blobServiceUri` | `https://stdocs.blob.core.windows.net` |
| Cosmos DB | `CosmosConn__accountEndpoint` | `https://cosmos-ai.documents.azure.com:443/` |

You need the setting **and** the role: receiving messages requires **Azure Service Bus Data Receiver**. For a user-assigned identity, add `SbConn__credential=managedidentity` and `SbConn__clientId=<client-id>`.[^](https://learn.microsoft.com/azure/azure-functions/manage-connections)

## Role assignments

### Authentication vs authorization

| | Question | Who answers | Typical failure |
|---|---|---|---|
| **Authentication** | who are you? | Microsoft Entra ID issues a token | **401** Unauthorized |
| **Authorization** | what may you do? | Azure RBAC checks role assignments | **403** Forbidden |

A valid token proves the identity and nothing more. With a 403, look for the missing role (or a network rule), not for a problem with the sign-in.

### Creating a role assignment

A role assignment is **principal + role + scope**[^](https://learn.microsoft.com/azure/role-based-access-control/overview#how-azure-rbac-works):

```bash
ID=$(az storage account show -n stdocs -g rg-ai --query id -o tsv)
az role assignment create --assignee <principal-id> \
  --role "Storage Blob Data Reader" --scope $ID
```

### Scopes and inheritance

```text
management group → subscription → resource group → resource
```

Permissions flow **down**. A role on a resource group covers every resource in it, **including ones added later**.[^](https://learn.microsoft.com/azure/role-based-access-control/scope-overview) Key Vault Secrets User on a resource group with three vaults reads all three, plus tomorrow's fourth.

### Control plane vs data plane

Role definitions separate **Actions** (manage the resource) from **DataActions** (use the data).[^](https://learn.microsoft.com/azure/role-based-access-control/role-definitions#control-and-data-actions)

| Role | Manage the account | Read blobs with Entra ID |
|---|---|---|
| Owner, Contributor | yes | **no** |
| Reader | view only | no |
| Storage Blob Data Reader | no | **yes** |

That is why an **Owner** gets 403 when reading a blob. For data access, look for "Data" in the role name. Owners can still list account keys, which is a good reason to disable shared key access.

### Least privilege

The rule is the **narrowest role at the narrowest scope**. An identity that sends to Service Bus and reads secrets from one vault gets **two built-in roles**, each on its own resource: Azure Service Bus Data Sender and Key Vault Secrets User. Assignments add up.[^](https://learn.microsoft.com/azure/role-based-access-control/overview#multiple-role-assignments) A custom role is for cases that no built-in role covers, and combining both permissions in one role would force a wider scope.

## Troubleshooting

### 403 right after assigning a role

Role assignments can take **up to 10 minutes** to propagate[^](https://learn.microsoft.com/azure/role-based-access-control/troubleshooting#symptom---role-assignment-changes-are-not-being-detected), and tokens issued earlier stay cached. Wait and retry with backoff, also in deployment scripts. Changes to **group membership** of a managed identity can take hours, because tokens are cached for around 24 hours[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/managed-identity-best-practice-recommendations#limitation-of-using-managed-identities-for-authorization); assign roles to the identity directly.

### Identity not found

A role assignment showing **"Identity not found"** and only an ID points to a principal that was **deleted**[^](https://learn.microsoft.com/azure/role-based-access-control/troubleshooting#symptom---role-assignments-with-identity-not-found), often a system-assigned identity whose app was recreated. The assignment is an orphan and safe to remove. Assign the role again to the new identity.

### Moving to another tenant

A managed identity lives in **one Entra tenant**. When a subscription is transferred to a different directory, its identities stop working and role assignments are deleted. **Recreate** the identities and roles after the transfer.[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/managed-identities-faq#will-managed-identities-be-recreated-automatically-if-i-move-a-subscription-to-another-directory) For the same reason, a managed identity cannot access resources in another tenant directly.[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/managed-identities-faq#can-i-use-a-managed-identity-to-access-a-resource-in-a-different-directorytenant)

## Tokens without an SDK

### Token audiences

A token is issued for **one resource**, its audience. Ask for the wrong one and the service answers 401.

| Service | Resource |
|---|---|
| Azure Storage | `https://storage.azure.com/` |
| Key Vault | `https://vault.azure.net` |
| Azure Resource Manager | `https://management.azure.com/` |
| Azure SQL | `https://database.windows.net/` |

SDK clients request the right audience for you. A token for ARM never opens a blob.

### The IMDS endpoint

On a **VM**, tokens come from the Instance Metadata Service, a non-routable address reachable only from inside the machine:

```bash
curl -H "Metadata: true" \
  "http://169.254.169.254/metadata/identity/oauth2/token?api-version=2018-02-01&resource=https://storage.azure.com/"
```

The **`Metadata: true`** header is mandatory.[^](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/how-to-use-vm-token#get-a-token-using-http) App Service, Functions and Container Apps use a different endpoint, given by the `IDENTITY_ENDPOINT` and `IDENTITY_HEADER` environment variables.[^](https://learn.microsoft.com/azure/app-service/overview-managed-identity#rest-endpoint-reference) `ManagedIdentityCredential` detects which one to call.

## Workload identity federation

Code running **outside Azure**, such as GitHub Actions, cannot have a managed identity attached. Instead of storing a client secret, tell Entra ID to **trust tokens from that platform**[^](https://learn.microsoft.com/entra/workload-id/workload-identity-federation):

- issuer: `https://token.actions.githubusercontent.com`
- subject: `repo:contoso/rag-api:ref:refs/heads/main`

```yaml
permissions:
  id-token: write
  contents: read
steps:
  - uses: azure/login@v2
    with:
      client-id: ${{ vars.AZURE_CLIENT_ID }}
      tenant-id: ${{ vars.AZURE_TENANT_ID }}
      subscription-id: ${{ vars.AZURE_SUBSCRIPTION_ID }}
```

GitHub issues a short-lived OIDC token, Azure exchanges it for an access token, and nothing secret is stored. The three IDs are not secrets. AKS workload identity works the same way, with the cluster as the issuer: see [the AKS article](#/article/aks/workload-identity).

## Exam traps

- "Apps are recreated often" or "roles before the app exists" → **user-assigned**.
- "Two identities, wrong one used" → `AZURE_CLIENT_ID`.
- "Owner gets 403 on blobs" → data role missing.
- "403 for a few minutes" → propagation.
- "First ACR pull fails" → user-assigned identity with AcrPull created beforehand.
- "No secrets in GitHub" → federated credential.
- "Functions without a connection string" → `__fullyQualifiedNamespace` **and** a data role.

Further reading: [managed identities overview](https://learn.microsoft.com/entra/identity/managed-identities-azure-resources/overview), [credential chains in Python](https://learn.microsoft.com/azure/developer/python/sdk/authentication/credential-chains), [troubleshoot Azure RBAC](https://learn.microsoft.com/azure/role-based-access-control/troubleshooting), [workload identity federation](https://learn.microsoft.com/entra/workload-id/workload-identity-federation).
