# Azure Kubernetes Service for AI-200: survival course

> As of December 2026. AI-200 does not expect a Kubernetes administrator. It expects you to deploy a container, find out why a pod is not running, and connect pods to Azure **without secrets**.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Deployment | desired state for pods | `replicas`, rolling updates |
| Service | stable address for pods | `LoadBalancer` = public IP |
| ConfigMap / Secret | configuration for pods | a Secret is base64, not encryption |
| Requests / limits | reserved vs maximum resources | Pending vs OOMKilled |
| Probes | startup, liveness, readiness | readiness controls traffic |
| HPA / cluster autoscaler | scales pods / scales nodes | HPA needs CPU **requests** |
| KEDA | event-driven scaling | scale to zero |
| Workload identity | a pod signs in as a managed identity | federated credential |
| Container insights | logs and metrics in Log Analytics | `ContainerLogV2` |

## Connecting to a cluster

```bash
az aks get-credentials -g rg-ai -n aks-ai
kubectl get nodes
```

The command merges the cluster into your **kubeconfig**. With Entra integration, `kubelogin` signs you in. Avoid `--admin`: it bypasses Entra ID and auditing by user. `az aks show` only prints the Azure resource, and `az login` alone does not configure `kubectl`.

## Core objects

### Deployments and replicas

A **Deployment** creates a **ReplicaSet**, which keeps the requested number of pods running:

```yaml
apiVersion: apps/v1
kind: Deployment
metadata: { name: rag-api }
spec:
  replicas: 3
  selector: { matchLabels: { app: rag-api } }
  template:
    metadata: { labels: { app: rag-api } }
    spec:
      containers:
        - name: api
          image: contosoai.azurecr.io/rag-api:1.4.0
          resources:
            requests: { cpu: 250m, memory: 512Mi }
            limits: { memory: 1Gi }
```

If a node dies, replacement pods start elsewhere. A bare Pod is never recreated, a DaemonSet runs one pod per node, and a Job runs to completion. Roll back with `kubectl rollout undo deployment/rag-api`.

### Rolling updates

To release a new image, change it in the manifest and apply the manifest:

```bash
kubectl apply -f deployment.yaml
kubectl rollout status deployment/rag-api   # waits until the rollout is done
kubectl rollout undo deployment/rag-api     # back to the previous revision
```

Every change of the **pod template** starts a rolling update: new pods start, become ready, and only then do old ones stop. `maxSurge` and `maxUnavailable` (25% each by default) set the pace. Do not delete the Deployment and do not scale it to zero for a release, because both cause downtime. Pushing a new image under the **same tag** changes nothing in the template, so no rollout starts.

### Service types

| Type | Reachable from |
|---|---|
| ClusterIP (default) | inside the cluster |
| NodePort | a port on every node |
| **LoadBalancer** | a **public IP** through Azure Load Balancer (or internal, with an annotation) |
| ExternalName | DNS alias to something outside |

### ConfigMaps and Secrets

- **ConfigMap**: non-sensitive settings, such as a model name.
- **Secret**: sensitive values, but only **base64-encoded**. Anyone who can read the object can read the value.

Both reach pods as environment variables or mounted files. Environment variables are read at start, so changing a ConfigMap requires `kubectl rollout restart`. For real secrets, prefer Key Vault (see below).

### Ingress and application routing

A `LoadBalancer` Service works at layer 4. Routing by **host and path** with TLS needs a layer 7 entry point. The **application routing add-on** gives you a managed one, in two variants:

| Variant | You write | Status |
|---|---|---|
| **Gateway API** | `Gateway` + `HTTPRoute` | the recommended successor |
| Managed NGINX | `Ingress` | security patches only through **November 2026** |

```bash
az aks update -g rg-ai -n aks-ai --enable-gateway-api --enable-app-routing-istio
```

```yaml
apiVersion: gateway.networking.k8s.io/v1
kind: HTTPRoute
metadata: { name: rag-api }
spec:
  parentRefs: [{ name: public-gateway }]      # a Gateway with gatewayClassName: approuting-istio
  hostnames: ["api.contoso.com"]
  rules:
    - matches: [{ path: { type: PathPrefix, value: /chat } }]
      backendRefs: [{ name: rag-api, port: 80 }]
```

