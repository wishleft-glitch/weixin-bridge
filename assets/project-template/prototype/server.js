const http = require("http");
const fs = require("fs");
const path = require("path");

const rootDir = __dirname;
const port = process.env.PORT ? Number(process.env.PORT) : 4173;

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".css": "text/css; charset=utf-8"
};

function resolvePath(urlPath) {
  const pathname = (urlPath || "/").split("?")[0].split("#")[0];
  const cleanPath = pathname === "/" ? "/index.html" : pathname;
  const fullPath = path.normalize(path.join(rootDir, cleanPath));
  if (!fullPath.startsWith(rootDir)) return null;
  return fullPath;
}

const server = http.createServer((req, res) => {
  if (req.method === "POST" && (req.url || "").split("?")[0] === "/__autosave-html") {
    const targetName = req.headers["x-autosave-file"] || "standalone-report.html";
    const targetPath = path.normalize(path.join(rootDir, path.basename(String(targetName))));
    if (!targetPath.startsWith(rootDir) || path.extname(targetPath).toLowerCase() !== ".html") {
      res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Invalid autosave target");
      return;
    }

    let body = "";
    req.setEncoding("utf8");
    req.on("data", (chunk) => {
      body += chunk;
      if (body.length > 30 * 1024 * 1024) req.destroy();
    });
    req.on("end", () => {
      if (!body.includes("2026-04-24-autosave-v8")) {
        res.writeHead(409, { "Content-Type": "text/plain; charset=utf-8" });
        res.end("Stale auto-save payload rejected");
        return;
      }
      fs.writeFile(targetPath, body, "utf8", (error) => {
        if (error) {
          res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
          res.end("Auto-save failed");
          return;
        }
        res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ ok: true, file: path.basename(targetPath) }));
      });
    });
    return;
  }

  const filePath = resolvePath(req.url || "/");
  if (!filePath) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(error.code === "ENOENT" ? 404 : 500);
      res.end(error.code === "ENOENT" ? "Not Found" : "Server Error");
      return;
    }

    const ext = path.extname(filePath);
    res.writeHead(200, {
      "Content-Type": mimeTypes[ext] || "application/octet-stream",
      "Cache-Control": "no-store, no-cache, must-revalidate, proxy-revalidate",
      "Pragma": "no-cache",
      "Expires": "0"
    });
    res.end(data);
  });
});

server.listen(port, () => {
  console.log(`Prototype server running at http://localhost:${port}`);
});
