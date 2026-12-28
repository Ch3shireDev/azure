# Przegląd: prezentacja AI-200 a quiz i artykuły

Porównanie 111 slajdów z 300 pytaniami i 16 artykułami. Każda różnica została sprawdzona w Microsoft Learn 28 grudnia 2026.

## A. Nasze błędy i nieaktualne informacje

- [x] A1. **App Insights**: dla nowych aplikacji Microsoft zaleca pakiet `microsoft-opentelemetry` zamiast `azure-monitor-opentelemetry`. W Pythonie próbkowanie ustawia się zmiennymi `OTEL_TRACES_SAMPLER*`, a nie argumentem `sampling_ratio`. Pytania: `ai-otel-distro`, `ai-connection-string`, `ai-sampling`, `ai-entra-ingestion`, `ai-sdk-instrumentation`. Artykuł: Application Insights. ([źródło](https://learn.microsoft.com/azure/azure-monitor/app/opentelemetry-configuration))
- [x] A2. **AKS**: wsparcie dla application routing na NGINX skończyło się w listopadzie 2026, następcą jest Gateway API. Pytania: `aks-app-routing`, `aks-service-loadbalancer`. Artykuł: AKS. ([źródło](https://learn.microsoft.com/azure/aks/app-routing-gateway-api))
- [x] A3. **App Service**: domyślny port własnego kontenera to 80. Pytanie podawało „80 i 8080”. Pytanie: `appservice-websites-port`. ([źródło](https://learn.microsoft.com/azure/app-service/configure-custom-container#configure-port-number))
- [x] A4. **Service Bus**: reguły IP firewall działają też w warstwie Standard. Premium jest potrzebne do private endpoints i service endpoints. Pytanie: `sb-private-network`. Artykuł: Service Bus. ([źródło](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-ip-filtering))
- [x] A5. **ACR, geo-replikacja**: istnieją już endpointy regionalne `<rejestr>.<region>.geo.azurecr.io` (Premium, opcjonalne). Twierdziliśmy, że ich nie ma. Pytanie: `acr-geo-replication-endpoint`. Artykuł: Container Registry. ([źródło](https://learn.microsoft.com/azure/container-registry/container-registry-geo-replication))
- [x] A6. **ACR, content trust**: od 31 maja 2026 nie można go włączyć w nowych rejestrach, a 31 marca 2028 zostanie usunięty. Slajd 18 też jest tu nieaktualny (rola AcrImageSigner). Pytania: `acr-sku`, `acr-push-role`. Artykuł: Container Registry. ([źródło](https://learn.microsoft.com/azure/container-registry/container-registry-content-trust))
- [x] A7. **App Configuration**: historia zmian to 7 dni w Free i Developer, 30 dni w Standard i Premium. Pytanie: `appconfig-restore`. ([źródło](https://learn.microsoft.com/azure/azure-app-configuration/concept-point-time-snapshot))
- [x] A8. **PostgreSQL**: DiskANN (`pg_diskann` od 0.6) indeksuje do 16 000 wymiarów z product quantization (funkcja w wersji preview). Pytanie: `pg-3072-dims`. Artykuł: pgvector. ([źródło](https://learn.microsoft.com/azure/postgresql/extensions/how-to-use-pgdiskann))
- [x] A9. **Event Grid**: na liście handlerów brakowało alertów Azure Monitor (tylko dla Key Vault). Pytanie: `eg-handlers`. Artykuł: Event Grid. ([źródło](https://learn.microsoft.com/azure/event-grid/event-handlers))

## B. Tematy z prezentacji, których u nas brakowało

Każdy dział ma dokładnie 20 pytań, więc nowe pytanie zastępuje takie, które powtarzało inne pytanie z tego samego działu.

- [x] B1. **Container Apps, session affinity** (slajdy 31 i 36): sekcja w artykule, pytanie `aca-session-affinity` zamiast `aca-servicebus-scale`.
- [x] B2. **Container Apps, własna domena i TLS** (slajd 37): sekcja, pytanie `aca-custom-domain` zamiast `aca-keyvault-secret-ref`.
- [x] B3. **Container Apps, konsola kontenera** (slajd 110): sekcja i dopisek w `aca-logs`.
- [x] B4. **AKS, rolling update** (slajd 39): sekcja, pytanie `aks-rolling-update` zamiast `aks-logs-previous`.
- [x] B5. **ACR z ABAC** (slajd 23): `AcrPull` i `--attach-acr` tam nie działają. Rozszerzenie artykułu, pytanie `acr-abac-pull` zamiast `acr-private-endpoint`, dopisek w `acr-aks-pull`.
- [x] B6. **PgBouncer, tryby session, transaction i statement** (slajd 43): tabela, pytanie `pg-pool-modes` zamiast `pg-hnsw-empty-table`.
- [x] B7. **Redis, stałe i przesuwne wygasanie** (slajd 75): sekcja, pytanie `redis-fixed-expiration` zamiast `redis-volatile-lru`.
- [x] B8. **Service Bus, `ServiceBusProcessor`** (slajdy 93 i 106): sekcja, pytanie `sb-processor` zamiast `sb-queue-vs-topic`.
- [x] B9. **Kolejność wdrożenia z Key Vault references** (slajd 109): sekcja w artykule Key Vault, pytanie `kv-deploy-order` zamiast `kv-secrets-user-role`.
- [x] B10. **Uwierzytelnienie a autoryzacja, 401 i 403** (slajd 12): sekcja, pytanie `mi-authn-vs-authz` zamiast `mi-user-assigned-share`.
- [x] B11. **App Configuration, odczyt jednego ustawienia** (slajd 108): przykład `get_configuration_setting()` w artykule.

## C. Bez zmian u nas

- Slajd 69: `query_items("SELECT * FROM c")` bez klucza partycji. Przykład w dokumentacji SDK dodaje `enable_cross_partition_query=True` i tak samo jest w naszym artykule.
- Slajdy 9-14 (Microsoft Foundry) i 19 (Container Instances): tych tematów nie ma na liście umiejętności w [oficjalnym przewodniku do AI-200](https://learn.microsoft.com/credentials/certifications/resources/study-guides/ai-200), więc ich nie dodajemy.
- Slajdy 2-6 i 17 (podstawy kontenerów, wieloetapowy Dockerfile): wiedza ogólna, bez osobnych pytań.
- Pozostałe slajdy zgadzają się z naszymi materiałami.
