# Azure Managed Redis for AI-200: survival course

> As of December 2026. Azure Managed Redis is the current Redis offering on Azure (Redis Enterprise under the hood, Redis 7.4 by default[^](https://learn.microsoft.com/azure/redis/overview#redis-version)). The exam uses it in three roles: a **cache** in front of a database, a light **message log**, and a **vector store** for semantic caching.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Cache-aside | the app loads the cache on a miss | TTL on every entry, delete the key on write |
| Eviction policy | what Redis removes when memory is full | default is `volatile-lru`: only keys **with a TTL** |
| TTL | seconds until a key expires | `-1` = no expiry, `-2` = no such key |
| Pub/Sub | fire-and-forget broadcast | offline subscribers lose messages |
| Streams | append-only log with consumer groups | `XREADGROUP`, `XACK`, `XAUTOCLAIM` |
| RediSearch | search and vector module | `FT.CREATE`, `FT.SEARCH`, KNN |
| Entra ID auth | token instead of an access key | user = object ID, password = token |
| High availability | primary and replica shards on two nodes | turn it off only for dev/test |

## Tiers and high availability

| Tier | Memory : vCPU | Use it for |
|---|---|---|
| Memory Optimized | 8:1 | large datasets, modest throughput |
| Balanced | 4:1 | the default choice |
| Compute Optimized | 2:1 | maximum throughput |
| Flash Optimized | RAM + NVMe | very large, cost-sensitive caches; no RediSearch |

Source: tiers and SKUs[^](https://learn.microsoft.com/azure/redis/overview#tiers-and-skus-at-a-glance), modules per tier[^](https://learn.microsoft.com/azure/redis/redis-modules#scope-of-redis-modules).

**High availability** (HA) places primary and replica shards on at least two nodes, across availability zones where the region has them.[^](https://learn.microsoft.com/azure/redis/architecture) Disabling HA lowers the price, but there is no replica: a node failure or maintenance means downtime and data loss.[^](https://learn.microsoft.com/azure/redis/overview#high-availability) That is acceptable for dev/test and nothing else. You can enable HA later, but you cannot disable it on an existing instance.[^](https://learn.microsoft.com/azure/redis/architecture#running-without-high-availability-mode-enabled)

HA is not a backup. For recovery after losing both copies, add **persistence**:

- **RDB**: periodic snapshots. Cheap, but you lose everything since the last snapshot.
- **AOF**: a log of every write, saved once per second. Smaller loss, more overhead.[^](https://learn.microsoft.com/azure/redis/how-to-persistence#types-of-data-persistence-in-redis)

Persistence files restore the *same* cache only. To move data between caches, use import/export.[^](https://learn.microsoft.com/azure/redis/how-to-persistence)

## Connecting

### Reuse one client

Opening a TCP connection, negotiating TLS and authenticating costs far more than a `GET`. An app that connects per request sees latency spikes and exhausts the connection limit.

Create **one long-lived client** (or pool) at startup and share it[^](https://learn.microsoft.com/azure/redis/best-practices-connection#using-forcereconnect-with-stackexchangeredis):

```python
import redis

r = redis.Redis(host="myredis.westeurope.redis.azure.net", port=10000, ssl=True,
                credential_provider=provider, socket_timeout=2)

def handler(pid: str):
    return r.get(f"product:{pid}")   # same client on every request
```

Add sensible timeouts and retry with exponential backoff, because failovers do drop connections.[^](https://learn.microsoft.com/azure/redis/best-practices-connection#retry-commands) Azure Managed Redis listens on port **10000**.[^](https://learn.microsoft.com/azure/redis/architecture#cluster-policies)

### Entra ID authentication

To drop shared secrets, authenticate with **Microsoft Entra ID**:

1. Enable a managed identity on the app.
2. Add that identity as a user under **Authentication** on the Redis instance.
3. The client gets a token for `https://redis.azure.com/.default` and connects with user = the identity's **object ID** and password = the **token**.[^](https://learn.microsoft.com/azure/redis/entra-for-authentication#microsoft-entra-client-workflow)
4. Refresh the token and send `AUTH` again before it expires (at least three minutes early).[^](https://learn.microsoft.com/azure/redis/entra-for-authentication#best-practices-for-microsoft-entra-authentication) The `redis-entraid` helper does it for you.

Entra authentication works only over TLS, and Entra **groups** are not supported.[^](https://learn.microsoft.com/azure/redis/entra-for-authentication#prerequisites-and-limitations) Afterwards, disable access keys.[^](https://learn.microsoft.com/azure/redis/entra-for-authentication#disable-access-key-authentication-on-your-cache)

## Data types: pick by access pattern

| Type | Commands | Typical use |
|---|---|---|
| String | `SET`, `GET`, `INCR` | cached JSON, counters |
| Hash | `HSET`, `HGETALL` | objects with fields, vector documents |
| List | `LPUSH`, `BRPOP` | simple queues, recent items |
| Set | `SADD`, `SISMEMBER` | unique membership, tags |
| **Sorted set** | `ZADD`, `ZREVRANGE` | leaderboards, ranking by score |
| Stream | `XADD`, `XREADGROUP` | durable event log |

A leaderboard is always a **sorted set**: every member has a score and Redis keeps the order on write[^](https://redis.io/docs/latest/develop/data-types/sorted-sets/#updating-the-score-leaderboards), so the top 10 is a cheap range read.

```text
ZADD leaderboard 4200 player:7
ZINCRBY leaderboard 50 player:7
ZREVRANGE leaderboard 0 9 WITHSCORES
```

## Expiration and TTL

Every cache entry should expire, so stale data disappears even when invalidation fails.

| Command | Effect |
|---|---|
| `SET key value EX 300` | write and set a 5-minute expiry **atomically** |
| `SET key value PX 500` | the same in milliseconds |
| `SET key value NX EX 10` | only if the key does not exist (a light lock) |
| `EXPIRE key 300` | add an expiry to an existing key |
| `PERSIST key` | remove the expiry |
| `TTL key` | seconds left |

The options come from the `SET` command reference[^](https://redis.io/docs/latest/commands/set/#optional-arguments).

`SET` followed by a separate `EXPIRE` is not atomic: a crash between them leaves a key that never expires.

How to read `TTL`:

- a positive number: seconds left,
- **`-1`**: the key exists but has **no expiry**,
- **`-2`**: the key does not exist.[^](https://redis.io/docs/latest/commands/ttl/)

A plain `SET` without `KEEPTTL` also clears an existing TTL.[^](https://redis.io/docs/latest/commands/set/) That is a classic source of `-1`.

### Fixed and sliding expiration

| Strategy | How | Fits |
|---|---|---|
| **Fixed** | set the TTL once, on write | prices, quotes, cached query results |
| **Sliding** | renew the TTL on every read | sessions that end after inactivity |

```text
SET quote:42 <json> EX 300      # fixed: gone 5 minutes after the write
GET quote:42                    # reading does not change the TTL

GETEX session:abc EX 1200       # sliding: read and restart the 20 minutes
```

With sliding expiration, a popular key may **never** expire, so it can stay stale for as long as people read it. "Must disappear 5 minutes after creation, however often it is read" means **fixed**.

Expiration is not eviction[^](https://learn.microsoft.com/azure/redis/best-practices-memory-management#keys-expiration): a key **expires** because its TTL reached zero, and it is **evicted** because memory ran out.

## Caching patterns

### Cache-aside

The application owns the logic, and Redis knows nothing about the database[^](https://learn.microsoft.com/azure/architecture/patterns/cache-aside#solution):

```python
def get_product(pid: str):
    cached = r.get(f"product:{pid}")
    if cached:
        return json.loads(cached)                       # hit
    row = db.fetch_product(pid)                         # miss
    r.set(f"product:{pid}", json.dumps(row), ex=300)    # always with a TTL
    return row
```

Only requested data is cached, and the app survives a cache outage by reading the database. The price is a slow first read and a short window of staleness.

### Invalidation on write

```python
def update_product(pid: str, data: dict):
    db.update_product(pid, data)     # 1. source of truth first
    r.delete(f"product:{pid}")       # 2. then drop the cached copy
```

- **Database first.**[^](https://learn.microsoft.com/azure/architecture/patterns/cache-aside#example) If you delete the key first, a concurrent reader can reload the old row before the update commits.
- **Delete, do not overwrite.** Two writers overwriting the cache can finish in the wrong order and leave the older value.
- **Keep the TTL.** If step 2 fails, the TTL limits how long the stale value lives.

When **several services** cache the same data, publish a message on a Redis **Pub/Sub** channel after the write, and let each subscriber delete its own copy.[^](https://learn.microsoft.com/training/modules/aaai-design-enterprise-agent-communication-a2a/3-implement-distributed-shared-state-management) Keep a TTL too, because a subscriber that is offline misses the message.

If a failed delete must not be forgotten, save the intent in an **outbox table** in the same transaction as the update. A worker carries it out and marks it as completed **last**, so a failure leaves it pending.[^](https://learn.microsoft.com/azure/architecture/databases/architecture/write-through-caching-azure-sql-managed-redis)

### Write-through and write-behind

| Pattern | On write | Trade-off |
|---|---|---|
| Cache-aside | update the database, delete the key | the first read after a change is slow |
| **Write-through** | update the database **and** the cache together | reads stay fast; you cache data nobody may read |
| Write-behind | update the cache, persist later | fastest writes, risk of data loss |

"Reads must be fast immediately after an update" points to **write-through**.[^](https://learn.microsoft.com/azure/architecture/patterns/cache-aside#problems-and-considerations)

### Cache stampede

A hot key expires and hundreds of requests miss at once, all querying the database. Mitigations:

- **Lock / single-flight**: the first caller takes `SET lock:product:42 <id> NX EX 10` and rebuilds the value. The others wait briefly or serve the stale copy.
- **TTL jitter**: `ex=300 + random.randint(0, 60)`, so related keys do not expire together.
- **Early refresh**: renew hot keys shortly before they expire.

A lock protects **one** hot key. Jitter protects **many** keys that were loaded at the same time.

## Eviction policies

`maxmemory-policy` decides what happens when memory is full[^](https://redis.io/docs/latest/develop/reference/eviction/):

| Policy | Candidates for eviction |
|---|---|
| `noeviction` | none: **writes fail** with an out-of-memory error, reads still work |
| `allkeys-lru`, `allkeys-lfu`, `allkeys-random` | any key |
| `volatile-lru`, `volatile-lfu`, `volatile-random`, `volatile-ttl` | only keys **with an expiry** |

LRU evicts the least **recently** used key, LFU the least **frequently** used one.

The trap: **`volatile-lru` is the default** on Azure Managed Redis.[^](https://learn.microsoft.com/azure/redis/best-practices-memory-management#eviction-policy) If the app writes keys without a TTL, there is nothing to evict, and writes fail with `OOM command not allowed when used memory > 'maxmemory'`, exactly like `noeviction`.

- Pure cache: **`allkeys-lru`**.
- Cache mixed with data that must stay: `volatile-lru`, and a TTL on every cache key.

Alert on **Used Memory Percentage** and scale up when it stays above 75%.[^](https://learn.microsoft.com/azure/redis/best-practices-memory-management#monitor-memory-usage)

## Pub/Sub vs Streams

| | Pub/Sub | Streams |
|---|---|---|
| Stored | no | yes, append-only log in memory |
| Offline consumer | loses the message | reads it later |
| Work splitting | every subscriber gets everything | a consumer group splits entries |
| Acknowledgment | none | `XACK` |
| Delivery | at-most-once[^](https://redis.io/docs/latest/develop/pubsub/#delivery-semantics) | at-least-once[^](https://redis.io/docs/latest/develop/data-types/streams/#claiming-and-the-delivery-counter) |

Use Pub/Sub for "tell everyone who is online right now", such as invalidating local caches. Use Streams when a job must not be lost while a worker restarts.

If the question adds dead-letter queues, transactions or long retention, the better answer is **Service Bus**, see [the Service Bus article](#/article/service-bus).

### Consumer groups and pending entries

```text
XADD jobs * docId 42
XGROUP CREATE jobs embedders $ MKSTREAM
XREADGROUP GROUP embedders worker-1 COUNT 10 BLOCK 5000 STREAMS jobs >
XACK jobs embedders 1700000000000-0
```

1. `XREADGROUP ... >` delivers new entries to **one** consumer in the group and records them in its **pending entries list**.[^](https://redis.io/docs/latest/develop/data-types/streams/#consumer-groups)
2. `XACK` removes an entry from that list after processing.
3. If a worker dies, its entries stay pending. `XPENDING` lists them, and **`XAUTOCLAIM`** moves entries idle for longer than a threshold to another worker.[^](https://redis.io/docs/latest/develop/data-types/streams/#automatic-claiming)

An entry can therefore be processed twice, so handlers must be **idempotent**.

## Atomic operations and rate limiting

Each Redis command is atomic. A read followed by a write from the client is not:

```python
count = int(r.get(key) or 0)      # two requests both read 99
if count >= 100:
    raise TooManyRequests()
r.set(key, count + 1, ex=60)      # both write 100, both pass
```

Let the server do the increment:

```python
count = r.incr(key)
if count == 1:
    r.expire(key, 60)             # start the window on the first call
if count > 100:
    raise TooManyRequests()
```

The broken version has a second bug: every `SET ... EX 60` restarts the window. For longer atomic sequences, use `MULTI`/`EXEC` or a Lua script.[^](https://redis.io/docs/latest/commands/incr/#pattern-rate-limiter-2)

## Vector search

Vector search comes from the **RediSearch** module. With Redis 7.4, modules are chosen **when you create the instance** and cannot be added later[^](https://learn.microsoft.com/azure/redis/redis-modules#adding-modules-to-your-cache). (Redis 8.2, still in preview, includes them all.) RediSearch needs the Enterprise or Non-clustered clustering policy (not OSS) and is not available in the Flash Optimized tier.[^](https://learn.microsoft.com/azure/redis/redis-modules#redisearch)[^](https://learn.microsoft.com/azure/redis/redis-modules#scope-of-redis-modules)

### Creating a vector index

```text
FT.CREATE idx ON HASH PREFIX 1 doc:
  SCHEMA content   TEXT
         tenant    TAG
         embedding VECTOR HNSW 6 TYPE FLOAT32 DIM 1536 DISTANCE_METRIC COSINE
```

- `ON HASH PREFIX 1 doc:` indexes every hash whose key starts with `doc:`.
- `6` is the number of attribute arguments that follow (three name/value pairs).
- `DIM` must match the embedding model, and the field holds raw float32 bytes.
- **HNSW** is approximate and fast. **FLAT** is exact and scans everything, fine for small sets.[^](https://learn.microsoft.com/azure/redis/overview-vector-similarity#index-and-search-methods)

### Hash or JSON for vectors

A **hash** has flat fields and stores a vector as **binary bytes**: fast and compact. A **JSON** document keeps nested objects and arrays, suits several vectors per document, and stores a vector as a **numeric array**.[^](https://learn.microsoft.com/training/modules/implement-vector-storage-azure-managed-redis/4-optimize-redis-data-structure) Use `ON HASH` or `ON JSON` in `FT.CREATE` to match.

### Filtered KNN queries

The shape is `<filter>=>[KNN k @field $param AS score]`[^](https://redis.io/docs/latest/develop/ai/search-and-query/vectors/):

```text
FT.SEARCH idx "(@tenant:{acme})=>[KNN 5 @embedding $vec AS score]"
  PARAMS 2 vec <bytes> SORTBY score DIALECT 2
```

- `*` as the filter means no filter: `"*=>[KNN 5 @embedding $vec]"`.
- TAG filters use braces, numeric filters use ranges: `@year:[2025 2026]`.
- The filter applies **before** KNN, so you get the 5 nearest *within the tenant*. Filtering in the app afterwards can leave you with fewer than 5.

### Semantic cache

A normal cache needs an identical key. A **semantic cache** matches meaning, so "How do I reset my password?" can answer "forgot my password, what now?".

1. Embed the incoming prompt.
2. Run a KNN search over cached prompt embeddings.
3. If the best match is within the similarity threshold, return its stored answer without calling the LLM.
4. Otherwise call the LLM and store prompt embedding + answer with a TTL.[^](https://learn.microsoft.com/azure/redis/tutorial-semantic-cache#how-semantic-caching-works)

The **threshold** is the main knob: too loose returns wrong answers, too strict never hits. Filter by tenant or user as well, or one customer will get another customer's answer.[^](https://learn.microsoft.com/azure/redis/tutorial-semantic-cache#how-semantic-caching-works)

## Exam traps

- "OOM errors, `volatile-lru`, keys without TTL" → `allkeys-lru`, or add TTLs.
- "`TTL` returns -1" → no expiry. Missing key is `-2`.
- "Subscriber was offline and lost messages" → Streams, not Pub/Sub.
- "Worker crashed before acknowledging" → `XAUTOCLAIM`.
- "First read after an update is slow" → write-through. "Hundreds of misses at once" → lock.
- "Connection per request" → one shared client, not a bigger tier.
- "Rate limiter lets too many through" → `INCR`, never `GET` + `SET`.

Further reading: [Azure Managed Redis overview](https://learn.microsoft.com/azure/redis/overview), [memory management](https://learn.microsoft.com/azure/redis/best-practices-memory-management), [Entra authentication](https://learn.microsoft.com/azure/redis/entra-for-authentication), [Redis modules](https://learn.microsoft.com/azure/redis/redis-modules), [Cache-Aside pattern](https://learn.microsoft.com/azure/architecture/patterns/cache-aside).
