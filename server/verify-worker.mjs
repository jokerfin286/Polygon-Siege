import { parentPort, workerData } from 'node:worker_threads';
import { replay } from './replay.mjs';

const { ticket, config, proof } = workerData;
parentPort.postMessage(replay(ticket, config, proof));
