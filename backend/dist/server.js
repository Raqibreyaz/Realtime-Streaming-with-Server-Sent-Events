"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const http = require("node:http");
function send(client, event) {
    client.write(`id:${event.id}\n`);
    client.write("event:log\n");
    client.write(`data:${JSON.stringify(event)}\n\n`);
}
http
    .createServer((req, res) => {
    var _a;
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("Cache-Control", "no-cache");
    res.flushHeaders();
    const lastEventId = Number((_a = req.headers["last-event-id"]) !== null && _a !== void 0 ? _a : 0);
    console.log(lastEventId);
    for (const event of events) {
        if (event.id > lastEventId) {
            send(res, event);
        }
    }
    clients.push(res);
    req.on("close", () => {
        clients = clients.filter((c) => c !== res);
        res.end();
    });
})
    .listen(8080, () => {
    console.log("server is running on...");
});
let seq = 1;
const events = [];
let clients = [];
setInterval(() => {
    const event = {
        id: seq++,
        line: `log line ${new Date().toISOString()}`,
    };
    events.push(event);
    if (events.length > 100)
        events.shift();
    for (const client of clients) {
        send(client, event);
    }
}, 1000);
//# sourceMappingURL=server.js.map