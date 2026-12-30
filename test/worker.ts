// A real worker process for the kill test. It pulls its own plug, SIGKILL, at the moment named in KILL_AT.
import { db } from "../lib/db.ts";
import { drain } from "../lib/engine.ts";
import { fixtureDeps } from "./helpers.ts";

const killAt = process.env.KILL_AT;
await drain(fixtureDeps({ at: (p) => { if (p === killAt) process.kill(process.pid, "SIGKILL"); } }), { only: process.argv[2] });
await db().end();
