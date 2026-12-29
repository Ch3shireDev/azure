# Przegląd treści z dokumentacją Microsoftu

29 grudnia 2026 sprawdzono wszystkie 300 pytań i 16 artykułów. Źródłem jest Microsoft Learn, a tam, gdzie temat należy do kogoś innego, dokumentacja Kubernetesa, Redisa, PostgreSQL, pgvector, PgBouncera, KEDA, OpenTelemetry i W3C.

## Przypisy

- Małe numery w indeksie górnym prowadzą do strony, a gdy się da, do konkretnej sekcji, która potwierdza zdanie. Ma je każde wyjaśnienie i każdy artykuł.
- W źródle zapis to `[^](https://...)`, a numerację robi `src/lib/citations.ts`.
- Zdanie bez przypisu to wniosek, przykład, wiedza ogólna albo coś, czego nie potwierdzono osobnym źródłem.

## Poprawione błędy

| Dział | Co było źle lub nieaktualne | Pytania |
|---|---|---|
| Cosmos DB | Twierdziliśmy, że kontener lease nie może mieć klucza `/partitionKey`. Nowsze wersje biblioteki to obsługują, wymóg `/id` dotyczy Azure Functions. | `cosmos-lease-pk` |
| Cosmos DB | „Spójność można tylko osłabić” dotyczy ustawienia `ConsistencyLevel`. Istnieje już `ReadConsistencyStrategy` (preview), które pozwala też wzmocnić odczyt. | `cosmos-strong-multiwrite` |
| Cosmos DB | API for PostgreSQL jest wycofywane i niezalecane dla nowych projektów. | artykuł |
| pgvector | Wersja 1.0 (8 grudnia 2026) włącza iterative scan dla HNSW i zmienia domyślne `probes`. Azure ma na razie 0.8.7, więc pytania mówią teraz wprost o 0.8. | `pg-ef-search-limit`, `pg-recall-no-rebuild`, `pg-post-filter` |
| pgvector | Podany punkt startowy `probes ≈ sqrt(lists)` dotyczy tylko tabel powyżej 1 mln wierszy. Poniżej jest to `lists / 10`. | `pg-hnsw-vs-ivfflat` |
| Redis | Link prowadził do strony starej usługi Azure Cache for Redis. Brakowało też informacji, że HA nie da się wyłączyć w istniejącej instancji. | `redis-ha-dev` |
| Container Registry | `acr purge --keep` nie chroni najnowszych tagów w repozytorium, robi to `--min-tags`. Polecenie jest nadal w preview. | `acr-purge` |
| App Service | Nową wartość z Key Vault pobiera zmiana ustawień, a nie samo ponowne uruchomienie. Zmieniona treść poprawnej odpowiedzi. | `appservice-kv-rotation` |
| App Service | `--enable-cd true` w CLI tylko wypisuje adres webhooka, trzeba go jeszcze dodać w ACR. | `appservice-cd-webhook` |
| Container Apps | Sekret z Key Vault bez wersji odświeża się sam w ciągu 30 minut, razem z restartem rewizji. | `aca-secrets` |
| AKS | Od Kubernetesa 1.37 HPA potrafi zejść do zera, ale tylko na metrykach zewnętrznych i obiektowych. Opcja `--cpu-percent` to teraz `--cpu`. | `aks-keda-addon`, `aks-requests-for-hpa` |
| Event Grid | Bez ponowień jest też 403 (dla każdego celu), a dla webhooków 401. Trzy linki prowadziły do stron o innej treści. | `eg-no-retry-codes`, `eg-webhook-validation`, `eg-handshake-manual`, `eg-publish-auth` |
| Functions | `WEBSITE_TIME_ZONE` nie działa na Linuksie w planach Flex Consumption i Consumption. | `func-timer-cron` |
| Key Vault | `vnetRouteAllEnabled` zastąpiła właściwość `outboundVnetRouting.applicationTraffic`. | `kv-firewall-trusted` |
| App Configuration | Zapis nie idzie tylko do repliki źródłowej, można pisać do każdej. | `appconfig-geo-replication` |
| App Configuration | Poza kluczem sentinel dostawcy .NET, JavaScript i Go umieją obserwować wszystkie wybrane klucze. | `appconfig-sentinel-why` |
| Managed identity | Przy kilku tożsamościach user-assigned bez wskazania jednej pobranie tokenu kończy się błędem, a nie wybraniem złej. | `mi-default-azure-credential` |
| Application Insights | Strona o distributed tracing prowadzi dziś do opisu starego SDK. Linki zmienione na W3C i Service Bus. | `ai-distributed-tracing`, `ai-sb-propagation` |
| KQL | `requests.duration` to liczba milisekund, więc `duration > 2s` nie działa. | `ai-parent-child-kql`, `kql-let` |
| KQL | Tabele Basic obsługują już pełny KQL. Różnica to opłata za przeskanowane dane. | `kql-container-logs` |

## Nowa treść: SpanKind

- Pytanie `ai-span-kind-rpc` zastąpiło `ai-traceparent`, bo nagłówek `traceparent` jest już w `ai-distributed-tracing`.
- Sekcja „Choosing the span kind” w artykule o Application Insights.

## Nowa treść: wybór usługi kontenerowej

- Pytanie `aca-choose-service` zastąpiło `aca-secret-update`, bo restart po zmianie sekretu opisują już `aca-secrets` i `aca-app-vs-revision-scope`.
- Sekcja „Choosing a container service” w artykule o Container Apps.

## Czego nie potwierdzono

- Cena autoscale w Cosmos DB, około 1,5 raza wyższa za RU niż w trybie ręcznym. Nie ma jej na sprawdzonych stronach, więc zdanie nie ma przypisu.
