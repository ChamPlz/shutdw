const http = require("node:http");
const { PORT, GRACEFUL_SHUTDOWN_TIMEOUT } = require("../shared/constants");

function listen(app, host, port) {
  return new Promise((resolve, reject) => {
    const server = http.createServer(app);
    server.once("error", reject);
    server.listen(port, host, () => {
      server.off("error", reject);
      resolve(server);
    });
  });
}

async function startServer(app, localOnly, port = PORT) {
  try {
    return await listen(app, localOnly ? "127.0.0.1" : "::", port);
  } catch (error) {
    if (localOnly || !["EAFNOSUPPORT", "EADDRNOTAVAIL"].includes(error.code)) throw error;
    return listen(app, "0.0.0.0", port);
  }
}

function closeServer(server) {
  return new Promise(resolve => {
    const timeout = setTimeout(() => server.closeAllConnections(), GRACEFUL_SHUTDOWN_TIMEOUT);
    server.close(() => {
      clearTimeout(timeout);
      resolve();
    });
  });
}

module.exports = { startServer, closeServer };
