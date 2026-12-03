import type { requestAccountDeletion } from '../account/requestAccountDeletion.js';

export interface AccountDb {
  requestAccountDeletion: typeof requestAccountDeletion;
}
