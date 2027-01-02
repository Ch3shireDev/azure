# Cosmos DB for AI-200: survival course

Cosmos DB is a globally distributed NoSQL database where almost every decision comes down to two questions: what is the partition key, and how many RUs does it cost. Remember just that sentence and you will pass half of the Cosmos questions. The other half is consistency levels and the change feed.

## Resource model and APIs

The hierarchy is rigid, and the exam likes to ask at which level something is set.

| Level | SQL Server equivalent | What you set here |
|---|---|---|
| Account | Server | Regions, multi-region writes, **default consistency level**, API, capacity mode (provisioned vs serverless), backup |
| Database | Database | Optionally **shared throughput** (RUs shared by containers) |
| Container | Table (but schemaless) | **Partition key** (immutable!), dedicated throughput, indexing policy, TTL, unique keys, stored procedures/triggers/UDFs, vector policy |
| Item | Row | A JSON document; required `id` (unique within a logical partition), plus system fields `_rid`, `_etag`, `_ts`, `_self`[^](https://learn.microsoft.com/azure/cosmos-db/resource-model#properties-of-an-item) |

The account has one endpoint, `https://<account>.documents.azure.com:443/`. An item is identified by the pair **(id, partition key value)**, not by `id` alone. Two items can share the same `id` in different logical partitions[^](https://learn.microsoft.com/azure/cosmos-db/resource-model#properties-of-an-item), which is the source of many cheerful bugs.

**APIs.** One account = one API, chosen at creation and impossible to change.

| API | When | Exam notes |
|---|---|---|
| **NoSQL** (formerly SQL/Core) | New apps, the default choice | The only one with full support for new features (change feed processor, vector search, integrated cache).[^](https://learn.microsoft.com/azure/cosmos-db/overview#azure-cosmos-db-vs-azure-documentdb) SQL-style queries over JSON. |
| MongoDB | Migrating an existing Mongo app | Mongo wire protocol, existing drivers work |
| Apache Cassandra | Migrating from Cassandra | CQL |
| Apache Gremlin | Graphs | Gremlin traversals |
| Table | Migrating from Azure Table Storage | Better SLA and global distribution than Table Storage |
| PostgreSQL | Relational, distributed (Citus) | On a retirement path, not recommended for new projects[^](https://learn.microsoft.com/azure/cosmos-db/postgresql/introduction) |

Exam rule: "a new application" or "the most features" → NoSQL. "No code changes, we have an app on X" → the API compatible with X.

## Partition keys and partitions

The partition key is a document field (e.g. `/userId`) that Cosmos uses to slice the data. You choose it when creating the container and **you cannot change it later**: changing it means a new container and a data migration.[^](https://learn.microsoft.com/azure/cosmos-db/partitioning#choose-a-partition-key) It is the one decision in Cosmos that no slider in the portal can fix.

- **Logical partition** = all items with the same partition key value. Limit: **20 GB** per logical partition.[^](https://learn.microsoft.com/azure/cosmos-db/partitioning#logical-partitions) Transactions (stored procedures, transactional batch) only work within one logical partition.[^](https://learn.microsoft.com/azure/cosmos-db/stored-procedures-triggers-udfs#scope-of-a-transaction)
- **Physical partition** = what Cosmos actually keeps on machines. Up to **50 GB** of data and **10,000 RU/s** per physical partition.[^](https://learn.microsoft.com/azure/cosmos-db/partitioning#physical-partitions) One physical partition holds many logical ones. Cosmos manages them; you have no influence beyond choosing a good key.
- RU/s are split evenly across physical partitions.[^](https://learn.microsoft.com/azure/cosmos-db/partitioning#physical-partitions) A container with 30,000 RU/s and 3 physical partitions gives each 10,000. If one gets all the traffic, you have a **hot partition**: 429s while 20,000 RU/s are formally unused.

A good partition key:

1. Has **high cardinality** (many distinct values): `userId`, `deviceId`, `orderId`.
2. **Spreads** writes and storage evenly.
3. **Appears in the filter of the most frequent queries**, so they are single-partition[^](https://learn.microsoft.com/azure/cosmos-db/partitioning#choose-a-partition-key).

Bad keys[^](https://learn.microsoft.com/azure/cosmos-db/partitioning#using-low-cardinality-fields) the exam offers as distractors: `country` (few values, one country eats all the traffic), `isActive` (two values, congratulations), `createdDate` in a write-heavy workload (all of today's writes land in one partition).

A **synthetic key** concatenates fields (`tenantId-userId`) or appends a random suffix when no single field is good enough.[^](https://learn.microsoft.com/azure/cosmos-db/synthetic-partition-keys) **Hierarchical partition keys** (up to 3 levels, e.g. `/tenantId` → `/userId` → `/sessionId`) get around the 20 GB limit for large tenants and allow queries targeted by a key prefix.[^](https://learn.microsoft.com/azure/cosmos-db/hierarchical-partition-keys)

Special case: a small, read-heavy container. Partitioning by `id` is fine there, because point reads hit one partition anyway.[^](https://learn.microsoft.com/azure/cosmos-db/partitioning#using-id-as-the-partition-key-for-general-purpose-workloads)

## Request units and billing models

The RU (Request Unit) is Cosmos currency: the normalized CPU, IO and memory cost of one operation. Reference point: **a point read of a 1 KB item by `id` + partition key = 1 RU**.[^](https://learn.microsoft.com/azure/cosmos-db/optimize-cost-reads-writes#point-reads) Writing 1 KB costs about 5 RUs[^](https://learn.microsoft.com/azure/cosmos-db/optimize-cost-reads-writes#optimize-writes), and a query costs as much as it churns through. Every response reports the cost in the `x-ms-request-charge` header.[^](https://learn.microsoft.com/azure/cosmos-db/optimize-cost-reads-writes#measure-the-ru-charge-of-a-request)

What raises the cost: bigger items, more indexed fields (on writes), cross-partition queries, no index on the filter, stronger consistency (Strong and Bounded Staleness reads cost **2× RUs**, because they read from two replicas).[^](https://learn.microsoft.com/azure/cosmos-db/consistency-levels#consistency-levels-and-throughput)

When you exceed your allocation, you get **HTTP 429 Too Many Requests** with an `x-ms-retry-after-ms` header. The SDK retries on its own (typically up to nine times[^](https://learn.microsoft.com/azure/cosmos-db/troubleshoot-request-rate-too-large#request-rate-is-large)), so you only see 429s in your code when things are really bad.

| Mode | How it works | You pay for | Exam use |
|---|---|---|---|
| **Provisioned (manual)** | Fixed RU/s, minimum 400 RU/s per container[^](https://learn.microsoft.com/azure/cosmos-db/concepts-limits#minimum-throughput-limits) | Reserved RU/s every hour, used or not | Predictable, steady traffic |
| **Autoscale** | You set a maximum (Tmax); it scales from **10% of Tmax to Tmax**[^](https://learn.microsoft.com/azure/cosmos-db/provision-throughput-autoscale#how-autoscale-throughput-works) | The highest RU/s reached in each hour (about 1.5× the manual rate per RU) | Variable, spiky traffic; production you don't want to babysit |
| **Serverless** | No allocation, pay per RU consumed | RUs actually consumed + storage | Dev/test, small and sporadic traffic, prototypes. Single region[^](https://learn.microsoft.com/azure/cosmos-db/serverless#use-serverless-resources) |

You set provisioned throughput on a **container** (dedicated, guaranteed) or on a **database** (shared: containers share a pool and fight over it like siblings over a remote).[^](https://learn.microsoft.com/azure/cosmos-db/set-throughput) Serverless is chosen at the **account** level, not per container. Free tier: the first 1,000 RU/s and 25 GB free, one account per subscription.[^](https://learn.microsoft.com/azure/cosmos-db/free-tier)

## Consistency levels

Consistency is a trade-off: the stronger the guarantee, the higher the latency, the read cost and the lower the availability. You set the default level on the **account**, and the default is **Session**. With the classic `ConsistencyLevel` setting, a client (SDK) or a single request can only **weaken** it[^](https://learn.microsoft.com/azure/cosmos-db/how-to-manage-consistency#override-the-default-consistency-level). The exam expects that rule. (A newer option in the .NET and Java SDKs, `ReadConsistencyStrategy`, can also request stronger reads, but it is in preview[^](https://learn.microsoft.com/azure/cosmos-db/how-to-manage-consistency#use-read-consistency-strategy).)

Order from strongest to weakest, to learn by heart: **Strong → Bounded Staleness → Session → Consistent Prefix → Eventual**.

| Level | Guarantee in one sentence | Example the exam likes | Read cost |
|---|---|---|---|
| **Strong** | A read always sees the latest committed write (linearizability). | A bank balance, stock levels when selling the last item. **Not available with multi-region writes.**[^](https://learn.microsoft.com/azure/cosmos-db/multi-region-writes#best-practices-for-multi-region-writes) | 2× RU |
| **Bounded Staleness** | A read may lag by at most **K versions or T time** (whichever comes first); order is preserved.[^](https://learn.microsoft.com/azure/cosmos-db/consistency-levels#bounded-staleness-consistency) | A global app that accepts lag but needs a hard upper bound: a leaderboard, quotes delayed by at most 5 seconds. | 2× RU |
| **Session** | Within one session (session token): read-your-own-writes, monotonic reads, monotonic writes. Others see it later.[^](https://learn.microsoft.com/azure/cosmos-db/consistency-levels#session-consistency) | A shopping cart, a user profile: I must see my change immediately; the rest of the world does not care. **The default, most often the right answer.** | 1× RU |
| **Consistent Prefix** | You may see stale data, but never writes out of order (A, B, C, never A, C).[^](https://learn.microsoft.com/azure/cosmos-db/consistency-levels#consistent-prefix-consistency) | A social feed or chat: a comment never appears before the post it replies to. | 1× RU |
| **Eventual** | No ordering guarantee; it converges eventually. Cheapest and fastest.[^](https://learn.microsoft.com/azure/cosmos-db/consistency-levels#eventual-consistency) | Like counters, view counts, product reviews, where nobody cares whether it says 1023 or 1027. | 1× RU |

How to solve scenario questions:

1. "Must always return the latest data" → Strong.
2. "Lag is acceptable, but no more than X" → Bounded Staleness.
3. "The user must see their own changes" → Session.
4. "Order matters, freshness doesn't" → Consistent Prefix.
5. "Lowest cost / highest throughput, order irrelevant" → Eventual.
6. "Make one query stronger than the default" → change the account default; `ConsistencyLevel` on a request only weakens it.

Session only works when the client passes the session token. A single `CosmosClient` (singleton) does it automatically.[^](https://learn.microsoft.com/azure/cosmos-db/how-to-manage-consistency#utilize-session-tokens) If you create a new client per request across app instances, read-your-own-writes falls apart and Session behaves like Eventual.

## Indexing policy and query cost

By default Cosmos indexes **everything** (`/*`, range index, `consistent` mode). Convenient for queries, expensive for writes: every indexed field adds to the write RU cost.[^](https://learn.microsoft.com/azure/cosmos-db/index-policy#including-and-excluding-property-paths) The optimization for write-heavy workloads is to exclude fields you never filter on.

```json
{
  "indexingMode": "consistent",
  "includedPaths": [ { "path": "/userId/?" }, { "path": "/createdAt/?" } ],
  "excludedPaths": [ { "path": "/*" } ],
  "compositeIndexes": [
    [ { "path": "/userId", "order": "ascending" }, { "path": "/createdAt", "order": "descending" } ]
  ]
}
```

- **Modes:** `consistent` (index updated synchronously with the write) or `none` (no index; only sensible as a pure key-value store or during a bulk import). `lazy` can return incomplete query results; don't pick it.[^](https://learn.microsoft.com/azure/cosmos-db/index-policy#indexing-mode)
- **`/?`** means the scalar value at the path; **`/*`** means everything under it. A more specific path wins over a more general one.[^](https://learn.microsoft.com/azure/cosmos-db/index-policy#includeexclude-precedence)
- **Index kinds:** range (the default: equality, ranges, `ORDER BY`), spatial (GeoJSON), **composite** (required for `ORDER BY` on several fields, speeds up filter + sort), vector (see below).
- `ORDER BY c.a, c.b` without a composite index on `(a, b)` simply fails. The order and direction in the query must match the index (or be exactly reversed).[^](https://learn.microsoft.com/azure/cosmos-db/index-policy#order-by-queries-on-multiple-properties)
- Changing the indexing policy starts an **index transformation** in the background, without downtime, but it consumes RUs.[^](https://learn.microsoft.com/azure/cosmos-db/index-policy#modifying-the-indexing-policy)

**Queries.** SQL dialect over JSON: `SELECT c.id, c.total FROM c WHERE c.userId = @u`. `FROM c` is the container alias; there are no JOINs across containers (`JOIN` is only a self-join within a document, over arrays).

| Operation | Cost | Comment |
|---|---|---|
| **Point read** (`read_item(id, partition_key)`) | ~1 RU / KB | The cheapest operation in Cosmos. If you know the id and the key, don't write a query. |
| **Single-partition query** (filter on the partition key) | low | Hits one physical partition.[^](https://learn.microsoft.com/azure/cosmos-db/how-to-query-container#in-partition-query) |
| **Cross-partition query** (no partition key in the filter) | high, grows with the number of physical partitions | Fans out to all partitions, each adds its cost.[^](https://learn.microsoft.com/azure/cosmos-db/how-to-query-container#cross-partition-query) In Python it needs `enable_cross_partition_query=True`. |

Queries return results in pages with a **continuation token**. A result exceeding the page size or time limit is not an error, just another page.

## Change feed and the lease container

The change feed is a durable, ordered log of changes in a container: every insert and update appears as the current version of the item. It is always on; there is nothing to configure.[^](https://learn.microsoft.com/azure/cosmos-db/change-feed#features-of-change-feed) Typical uses: event-driven processing, syncing to another store (search, cache, a second container with a different partition key), materialized views, and in AI-200 terms **recomputing embeddings when a document changes**.

Facts most people trip over:

- The default mode (**latest version**) **does not show deletes** and only shows the latest version of an item (intermediate changes may be merged).[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-modes#latest-version-change-feed-mode) Want to catch deletions? Use a **soft delete**: set an `isDeleted: true` flag and a `ttl`; the processor sees an update, and TTL cleans up later. The alternative is **all versions and deletes** mode, which requires continuous backup and is still in preview for the processor.[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-modes#work-with-the-change-feed)[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-processor#implement-the-change-feed-processor)
- Order is guaranteed **only within a partition key**, not globally across the container[^](https://learn.microsoft.com/azure/cosmos-db/change-feed#sort-order-of-items-in-change-feed).
- The change feed processor is "at least once".[^](https://learn.microsoft.com/azure/cosmos-db/change-feed#features-of-change-feed) Your handler must be idempotent, because after a failure you will get some changes again.

Ways to read the change feed[^](https://learn.microsoft.com/azure/cosmos-db/read-change-feed):

| Method | Model | When |
|---|---|---|
| **Azure Functions Cosmos DB trigger** | push, serverless | The simplest option. Under the hood it is the change feed processor, so a lease container is needed too (`CreateLeaseContainerIfNotExists = true` creates it for you). |
| **Change feed processor** (.NET/Java SDK) | push, scalable | Your own hosted process (e.g. a worker on AKS/Container Apps) with automatic partition balancing across instances. |
| **Pull model** (`query_items_change_feed` in Python, `GetChangeFeedIterator` in .NET) | pull, manual | Full control over pace and checkpoints, which you store yourself (continuation token). |

The **change feed processor has four parts**, and the exam asks about exactly these[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-processor#components-of-the-change-feed-processor):

1. **Monitored container**: the container whose changes you read.
2. **Lease container**: a separate container for "bookmarks". It holds one lease per partition range and the checkpoint reached. Its **partition key must be `/id`** for Azure Functions[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-functions#requirements). Newer versions of the processor library also accept `/partitionKey`[^](https://learn.microsoft.com/azure/cosmos-db/sdk-dotnet-change-feed-v2), but `/id` works everywhere, so use it. It can be shared by several processors if they have different names.
3. **Compute instance (host)**: an app instance with a unique name (`WithInstanceName`). Run three instances with the same processor name and lease container, and they split the leases and the load automatically.[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-processor#deployment-unit)
4. **Delegate**: your code that receives a batch of changes.

```csharp
Container leases = db.GetContainer("leases");          // partition key: /id
ChangeFeedProcessor processor = monitored
    .GetChangeFeedProcessorBuilder<Order>(
        processorName: "embeddingUpdater",              // = lease prefix
        onChangesDelegate: HandleChangesAsync)
    .WithInstanceName(Environment.MachineName)
    .WithLeaseContainer(leases)
    .WithStartTime(DateTime.MinValue.ToUniversalTime()) // optional: from the beginning
    .Build();
await processor.StartAsync();
```

Scenario rules:

- **Two independent consumers** of the same change feed (e.g. one updates a cache, the other embeddings) → different `processorName` values (or separate lease containers). The same name means they share the work, so each sees only part of the changes.
- **Scaling** → more instances with the same processor name. The useful maximum parallelism = the number of leases (partition ranges).[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-processor#deployment-unit)
- **Start from the beginning of history** → `WithStartTime` or start from beginning; it only works on the first run, while the lease container is empty. After that the stored checkpoint always wins.[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-processor#starting-time)
- **Monitoring the backlog** → the **change feed estimator** (shows how many changes are waiting).[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-processor#error-handling)
- An exception in the delegate → the checkpoint does not advance, and the same batch arrives again.[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-processor#error-handling)

**Push or pull?** The Azure Functions trigger and the change feed processor use the **push** model: your code is handed the changes.[^](https://learn.microsoft.com/azure/cosmos-db/read-change-feed#read-change-feed-with-a-push-model) In the **pull** model your code asks for them and stores its own position.

The processor has four parts[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-processor#components-of-the-change-feed-processor): the **monitored container** (source of changes), the **lease container** (state and coordination), the **compute instance** (the host) and the **delegate** (your code).

## TTL, stored procedures, triggers and UDFs

**TTL (time to live)** automatically deletes items a given number of seconds after their last modification (`_ts`). With provisioned throughput, deletion runs in the background on leftover RUs.[^](https://learn.microsoft.com/azure/cosmos-db/time-to-live)

| `DefaultTimeToLive` on the container | `ttl` on the item | Effect |
|---|---|---|
| not set (null) | anything | Nothing expires. The item TTL is **ignored**. |
| `-1` | none | The item lives forever. |
| `-1` | `3600` | The item disappears after an hour. |
| `86400` | none | The item disappears after a day. |
| `86400` | `-1` | The item lives forever (the item overrides the container). |
| `86400` | `60` | The item disappears after a minute. |

Remember the pair: the container must have TTL set (even to `-1`) for per-item TTL to work at all.[^](https://learn.microsoft.com/azure/cosmos-db/time-to-live#examples)

**Server-side logic** is written in **JavaScript** and lives in the container.

- **Stored procedure**: an ACID transaction, but **only within one logical partition** (you pass the partition key value when calling it).[^](https://learn.microsoft.com/azure/cosmos-db/stored-procedures-triggers-udfs#scope-of-a-transaction) It has an execution time limit (5 seconds), so long operations must be able to return their state and be called again.[^](https://learn.microsoft.com/azure/cosmos-db/stored-procedures-triggers-udfs#bounded-execution) Today it is often replaced by the SDK's **transactional batch**.
- **Pre-trigger / post-trigger**: run before or after an operation, but **do not fire automatically**.[^](https://learn.microsoft.com/azure/cosmos-db/stored-procedures-triggers-udfs#post-triggers) You must name them explicitly in the request options (`pre_trigger_include` in Python). Yes, a "trigger" that does not trigger by itself. Microsoft naming at its finest.
- **UDF (user-defined function)**: a read-only function called in a query (`SELECT udf.tax(c.total) FROM c`). Every call costs compute, so it is expensive in `WHERE`.[^](https://learn.microsoft.com/azure/cosmos-db/stored-procedures-triggers-udfs#stored-procedures-triggers-and-user-defined-functions)

## Python SDK (azure-cosmos)

Packages: `pip install azure-cosmos azure-identity`. The client hierarchy mirrors the resource model: `CosmosClient` → `DatabaseProxy` → `ContainerProxy`. The client must be a **singleton** for the whole app[^](https://learn.microsoft.com/azure/cosmos-db/conceptual-resilient-sdk-applications#connectivity-modes) (connection pool, metadata cache, session token).

```python
from azure.cosmos import CosmosClient, PartitionKey, exceptions
from azure.identity import DefaultAzureCredential

URL = "https://my-account.documents.azure.com:443/"
client = CosmosClient(URL, credential=DefaultAzureCredential(),
                      consistency_level="Session")   # can only be weakened

db = client.get_database_client("shop")
container = db.get_container_client("orders")       # partition key: /userId

# Write: upsert = insert or replace by (id, partition key)
container.upsert_item({"id": "o-1", "userId": "u42", "total": 99.9})

# Point read: the cheapest operation, ~1 RU
item = container.read_item(item="o-1", partition_key="u42")

# Single-partition query with parameters (always parameters, never f-strings)
for o in container.query_items(
        query="SELECT * FROM c WHERE c.userId = @u AND c.total > @t",
        parameters=[{"name": "@u", "value": "u42"}, {"name": "@t", "value": 50}],
        partition_key="u42"):
    print(o["id"])

# Cross-partition: you have to ask for it explicitly
list(container.query_items("SELECT VALUE COUNT(1) FROM c",
                           enable_cross_partition_query=True))

# What did it cost
print(container.client_connection.last_response_headers["x-ms-request-charge"])

# Change feed, pull model
for change in container.query_items_change_feed(start_time="Beginning"):
    print(change["id"])
```

Other methods worth knowing: `create_item` (409 Conflict if the item exists), `replace_item` (404 if it doesn't), `patch_item` (partial update without sending the whole document), `delete_item`, `execute_item_batch` (transactional batch within one logical partition). Optimistic concurrency: pass `etag=item["_etag"]` with `match_condition=MatchConditions.IfNotModified`; on a collision you get **412 Precondition Failed**.[^](https://learn.microsoft.com/azure/cosmos-db/database-transactions-optimistic-concurrency#implement-optimistic-concurrency-control-using-etag-and-http-headers) Catch errors as `exceptions.CosmosHttpResponseError` and check `status_code`.

**Entra ID authentication (`DefaultAzureCredential`)** has a catch the exam loves. Data access goes through **Cosmos data-plane RBAC**, separate from regular Azure RBAC. The Contributor role on the account does not let you read items. You need a built-in role like **Cosmos DB Built-in Data Contributor** (or Data Reader), assigned with `az cosmosdb sql role assignment create`, not the regular `az role assignment create`[^](https://learn.microsoft.com/azure/cosmos-db/how-to-connect-role-based-access-control#grant-data-plane-role-based-access). Also, with an Entra token **you cannot create databases or containers through the SDK**: resource operations (control plane) go through Bicep, ARM, the CLI or the portal.[^](https://learn.microsoft.com/azure/cosmos-db/troubleshoot-forbidden#nondata-operations-arent-allowed) Keys (primary/secondary, plus read-only) keep working until you set `disableLocalAuth: true`.[^](https://learn.microsoft.com/azure/cosmos-db/how-to-connect-role-based-access-control#disable-key-based-authentication)

## Vector search

Vector search is in the official scope: the [AI-200 study guide](https://learn.microsoft.com/credentials/certifications/resources/study-guides/ai-200) explicitly lists "Store and retrieve embeddings and execute vector similarity search for semantic retrieval" alongside the SDK, indexing policy, consistency levels and change feed processor. The whole data section is **25–30%** of the exam, so Cosmos is not a side topic.

Embeddings are stored as a regular array of numbers in the same document as the data they describe. You don't need a separate vector database, which is the whole marketing point of the feature. Two policies set **when the container is created** make it work:

1. **Vector embedding policy**: path, data type (`float32` by default; also `float16`, `int8`, `uint8`), number of dimensions (default 1536) and distance function.[^](https://learn.microsoft.com/azure/cosmos-db/vector-search#container-vector-policies)
2. **Vector index** in the indexing policy, plus **the vector path in `excludedPaths`**; otherwise the range index will index each of the 1,536 numbers, and you will pay for it on every write.[^](https://learn.microsoft.com/azure/cosmos-db/how-to-python-vector-index-query#create-a-vector-index-in-the-indexing-policy)

| Index type | Max dimensions | Search | When |
|---|---|---|---|
| `flat` | 505[^](https://learn.microsoft.com/azure/cosmos-db/vector-search#vector-indexing-policies) | Brute force, 100% recall | Small datasets, search narrowed by a filter or partition key, accuracy required |
| `quantizedFlat` | 4096 | Brute force over compressed vectors, recall slightly below 100% | Up to about 50,000 vectors in the search scope[^](https://learn.microsoft.com/azure/cosmos-db/vector-search#vector-indexing-policies) |
| `diskANN` | 4096 | Approximate nearest neighbor, low latency and RU cost | Above 50,000 vectors; the default choice for RAG at scale |

Distance functions: **cosine** (the default, −1 to 1, higher = more similar), **dotproduct**, **euclidean** (0 = identical, lower = more similar).[^](https://learn.microsoft.com/azure/cosmos-db/vector-search#container-vector-policies) For Azure OpenAI embeddings, pick cosine.

```python
vector_policy = {"vectorEmbeddings": [{
    "path": "/embedding", "dataType": "float32",
    "distanceFunction": "cosine", "dimensions": 1536}]}
indexing_policy = {
    "includedPaths": [{"path": "/*"}],
    "excludedPaths": [{"path": "/\"_etag\"/?"}, {"path": "/embedding/*"}],
    "vectorIndexes": [{"path": "/embedding", "type": "diskANN"}]}

container = db.create_container_if_not_exists(
    id="docs", partition_key=PartitionKey(path="/tenantId"),
    indexing_policy=indexing_policy, vector_embedding_policy=vector_policy)

results = container.query_items(
    query="""SELECT TOP 5 c.title, VectorDistance(c.embedding, @q) AS score
             FROM c WHERE c.category = @cat
             ORDER BY VectorDistance(c.embedding, @q)""",
    parameters=[{"name": "@q", "value": query_embedding},
                {"name": "@cat", "value": "faq"}],
    enable_cross_partition_query=True)
```

What to remember:

- **`VectorDistance()` in `ORDER BY`**, and **always `TOP N`**. Without `TOP` the query returns far more results than needed and burns RUs.[^](https://learn.microsoft.com/azure/cosmos-db/vector-search#perform-vector-search-with-queries-using-vectordistance)
- Generate the query vector with **the same embedding model** as the documents (e.g. `text-embedding-3-small`). A different model means different dimensions and meaningless distances.
- Metadata filtering is a regular `WHERE` in the same query (that is the "RAG with metadata filtering" from the exam scope).
- You **cannot modify** vector policies on an existing container in place; at most you remove and re-add a path[^](https://learn.microsoft.com/azure/cosmos-db/vector-search#vector-indexing-policies). Once enabled on a container, vector search cannot be turned off.[^](https://learn.microsoft.com/azure/cosmos-db/vector-search#current-limitations)
- `quantizedFlat` and `diskANN` start working as an index from about 1,000 vectors; below that Cosmos does a full scan anyway.[^](https://learn.microsoft.com/azure/cosmos-db/vector-search#vector-indexing-policies)
- Document changes → new embedding → change feed processor. That is the natural link between two topics the exam can combine in one scenario.

Sources: [Vector search in Azure Cosmos DB for NoSQL](https://learn.microsoft.com/azure/cosmos-db/vector-search), [Index and query vectors in Python](https://learn.microsoft.com/azure/cosmos-db/how-to-python-vector-index-query).

## Self-check questions

Answer first, then read the answer. I know you'll peek anyway.

**1. An e-commerce app runs in three regions. After adding a product to the cart, the user must see it immediately; other users don't have to. You want the lowest read cost. Which consistency level?**
**Session.** Read-your-own-writes within the session, 1× RU per read. Strong would give the same plus unnecessary latency and 2× RU, and it is not available with multi-region writes at all.

**2. A game leaderboard may show data at most 10 seconds old, never older. Which level?**
**Bounded Staleness** with T = 10 s. The keyword is a hard upper bound on lag.

**3. The account default is Session. A developer sets `consistency_level="Strong"` in CosmosClient. What happens?**
It doesn't work: with `ConsistencyLevel`, a client can only **weaken** the account default. To get Strong, change the default on the account.

**4. You build a change feed processor that recomputes embeddings. It runs in Azure Functions. What partition key must the lease container have?**
**`/id`.** Azure Functions requires it.[^](https://learn.microsoft.com/azure/cosmos-db/change-feed-functions#requirements)

**5. Two teams want to consume the change feed of the same container independently: one updates Redis, the other a vector index. Both use the same lease container and processorName "sync". Each sees only part of the changes. Why, and how do you fix it?**
The same processor name means the same leases, so the instances split the work like one processor. Give them **different `processorName` values** (or separate lease containers). Then each gets the full stream.

**6. The change feed processor ignores deleted documents. How do you fix this at the lowest cost?**
Latest version mode does not include deletes. Use a **soft delete**: an update with an `isDeleted: true` flag and a `ttl` on the item (container with TTL enabled). The processor sees the update, then TTL deletes the item. Alternative: all versions and deletes mode, which requires continuous backup.

**7. A container has partition key /country. 80% of the traffic comes from one country and you get 429s, although the whole container's RU usage is 30%. What is happening?**
A **hot partition**. RU/s are split across physical partitions, and one partition gets all the traffic. Adding RU/s burns money. Fix: a new container with a high-cardinality key (e.g. `/userId` or a synthetic key) and a migration, because the partition key cannot change.

**8. `SELECT * FROM c ORDER BY c.lastName, c.firstName` returns an error. What do you add?**
A **composite index** on `(/lastName ASC, /firstName ASC)` in the indexing policy.

**9. A container has DefaultTimeToLive unset (null). An item has ttl = 3600. When does it disappear?**
**Never.** Without TTL on the container (even `-1`), the item's `ttl` field is ignored.

**10. An app has Contributor on the Cosmos account and uses DefaultAzureCredential. read_item returns 403. What is missing?**
A Cosmos **data-plane** role, e.g. **Cosmos DB Built-in Data Contributor**, assigned with `az cosmosdb sql role assignment create`. Contributor is control plane and gives no access to items.

**11. You have 2 million documents with 1536-dimension embeddings and need similarity search at a low RU cost. Which vector index type?**
**diskANN.** `flat` is out (max 505 dimensions), and `quantizedFlat` is recommended up to about 50,000 vectors.

**12. Dev/test with traffic a few times a day, and you want to pay the minimum. Provisioned, autoscale or serverless?**
**Serverless.** You pay for the RUs consumed. Autoscale still costs at least 10% of Tmax every hour, provisioned at least 400 RU/s.

**13. You have a document's id and partition key value. What is the cheapest way to fetch it?**
A **point read**: `read_item(item=id, partition_key=pk)`, about 1 RU per 1 KB. Not `SELECT * FROM c WHERE c.id = @id`, which always costs more.

## Exam traps

1. **The partition key is immutable.** Any answer like "change the partition key in the container settings" is wrong. The only way: a new container and a migration.
2. **Consistency can only be weakened** at the client or request level (the preview `ReadConsistencyStrategy` aside). Strengthening = changing the account default.
3. **Strong does not work with multi-region writes.** If the scenario has writes in several regions and "Strong" among the answers, it is a distractor.
4. **Strong and Bounded Staleness cost 2× RU per read.** A question about "the lowest cost while keeping X" usually targets Session.
5. **Session needs the session token.** A new `CosmosClient` per request breaks the guarantees and performance. Client = singleton.
6. **The change feed (latest version) does not see deletes.** Answer: soft delete + TTL.
7. **The lease container's partition key is `/id`.** Not `/partitionKey`, not `/leaseId`.
8. **Same processor name = shared work**; different names = independent consumers.
9. **Start time / start from beginning only works with an empty lease container.** After the first run, the checkpoint wins.
10. **Change feed order only within a partition key**, not globally.
11. **Item TTL without container TTL does nothing.** `-1` on the container enables the mechanism without a default expiry.
12. **Triggers don't fire by themselves**; you must name them in the request options.
13. **Stored procedures and transactional batch: one logical partition only.**
14. **`ORDER BY` on several fields needs a composite index.**
15. **Write-heavy with high write RUs** → exclude fields you don't filter on (`excludedPaths`). The reverse doesn't help.
16. **The vector path must be in `excludedPaths`**, and a vector query needs `TOP N` and `VectorDistance` in `ORDER BY`.
17. **You cannot change vector policies on an existing container** in a way that alters existing settings; plan them at creation.
18. **429 is not an outage**, it is throttling. The SDK retries on its own, and persistent 429s with low overall usage mean a hot partition, not too few RUs.
19. **Contributor ≠ data access.** Cosmos data-plane RBAC has its own roles and its own CLI command. Create databases and containers through the control plane, not through the SDK with an Entra token.
20. **Serverless is an account mode, single region.** A "multi-region" or "guaranteed throughput" requirement rules out serverless.
21. **A point read instead of a query by `id`.** The question about the cheapest read of a single document always has the same answer.
22. **Autoscale scales between 10% and 100% of Tmax** and never goes to zero. "Sporadic, a few times a day" traffic means serverless, not autoscale.

The shortest cheat sheet: the partition key decides everything, RUs are the currency, Session is the default, and the change feed doesn't see deletes.
