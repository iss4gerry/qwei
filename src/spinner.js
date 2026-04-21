import chalk from "chalk";

const BRAILLE = ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"];

/**
 * Runs `promise` while showing a Braille spinner + label on one line (cleared when done).
 * @template T
 * @param {(s: string) => void} write
 * @param {string} label
 * @param {Promise<T>} promise
 * @returns {Promise<T>}
 */
export async function withBrailleSpinner(write, label, promise) {
  let i = 0;
  let done = false;
  const id = setInterval(() => {
    if (done) return;
    const ch = BRAILLE[i++ % BRAILLE.length];
    write(`\r  ${chalk.cyan(ch)} ${chalk.dim(label)}${" ".repeat(8)}`);
  }, 72);
  try {
    return await promise;
  } finally {
    done = true;
    clearInterval(id);
    write("\r\x1b[K");
  }
}
