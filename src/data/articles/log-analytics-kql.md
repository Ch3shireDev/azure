# Log Analytics and KQL for AI-200: survival course

> As of December 2026. **Kusto Query Language** (KQL) reads the data that Application Insights and Container insights collect. A query is a pipeline: start with a table and pass rows through operators with `|`. About fifteen operators cover the whole exam.

## Map in 30 seconds

| Need | Operator | SQL equivalent |
|---|---|---|
| filter rows | `where` | `WHERE` |
| pick columns | `project` | `SELECT` list |
| add a column | `extend` | `SELECT *, expr` |
| aggregate | `summarize ... by` | `GROUP BY` |
| time buckets | `bin(timestamp, 5m)` | `DATE_TRUNC` |
| first N by value | `top N by col` | `ORDER BY ... LIMIT` |
| combine columns | `join` | `JOIN` |
| combine rows | `union` | `UNION ALL` |
| array to rows | `mv-expand` | `UNNEST` |
| variable | `let` | `WITH` |
| chart | `render` | none |

## Tables and schemas

| Data | Application Insights | Log Analytics workspace |
|---|---|---|
| Incoming requests | `requests` | `AppRequests` |
| Outgoing calls | `dependencies` | `AppDependencies` |
| Logs | `traces` | `AppTraces` |
| Exceptions | `exceptions` | `AppExceptions` |
| Time column | `timestamp` | `TimeGenerated` |
| Success flag | `success` | `Success` |
| Trace ID | `operation_Id` | `OperationId` |

