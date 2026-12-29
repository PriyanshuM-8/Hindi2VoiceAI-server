import { createServer } from "http";
import { Server } from "socket.io";
import app from "./app.js";
import { env } from "./config/env.js";
import { initializeSocketHandlers } from "./sockets/index.js";

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: {
    origin: env.clientUrl,
  },
});

initializeSocketHandlers(io);

let isShuttingDown = false;
let forceExitTimer = null;

function shutdown(reason = "shutdown") {
  if (isShuttingDown) {
    return;
  }
  isShuttingDown = true;
  console.log(`Shutting down server (${reason})...`);

  forceExitTimer = setTimeout(() => {
    process.exit(0);
  }, 3000);
  forceExitTimer.unref?.();

  const finishShutdown = () => {
    if (forceExitTimer) {
      clearTimeout(forceExitTimer);
      forceExitTimer = null;
    }
    process.exit(0);
  };

  io.close(() => {
    if (httpServer.listening) {
      httpServer.close(finishShutdown);
    } else {
      finishShutdown();
    }
  });
}

process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("disconnect", () => shutdown("IPC disconnect"));
process.on("message", (msg) => {
  if (msg === "shutdown") {
    shutdown("IPC");
  }
});

httpServer.on("error", (err) => {
  if (err?.code === "EADDRINUSE") {
    console.error(
      `Port ${env.port} is already in use (${err.code}). Close the conflicting process or change PORT.`
    );
  } else {
    console.error("Server failed to start:", err?.message || err);
  }
  process.exit(1);
});

const onListening = () => {
  const hostInfo = env.host ? `${env.host}:` : "port ";
  console.log(`Server running on ${hostInfo}${env.port}`);
};

if (env.host) {
  httpServer.listen(env.port, env.host, onListening);
} else {
  httpServer.listen(env.port, onListening);
}
