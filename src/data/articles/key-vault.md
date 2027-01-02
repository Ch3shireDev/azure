# Azure Key Vault for AI-200: survival course

> As of December 2026. Key Vault stores secrets, keys and certificates. The exam checks that you pick the smallest role, know what purge protection really forbids, and can rotate a secret without an outage.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Vault URI | `https://<name>.vault.azure.net` | data plane endpoint |
| Secret / key / certificate | the three object types | an API key is a **secret** |
| Azure RBAC | recommended permission model | default for new vaults |
| Key Vault Secrets User | reads secret values | the app's role |
| Soft delete | 7-90 days to recover | always on for new vaults |
| Purge protection | nobody can purge early | optional, **irreversible** |
| Version | every change creates a new one | versionless URI = latest |
| `AuditEvent` | who did what | needs a diagnostic setting |

## Vaults, planes and the vault URI

Key Vault has two planes:

| | Control plane | Data plane |
|---|---|---|
| Endpoint | `management.azure.com` | `https://kv-ai.vault.azure.net` |
| Operations | create the vault, firewall, settings | read and write secrets, keys, certificates |
| Roles | Contributor, Key Vault Contributor | Key Vault Secrets User, Officer... |

A control plane role does not let you read secrets[^](https://learn.microsoft.com/azure/key-vault/general/rbac-guide#key-vault-access-model-overview), and a data plane role does not let you change the vault. Vault names are globally unique, 3 to 24 characters.[^](https://learn.microsoft.com/azure/key-vault/general/about-keys-secrets-certificates#object-identifiers)

## Secrets, keys and certificates

| Type | Use it for | What you get back |
|---|---|---|
| **Secret** | API keys, passwords, connection strings (up to 25 KB[^](https://learn.microsoft.com/azure/key-vault/secrets/about-secrets)) | the value itself |
| **Key** | encrypting, signing, customer-managed keys | results only; the private key **never leaves** |
| **Certificate** | TLS certificates with managed renewal | certificate, backed by a key and a secret |

An app that must *read* an Azure OpenAI API key needs a **secret**. A key object would never return the value. The Premium tier adds HSM-protected keys.

## Access control

### Data plane roles

| Role | Allows |
|---|---|
| Key Vault Administrator | everything on the data plane |
| Key Vault Secrets Officer | create, change and delete secrets |
| **Key Vault Secrets User** | **read secret values** |
| Key Vault Crypto Officer / Crypto User | manage keys / use keys |
| Key Vault Certificates Officer | manage certificates |
| Key Vault Reader | metadata only, **no values** |
| Key Vault Data Access Administrator | manage who has the roles above |

An app that only reads secrets gets **Key Vault Secrets User**, normally at vault scope[^](https://learn.microsoft.com/azure/key-vault/general/rbac-guide#azure-built-in-roles-for-key-vault-data-plane-operations). *Reader* sounds right but cannot read values, and *Contributor* is control plane only. Use one vault per application, per environment.[^](https://learn.microsoft.com/azure/key-vault/general/rbac-guide#best-practices-for-individual-keys-secrets-and-certificates-role-assignments)

### Azure RBAC vs access policies

| | Azure RBAC | Access policies (legacy) |
|---|---|---|
| Scope | vault or a **single object** | whole vault only |
| Who can grant access | Owner, User Access Administrator, Key Vault Data Access Administrator | anyone who can **write the vault resource** |
| PIM, central management | yes | no |

Since API version 2026-02-01, Azure RBAC is the default for newly created vaults.[^](https://learn.microsoft.com/azure/key-vault/general/rbac-access-policy)

### The Contributor escalation problem

In a vault with **access policies**, the policies are a property of the vault itself. A user with **Key Vault Contributor** has no access to secrets at first, but can **add a policy for themselves** and then read everything. Under Azure RBAC, Contributor cannot create role assignments, so this path is closed. It is the main argument for RBAC.[^](https://learn.microsoft.com/azure/key-vault/general/rbac-access-policy)

## Soft delete and purge protection

### Soft delete

Deleted vaults and objects stay **recoverable** for a retention period of **7 to 90 days** (default 90). It is on for every new vault and cannot be turned off. The retention period is set **at creation** and cannot be changed later.[^](https://learn.microsoft.com/azure/key-vault/general/soft-delete-overview#soft-delete-behavior)

### Purge protection

Without it, someone with purge permission can permanently delete an object during the retention period. With **purge protection** enabled, **nobody can**, not even a subscription owner. It is optional, off by default, and **cannot be disabled** once enabled.[^](https://learn.microsoft.com/azure/key-vault/general/soft-delete-overview#purge-protection) Services that use customer-managed keys often require it.

```bash
az keyvault create -n kv-ai -g rg-ai --retention-days 90 --enable-purge-protection true
```

A resource lock or a deny policy does not give the same guarantee, because an owner can remove it.

### Recovering a deleted secret

A soft-deleted object **blocks its name**, so creating a secret with the same name returns a conflict.[^](https://learn.microsoft.com/azure/key-vault/general/key-vault-recovery) Your options:

```bash
az keyvault secret recover --vault-name kv-ai --name OpenAIKey   # bring it back
az keyvault secret purge   --vault-name kv-ai --name OpenAIKey   # only without purge protection
```

With purge protection, only recovery (or waiting) remains. After recovering, just add a new version with the new value. The same applies to the vault's name.

## Versions and references

Every `set` creates a new, immutable **version**[^](https://learn.microsoft.com/azure/key-vault/general/about-keys-secrets-certificates#objects-identifiers-and-versioning):

```text
https://kv-ai.vault.azure.net/secrets/openai-key             # latest version
https://kv-ai.vault.azure.net/secrets/openai-key/7f3c1a...   # pinned to one version
```

- **Versionless** URI: the app follows rotation.
- **Versioned** URI: reproducible, but the app keeps the **old value** after rotation. If "the app still gets the old password", look for a version in the URI.

App Service and Functions refresh versionless references within 24 hours, Container Apps within about 30 minutes.[^](https://learn.microsoft.com/azure/app-service/app-service-key-vault-references#rotation)[^](https://learn.microsoft.com/azure/container-apps/manage-secrets#key-vault-secret-uri-and-secret-rotation) In your own code it depends on how long you cache.

### Deployment order for apps that use secrets

An app should find its secrets ready on the first run. For App Service and Functions with Key Vault references:

1. create the app,
2. enable its **managed identity**,
3. grant the identity **Key Vault Secrets User**,
4. add the app setting with `@Microsoft.KeyVault(...)`,
5. deploy the code.

Each step needs the previous one. Role assignments can take up to 10 minutes to apply[^](https://learn.microsoft.com/azure/role-based-access-control/troubleshooting#symptom---role-assignment-changes-are-not-being-detected), so allow for a delay after step 3. A **user-assigned** identity can get its role before the app exists.

## Reading secrets from Python

```python
from azure.identity import DefaultAzureCredential
from azure.keyvault.secrets import SecretClient

client = SecretClient("https://kv-ai.vault.azure.net", DefaultAzureCredential())
key = client.get_secret("OpenAIKey").value
```

`get_secret` returns an object, and the text is in **`.value`**.[^](https://learn.microsoft.com/azure/key-vault/secrets/quick-create-python) There are separate packages for each type: `azure-keyvault-secrets`, `azure-keyvault-keys`, `azure-keyvault-certificates`.

### Secrets from the command line

`az keyvault secret show -n OpenAIKey --vault-name kv-ai --query value -o tsv` prints the value.[^](https://learn.microsoft.com/cli/azure/keyvault/secret#az-keyvault-secret-show) `list` shows only names and attributes, and `recover` brings back a deleted secret.

### Caching and throttling

A vault allows **4,000 transactions such as secret reads per 10 seconds** per region, shared by all its clients.[^](https://learn.microsoft.com/azure/key-vault/general/service-limits#secrets-managed-storage-account-keys-and-vault-transactions) Calling `get_secret` on every request ends in **HTTP 429**. Read secrets at startup, **cache** them in memory and refresh periodically. Back off exponentially on 429.[^](https://learn.microsoft.com/azure/key-vault/general/overview-throttling#how-to-throttle-your-app-in-response-to-service-limits) A Premium vault does not raise this limit for secrets.

## Rotation

### Expiration dates and near-expiry events

```bash
az keyvault secret set --vault-name kv-ai --name OpenAIKey \
  --value "$NEW" --expires 2027-03-01T00:00:00Z
```

Key Vault publishes `SecretNearExpiry` to Event Grid **30 days** before expiry and `SecretExpired` at expiry.[^](https://learn.microsoft.com/azure/event-grid/event-schema-key-vault#available-event-types) Both need an **expiration date** on the secret. An expired secret is not deleted or replaced automatically.[^](https://learn.microsoft.com/azure/key-vault/secrets/about-secrets#date-time-controlled-operations)

### Rotating keys automatically

**Keys** have built-in rotation: a **rotation policy** with a *rotate* action, for example every 90 days (`az keyvault key rotation-policy update`).[^](https://learn.microsoft.com/azure/key-vault/keys/how-to-configure-key-rotation) Services that reference the key without a version pick up the new one.

**Secrets** have no such policy, because Key Vault does not know how to change the password in the other system. The pattern: `SecretNearExpiry` → Event Grid → Function → new credential → new secret version.[^](https://learn.microsoft.com/azure/key-vault/secrets/tutorial-rotation)

To get a new version **now**, run `az keyvault key rotate`.[^](https://learn.microsoft.com/cli/azure/keyvault/key#az-keyvault-key-rotate) `rotation-policy update` only changes the schedule.

### Two credentials for zero downtime

With a single password, changing it in the database breaks every instance that still has the old one cached. Use **two valid credentials** and alternate[^](https://learn.microsoft.com/azure/key-vault/secrets/tutorial-rotation-dual):

1. The app uses credential A. Rotate **B**, the inactive one.
2. Store B as the new secret version.
3. Instances move to B as they refresh, while **A keeps working**.
4. Next time, rotate A.

Storage account keys (`key1`, `key2`) exist for exactly this.

## Network security

### Firewall and trusted services

By default the vault accepts traffic from any network (callers still need a token). With the firewall on, allow specific subnets, IP ranges, private endpoints or **trusted Microsoft services**. That list covers only certain services, and the bypass replaces the network rule, **not the permissions**.[^](https://learn.microsoft.com/azure/key-vault/general/network-security#key-vault-firewall-enabled-trusted-services-only)

App Service Key Vault references through a restricted vault need VNet integration, with the app's traffic **routed through the VNet**, and that subnet allowed on the vault. The app's outbound public IPs are not reliable.[^](https://learn.microsoft.com/azure/app-service/app-service-key-vault-references#access-network-restricted-vaults)

### Private endpoints and DNS

A private endpoint gives the vault a private IP, but clients still use the public name. DNS must translate it:

```text
kv-ai.vault.azure.net → kv-ai.privatelink.vaultcore.azure.net → 10.0.1.5
```

Create the **`privatelink.vaultcore.azure.net`** private DNS zone and **link it to the VNet**.[^](https://learn.microsoft.com/azure/key-vault/general/private-link-service) If the name still resolves to a public IP, the zone or its link is missing. Do not change the URL in the app, because the TLS certificate would no longer match.

## Auditing

To learn **who read which secret and when**, create a **diagnostic setting** that sends the **`AuditEvent`** category to Log Analytics[^](https://learn.microsoft.com/azure/key-vault/general/logging):

```kusto
AzureDiagnostics
| where ResourceProvider == "MICROSOFT.KEYVAULT" and OperationName == "SecretGet"
| project TimeGenerated, CallerIPAddress, requestUri_s, ResultSignature
```

The Azure Activity Log covers the control plane only, such as creating the vault, and never shows secret reads.

## Backup and restore

```bash
az keyvault secret backup  --vault-name kv-weu --name DbPassword --file db.bak
az keyvault secret restore --vault-name kv-neu --file db.bak
```

The backup is an encrypted blob with **all versions** of one object. It can be restored only within the **same subscription and Azure geography**[^](https://learn.microsoft.com/azure/key-vault/general/backup#design-considerations) (West Europe to North Europe works), to a vault that does not already have an object with that name. There is no "export the whole vault".

## Exam traps

- "Read secret values only" → **Key Vault Secrets User**. Not Reader, not Contributor.
- "Not even an owner can delete it" → purge protection.
- "Name conflict with a deleted secret" → recover (or purge, if allowed).
- "Old value after rotation" → versioned URI or a cache.
- "429 under load" → cache, not a bigger tier.
- "Rotate a **key**" → rotation policy. "Rotate a **secret**" → Event Grid + Function.
- "Private endpoint but the name resolves to a public IP" → private DNS zone link.

Further reading: [RBAC guide](https://learn.microsoft.com/azure/key-vault/general/rbac-guide), [soft delete](https://learn.microsoft.com/azure/key-vault/general/soft-delete-overview), [service limits](https://learn.microsoft.com/azure/key-vault/general/service-limits), [network security](https://learn.microsoft.com/azure/key-vault/general/network-security), [rotation tutorial](https://learn.microsoft.com/azure/key-vault/secrets/tutorial-rotation).
