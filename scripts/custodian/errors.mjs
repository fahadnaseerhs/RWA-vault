/** The custodian tools' exit codes and named error. `book.mjs` re-exports both. */
export const EXIT = {
  OK: 0,
  INPUT: 1,
  KEY: 2,
  ATTESTATION: 3,
  BOOK: 4,
  CHAIN: 5,
  ABORTED: 6,
};

export class CustodianError extends Error {
  /**
   * @param {string} code named error code
   * @param {number} exitCode process exit code from EXIT
   * @param {string} message plain-language explanation
   */
  constructor(code, exitCode, message) {
    super(`${code}: ${message}`);
    this.code = code;
    this.exitCode = exitCode;
  }
}
