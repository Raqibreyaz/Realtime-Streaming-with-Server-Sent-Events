# Topic: Server-Sent Events (SSE) for Log Streaming

- Lecture: SSE for Real-Time Log Streaming (System Design)
- Date: 2026-06-13
- Source: System design conversation for log streaming service (like Render/Netlify deployment logs)
- Area: System Design / Web APIs / Tooling
- Confidence after lecture (1–5): 4
- One-sentence summary: SSE is a one-way HTTP streaming protocol that lets a server push real-time events (like deployment logs) to a browser, with built-in reconnection and resume via event IDs.

## 1. What is this topic?

- Definition: Server-Sent Events (SSE) is an HTTP-based protocol where the server keeps a connection open and streams text events to the client. The browser uses the `EventSource` API to receive these events.
- Why it exists: Before SSE, real-time updates required polling (inefficient) or WebSockets (more complex, bidirectional). SSE gives simple, one-way push with automatic reconnect and resume semantics.
- Where it’s used: Live deployment logs (Render, Netlify), live sports feeds, stock tickers, build status, monitoring dashboards, chat notifications.

## 2. Mental model & intuition

Think of SSE like a **live radio broadcast**:
- The server is the radio station.
- The client is your radio tuned to that station.
- You don’t talk back; you just listen.
- If the signal drops, your radio automatically reconnects and continues from where it last heard.

For logs:
- Your build runner is the station, constantly broadcasting log lines.
- The browser is the radio, showing lines as they arrive.
- If the tab loses connection, it reconnects and resumes from the last message using an event ID.

## 3. Internal working (mechanism)

Key steps:
1. Client opens an HTTP connection: `new EventSource('/logs/stream')`.
2. Server responds with:
   - `Content-Type: text/event-stream`
   - `Cache-Control: no-cache`
   - `Connection: keep-alive`
   - Calls `res.flushHeaders()` to send headers immediately.
3. Server sends messages as text blocks:
   ```
   id: 32
   event: log
   data: {"line":"Installing deps..."}

   ```
   Each block ends with a blank line (`\n\n`).
4. Browser parses lines:
   - `id:` → stores event ID
   - `event:` → event type (`log`, `status`, etc.)
   - `data:` → payload string
5. Browser dispatches an event:
   - If `event: log` exists → `addEventListener("log", ...)`
   - If no `event:` → default `message` event.
6. On disconnect:
   - Browser automatically retries.
   - New request includes `Last-Event-ID: 32`.
7. Server reads `Last-Event-ID`:
   - Looks up events after that ID.
   - Replays missed events.
   - Continues live stream.

Data flow / state changes:
- Client: stores last event ID in memory.
- Server: maintains a buffer (memory/Redis/Kafka) of recent events per deploy.
- Reconnect: client sends `Last-Event-ID`, server resumes from next event.

Assumptions the design makes:
- Events are ordered by ID.
- Server keeps enough history to replay missed events.
- One-way communication (server → client) is sufficient.

## 4. Important terms & concepts

- **Event ID**:
  - Definition: A unique identifier on each SSE event (`id: 32`).
  - Why it matters: Enables resume on reconnect via `Last-Event-ID`.

- **Last-Event-ID**:
  - Definition: HTTP header sent by browser on reconnect with the last received event ID.
  - Why it matters: Server knows where to resume streaming.

- **event: field**:
  - Definition: The event type name (`event: log`).
  - Why it matters: Lets client handle different event types separately.

- **data: field**:
  - Definition: The payload string of the event.
  - Why it matters: Contains the actual log line or JSON payload.

- **retry: field**:
  - Definition: Reconnect delay in milliseconds (`retry: 5000`).
  - Why it matters: Tells browser how long to wait before retrying.

- **flushHeaders()**:
  - Definition: Node.js method that forces headers to be sent immediately.
  - Why it matters: Browser recognizes stream type right away; no buffering delay.

- **Cache-Control: no-cache**:
  - Definition: HTTP header telling browsers/proxies not to cache the response.
  - Why it matters: Prevents stale or cached events from being delivered.

## 5. Example(s)

### Minimal example (toy)

Server (Node + Express):

