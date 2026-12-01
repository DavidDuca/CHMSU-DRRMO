import { EventEmitter } from 'node:events';
import { logger } from '../config/logger';

export type DomainEventName =
  | 'report.submitted'
  | 'report.under_review'
  | 'report.verified'
  | 'report.rejected'
  | 'report.info_requested'
  | 'report.info_provided'
  | 'report.severity_changed'
  | 'report.status_changed'
  | 'hazard.published'
  | 'hazard.withdrawn';

export interface DomainEvent {
  name: DomainEventName;
  reportId: string;
  actorId?: string;
  data: Record<string, unknown>;
  at: Date;
}

const bus = new EventEmitter();
bus.setMaxListeners(50);
const inFlight = new Set<Promise<unknown>>();

/** Resolves once every handler started so far has finished (used by tests and graceful shutdown). */
export async function drainDomainEvents() {
  while (inFlight.size > 0) await Promise.allSettled([...inFlight]);
}

type Handler = (event: DomainEvent) => void | Promise<void>;

/** Subscribers (e.g. the notification module) react to workflow events without coupling to controllers. */
export function onDomainEvent(handler: Handler) {
  bus.on('event', (e: DomainEvent) => {
    const p = Promise.resolve()
      .then(() => handler(e))
      .catch((err) => logger.error({ err, event: e.name }, 'Domain event handler failed'))
      .finally(() => inFlight.delete(p));
    inFlight.add(p);
  });
}

export function emitDomainEvent(name: DomainEventName, reportId: string, actorId?: string, data: Record<string, unknown> = {}) {
  bus.emit('event', { name, reportId, actorId, data, at: new Date() } satisfies DomainEvent);
}

export function removeAllDomainListeners() {
  bus.removeAllListeners('event');
}
