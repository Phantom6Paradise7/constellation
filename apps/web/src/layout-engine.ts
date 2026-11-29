import ElkConstructor, { type ELK } from "elkjs/lib/elk-api.js";
import workerUrl from "elkjs/lib/elk-worker.min.js?url";

/**
 * A layout engine in a worker of its own, so laying out a large map never freezes the page. Each layout gets one and
 * stops it when done or no longer wanted, so one layout's end can't cut short another's.
 */
export const startLayoutEngine = (): ELK => new ElkConstructor({ workerUrl });
