/**
 * Vercel Express entrypoint (must import express at a detected root path).
 * Local/Docker continue to use `node server/index.js` via package.json scripts.
 */
import express from "express";
import app from "./server/index.js";

void express;
export default app;
