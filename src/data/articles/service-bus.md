# Azure Service Bus for AI-200: survival course

> As of December 2026, `azure-servicebus` 7.x for Python. Service Bus is an enterprise message **broker**: it stores messages until a receiver settles them. If you know RabbitMQ, most ideas carry over, but the names are different and the exam loves the names.

## Map in 30 seconds

| Concept | What it is | Remember for the exam |
|---|---|---|
| Namespace | the container (`<name>.servicebus.windows.net`) | tier, networking and identity are set here |
| Queue | point-to-point | competing consumers, each message handled **once** |
| Topic | publish/subscribe | each **subscription** gets its own copy |
| Subscription | a virtual queue under a topic | has rules (filter + optional action) |
| Peek-lock | default receive mode | at-least-once: `complete`, `abandon`, `dead_letter`, `defer` |
| Receive-and-delete | alternative receive mode | at-most-once, a crash loses the message |
| DLQ | sub-queue `<entity>/$DeadLetterQueue` | `MaxDeliveryCount` default **10** |
| Sessions | `SessionId` groups related messages | **FIFO** + one receiver per session |
| Duplicate detection | drops repeated `MessageId` | window default 10 min, max 7 days[^](https://learn.microsoft.com/azure/service-bus-messaging/duplicate-detection#duplicate-detection-window-size) |
| Basic / Standard / Premium | tiers | topics, sessions, transactions, duplicate detection need **Standard+** |

## Service Bus vs RabbitMQ

The mental model is close to RabbitMQ: producers send, the broker stores, consumers acknowledge. The differences that matter:

| RabbitMQ | Service Bus | Note |
|---|---|---|
| Queue | Queue | competing consumers in both |
| Exchange (fanout/topic/headers) + bound queues | Topic + subscriptions | in Service Bus the "binding" lives **on the subscription** as a rule |
| Routing key / binding key | SQL or correlation filter | filters read message **properties**, never the body |
| Manual ack (`basic.ack` / `basic.nack`) | Peek-lock + `complete` / `abandon` | lock has a **duration**; RabbitMQ waits for the channel to close |
| Auto-ack | Receive-and-delete | same trade-off: fast, but at-most-once |
| Dead-letter exchange (configured by you) | Dead-letter queue (built in) | every queue and subscription has one, no setup |
| `x-message-ttl` | `TimeToLive` | expired messages can be dead-lettered if enabled |
| Single active consumer / consistent hashing | Message sessions | Service Bus gives FIFO per `SessionId` with a session lock |
| `basic.qos` prefetch | `prefetch_count` | prefetched messages are already locked |
| AMQP 0-9-1 | AMQP 1.0 (plus HTTPS) | different protocol versions, not wire compatible |
| You run the cluster | Fully managed PaaS | scale by tier and messaging units, not by nodes |

The biggest conceptual shift: in RabbitMQ the **producer** picks an exchange and routing key and the bindings decide where it goes. In Service Bus the producer just sends to a topic, and each **subscription** decides what it wants with its filter.

## Namespaces, queues, topics and subscriptions

### Queues: competing consumers

A queue delivers each message to **one** receiver.[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-queues-topics-subscriptions#queues) Ten consumer instances on one queue share the load; that is the competing consumers pattern, used for load leveling and scaling out workers.

```text
producer ──► [ queue ] ──► consumer 1
                       ──► consumer 2   (each message goes to only one of them)
```

### Topics and subscriptions: publish/subscribe

A topic copies each message to **every subscription** whose filter matches. Each subscription behaves like its own queue, with its own DLQ, lock settings and consumers.[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-queues-topics-subscriptions#topics-and-subscriptions) Consumers on the **same** subscription compete; different subscriptions each get a copy.

```text
publisher ──► [ topic ] ──► subscription "billing"  ──► billing service
                        ──► subscription "shipping" ──► shipping service
                        ──► subscription "fraud" (amount > 10000) ──► fraud service
```

Classic trap: one subscription read by three different systems is **not** fan-out. They compete, and each sees only part of the stream.

### Filters and actions

Each subscription has one or more **rules**. A rule = filter + optional action.[^](https://learn.microsoft.com/azure/service-bus-messaging/topic-filters)

- **SQL filter**: SQL-like condition over system and application properties, e.g. `amount > 10000 AND region = 'EU'`.
- **Correlation filter**: equality match on properties such as `CorrelationId`, `Subject`, `To`, `ContentType` or application properties. Cheaper to evaluate than SQL, so prefer it when equality is enough.[^](https://learn.microsoft.com/azure/service-bus-messaging/topic-filters)
- **True filter**: the default rule `$Default` lets everything through. Remove it if you add your own filter, otherwise the subscription still receives everything.[^](https://learn.microsoft.com/azure/service-bus-messaging/topic-filters)
- **Action**: a SQL action can modify properties of the copy that lands in that subscription (`SET priority = 'high'`).

Filters never look at the message body. If you want to filter on `amount`, the publisher must put it in `application_properties`.

## Tiers

| | Basic | Standard | Premium |
|---|---|---|---|
| Queues | yes | yes | yes |
| Topics and subscriptions | no | yes | yes |
| Sessions, transactions, duplicate detection | no | yes | yes |
| Max message size | 256 KB | 256 KB | **100 MB** (over 1 MB needs AMQP) |
| Resources | shared | shared, pay per operation | dedicated **messaging units** (1, 2, 4, 8, 16), fixed price |
| Private endpoints, VNet service endpoints | no | no | **yes** |
| Customer-managed keys, Geo-Replication, JMS 2.0 | no | no | yes |

Sources: Premium and Standard compared[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-premium-messaging), network options by tier[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-ip-filtering#important-points).

Rules of thumb: "needs topics" means Standard at least. "Needs private network access", "large messages" or "predictable performance / isolation" means Premium.

## Receive modes and settlement

### Peek-lock

The default and the one you want almost always. Receiving **locks** the message; it stays in the queue until you settle it.[^](https://learn.microsoft.com/azure/service-bus-messaging/message-transfers-locks-settlement#peeklock)

| Settlement | Effect |
|---|---|
| `complete_message` | done, message removed |
| `abandon_message` | lock released, message available again right away, `DeliveryCount` +1 |
| `dead_letter_message` | moved to the DLQ with your reason |
| `defer_message` | set aside; fetch later **only by sequence number** |
| no answer | lock expires, message comes back, `DeliveryCount` +1 |

The lock duration defaults to **1 minute** and can be at most **5 minutes**.[^](https://learn.microsoft.com/azure/service-bus-messaging/message-transfers-locks-settlement#renew-locks) Longer processing needs lock renewal (`renew_message_lock` or `AutoLockRenewer` in Python). Because a message can be delivered more than once, handlers must be **idempotent**.

### Receive-and-delete

The broker deletes the message when it hands it over. Fastest, simplest, and at-most-once: if the consumer crashes before it finishes, the message is gone.[^](https://learn.microsoft.com/azure/service-bus-messaging/message-transfers-locks-settlement#receiveanddelete) Fits telemetry where losing a sample is fine.

## Dead-letter queue

Every queue and subscription has a dead-letter sub-queue that needs no creation[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-dead-letter-queues#path-to-the-dead-letter-queue):

- `<queue>/$DeadLetterQueue`
- `<topic>/Subscriptions/<subscription>/$DeadLetterQueue`

Messages land there when[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-dead-letter-queues#moving-messages-to-the-dlq):

- `DeliveryCount` exceeds `MaxDeliveryCount` (default **10**): reason `MaxDeliveryCountExceeded`,
- the TTL expires **and** dead-lettering on expiration is enabled: `TTLExpiredException`,
- a message without `SessionId` is sent to a session-enabled entity, the header is too big, or auto-forwarding exceeds 4 hops,
- filter evaluation fails, if dead-lettering on filter errors is enabled,
- your code calls `dead_letter_message(reason=..., error_description=...)`.

Nothing processes the DLQ for you and nothing expires it.[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-dead-letter-queues#the-dead-letter-queue) Monitor it and drain it yourself.

## Message sessions and FIFO

A plain queue is roughly first-in-first-out, but with competing consumers, retries and abandons there is **no ordering guarantee**. The feature that gives a guarantee is **message sessions**:

1. Enable sessions (`requiresSession`) when you **create** the queue or subscription.
2. Senders set `session_id` (for example the order ID).
3. A receiver accepts a session and holds a **session lock**: it alone gets that session's messages, in the order they were sent[^](https://learn.microsoft.com/azure/service-bus-messaging/message-sessions#session-features).
4. Different sessions go to different receivers, so you keep parallelism across orders.

Sessions also carry **session state**, a small blob you can store with the session (`set_state` / `get_state`), useful for workflow progress that must survive a receiver restart.[^](https://learn.microsoft.com/azure/service-bus-messaging/message-sessions#message-session-state)

```python
sender.send_messages(ServiceBusMessage(body, session_id=order_id))

with client.get_queue_receiver("orders", session_id=NEXT_AVAILABLE_SESSION) as receiver:
    for msg in receiver:
        handle(msg)
        receiver.complete_message(msg)
```

## Other message features

| Feature | What it does | Typical exam scenario |
|---|---|---|
| **Scheduled delivery** | `scheduled_enqueue_time_utc`; message is invisible until that time[^](https://learn.microsoft.com/azure/service-bus-messaging/message-sequencing#scheduled-messages) | "send a reminder in 24 hours" |
| **Deferral** | receiver sets a message aside, retrieves it later by sequence number[^](https://learn.microsoft.com/azure/service-bus-messaging/message-deferral) | "step 3 arrived before step 2, keep it for later" |
| **TTL** | `time_to_live`; expired messages are dropped or dead-lettered[^](https://learn.microsoft.com/azure/service-bus-messaging/message-expiration) | "stale prices are useless after 5 minutes" |
| **Duplicate detection** | repeated `MessageId` inside the window is dropped (Standard+)[^](https://learn.microsoft.com/azure/service-bus-messaging/duplicate-detection) | "the sender retries and may send twice" |
| **Auto-forwarding** | queue or subscription forwards to another entity in the same namespace[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-auto-forwarding) | chaining, fan-in, scaling out a topic |
| **Transactions** | group operations on one entity (or "send via") atomically[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-transactions) | "complete the input and send the output, all or nothing" |
| **Prefetch** | client buffers messages ahead | faster, but prefetched messages are locked and the lock can expire in the buffer[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-prefetch#why-is-prefetch-not-the-default-option) |

Remember what each one is **not**: scheduling delays a message but does not order it; deferral postpones one message but does not order a stream; the DLQ stores failures but does not retry them.

### Message TTL and the topic default

The default TTL of a queue or topic is also the **maximum**. A longer TTL on a message is silently shortened to it, and a topic's shorter TTL wins over the one of a subscription.[^](https://learn.microsoft.com/azure/service-bus-messaging/message-expiration#entity-level-expiration)

## Message routing patterns

Service Bus documents four request/reply and routing patterns[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-messages-payloads#message-routing-and-correlation), built on the properties `MessageId`, `CorrelationId`, `ReplyTo`, `SessionId` and `ReplyToSessionId`. These four names show up verbatim in exam answers.

| Pattern | Entity | Who receives | Key properties |
|---|---|---|---|
| Simple request/reply | queue | one consumer | `ReplyTo`, `MessageId` → `CorrelationId` |
| **Multicast request/reply** | **topic** | **multiple subscribers** | `ReplyTo`, `MessageId` → `CorrelationId` |
| Multiplexing | queue/subscription with sessions | one receiver per session | `SessionId` |
| Multiplexed request/reply | shared reply queue with sessions | each publisher gets its own replies | `ReplyToSessionId` → `SessionId` |

### Simple request/reply

The publisher sends a message to a **queue** and expects a reply. `ReplyTo` holds the address of the reply queue. The consumer copies the request's `MessageId` into the reply's `CorrelationId` and sends the reply to `ReplyTo`. One request may produce several replies.

```python
request = ServiceBusMessage("price?", reply_to="replies")
...
reply = ServiceBusMessage("42", correlation_id=request_msg.message_id)
client.get_queue_sender(request_msg.reply_to).send_messages(reply)
```

### Multicast request/reply

Same idea, but the publisher sends to a **topic**, so **multiple subscribers become eligible to consume the message**. Each subscriber may reply. Typical use: discovery or roll-call ("which workers are alive?"). Responders identify themselves with an application property or in the payload. If `ReplyTo` points to a topic, the replies can themselves be fanned out to an audience.

### Multiplexing

A **session** feature: many logical streams share one queue or subscription, and each stream is identified by `SessionId`. A receiver that holds a session lock gets all messages of that session, in order. This is the "many streams, one entity" pattern.

### Multiplexed request/reply

Also a **session** feature. Several publishers share **one reply queue**. Each publisher sets `ReplyToSessionId` on its request; the responder copies that value into the reply's `SessionId`. Each publisher then accepts only its own session on the reply queue and gets only its own replies.

```python
request = ServiceBusMessage("job", reply_to="replies", reply_to_session_id=my_id)
...
reply = ServiceBusMessage("done", session_id=request_msg.reply_to_session_id)
```

## Security and networking

- Prefer **Microsoft Entra ID** with a **managed identity** over SAS connection strings.
- Data-plane RBAC roles: **Azure Service Bus Data Sender**, **Data Receiver**, **Data Owner**. Scope them as narrowly as you can (namespace, queue, topic or subscription).[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-managed-service-identity#assign-a-service-bus-role-to-the-managed-identity)
- In Python: `ServiceBusClient("<ns>.servicebus.windows.net", DefaultAzureCredential())`.
- Private endpoints and VNet service endpoints require **Premium**. **IP firewall rules** also work on Standard, but they only filter public IPv4 addresses.[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-ip-filtering)

## Python SDK cheat sheet

```python
from azure.identity import DefaultAzureCredential
from azure.servicebus import (
    ServiceBusClient, ServiceBusMessage, ServiceBusReceiveMode, ServiceBusSubQueue,
)

client = ServiceBusClient("myns.servicebus.windows.net", DefaultAzureCredential())

with client.get_topic_sender("orders") as sender:
    sender.send_messages(ServiceBusMessage(
        '{"id": 1}',
        application_properties={"amount": 12000},   # filters read properties, not the body
        message_id="order-1",                       # used by duplicate detection
    ))

with client.get_subscription_receiver("orders", "fraud") as receiver:
    for msg in receiver.receive_messages(max_message_count=10, max_wait_time=5):
        try:
            handle(msg)
            receiver.complete_message(msg)
        except PermanentError as e:
            receiver.dead_letter_message(msg, reason="invalid", error_description=str(e))
        except Exception:
            receiver.abandon_message(msg)

# read the DLQ of a queue
dlq = client.get_queue_receiver("orders-q", sub_queue=ServiceBusSubQueue.DEAD_LETTER)

# at-most-once
fast = client.get_queue_receiver("telemetry", receive_mode=ServiceBusReceiveMode.RECEIVE_AND_DELETE)
```

## ServiceBusProcessor in .NET

Python code iterates over a receiver. In .NET, the usual choice is **`ServiceBusProcessor`**, which runs the receive loop for you and calls your handlers. The exam may ask for the order of the steps:

1. create the `ServiceBusClient`,
2. create the processor for a queue or subscription,
3. attach **both** handlers, for messages and for errors,
4. start processing.

```csharp
await using var client = new ServiceBusClient("myns.servicebus.windows.net", new DefaultAzureCredential());
await using var processor = client.CreateProcessor("orders", new ServiceBusProcessorOptions
{
    MaxConcurrentCalls = 4,
    AutoCompleteMessages = false
});

processor.ProcessMessageAsync += async args =>
{
    await HandleAsync(args.Message);
    await args.CompleteMessageAsync(args.Message);
};
processor.ProcessErrorAsync += args => { Log(args.Exception); return Task.CompletedTask; };

await processor.StartProcessingAsync();
```

Both handlers are mandatory.[^](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-dotnet-get-started-with-queues) By default the processor completes a message by itself when the handler returns without an exception (`AutoCompleteMessages`). For queues with sessions there is `ServiceBusSessionProcessor`.

## Exam questions walked through

### Routing pattern for one publisher and many subscribers

> You have an Azure Service Bus queue. You need to ensure a publisher can send messages into a topic and multiple subscribers can become eligible to consume the messages. Which message routing pattern should you use?
>
> - simple request/reply
> - multicast request/reply
> - multiplexing
> - multiplexed request/reply

**Answer: multicast request/reply.** The question paraphrases the Microsoft Learn definition almost word for word: the publisher sends to a **topic** and **multiple subscribers become eligible** to consume. Ignore the "you have a queue" opening; the key words are *topic* and *multiple subscribers*.

- **Simple request/reply**: a queue and a single consumer that replies to `ReplyTo`. No fan-out.
- **Multiplexing**: many streams over one entity, separated by `SessionId`. It is about sessions, not about several subscribers.
- **Multiplexed request/reply**: many publishers sharing one reply queue, using `ReplyToSessionId`. Again sessions, and the fan-out is on the reply side, not the request side.

Mnemonic: **multicast = topic = many receivers**. **Multiplex = sessions**.

### FIFO guarantee

> You need to provide a first in, first out (FIFO) guarantee for message processing. What should you configure?
>
> - dead-letter queue
> - message deferral
> - message sessions
> - scheduled delivery

**Answer: message sessions.** Sessions are the only Service Bus feature that **guarantees** ordered delivery: messages with the same `SessionId` go to one receiver at a time, in the order they were sent.

- **Dead-letter queue**: a parking place for messages that cannot be delivered or processed. It does not order anything, and it exists on every entity anyway.
- **Message deferral**: lets a receiver put one message aside and fetch it later by sequence number. It helps when your code receives something out of order, but it is a workaround you implement yourself, not a FIFO guarantee.
- **Scheduled delivery**: holds a message until a given time. It controls **when** a message appears, not the order in which messages are processed.

## Exam traps

- "Each system needs **its own copy**" → topic + one subscription per system, never one shared subscription.
- "Filter on a field" → the field must be an **application property**; filters never read the body.
- "FIFO", "in order", "same customer handled by one instance" → **sessions**, enabled at entity creation.
- "Processing takes 10 minutes" → lock renewal; the lock maxes out at 5 minutes.
- "Poison message" → DLQ after `MaxDeliveryCount` (10) attempts; you must read the DLQ yourself.
- "Sender may retry, avoid duplicates" → duplicate detection on `MessageId` (Standard+), or idempotent handlers.
- "Topic", "private endpoint", "100 MB message" → check the tier: Basic has no topics, only Premium has private endpoints and large messages.
- "Multicast" → topic. "Multiplexing" → sessions.

Further reading: [Messages, payloads and serialization (routing patterns)](https://learn.microsoft.com/azure/service-bus-messaging/service-bus-messages-payloads), [Message sessions](https://learn.microsoft.com/azure/service-bus-messaging/message-sessions), [Topic filters](https://learn.microsoft.com/azure/service-bus-messaging/topic-filters).
