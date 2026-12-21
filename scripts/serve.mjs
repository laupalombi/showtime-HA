// Serves dist/ with CORS so a Home Assistant on the local network can load the cards
// as a dashboard resource: http://<this-machine>:5050/showtime-ha.js
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { networkInterfaces } from "node:os";

const PORT = Number(process.env.PORT ?? 5050);

createServer(async (req, res) => {
  const name = new URL(req.url ?? "/", "http://x").pathname.replace(/^\/+/, "");
  // "/" is a local test page with a fake Home Assistant; the rest is the bundle.
  const files = {
    "": "dev/index.html",
    "showtime-ha.js": "dist/showtime-ha.js",
    "showtime-ha.js.map": "dist/showtime-ha.js.map",
  };
  const file = files[name];
  console.log(`${new Date().toISOString()} ${req.method} ${req.url} from ${req.socket.remoteAddress} (${req.headers.origin ?? "no origin"})`);
  if (!file) {
    res.writeHead(404).end();
    return;
  }
  try {
    const body = await readFile(file);
    const type = file.endsWith(".html") ? "text/html" : file.endsWith(".js") ? "text/javascript" : "application/json";
    res.writeHead(200, {
      "Content-Type": type,
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(PORT, () => {
  const ips = Object.values(networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => i.address);
  for (const ip of ips) console.log(`Serving http://${ip}:${PORT}/showtime-ha.js`);
});