The NGINX variant (`az aks approuting enable`, `ingressClassName: webapprouting.kubernetes.azure.com`) is built on the Ingress NGINX project, which retired in March 2026. You will still meet it in older clusters and older exam questions. Other supported options are Application Gateway for Containers and the Istio add-on.

## Troubleshooting pods

### Pod states

| Status | Meaning | Usual cause |
|---|---|---|
| `Pending` | not scheduled on a node | not enough CPU or memory, taints, unbound volume |
| `ImagePullBackOff` | the image cannot be pulled | wrong name or tag, missing AcrPull |
| `CrashLoopBackOff` | the container starts and exits, again and again | app error, bad config, aggressive liveness probe |
| `OOMKilled` | killed for using too much memory | limit too low, memory leak |

Start with `kubectl describe pod <name>`: the **Events** section usually names the cause.

### Logs of a crashed container

After a restart, plain `kubectl logs` shows the **new** container, which may have printed nothing. Ask for the previous one:

```bash
kubectl logs rag-api-7d9f --previous
```

`describe` shows the exit code and events but not the output. `exec` does not work in a container that keeps crashing.

### Image pull errors

Check the image name and tag, then the permissions:

```bash
az aks update -g rg-ai -n aks-ai --attach-acr contosoai
az aks check-acr -g rg-ai -n aks-ai --acr contosoai.azurecr.io
```

`--attach-acr` gives the kubelet identity **AcrPull**. A crash in the app, a failing probe or missing memory never shows up as `ImagePullBackOff`.

### Requests, limits and Pending pods

**Requests** are what the scheduler reserves. A pod that requests 16 GiB never fits on nodes with 8 GiB, no matter how many there are. The cluster autoscaler adds nodes of the **same size**, so it cannot help. Lower the request, or add a node pool with **bigger VMs**.

### OOMKilled

Exit code **137** (128 + SIGKILL) with reason `OOMKilled` means the container crossed its **memory limit**. Raise the limit or use less memory. A CPU limit never kills a container; it only **throttles** it.

## Health probes

| Probe | Controls |
|---|---|
| startupProbe | holds back the other probes until a slow app has started |
| **readinessProbe** | whether the pod receives **traffic** from the Service |
| livenessProbe | whether the container is **restarted** |

```yaml
startupProbe:
  httpGet: { path: /healthz, port: 8000 }
  periodSeconds: 2
  failureThreshold: 30        # up to 60 s to start
readinessProbe:
  httpGet: { path: /ready, port: 8000 }
  periodSeconds: 5
```

503 errors during a rolling update mean traffic arrives before the model is loaded: add a **readiness** probe. The rollout also waits for new pods to be ready before removing old ones. A liveness probe for this purpose makes things worse, because it restarts the pod while it is still loading.

## Scaling

### Pods vs nodes

- **Horizontal Pod Autoscaler (HPA)** changes the number of **pods**.
- **Cluster autoscaler** changes the number of **nodes**. It reacts to pods that are `Pending`.

```bash
az aks update -g rg-ai -n aks-ai \
  --enable-cluster-autoscaler --min-count 2 --max-count 10
```

HPA adds pods, the nodes fill up, pods go Pending: you need the cluster autoscaler too. (Node autoprovisioning is the newer option that also picks the VM size.)

### HPA needs resource requests

CPU utilization is **usage divided by request**. Without a CPU request there is nothing to divide by, and `kubectl get hpa` shows `<unknown>/70%`. Add `resources.requests.cpu` to **every** container in the pod.

### KEDA

HPA on CPU cannot scale to zero and knows nothing about queues. The **KEDA add-on** (`az aks update --enable-keda`) does both. A `ScaledObject` connects a Deployment to an event source:

```yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata: { name: embedder }
spec:
  scaleTargetRef: { name: embedder }
  minReplicaCount: 0
  maxReplicaCount: 20
  triggers:
    - type: azure-servicebus
      metadata: { namespace: sb-ai, queueName: embeddings, messageCount: "5" }
      authenticationRef: { name: sb-workload-identity }
```

The `TriggerAuthentication` object referenced at the end lets the scaler use workload identity.

