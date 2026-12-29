import { createSttSessionManager } from "../services/stt/sttSessionManager.js";
import { createTranslationCoordinator } from "../services/translation/translationCoordinator.js";
import { registerSttHandlers } from "./sttHandlers.js";

/**
 * Registers Socket.IO connection lifecycle and feature handlers.
 * @param {import("socket.io").Server} io
 */
export function initializeSocketHandlers(io) {
  const sttSessionManager = createSttSessionManager();
  const translationCoordinator = createTranslationCoordinator();

  io.on("connection", (socket) => {
    console.log("Client connected:", socket.id);

    registerSttHandlers(socket, sttSessionManager, translationCoordinator);

    socket.on("disconnect", (reason) => {
      console.log("Client disconnected:", socket.id, `(${reason})`);
    });
  });
}