It is the same data under two schemas.[^](https://learn.microsoft.com/azure/azure-monitor/app/data-model-complete#types-of-telemetry) Check which one the question uses. `duration` in `requests` is a number of **milliseconds**, and KQL is **case-sensitive**: `Requests` is an unknown table.

## Filtering

### Time filters with ago

```kusto
requests
| where timestamp > ago(1h) and success == false
```

`ago(1h)` is "now minus one hour". Timespans are written `30s`, `5m`, `1h`, `7d`. Mind the direction: `timestamp < ago(1h)` returns everything **older** than an hour. Equality is `==`; a single `=` assigns.

Filter by time **first**. It cuts the amount of scanned data more than anything else.[^](https://learn.microsoft.com/kusto/query/best-practices#reduce-the-amount-of-data-being-processed)

### String operators

| Operator | Matches | Speed |
|---|---|---|
| `has` | a whole **term** | fast, uses the index |
| `contains` | any substring | slow, scans the text |
| `startswith`, `endswith` | beginning or end | |
| `==` | exact, case-sensitive | fast |
| `=~` | exact, case-insensitive | slower |
| `in` | any value in a list | fast |
| `matches regex` | a regular expression | slowest |

Source: string operators and the term index[^](https://learn.microsoft.com/kusto/query/datatypes-string-operators#understanding-string-terms).

Looking for the word `timeout`? Use **`has`**. `has "time"` does not find `timeout`, because `time` is not a whole term there, while `contains "time"` does. `has` and `contains` ignore case; the `_cs` variants do not.

## Shaping results

### project and extend

```kusto
requests
| extend durationSec = duration / 1000.0     // adds a column, keeps all others
| project timestamp, name, durationSec       // keeps only these
```

- **`extend`** adds computed columns and **keeps everything**.[^](https://learn.microsoft.com/kusto/query/extend-operator)
- **`project`** keeps **only** the listed columns.[^](https://learn.microsoft.com/kusto/query/project-operator)
- `project-away` removes columns, `project-rename` renames them.

### top, take and sort

- **`top 10 by duration desc`**: the ten slowest, sorted.
- `take 10` (or `limit 10`): **any** ten rows, in no particular order.[^](https://learn.microsoft.com/kusto/query/take-operator) Good for a look at the data, wrong for "slowest".
- `sort by duration desc`: sorts everything and returns all rows.

`desc` is the default direction in both `top` and `sort`.[^](https://learn.microsoft.com/kusto/query/top-operator)

### Extracting values with parse

For text with a fixed pattern, such as `Embedded 128 chunks in 942 ms`:

```kusto
traces
| parse message with "Embedded " chunks:int " chunks in " ms:long " ms"
| summarize avg(ms), sum(chunks)
```

**`parse`** creates **typed columns** from the placeholders.[^](https://learn.microsoft.com/kusto/query/parse-operator) Use `extract()` with a regular expression when the format varies, and `parse_json()` for JSON. Better still, log structured attributes and read them from `customDimensions`.

### Reading values from JSON

```kusto
AppTraces
| extend d = parse_json(Message)
| extend Outcome = tostring(d.usage.outcome)
```

**`parse_json()`** turns text into a dynamic value, which you read with dots.[^](https://learn.microsoft.com/kusto/query/parse-json-function) A wrong path gives an empty value, not an error.

### Reusing values with let

```kusto
let window = 2h;
let slow = requests | where timestamp > ago(window) and duration > 1000;
slow
| summarize count() by name
```

`let` names a value, a table expression or a function.[^](https://learn.microsoft.com/kusto/query/let-statement) Each statement ends with a **semicolon**.

## Aggregation

### summarize and count

```kusto
requests
| summarize count() by resultCode
```

Columns that are neither aggregated nor listed after `by` disappear.[^](https://learn.microsoft.com/kusto/query/summarize-operator#returns) Useful functions: `count()`, `countif()`, `dcount()`, `avg()`, `sum()`, `min()`, `max()`, `percentile()`, `make_list()`, `arg_max()`. With sampled data use `sum(itemCount)` instead of `count()`.

### Time buckets with bin

```kusto
requests
| where timestamp > ago(1h) and success == false
| summarize count() by bin(timestamp, 5m)
```

`bin()` rounds each time down to the start of its bucket.[^](https://learn.microsoft.com/kusto/query/bin-function) Grouping by raw `timestamp` gives practically one group per row.

### Failure rate with countif

```kusto
requests
| summarize rate = 100.0 * countif(success == false) / count() by name
```

Two details matter: `countif()` counts only matching rows while `count()` keeps the total[^](https://learn.microsoft.com/kusto/query/countif-aggregation-function), and **`100.0`** forces floating-point math, since dividing integers cuts off the fraction. If you filter failures with `where` first, the total is gone and the rate is always 100%.

With sampling turned on, replace `count()` with `sum(ItemCount)` and `countif(...)` with `sumif(ItemCount, ...)`, because one row stands for several requests.[^](https://learn.microsoft.com/azure/azure-monitor/reference/tables/apprequests)

### Percentiles

```kusto
requests
| where timestamp > ago(24h)
| summarize percentiles(duration, 50, 95, 99) by name
```

Averages hide slow outliers; p95 and p99 show them. `percentile(duration, 95)` returns one value, `percentiles()` several.[^](https://learn.microsoft.com/kusto/query/percentiles-aggregation-function)

### Distinct counts

`dcount(user_Id)` returns the number of **distinct** values. It is an estimate (HyperLogLog), fast and accurate enough for dashboards.[^](https://learn.microsoft.com/kusto/query/dcount-aggregation-function#estimation-accuracy) `count()` counts rows, not users. For an exact number, use `summarize by user_Id | count`.

### Latest row per group

```kusto
ContainerLogV2
| summarize arg_max(TimeGenerated, *) by PodName
```

**`arg_max(TimeGenerated, *)`** returns the **whole row** with the latest time in each group.[^](https://learn.microsoft.com/kusto/query/arg-max-aggregation-function) `max(TimeGenerated)` returns only the time. `arg_min` finds the first row.

## Charts and time series

### render timechart

```kusto
requests
| where timestamp > ago(6h)
| summarize count() by bin(timestamp, 5m), cloud_RoleName
| render timechart
```

`render` comes **last** and only draws;[^](https://learn.microsoft.com/kusto/query/render-operator) the buckets come from `bin()`. The extra `by` column gives one line per service. Other types: `barchart`, `columnchart`, `piechart`, `areachart`.

### Filling gaps with make-series

`summarize ... by bin()` returns no row for an empty interval, so the chart draws a line straight across it. **`make-series`** fills the gaps[^](https://learn.microsoft.com/kusto/query/make-series-operator):

```kusto
exceptions
| make-series errors = count() default=0 on timestamp from ago(1d) to now() step 5m
| render timechart
```

Its output is one row with arrays, ready for functions such as `series_decompose_anomalies()`.

## Combining data

### Joining requests and exceptions

```kusto
requests
| where timestamp > ago(24h) and success == false
| join kind=inner (exceptions | where timestamp > ago(24h)) on operation_Id
| project name, type
```

`operation_Id` identifies the whole trace, so it links a request with the exceptions thrown while handling it. Joining on `name` or `timestamp` matches unrelated rows. If both tables have a column with the same name, the right one gets a `1` suffix (`name1`).

### Join kinds

| Kind | Returns |
|---|---|
| **`innerunique`** (default) | inner join after **removing duplicate keys on the left** |
| `inner` | every matching pair |
| `leftouter` | all left rows, matched or not |
| `leftanti` | left rows **without** a match |
| `leftsemi` | left rows with a match, left columns only |

Source: join flavors[^](https://learn.microsoft.com/kusto/query/join-operator#returns).

The **default is not a plain inner join**. If several left rows share a key, only one of them survives. When rows are missing, write `kind=inner`.

For performance, filter both sides before joining and put the **smaller table on the left**.[^](https://learn.microsoft.com/kusto/query/join-operator)

### union

`join` puts columns side by side. **`union`** puts rows under each other:

```kusto
union withsource=Source requests, dependencies
| where timestamp > ago(1h) and success == false
| project timestamp, Source, name, resultCode
```

**`withsource=Source`** adds a column with the table name. Wildcards work too: `union App*`.[^](https://learn.microsoft.com/kusto/query/union-operator#parameters)

### Expanding arrays with mv-expand

`mv-expand` turns one row holding an array into **one row per element**[^](https://learn.microsoft.com/kusto/query/mv-expand-operator):

```kusto
traces
| mv-expand id = customDimensions.retrievedDocIds
| summarize count() by tostring(id)
```

Expanded values are `dynamic`, so convert them with `tostring()` before grouping. If the attribute was stored as text, wrap it first: `parse_json(tostring(...))`. The opposite operation is `make_list()`.

## Container logs in ContainerLogV2

Container insights on AKS writes stdout and stderr to **`ContainerLogV2`**:

```kusto
ContainerLogV2
| where TimeGenerated > ago(30m) and LogSource == "stderr"
| where PodNamespace == "prod" and PodName startswith "rag-api"
| project TimeGenerated, PodName, ContainerName, LogMessage
```

| Column | Content |
|---|---|
| `PodName`, `PodNamespace`, `ContainerName` | where the line came from |
| `LogSource` | `stdout` or `stderr` |
| `LogMessage` | the text, or dynamic JSON |
| `LogLevel` | detected severity |

Source: the table schema[^](https://learn.microsoft.com/azure/azure-monitor/containers/container-insights-logs-schema#table-comparison).

The old `ContainerLog` table has no pod names, needs joins with inventory tables, and support for it ended on 30 September 2026.[^](https://learn.microsoft.com/azure/azure-monitor/containers/container-insights-logs-schema) Related tables: `KubePodInventory` (state and restarts), `KubeEvents`, `InsightsMetrics`.

`ContainerLogV2` also supports the cheaper **Basic logs** plan: lower ingestion cost, but you pay for the data each query scans.[^](https://learn.microsoft.com/azure/azure-monitor/logs/basic-logs-query)

## Log search alerts

A log search alert runs a query on a schedule and compares a number with a **threshold**:

```kusto
requests
| where name == "POST /chat"
| summarize failureRate = 100.0 * countif(success == false) / count() by bin(timestamp, 5m)
```

The rule settings are described in the docs[^](https://learn.microsoft.com/azure/azure-monitor/alerts/alerts-create-log-alert-rule).

- return the **measure** itself (the rate) and let the rule compare it with 5,
- match `bin()` to the rule's **aggregation granularity**,
- **split by dimensions** (for example `cloud_RoleName`) to alert per service.

Counting failures alone is misleading: 50 errors matter with 100 requests, but not with a million.

## Exam traps

- "Keep all columns and add one" → `extend`. "Slowest ten" → `top`, not `take`.
- "Whole word, fastest" → `has`.
- "Rows missing after a join" → the default `innerunique`.
- "Chart skips empty intervals" → `make-series ... default=0`.
- "Latest full row per pod" → `arg_max(TimeGenerated, *)`.
- "Rate is always 0" → integer division, use `100.0`.
- `=` instead of `==`, `<` instead of `>` with `ago()`: read answers character by character.

Further reading: [KQL overview](https://learn.microsoft.com/kusto/query/), [query best practices](https://learn.microsoft.com/kusto/query/best-practices), [join operator](https://learn.microsoft.com/kusto/query/join-operator), [ContainerLogV2 schema](https://learn.microsoft.com/azure/azure-monitor/containers/container-insights-logs-schema), [log search alert rules](https://learn.microsoft.com/azure/azure-monitor/alerts/alerts-create-log-alert-rule).
