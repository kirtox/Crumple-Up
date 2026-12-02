import fs from "fs";
import { createServer } from "http";
import os from "os";
import path from "path";
import express from "express";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { OfficeRoom } from "./OfficeRoom";

const PORT = Number(process.env.PORT ?? 2567);

const app = express();
const distDir = path.resolve(__dirname, "../../client/dist");
if (fs.existsSync(distDir)) app.use(express.static(distDir));

const gameServer = new Server({
  transport: new WebSocketTransport({ server: createServer(app) }),
});
gameServer.define("office", OfficeRoom);

gameServer.listen(PORT, "0.0.0.0").then(() => {
  console.log(`Crumple-Up server listening on port ${PORT}`);
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const a of addrs ?? []) {
      if (a.family === "IPv4" && !a.internal) {
        console.log(`  LAN: http://${a.address}:${fs.existsSync(distDir) ? PORT : 5173}`);
      }
    }
  }
});
