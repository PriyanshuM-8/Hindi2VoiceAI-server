import fs from "fs";
import path from "path";
import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler, notFoundHandler } from "./middleware/errorMiddleware.js";
import healthRoutes from "./routes/healthRoutes.js";
import ttsRoutes from "./routes/ttsRoutes.js";

const app = express();

app.use(
  cors({
    origin: env.clientUrl,
  })
);
app.use(express.json());

app.use("/api/health", healthRoutes);
app.use("/api/tts", ttsRoutes);

const clientDistDir = env.clientDistDir;
const clientIndexPath = clientDistDir
  ? path.join(clientDistDir, "index.html")
  : null;
const shouldServeClient =
  Boolean(clientIndexPath) && fs.existsSync(clientIndexPath);

if (shouldServeClient) {
  app.use(express.static(clientDistDir));

  // SPA fallback for desktop production mode (leaves /api and /socket.io untouched).
  app.get(/^\/(?!api\/|socket\.io\/).*/, (_req, res) => {
    res.sendFile(clientIndexPath);
  });
} else {
  // Preserve existing root status endpoint in standalone server mode.
  app.get("/", (_req, res) => {
    res.status(200).send("Hindi2Voice AI Server Running");
  });
}

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
