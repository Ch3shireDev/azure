# Crash course: Azure Database for PostgreSQL Flexible Server + pgvector

> As of December 2026. The defaults below are those of pgvector **0.8.x**. Version 1.0 came out on 8 December 2026 and changes two of them: iterative scans are on for HNSW, and `ivfflat.probes` defaults to `sqrt(lists)`[^](https://github.com/pgvector/pgvector/blob/master/CHANGELOG.md). Azure Database for PostgreSQL currently offers 0.8.7[^](https://learn.microsoft.com/azure/postgresql/extensions/concepts-extensions-versions#vector), so the 0.8 defaults apply there.
>
> Postgres is not a "vector database". It is a normal relational database with a `vector` type and two approximate indexes bolted on. That is exactly why the exam likes it: every trap comes from the Postgres planner having opinions of its own.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| `vector(n)` | float4 vector, n dimensions | indexable up to **2,000** dimensions |
| `halfvec(n)` | float2 (half precision) vector | indexable up to **4,000** dimensions, half the memory |
| `<->` | L2 (Euclidean) distance | opclass `vector_l2_ops` |
| `<=>` | cosine distance (1 − cos) | opclass `vector_cosine_ops` |
| `<#>` | **negative** inner product | opclass `vector_ip_ops` |
| HNSW | graph, fast, good recall, expensive to build | `m`, `ef_construction`, `hnsw.ef_search` |
| IVFFlat | clusters (k-means), cheap to build | `lists`, `ivfflat.probes`, build **after** loading data |
| `azure.extensions` | extension allowlist on Azure | without it, `CREATE EXTENSION vector` fails |
| PgBouncer | built-in connection pooler | port **6432**, not available on Burstable |

## Enabling pgvector on Azure

On Flexible Server you cannot `CREATE EXTENSION` whatever you like. Azure keeps an **allowlist** in the `azure.extensions` server parameter.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-allow-extensions)

Order of operations:

1. Add `VECTOR` to the `azure.extensions` parameter (Portal → *Server parameters*, or CLI):

   ```bash
   az postgres flexible-server parameter set \
     --resource-group rg --server-name mypg \
     --name azure.extensions --value VECTOR
   ```

   Careful: it is a comma-separated **list**. Setting `VECTOR` overwrites what was there unless you include the rest (e.g. `VECTOR,PG_TRGM,AZURE_AI`).

2. In **every** database where you want vectors:

   ```sql
   CREATE EXTENSION IF NOT EXISTS vector;
   SHOW azure.extensions;                       -- check the allowlist
   SELECT extversion FROM pg_extension WHERE extname = 'vector';
   ```

Key details:

