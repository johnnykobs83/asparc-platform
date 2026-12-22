import { error } from '../http/respond';
import { isMissingTrainingTable, NOT_READY } from './library';

/** Run a training API call; until the migration is applied, answer 503 with what to do. */
export async function training<T>(fn: () => Promise<T>): Promise<T | Response> {
  try {
    return await fn();
  } catch (e) {
    if (isMissingTrainingTable(e)) return error(NOT_READY, 503);
    throw e;
  }
}
