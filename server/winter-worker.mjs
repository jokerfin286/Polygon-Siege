import { parentPort, workerData } from 'node:worker_threads';
import { replayWinter } from './replay.mjs';

const { ticket, config, proof, modifier } = workerData;
parentPort.postMessage(replayWinter(ticket, config, proof, modifier));