- The extension is called **`vector`**, not `pgvector`. `CREATE EXTENSION pgvector` fails.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-use-pgvector#enable-extension) A favorite distractor.
- The allowlist is **server**-level; `CREATE EXTENSION` is **database**-level.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-use-pgvector#enable-extension)
- Some extensions (e.g. `pg_cron`, `pg_stat_statements`) also need `shared_preload_libraries` and a restart. **`vector` does not.** If an answer says to restart the server for pgvector, it is wrong.
- Azure-specific cousins worth knowing:
    - **`pg_diskann`**: a DiskANN index (Azure only), an alternative to HNSW for large datasets. Also via the allowlist. It depends on `vector`, so `CREATE EXTENSION pg_diskann CASCADE` installs both.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-use-pgdiskann) From version 0.6 it indexes up to **16,000** dimensions with product quantization (marked as preview in the docs).[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-use-pgdiskann)
    - **`azure_ai`**: call Azure OpenAI from SQL, e.g. `azure_openai.create_embeddings('deployment-name', 'text')`. The embedding is generated inside the database, with no application code.[^](https://learn.microsoft.com/azure/postgresql/azure-ai/generative-ai-azure-openai)

## Data types

```sql
CREATE TABLE docs (
  id        bigserial PRIMARY KEY,
  content   text NOT NULL,
  metadata  jsonb NOT NULL DEFAULT '{}',
  embedding vector(1536)          -- text-embedding-3-small / ada-002
);
```

| Type | Element | Max dimensions in a column | Max dimensions in an HNSW/IVFFlat index |
|---|---|---|---|
| `vector` | float4 (4 B) | 16,000 | **2,000** |
| `halfvec` | float2 (2 B) | 16,000 | **4,000** |
| `bit` | 1 bit | large | 64,000 (Hamming/Jaccard) |
| `sparsevec` | non-zero elements | large | 1,000 **non-zero** elements (HNSW only)[^](https://github.com/pgvector/pgvector/tree/v0.8.7#hnsw) |

Where people trip up:

- **The column must declare its dimensions** to be indexed. `embedding vector` (without `(1536)`) can be created, but the index fails with `column does not have dimensions`.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#limits)
- **`text-embedding-3-large` = 3,072 dimensions.** That is more than 2,000, so an index on `vector(3072)` fails with `column cannot have more than 2000 dimensions for hnsw index`[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#limits). Options:
    1. `halfvec(3072)` (limit 4,000), or an index on an **expression with a cast**:

       ```sql
       CREATE INDEX ON docs USING hnsw ((embedding::halfvec(3072)) halfvec_cosine_ops);
       -- the query MUST use the same cast, otherwise the index sits idle:
       SELECT id FROM docs
       ORDER BY embedding::halfvec(3072) <=> '[...]'::halfvec(3072) LIMIT 5;
       ```

    2. The `dimensions` parameter of text-embedding-3 (e.g. 1536 or 1024). v3 models support it; ada-002 does not.[^](https://learn.microsoft.com/azure/foundry/foundry-models/concepts/models-sold-directly-by-azure#embeddings)
    3. **DiskANN** on Azure, with product quantization turned on:

       ```sql
       CREATE INDEX ON docs USING diskann (embedding vector_cosine_ops)
       WITH (product_quantized = true);
       ```

    4. Binary quantization (`bit`) plus reranking. Too much work for the exam, but know the keyword.
- You **can** store more than 2,000 dimensions. You just cannot index them as `vector`.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#limits) Without an index you get exact search, i.e. a full scan. It works, slowly.

## Distances and operators

### The three metrics (plus two exotic ones)

| Operator | Metric | Range | Smaller value = | Function |
|---|---|---|---|---|
| `<->` | L2 (Euclidean) | 0 … ∞ | closer | `l2_distance(a,b)` |
| `<=>` | cosine **distance** = 1 − cos(θ) | 0 … 2 | closer | `cosine_distance(a,b)` |
| `<#>` | **negative** inner product = −(a·b) | −∞ … ∞ | closer | `inner_product(a,b)` (returns a **positive** value!) |
| `<+>` | L1 (Manhattan) | 0 … ∞ | closer | `l1_distance(a,b)` |
| `<~>`, `<%>` | Hamming, Jaccard | for `bit` | closer | |

### Why is the inner product negative

Postgres indexes can only scan in **ascending** order (`ORDER BY ... ASC`).[^](https://github.com/pgvector/pgvector/tree/v0.8.7#getting-started) The inner product is a similarity (more = better), so pgvector negates it, making the "closest" row the smallest value so that `ORDER BY x <#> q LIMIT k` can use the index.

```sql
-- correct: most similar first, index used
SELECT id, (embedding <#> :q) * -1 AS inner_product
FROM docs ORDER BY embedding <#> :q LIMIT 5;

-- cosine similarity instead of distance:
SELECT id, 1 - (embedding <=> :q) AS cosine_similarity
FROM docs ORDER BY embedding <=> :q LIMIT 5;
```

Trap: `ORDER BY 1 - (embedding <=> :q) DESC` gives **the same order**, but **the index is not used**. The planner sees an expression, not the operator. `ORDER BY embedding <=> :q DESC` has the same effect (the farthest rows, without an index). Compute similarity in `SELECT`, and **always** sort by the bare operator, ascending.

Second trap: the `inner_product(a, b)` function returns the **ordinary** (positive) product, while the `<#>` operator returns the **negative** one. Functions never use the index, so sort by the operator anyway.

### Which metric to choose

- **Cosine (`<=>`)**: direction matters, length does not. The safe default for text embeddings. If unsure, pick this.
- **Inner product (`<#>`)**: for **normalized** vectors (length 1), it gives **the same ranking** as cosine and is cheaper (no division by norms). Azure OpenAI embeddings **are normalized**, so Microsoft explicitly recommends `<#>` for performance.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#performance)
- **L2 (`<->`)**: when the vector magnitude also matters (e.g. numeric features, non-NLP). For normalized vectors the ranking is the same too, because ‖a−b‖² = 2 − 2·cos.

Exam takeaway: **for normalized embeddings, all three give the same ranking**. They differ in the numeric value and the compute cost. If the question asks for "the fastest with OpenAI embeddings", the answer is inner product. If the vectors are **not** normalized and semantics matter, pick cosine.

Rule from the model itself: **use the metric the model was trained with or the vendor recommends.** For OpenAI that is cosine (≡ inner product after normalization).

## Operator classes: the query operator must match the index

You build an index **for one metric**, chosen through the operator class[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#selecting-the-index-access-function):

| Metric | `vector` opclass | `halfvec` opclass | Operator in `ORDER BY` |
|---|---|---|---|
| L2 | `vector_l2_ops` | `halfvec_l2_ops` | `<->` |
| Inner product | `vector_ip_ops` | `halfvec_ip_ops` | `<#>` |
| Cosine | `vector_cosine_ops` | `halfvec_cosine_ops` | `<=>` |
| L1 | `vector_l1_ops` (HNSW only) | `halfvec_l1_ops` | `<+>` |
| Hamming / Jaccard | `bit_hamming_ops` / `bit_jaccard_ops` | | `<~>` / `<%>` |

```sql
CREATE INDEX docs_emb_hnsw ON docs USING hnsw (embedding vector_cosine_ops);

-- USES the index:
SELECT id FROM docs ORDER BY embedding <=> :q LIMIT 10;

-- does NOT use the index (L2 vs a cosine index) → sequential scan + sort:
SELECT id FROM docs ORDER BY embedding <-> :q LIMIT 10;
```

No error, no warning. The query works, just 100× slower. That is why the exam loves it: "the query is slow despite the index, why?". Answer: operator ≠ opclass, or no `LIMIT`, or `DESC`, or an expression instead of the bare operator.

Conditions for a vector index to be used at all:

1. `ORDER BY column <op> constant` (op matching the opclass),
2. **ASC** order (the default),
3. a **`LIMIT`** is present,
4. the column/expression is identical to the index definition (the halfvec cast!).

Check: `EXPLAIN SELECT ...` should show `Index Scan using docs_emb_hnsw`. If you see `Seq Scan` + `Sort`, something from the list above is wrong.

Need several metrics? Several indexes. Each costs space and write time.

## Indexes: exact vs ANN

Without an index, pgvector does **exact nearest neighbor search**: it computes the distance to every row. 100% recall, O(n) performance.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#indexing) Up to a few tens of thousands of rows, that can be good enough.

HNSW and IVFFlat are **ANN (approximate nearest neighbor)** indexes. They are fast, but **may return different results than exact search**. That is not a bug, it is the price of speed. Quality is measured as **recall**: what percentage of the true top-k the index found.

### HNSW

Hierarchical Navigable Small World: a multi-layer graph. Search starts on a sparse top layer and descends.

```sql
CREATE INDEX ON docs USING hnsw (embedding vector_cosine_ops)
WITH (m = 16, ef_construction = 64);

SET hnsw.ef_search = 100;  -- per session / per transaction (SET LOCAL)
```

| Parameter | When | Default | Bigger = |
|---|---|---|---|
| `m` | build | **16** | more edges per node → better recall, bigger index, slower build |
| `ef_construction` | build | **64** | better graph → better recall, slower build (must be ≥ 2·m) |
| `hnsw.ef_search` | query | **40** | better recall, slower query |

The build defaults come from the Microsoft guide[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#index-options-1), the query default from the pgvector docs[^](https://github.com/pgvector/pgvector/tree/v0.8.7#query-options).

- **No training step**, so you can create it **on an empty table** and load data later. The index updates itself on INSERT.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#hierarchical-navigable-small-worlds-hnsw)
- Better speed/recall trade-off than IVFFlat.
- Slower build and more memory. The build is much faster when the graph fits in `maintenance_work_mem`; if it does not, you get a NOTICE and the build slows down drastically.[^](https://github.com/pgvector/pgvector/tree/v0.8.7#index-build-time) `max_parallel_maintenance_workers` helps too.
- **`ef_search` caps the number of candidates returned.** With `ef_search = 40`, a query with `LIMIT 100` returns at most ~40 rows.[^](https://github.com/pgvector/pgvector/tree/v0.8.7#filtering) Want more? Raise `ef_search` to at least the LIMIT.

### IVFFlat

Inverted File with Flat compression: splits vectors into `lists` clusters (k-means). A query only searches the `probes` nearest clusters.

```sql
CREATE INDEX ON docs USING ivfflat (embedding vector_cosine_ops)
WITH (lists = 1000);

SET ivfflat.probes = 32;
```

| Parameter | When | Default / recommendation | Bigger = |
|---|---|---|---|
| `lists` | build | `rows / 1000` up to 1M rows, `sqrt(rows)` above | smaller clusters, faster queries at the same probes, worse recall |
| `ivfflat.probes` | query | default **1** (`sqrt(lists)` since 1.0); start with `lists/10` (≤1M) or `sqrt(lists)` | better recall, slower |

The starting values are Microsoft's recommendation[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#index-options).

- **Needs data at build time** (centroids are computed from the rows in the table). Built on an empty or nearly empty table, the centroids come from nothing. Recall will be terrible and pgvector only emits a NOTICE. Rule: **load the data first, then `CREATE INDEX`**.
- After large data changes the centroids go stale. Then `REINDEX`.
- `probes = lists` means you search everything = exact search (the planner will not use the index at all).[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#inverted-file-with-flat-compression-ivfflat)
- Faster to build and less memory than HNSW, worse speed/recall.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#indexing)

### HNSW vs IVFFlat cheat sheet

| | HNSW | IVFFlat |
|---|---|---|
| Speed/recall | better | worse |
| Build time | longer | shorter |
| Memory | more | less |
| Empty table | OK | **no** (build after loading) |
| Query parameter | `hnsw.ef_search` (40) | `ivfflat.probes` (1) |
| Build parameters | `m` (16), `ef_construction` (64) | `lists` |
| Data keeps changing | copes | needs a periodic REINDEX |

Default exam answer: **HNSW**. IVFFlat when the question stresses fast build, low memory or data loaded once. On Azure there is also **DiskANN** (`pg_diskann`, `USING diskann`) for very large datasets, with no training and a good trade-off.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#disk-approximate-nearest-neighbor-diskann)

### Tuning recall vs latency

- Recall too low → HNSW: raise `hnsw.ef_search` (cheap, no rebuild), then possibly `m`/`ef_construction` (rebuild). IVFFlat: raise `probes`.
- Queries too slow → the opposite.
- `SET LOCAL hnsw.ef_search = 200;` inside a transaction changes it for that query only.

## Metadata filtering in RAG

In RAG you almost always want "find similar, but only for tenant X / category Y / documents after date Z".

### jsonb and GIN

```sql
CREATE INDEX docs_meta_gin ON docs USING gin (metadata);
-- or smaller and faster, but only for @> :
CREATE INDEX docs_meta_gin_path ON docs USING gin (metadata jsonb_path_ops);
```

| Query | `gin (metadata)` (jsonb_ops) | `gin (metadata jsonb_path_ops)` |
|---|---|---|
| `metadata @> '{"category":"faq"}'` | ✅ | ✅ |
| `metadata ? 'author'` (key exists) | ✅ | ❌ |
| `metadata ?| array['a','b']`, `?&` | ✅ | ❌ |
| `metadata->>'category' = 'faq'` | ❌ | ❌ |

Source: the PostgreSQL manual[^](https://www.postgresql.org/docs/current/datatype-json.html#JSON-INDEXING).

Trap: `metadata->>'category' = 'faq'` **does not use GIN**. Either rewrite it with `@>`, or create a B-tree expression index:

```sql
CREATE INDEX ON docs ((metadata->>'category'));
```

If you filter by one fixed field (e.g. `tenant_id`), give it a **regular column** with a B-tree instead of keeping it in jsonb. jsonb is for metadata with a variable structure, not an excuse to skip schema design.

### Filter plus vector: the post-filtering problem

```sql
SELECT id, content FROM docs
WHERE metadata @> '{"category":"faq"}'
ORDER BY embedding <=> :q
LIMIT 10;
```

With an HNSW/IVFFlat index, the `WHERE` filter is applied **after** the index scan.[^](https://github.com/pgvector/pgvector/tree/v0.8.7#filtering) HNSW with `ef_search = 40` pulls ~40 candidates; if only 10% are "faq", **you get ~4 results instead of 10**. No error.

Fixes:

1. **Iterative index scans** (pgvector ≥ 0.8.0): the index keeps scanning until it collects enough results.[^](https://github.com/pgvector/pgvector/tree/v0.8.7#iterative-index-scans)

   ```sql
   SET hnsw.iterative_scan = relaxed_order;   -- or strict_order
   SET hnsw.max_scan_tuples = 20000;          -- default, cost limit
   SET ivfflat.iterative_scan = relaxed_order;
   ```

   **Off** by default in 0.8, on by default for HNSW in 1.0.[^](https://github.com/pgvector/pgvector/blob/master/CHANGELOG.md)
2. Raise `hnsw.ef_search` / `ivfflat.probes`.
3. A **partial index** for a frequent, fixed filter value:

   ```sql
   CREATE INDEX ON docs USING hnsw (embedding vector_cosine_ops)
   WHERE (metadata->>'category') = 'faq';
   ```

   The query must use **exactly the same** condition (`LIKE` instead of `=` → index not used).[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#partial-indexes)
4. **Partitioning** (e.g. by tenant or date) with a vector index per partition.[^](https://learn.microsoft.com/azure/postgresql/extensions/how-to-optimize-performance-pgvector#partitioning)
5. A very selective filter (few matching rows) → a B-tree on the filter column. The planner can then pick the B-tree and do an exact search on a small subset, which can be the best option of all.

### Hybrid search

Vector search plus full-text (`tsvector`, GIN), combined e.g. with Reciprocal Rank Fusion. On Azure, add `azure_ai` and a semantic ranker. It is enough to know it exists and that it means "keyword + vector".

## PgBouncer on Flexible Server

- Built in; enable it with the server parameter **`pgbouncer.enabled = true`** (no restart).[^](https://learn.microsoft.com/azure/postgresql/connectivity/concepts-pgbouncer#enable-and-configure-pgbouncer)
- Connect to **the same host on port 6432** (instead of 5432).
- **General Purpose and Memory Optimized only.** **Burstable has no PgBouncer.** Scaling down to Burstable turns it off.[^](https://learn.microsoft.com/azure/postgresql/connectivity/concepts-pgbouncer#limitations)
- Pool mode is **transaction** by default.[^](https://learn.microsoft.com/azure/postgresql/connectivity/concepts-pgbouncer#enable-and-configure-pgbouncer) Consequence: session state does not survive between transactions, so `SET hnsw.ef_search = 100;` in one transaction may not apply to the next. Use `SET LOCAL` in the same transaction as the query.
- Prepared statements in transaction mode work only when `max_prepared_statements > 0` (default 0).[^](https://learn.microsoft.com/azure/postgresql/connectivity/concepts-pgbouncer#enable-and-configure-pgbouncer) Npgsql/psycopg with auto-prepare can break on this.
- Why it matters for AI: RAG and serverless apps (Functions, scaling Container Apps) open hundreds of short connections. Postgres pays for every connection with a process. PgBouncer absorbs that.

### Pooling modes

`pgbouncer.pool_mode` decides when a server connection goes back to the pool[^](https://www.pgbouncer.org/features.html):

| Mode | Connection is released | Consequence |
|---|---|---|
| `session` | when the client disconnects | everything works, least sharing |
| **`transaction`** (default) | after each transaction | strong reuse, session state is lost |
| `statement` | after each statement | most sharing, but no multi-statement transactions |

Many short, independent transactions → **transaction**. An app that depends on session state, such as temporary tables or session-level `SET` → **session**.

## PostgreSQL basics the exam also asks about

### Composite B-tree indexes

Put the columns compared with `=` **first**, then the one used for a range or for sorting:

```sql
-- WHERE tenant_id = $1 AND created_at >= $2 ORDER BY created_at LIMIT 50
CREATE INDEX ON messages (tenant_id, created_at);
```

Equality on the leading columns, plus an inequality on the next one, limits the part of the index that is read.[^](https://www.postgresql.org/docs/current/indexes-multicolumn.html) A B-tree also returns rows in order, so `ORDER BY ... LIMIT` needs no sort.[^](https://www.postgresql.org/docs/current/indexes-ordering.html)

### Many-to-many relationships

Use a **junction table** with a foreign key to each side.[^](https://learn.microsoft.com/training/modules/build-query-azure-database-postgresql/4-create-manage-schemas) `ON DELETE CASCADE` on one of the keys removes the assignments when the row it **references** is deleted. The rows on the other side stay.

### Memory for each operation

`work_mem` is a limit for **one operation**, such as a sort or a hash. A complex query can use several chunks, and every parallel worker can use its own.[^](https://learn.microsoft.com/azure/postgresql/parameters/parameters-resource-usage-memory) Before you raise it, calculate `sessions × operations × work_mem`.

### Verifying the server certificate

`sslmode=require` only encrypts. `verify-ca` also checks that the certificate comes from a trusted CA, and **`verify-full`** checks the host name too. Give the file with the trusted roots in `sslrootcert`.[^](https://learn.microsoft.com/azure/postgresql/security/security-tls-how-to-connect) `sslcert` and `sslkey` belong to the client.

## Example: Python (psycopg 3 + pgvector)

```bash
pip install "psycopg[binary]" pgvector numpy openai
```

```python
import numpy as np
import psycopg
from pgvector.psycopg import register_vector
from openai import AzureOpenAI

ai = AzureOpenAI(azure_endpoint="https://<res>.openai.azure.com",
                 api_key="...", api_version="2024-10-21")

def embed(text: str) -> np.ndarray:
    r = ai.embeddings.create(model="text-embedding-3-small", input=text)  # model = deployment name
    return np.array(r.data[0].embedding, dtype=np.float32)               # 1536 dimensions

conn = psycopg.connect(
    "host=mypg.postgres.database.azure.com port=6432 dbname=rag "
    "user=app password=... sslmode=require",
    autocommit=True,
)
conn.execute("CREATE EXTENSION IF NOT EXISTS vector")  # needs VECTOR in azure.extensions
register_vector(conn)  # numpy <-> vector; AFTER the extension exists

conn.execute("""
    CREATE TABLE IF NOT EXISTS docs (
        id bigserial PRIMARY KEY,
        content text,
        metadata jsonb DEFAULT '{}',
        embedding vector(1536))""")
conn.execute("CREATE INDEX IF NOT EXISTS docs_hnsw ON docs USING hnsw (embedding vector_cosine_ops)")
conn.execute("CREATE INDEX IF NOT EXISTS docs_meta ON docs USING gin (metadata jsonb_path_ops)")

for text, meta in [("You reset your password in the account panel.", '{"category":"faq"}'),
                   ("Invoices are sent by the 5th day of the month.", '{"category":"billing"}')]:
    conn.execute("INSERT INTO docs (content, metadata, embedding) VALUES (%s, %s, %s)",
                 (text, meta, embed(text)))

q = embed("how do I change my password?")
with conn.transaction():                              # SET LOCAL also works through PgBouncer
    conn.execute("SET LOCAL hnsw.ef_search = 100")
    conn.execute("SET LOCAL hnsw.iterative_scan = relaxed_order")
    rows = conn.execute("""
        SELECT content, 1 - (embedding <=> %s) AS similarity
        FROM docs
        WHERE metadata @> %s
        ORDER BY embedding <=> %s      -- bare operator, ASC, matches vector_cosine_ops
        LIMIT 5""", (q, '{"category":"faq"}', q)).fetchall()

for content, sim in rows:
    print(f"{sim:.3f}  {content}")
```

For .NET developers: the **`Pgvector`** NuGet package (+ `Pgvector.EntityFrameworkCore`), `dataSourceBuilder.UseVector()` in Npgsql, the `Pgvector.Vector` type, and `.OrderBy(x => x.Embedding.CosineDistance(q))` in EF Core. Same rules: operator matching the opclass, `Take(n)` = `LIMIT`.

## Exam traps

1. **`CREATE EXTENSION vector`**, not `pgvector`. First `azure.extensions`. No restart.
2. **`<#>` returns the negative product.** Similarity = `(a <#> b) * -1`. Sort ascending.
3. **`<=>` is a distance, not a similarity.** Similarity = `1 - (a <=> b)`.
4. **The `ORDER BY` operator must match the opclass.** `<->` on a `vector_cosine_ops` index = seq scan.
5. **`ORDER BY ... DESC` or an expression (`1 - (a <=> b)`) in ORDER BY = no index.** No `LIMIT` = no index.
6. **Index limit: 2,000 dimensions for `vector`, 4,000 for `halfvec`.** 3,072 (text-embedding-3-large) → halfvec or fewer `dimensions`.
7. **The column must declare dimensions** (`vector(1536)`) to be indexed.
8. **Build IVFFlat after loading data.** HNSW can be built on an empty table.
9. **Recall too low → raise `hnsw.ef_search` / `ivfflat.probes`.** Not `m`, if the question says "without rebuilding the index".
10. **`ef_search` (40) caps the number of results** as long as iterative scans are off. `LIMIT 100` with ef_search 40 → too few rows.
11. **A WHERE filter with ANN = post-filter → fewer results.** Fix: iterative scans (0.8.0+), a partial index, partitioning.
12. **Normalized embeddings (Azure OpenAI): L2, cosine and IP give the same ranking**; IP is the cheapest.
13. **GIN `jsonb_path_ops` only supports `@>`** (and jsonpath). `->>` with `=` does not use GIN at all.
14. **PgBouncer: port 6432, not on Burstable, transaction mode** → session `SET` gets lost; use `SET LOCAL`.
15. **ANN ≠ exact.** Results with an index can differ from results without one. That is normal.

## Self-check questions

**1. You run `CREATE EXTENSION vector;` on a new Flexible Server and get an error saying the extension is not allowed. What do you do?**
Add `VECTOR` to the `azure.extensions` server parameter (Portal → Server parameters or `az postgres flexible-server parameter set`), then run `CREATE EXTENSION vector` in the database again. No restart and no `shared_preload_libraries` needed.

**2. A colleague writes `CREATE EXTENSION pgvector;`. Will it work?**
No. The extension is called `vector`. "pgvector" is the project name, not the extension name.

**3. `SELECT embedding <#> '[1,0]' FROM t` returns −0.8 for the row `[0.8, 0.6]`. What is the inner product, and why is the result negative?**
The product is 0.8. `<#>` returns the **negative** inner product, because Postgres indexes only scan ascending, so "most similar" must be the smallest value. The real product is `(a <#> b) * -1`.

**4. You have an index `USING hnsw (embedding vector_cosine_ops)`. The query `ORDER BY embedding <-> :q LIMIT 10` is slow. Why?**
`<->` is L2, but the index is built for cosine. The operator must match the opclass (`<=>` ↔ `vector_cosine_ops`), so the planner does a seq scan + sort. Fix: use `<=>`, or add an index with `vector_l2_ops`.

**5. Query: `ORDER BY 1 - (embedding <=> :q) DESC LIMIT 5`. The results are right, but the index is not used. Fix it.**
`SELECT ..., 1 - (embedding <=> :q) AS similarity ... ORDER BY embedding <=> :q LIMIT 5`. Compute similarity in SELECT and sort by the bare operator ascending. An expression and DESC disable the index.

**6. You use Azure OpenAI embeddings (normalized). Which metric gives the fastest queries with an identical ranking?**
Inner product (`<#>`, `vector_ip_ops`). For unit-length vectors, cosine similarity equals the dot product, and IP skips the norms. L2 also gives the same ranking, but IP is the cheapest.

**7. The vectors are NOT normalized, and only semantic similarity (direction) matters. Which metric?**
Cosine (`<=>`). It ignores vector length. IP and L2 would be skewed by different norms.

**8. You create a `vector(3072)` column for text-embedding-3-large and an HNSW index. What happens, and what are your options?**
Error: `column cannot have more than 2000 dimensions for hnsw index`. Options: (a) `halfvec(3072)` or an expression index `(embedding::halfvec(3072)) halfvec_cosine_ops` (limit 4,000; the query must use the same cast), (b) reduce dimensions with the v3 model's `dimensions` parameter (e.g. 1536), (c) no index = exact search (slow), (d) binary quantization + rerank.

**9. The column is defined as `embedding vector` (no number). HNSW index?**
It fails: `column does not have dimensions`. To index, the dimension must be part of the type, e.g. `vector(1536)`.

**10. You create an empty table, add an IVFFlat index right away, then load 2 million rows. Recall is terrible. Why, and how do you fix it?**
IVFFlat computes centroids (k-means) from the data present at build time. On an empty table the centroids are meaningless. Fix: `REINDEX` (or DROP + CREATE) after loading. Next time: data first, then the index. Or use HNSW, which has no training step.

**11. HNSW recall is too low and you cannot rebuild the index. Which parameter?**
Raise `hnsw.ef_search` (default 40), e.g. `SET hnsw.ef_search = 100`. `m` and `ef_construction` require a rebuild.

**12. On pgvector 0.8, a query with `LIMIT 200` on an HNSW index returns ~40 rows. What is wrong?**
`hnsw.ef_search` = 40 caps the candidate list. Raise `ef_search` to at least 200 (or enable iterative scans).

**13. A 500k-row table with IVFFlat. How many `lists` and `probes` to start with?**
`lists = rows/1000 = 500`, `probes = lists/10 = 50`. Above 1M rows: `lists = sqrt(rows)`, `probes = sqrt(lists)`.

**14. What happens when you set `ivfflat.probes` equal to `lists`?**
You search every cluster = exact search, and the planner does not use the index at all. 100% recall, no benefit from the index.

**15. When should you choose IVFFlat over HNSW?**
When fast builds and low memory matter, and the data is loaded once or rarely changes, at the cost of worse speed/recall. Otherwise, HNSW.

**16. RAG on pgvector 0.8: `WHERE metadata @> '{"tenant":"acme"}' ORDER BY embedding <=> :q LIMIT 10` returns 3 rows although acme has thousands of documents. Why? Name 3 fixes.**
The ANN index filters **after** the scan: HNSW returns ~ef_search candidates and only 3 are acme. Fixes: `SET hnsw.iterative_scan = relaxed_order` (pgvector 0.8+), a higher `ef_search`, a partial index `WHERE ...tenant = 'acme'`, partitioning by tenant, a B-tree on tenant (the planner does an exact search on the subset when the filter is selective). Best: tenant as a regular column, not in jsonb.

**17. You have `CREATE INDEX ... USING gin (metadata jsonb_path_ops)`. Which query uses it: `metadata ? 'author'`, `metadata @> '{"lang":"en"}'`, `metadata->>'lang' = 'en'`?**
Only `@>`. `jsonb_path_ops` does not support `?` (you need the default `jsonb_ops`). `->>` with `=` uses no GIN index at all; you need a B-tree expression index on `((metadata->>'lang'))`.

**18. A partial HNSW index has `WHERE category = 'faq'`. The query has `WHERE category LIKE 'faq'`. Is the index used?**
No. The query condition must imply the index condition, and the planner does not treat `LIKE` as `=`. Use exactly `category = 'faq'`.

**19. An Azure Functions app exhausts `max_connections`. The server is on the Burstable tier. Plan?**
The built-in PgBouncer **is not available on Burstable**. Move to General Purpose or Memory Optimized, set `pgbouncer.enabled = true`, and connect on port **6432** (same host). Alternatively, an external pooler or client-side pooling.

**20. Through PgBouncer you run `SET hnsw.ef_search = 200;` in one call and the query in the next. Recall did not improve. Why?**
PgBouncer runs in **transaction** mode. The next transaction may get a different server connection without your SET. Use `SET LOCAL` in the same transaction as the query (or set it per role/database: `ALTER ROLE ... SET hnsw.ef_search = 200`).

**21. Building HNSW on 10M rows, you get a NOTICE that the graph no longer fits in memory and the build takes forever. What do you change?**
Raise `maintenance_work_mem` (for the build session) and possibly `max_parallel_maintenance_workers`. Build the index after loading the data: one bulk load plus one CREATE INDEX is faster than indexing on every INSERT.

**22. Query results with an HNSW index differ from the same query without it. Bug?**
No. HNSW/IVFFlat are approximate NN. Measure recall against exact search. To get closer to exact, raise `ef_search`/`probes`. For exactly exact results, disable the index (e.g. `SET enable_indexscan = off` for testing) or do not create it.

**23. You want to generate embeddings directly in SQL on Azure, without application code. Which extension?**
`azure_ai` (also via `azure.extensions`), with the `azure_openai.create_embeddings('deployment', text)` function. Cast the result to `vector`.

**24. What range does `<=>` return, and what does 0 mean?**
0 … 2 (cosine distance = 1 − cos θ). 0 = same direction, 1 = orthogonal, 2 = opposite.

## Sources

- [Enable and use pgvector – Azure Database for PostgreSQL](https://learn.microsoft.com/en-us/azure/postgresql/extensions/how-to-use-pgvector)
- [Optimize performance when using pgvector – Azure](https://learn.microsoft.com/en-us/azure/postgresql/extensions/how-to-optimize-performance-pgvector)
- [PgBouncer in Azure Database for PostgreSQL](https://learn.microsoft.com/azure/postgresql/connectivity/concepts-pgbouncer)
- [pgvector README](https://github.com/pgvector/pgvector) and [changelog](https://github.com/pgvector/pgvector/blob/master/CHANGELOG.md)
- [pgvector: a guide for DBA, part 2 – indexes (March 2026)](https://www.dbi-services.com/blog/pgvector-a-guide-for-dba-part-2-indexes-update-march-2026/)