```js
const express = require('express');
const app = express();

app.get('/logs', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders();

  let seq = 0;
  const interval = setInterval(() => {
    seq++;
    res.write(`id: ${seq}\n`);
    res.write(`event: log\n`);
    res.write(`data: {"seq":${seq},"line":"log ${seq}"}\n\n`);
  }, 1000);

  req.on('close', () => clearInterval(interval));
});

app.listen(3000);
```

What’s happening:
- Every second, sends a log line with increasing `id`.
- Ends each event with a blank line.
- Cleans up when client disconnects.

Client (browser):

```html
<ul id="logs"></ul>
<script>
  const list = document.getElementById('logs');
  const source = new EventSource('http://localhost:3000/logs');

  source.addEventListener('log', (e) => {
    const item = JSON.parse(e.data);
    const li = document.createElement('li');
    li.textContent = `[${item.seq}] ${item.line}`;
    list.appendChild(li);
  });
</script>
```

What’s happening:
- Opens stream to `/logs`.
- On each `log` event, parses JSON and appends to the list.

### Production-like example (deployment logs)

Server sends:

```txt
id: 1882
event: log
data: {"deployId":"dep_123","ts":"2026-06-13T19:40:00Z","line":"Installing dependencies..."}

id: 1883
event: log
data: {"deployId":"dep_123","ts":"2026-06-13T19:40:01Z","line":"Running build..."}
```

Client:

```js
const es = new EventSource(`/deploys/${deployId}/logs/stream?token=${token}`);

es.addEventListener('log', (e) => {
  const item = JSON.parse(e.data);
  appendLine(item);
});

es.addEventListener('status', (e) => {
  updateStatus(JSON.parse(e.data));
});
```

On reconnect:
- Browser sends `Last-Event-ID: 1882`.
- Server replays 1883, 1884, ... then continues live.

## 6. Code / commands / API patterns

### Node + Express SSE handler

```js
res.setHeader('Content-Type', 'text/event-stream');
res.setHeader('Cache-Control', 'no-cache');
res.setHeader('Connection', 'keep-alive');
res.flushHeaders();

res.write(`id: ${evt.id}\n`);
res.write(`event: log\n`);
res.write(`data: ${JSON.stringify(evt)}\n\n`);
```

- `Content-Type`: tells browser it’s an event stream.
- `Cache-Control`: prevents caching.
- `Connection`: keeps connection alive.
- `flushHeaders()`: sends headers immediately.

### Browser EventSource

```js
const source = new EventSource('/logs/stream');

source.addEventListener('log', (e) => {
  console.log('log event:', e.data);
});

source.onmessage = (e) => {
  console.log('default message:', e.data);
};

source.onerror = () => {
  console.log('stream error, auto-reconnect will try');
};
```

- `addEventListener('log', ...)`: handles named events.
- `onmessage`: handles default `message` events.
- `onerror`: handles disconnects; browser auto-reconnects.

### Manual close and resume

```js
let lastId = 0;

const es = new EventSource('/logs');

es.addEventListener('log', (e) => {
  lastId = e.lastEventId || lastId;
  console.log(e.data);
});

setTimeout(() => {
  es.close();
  const resumed = new EventSource(`/logs?after=${lastId}`);
}, 10000);
```

- `close()`: manual disconnect, no auto-reconnect.
- `?after=...`: your own resume parameter for manual reopen.

## 7. Edge cases, gotchas, and failure modes

- Edge cases:
  - Multiple `data:` lines in one event → browser concatenates with `\n`.
  - No `event:` field → default `message` event.
  - No `id:` field → no reliable resume.
  - `close()` called manually → no auto-reconnect with `Last-Event-ID`.

- Gotchas:
  - Memory buffer not cleared → OOM if events grow unbounded.
  - `id` not monotonic → resume skips/duplicates events.
  - Not using `flushHeaders()` → delayed stream start.
  - Missing `Cache-Control: no-cache` → proxies cache stale events.

- Common mistakes:
  - Treating SSE as bidirectional (it’s not; WebSockets are for that).
  - Not storing recent events → no replay after reconnect.
  - Sending binary data in `data:` (SSE is text-only).

