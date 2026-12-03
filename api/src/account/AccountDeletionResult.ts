export interface AccountDeletionResult {
  deleted: boolean;
  purged: string[];
  failed: string[];
}
