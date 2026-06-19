import http = require("node:http");

type EventType = { id: number; line: string };
type HttpServerResponse = typeof http.ServerResponse.prototype;

// sends an event message to client
function send(client: HttpServerResponse, event: EventType) {
  client.write(`id:${event.id}\n`);
  client.write("event:log\n");
  client.write(`data:${JSON.stringify(event)}\n\n`);
}

http
  .createServer((req, res) => {
    // set and flush the headers to client, then start streaming
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Cache-Control", "no-cache"); //do not cache response
    res.flushHeaders();

    // if client has missed events then send him the missed ones
    const lastEventId = Number(req.headers["last-event-id"] ?? 0);
    console.log(lastEventId);
    for (const event of events) {
      if (event.id > lastEventId) {
        send(res, event);
      }
    }

    // store the client to send events
    clients.push(res);

    // end the response and remove the client, when client closes the connection
    req.on("close", () => {
      clients = clients.filter((c) => c !== res);
      res.end();
    });
  })
  .listen(8080, () => {
    console.log("server is running on...");
  });

let seq = 1;
const events: EventType[] = [];
let clients: HttpServerResponse[] = [];

// assuming logs are coming per second
setInterval(() => {
  const event = {
    id: seq++,
    line: `log line ${new Date().toISOString()}`,
  };

  // push this event to buffer
  events.push(event);
  if (events.length > 100) events.shift();

  //send this event to clients
  for (const client of clients) {
    send(client, event);
  }
}, 1000);