- Failure modes in production:
  - Network partitions → client reconnects, but server lost history → gaps in logs.
  - Server restarts → in-memory buffer cleared → resume fails.
  - Heavy load → server can’t replay fast enough → lag appears in UI.

## 8. Trade-offs and alternatives

- Trade-offs:
  - Performance:
    - Better than polling (no repeated requests).
    - Less efficient than WebSockets for bidirectional data.
  - Complexity:
    - Simple: one HTTP endpoint, event stream format.
    - Less complex than WebSockets + framing.
  - Scalability:
    - Many long-lived connections; need connection pooling and fanout.
    - Stream bus (Kafka) decouples producers from consumers.
  - Maintainability:
    - Easy to understand and debug.
    - No custom framing protocol.

- Alternatives:
  - WebSockets:
    - Use when: bidirectional communication (terminal, chat).
    - Don’t use when: simple one-way log stream is enough.
  - Long-polling:
    - Use when: SSE not supported.
    - Don’t use when: high latency, wasteful.
  - HTTP streaming with chunked responses:
    - Similar raw mechanism, but no built-in reconnect/resume semantics.

## 9. Questions and doubts while learning

- Question: Do `event:`, `data:`, `id:`, `retry:` have special meanings?
  - My current understanding: Yes, they are reserved SSE protocol fields, not JSON keys.
  - What I still don’t know: Exact spec edge cases (e.g., multi-line `data:` behavior in all browsers).

- Question: Why `flushHeaders()` and `Cache-Control: no-cache`?
  - My current understanding: `flushHeaders()` sends headers immediately; `no-cache` prevents caching.
  - What I still don’t know: Edge cases with different proxies or HTTP versions.

- Question: What happens if `close()` is called?
  - My current understanding: Manual close, no auto-reconnect, no `Last-Event-ID`.
  - What I still don’t know: Browser-specific behavior differences.

## 10. Practice tasks from the lecture

- Task: Implement a minimal SSE log server
  - Goal: Send one log line per second.
  - What it teaches: SSE format, headers, cleanup on disconnect.
  - My approach: Node + Express with `setInterval`.

- Task: Add resume logic with `Last-Event-ID`
  - Goal: Replay missed events after reconnect.
  - What it teaches: event ID, buffer, resume logic.
  - My approach: In-memory array of events, scan from `lastEventId`.

- Task: Manual close and reopen with resume
  - Goal: Track last ID, reopen with `?after=...`.
  - What it teaches: `close()`, manual resume pattern.
  - My approach: Store `lastId`, create new `EventSource` with query param.

## 11. Key takeaways

- SSE is a one-way HTTP stream using `text/event-stream` format.
- `id:` + `Last-Event-ID` enable resume after reconnect.
- `event:` lets you dispatch named events; no `event:` → default `message`.
- `flushHeaders()` and `Cache-Control: no-cache` are critical for correct streaming.
- `EventSource.close()` is manual and does not auto-reconnect.
- For logs, use monotonically increasing IDs and a replay buffer per deploy.

## 12. Minimal self-test (to check understanding without rewatching)

1. What is SSE and when is it better than WebSockets?
2. What are the required HTTP headers for an SSE endpoint?
3. How does resume work with `id:` and `Last-Event-ID`?
4. What happens if you call `EventSource.close()`?
5. What is the difference between `event: log` and no `event:` field?
6. Why is `flushHeaders()` important for SSE?
7. Why is `Cache-Control: no-cache` required?
8. What happens if the server doesn’t store recent events?
9. How do you handle manual close-and-resume in the client?
10. What breaks if event IDs are not monotonic?

## 13. Links to related materials

- Lecture slides: None (conversation-based)
- Docs:
  - MDN: https://developer.mozilla.org/en-US/docs/Web/API/Server-sent_events/Using_server-sent_events
  - MDN EventSource: https://developer.mozilla.org/en-US/docs/Web/API/EventSource
  - web.dev: https://web.dev/articles/eventsource-basics
- Related lectures:
  - System design for log streaming service (Render/Netlify-style)
  - Real-time protocols: SSE vs WebSockets vs long-polling
- Repos / code samples:
  - GitHub: `chen86860/sse-example` (Node.js SSE example)
  - MDN dom-examples: `server-sent-events/`