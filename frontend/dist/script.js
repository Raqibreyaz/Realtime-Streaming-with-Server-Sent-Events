"use strict";
const sse = new EventSource("http://localhost:8080/api/sse");
sse.addEventListener("log", (event) => {
    console.log("log", JSON.parse(event.data));
    const li = document.createElement("li");
    li.innerText = event.data;
    const logsList = document.querySelector("#logs");
    logsList === null || logsList === void 0 ? void 0 : logsList.appendChild(li);
});
sse.addEventListener("message", (event) => {
    console.log("message", JSON.parse(event.data));
});
const stopLogs = document.querySelector("#stop");
stopLogs === null || stopLogs === void 0 ? void 0 : stopLogs.addEventListener("click", () => sse.close());
//# sourceMappingURL=script.js.map