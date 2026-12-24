// api/_lib/anticipation/daily-worker.js : apprentissage du soir dans un fil séparé (24/12/2026). Plusieurs secondes de calcul : dans le fil
// principal, elles bloqueraient toutes les réponses de l'API.
import { parentPort, workerData } from 'node:worker_threads';
import { runLearning } from './daily-learn.js';
import { learnNetwork } from './network-learn.js';

parentPort?.postMessage(workerData.task === 'network' ? learnNetwork(workerData.history, workerData.days, workerData.target) : runLearning(workerData.history, workerData.days, workerData.target));
