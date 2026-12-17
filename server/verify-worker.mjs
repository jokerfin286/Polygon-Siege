import { parentPort, workerData } from 'node:worker_threads';
import { replayAdminAware } from './replay.mjs';

const { ticket, config, proof, adminAllowed, adminRules } = workerData;
parentPort.postMessage(replayAdminAware(ticket, config, proof, adminAllowed, adminRules));