## Node pools, taints and tolerations

- A **taint** on a node repels pods: `sku=gpu:NoSchedule`.
- A **toleration** on a pod means it is *allowed* on that node. It does not attract it.
- A **node selector** or affinity attracts the pod to the node.

To dedicate a GPU pool you need **both**:

```yaml
tolerations:
  - { key: sku, operator: Equal, value: gpu, effect: NoSchedule }
nodeSelector:
  agentpool: gpupool
```

With only the toleration, inference pods still land on regular nodes. With only the selector, the taint blocks them.

## Identity and access

### Workload identity

Pods get Entra tokens **without any stored credential**. Five steps:

1. Enable the features: `az aks update --enable-oidc-issuer --enable-workload-identity`.
2. Create a **user-assigned managed identity** and give it roles, such as Key Vault Secrets User.
3. Create a service account annotated with `azure.workload.identity/client-id: <client-id>`.
4. Create the **federated identity credential**, the trust between the two:

```bash
az identity federated-credential create --name rag-api-fic \
  --identity-name id-rag-api --resource-group rg-ai \
  --issuer "$AKS_OIDC_ISSUER" \
  --subject system:serviceaccount:default:rag-api
```

5. Label the pod `azure.workload.identity/use: "true"` and set its `serviceAccountName`.

`DefaultAzureCredential` then works unchanged. The step questions leave out is almost always **number 4**. Without it, Entra ID has no reason to trust the cluster's token. The subject must match the namespace and service account exactly.

### Key Vault secrets as files

The **Azure Key Vault provider for the Secrets Store CSI Driver** mounts secrets straight from the vault as files:

```bash
az aks enable-addons -g rg-ai -n aks-ai --addons azure-keyvault-secrets-provider
```

A `SecretProviderClass` lists the vault and objects, and the pod mounts it as a CSI volume. Use workload identity to authenticate. Autorotation is optional (`--enable-secret-rotation`).

### Azure RBAC for Kubernetes

With Entra integration and `--enable-azure-rbac`, **Azure role assignments** control access to the Kubernetes API, with no RoleBinding YAML:

```bash
az role assignment create --assignee <group-id> \
  --role "Azure Kubernetes Service RBAC Reader" \
  --scope "$AKS_ID/namespaces/team-a"
```

The scope can be a **single namespace**. RBAC Reader sees most objects but not Secrets; the others are RBAC Writer, RBAC Admin and RBAC Cluster Admin. Do not confuse them with *Azure Kubernetes Service Contributor*, which manages the Azure resource.

## Monitoring with Container insights

Container insights, the `monitoring` add-on, sends container **stdout/stderr**, inventory and performance data to a Log Analytics workspace:

```bash
az aks enable-addons -g rg-ai -n aks-ai --addons monitoring \
  --workspace-resource-id <workspace-id>
```

Main tables: `ContainerLogV2` (logs), `KubePodInventory`, `KubeEvents`, `InsightsMetrics`. **Control plane** logs, such as the API server's, need a diagnostic setting instead. Queries are covered in [the KQL article](#/article/log-analytics-kql/container-logs-in-containerlogv2).

## Exam traps

- "Crashed, logs are empty" → `kubectl logs --previous`.
- "Pending, insufficient memory", the request is bigger than a node → bigger nodes, not more nodes.
- "Exit code 137" → memory limit.
- "New image without downtime" → change the manifest, `kubectl apply`, `kubectl rollout status`.
- "Traffic before the model is loaded" → readiness, not liveness.
- "HPA shows `<unknown>`" → missing CPU request.
- "Pods on the GPU pool only" → toleration **and** node selector.
- "Everything configured but no token" → federated identity credential.

Further reading: [AKS scaling options](https://learn.microsoft.com/azure/aks/concepts-scale), [workload identity](https://learn.microsoft.com/azure/aks/workload-identity-overview), [ACR integration](https://learn.microsoft.com/azure/aks/cluster-container-registry-integration), [application routing with the Gateway API](https://learn.microsoft.com/azure/aks/app-routing-gateway-api), [debugging pods](https://kubernetes.io/docs/tasks/debug/debug-application/debug-pods/).
