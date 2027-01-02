# Azure App Configuration for AI-200: survival course

> As of December 2026. App Configuration is a central store for **non-secret** settings and **feature flags**. The exam focuses on labels, the sentinel key, Key Vault references and the targeting filter.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Key-value | the basic setting | identified by **key + label** |
| Label | a variant of a key | `dev`, `test`, `prod`; no label = default |
| Provider | client library that loads settings | selectors, refresh, Key Vault resolution |
| Sentinel key | one watched key | changed last, triggers a full reload |
| Feature flag | on/off switch with filters | prefix `.appconfig.featureflag/` |
| Key Vault reference | pointer to a secret | resolved by the **app's** identity |
| Snapshot | immutable set of settings | safe release and rollback |
| Data Reader | read-only data role | the app's role |

## What App Configuration is for

Ten services sharing model names, timeouts and switches need **one place** to manage them, with values per environment and updates **without redeploying**. That is App Configuration.

| Service | Use it for |
|---|---|
| **App Configuration** | shared non-secret settings, feature flags |
| **Key Vault** | secrets, keys, certificates |
| App settings of one app | values used by that app only |

The two services work together: App Configuration holds a *reference*, and Key Vault holds the secret.[^](https://learn.microsoft.com/azure/azure-app-configuration/faq#how-is-app-configuration-different-from-azure-key-vault)

| | Free | Developer | Standard | Premium |
|---|---|---|---|---|
| Requests | 1,000 per day | 6,000 per hour | 30,000 per hour | no quota |
| Change history | 7 days | 7 days | 30 days | 30 days |
| Geo-replication | no | no | yes | yes |
| Private Link | no | yes | yes | yes |

Source: App Configuration tiers[^](https://learn.microsoft.com/azure/azure-app-configuration/faq#which-app-configuration-tier-should-i-use).

## Keys and labels

### Key naming and filters

Keys are flat strings. Separators such as `:` create a hierarchy **by convention** only:

```text
RagApi:Search:TopK
RagApi:Search:MinScore
Billing:Currency
```

`*`, `,` and `\` are reserved in queries, so don't use them as separators.[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-key-value#keys)

Load one application's settings with a **key filter**: `RagApi:*`. The wildcard works as a prefix match.[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-key-value#query-key-values) Providers can also trim the prefix, so the app sees `Search:TopK`.[^](https://learn.microsoft.com/azure/azure-app-configuration/howto-best-practices#key-groupings)

### Labels per environment

The same key can have several values, one per **label**. One key `RagApi:ChunkSize` with labels `dev`, `test` and `prod` is the recommended model for environments in a shared store.[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-key-value#label-keys) Putting the environment in the key name (`prod:RagApi:ChunkSize`) forces every app to build key names in code.

### The null label

A key-value created without a label has the **null label**. A **provider** that gets no label filter loads **only the null-label values**, not all labels and not the newest one[^](https://learn.microsoft.com/azure/azure-app-configuration/reference-python-provider). (The REST API works the other way round: a query without a label matches every label[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-key-value#query-key-values).) In CLI and SDK filters the null label is written `\0`.

### Defaults with overrides

Put shared defaults under the null label and only the differences under `prod`. Load both, **the more specific one last**:

```python
from azure.appconfiguration.provider import load, SettingSelector
from azure.identity import DefaultAzureCredential

config = load(
    endpoint=endpoint, credential=DefaultAzureCredential(),
    selects=[
        SettingSelector(key_filter="RagApi:*", label_filter="\0"),     # defaults
        SettingSelector(key_filter="RagApi:*", label_filter="prod"),   # overrides
    ],
)
```

For duplicate keys the **last selector wins**.[^](https://learn.microsoft.com/azure/azure-app-configuration/howto-best-practices#key-value-compositions) In the opposite order, defaults would overwrite production values.

## The Python provider

| Package | Level | Use it for |
|---|---|---|
| **`azure-appconfiguration-provider`** | high | `load()` returns a dictionary-like object, with selectors, refresh and Key Vault references[^](https://learn.microsoft.com/azure/azure-app-configuration/reference-python-provider) |
| `azure-appconfiguration` | low | reading and writing single key-values, for tools and scripts |

Applications almost always want the **provider**. To read one known setting, for example in a script, the low-level client is enough:

```python
from azure.appconfiguration import AzureAppConfigurationClient
from azure.identity import DefaultAzureCredential

client = AzureAppConfigurationClient(base_url=endpoint, credential=DefaultAzureCredential())
setting = client.get_configuration_setting(key="RagApi:Search:TopK", label="prod")
print(setting.value)
```

This client does not resolve Key Vault references: you get the reference, not the secret.

## Dynamic refresh

### The sentinel key

If an administrator changes several related settings one by one, a polling app can load a half-changed set. The **sentinel key** fixes it:

1. Register **one** key for refresh, for example `Sentinel`.
2. Change all the other settings.
3. Change `Sentinel` **last**.
4. Clients notice the change and reload **everything** at once.[^](https://learn.microsoft.com/azure/azure-app-configuration/howto-best-practices#monitoring-a-sentinel-key)

```python
from azure.appconfiguration.provider import load, WatchKey

config = load(endpoint=endpoint, credential=cred,
              refresh_on=[WatchKey("Sentinel")], refresh_interval=60)

config.refresh()   # call it regularly, for example once per request
```

In .NET the equivalent is `Register("Sentinel", refreshAll: true)`. The .NET, JavaScript and Go providers can also watch **all selected keys** (`RegisterAll()` in .NET). The Python provider cannot, so there the sentinel is the way to go.[^](https://learn.microsoft.com/azure/azure-app-configuration/howto-best-practices#monitoring-all-selected-keys)

### Why one key is enough

- **Consistency**: related settings switch together.
- **Fewer requests**: each instance checks one key per interval instead of forty.

The sentinel has no special type. It is an ordinary key-value whose only job is to change.

### Refresh interval

Refresh is **pull-based**. `refresh()` contacts the store only after the **refresh interval** has passed, **30 seconds by default**.[^](https://learn.microsoft.com/azure/azure-app-configuration/enable-dynamic-configuration-python) That is why a change shows up with a delay. If nobody calls `refresh()`, nothing is refreshed at all. A shorter interval means more requests.

### Push refresh with Event Grid

Hundreds of instances polling for rare changes burn the request quota and get **HTTP 429**. Subscribe to App Configuration events in **Event Grid** (`Microsoft.AppConfiguration.KeyValueModified`, `KeyValueDeleted`) and refresh **only when something changed**.[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-app-configuration-event) A longer interval alone reduces requests too, but makes updates slower.

## Feature flags

### How flags are stored

A feature flag is an ordinary key-value with the reserved prefix **`.appconfig.featureflag/`** and a JSON value containing `id`, `enabled` and `conditions.client_filters`. The **Feature Management** libraries evaluate it, which is where filters actually run.[^](https://learn.microsoft.com/azure/azure-app-configuration/feature-management-overview)

### Feature filters

| Filter | Decides by | Same result for the same user? |
|---|---|---|
| **Targeting** | users, groups, rollout percentage | **yes** |
| Time window | start and end time | yes, for everyone |
| Percentage | random draw on every evaluation | **no** |

### Gradual rollout with targeting

"Enable for beta testers **plus** 10% of everyone else, and keep it consistent per user" is the **targeting filter**:

```json
{
  "name": "Microsoft.Targeting",
  "parameters": {
    "Audience": {
      "Groups": [{ "Name": "beta-testers", "RolloutPercentage": 100 }],
      "DefaultRolloutPercentage": 10
    }
  }
}
```

Membership is computed from the **user ID**, so the same user always lands on the same side.[^](https://learn.microsoft.com/azure/azure-app-configuration/howto-targetingfilter) The app must supply a targeting context with user ID and groups. The Percentage filter would let a user flip between versions on each request. **Variant feature flags** extend the idea with several values for A/B tests.

## Key Vault references

### Which identity reads the secret

App Configuration **never reads the secret**. The provider in your app receives the reference and calls Key Vault **itself**:

```text
app → App Configuration : gets { "uri": "https://kv-ai.vault.azure.net/secrets/OpenAIKey" }
app → Key Vault         : gets the secret value, with the app's identity
```

The two services never talk to each other directly[^](https://learn.microsoft.com/azure/azure-app-configuration/use-key-vault-references-dotnet-core).

So the **app's identity** needs two roles: **App Configuration Data Reader** on the store and **Key Vault Secrets User** on the vault. Giving the store's identity access to the vault does not help. In Python, pass `keyvault_credential`; in .NET, call `ConfigureKeyVault`.

### Reference content type

A reference is recognized by its **content type**:

```text
application/vnd.microsoft.appconfig.keyvaultref+json;charset=utf-8
```

If the app receives raw JSON instead of the secret, the key-value was created as plain text without that content type. Create references with the dedicated command:

```bash
az appconfig kv set-keyvault -n appcs-ai --key RagApi:OpenAIKey \
  --secret-identifier https://kv-ai.vault.azure.net/secrets/OpenAIKey
```

## Security

### Data roles

| Role | Allows |
|---|---|
| **App Configuration Data Reader** | read key-values |
| App Configuration Data Owner | read, write, delete key-values |
| Contributor | manage the resource, and read its access keys |

Source: built-in roles[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-enable-rbac#azure-built-in-roles-for-azure-app-configuration).

### Disabling access keys

A leaked connection string works from anywhere. Move clients to Entra ID, then turn keys off[^](https://learn.microsoft.com/azure/azure-app-configuration/howto-disable-access-key-authentication):

```bash
az appconfig update -n appcs-ai -g rg-ai --disable-local-auth true
```

Regenerating keys only replaces one shared secret with another. A private endpoint limits the network but leaves keys valid.

## Snapshots and restore

### Snapshots

A **snapshot** is a named, **immutable** set of key-values captured with filters. A release references a snapshot name, and rolling back means pointing to the previous name. You can archive and recover a snapshot, but never edit one.[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-snapshots#snapshot-operations) Labels such as `v1.2` do not give the same guarantee, because labeled values can still change.

### Point-in-time restore

App Configuration keeps the history of every change: **7 days** on Free and Developer, **30 days** on Standard and Premium. After a bad script[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-point-time-snapshot):

```bash
az appconfig revision list -n appcs-ai --key "RagApi:*"
az appconfig kv restore    -n appcs-ai --datetime "2026-12-20T09:00:00Z" --key "RagApi:*"
```

Snapshots are for **planned** releases. Restore is for **accidents**. Soft delete protects a deleted *store*, not overwritten values.

## Geo-replication

Available in **Standard and Premium**. Add **replicas** in other regions, each with its own endpoint and quota.[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-geo-replication) You can write to any replica, and changes synchronize with eventual consistency.[^](https://learn.microsoft.com/azure/azure-app-configuration/concept-geo-replication) The provider **discovers replicas automatically** and fails over when one is unavailable.[^](https://learn.microsoft.com/azure/azure-app-configuration/howto-geo-replication) Two separate stores with an export/import script would drift apart.

## Exam traps

- "No label filter" → null label only.
- "Partially updated configuration" → sentinel key.
- "The change takes 30 seconds" → refresh interval.
- "403 from Key Vault, the store's identity has access" → the **app's** identity needs it.
- "The app gets a JSON string" → missing content type.
- "10% of users, consistently" → targeting, not percentage.
- "Immutable configuration per release" → snapshot. "Undo an accident" → `kv restore`.

Further reading: [keys and labels](https://learn.microsoft.com/azure/azure-app-configuration/concept-key-value), [best practices](https://learn.microsoft.com/azure/azure-app-configuration/howto-best-practices), [dynamic configuration in Python](https://learn.microsoft.com/azure/azure-app-configuration/enable-dynamic-configuration-python), [feature management](https://learn.microsoft.com/azure/azure-app-configuration/concept-feature-management), [snapshots](https://learn.microsoft.com/azure/azure-app-configuration/concept-snapshots).
