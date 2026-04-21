/**
 * ASCII kucing kecil (pemanis startup), tanpa animasi.
 */
import chalk from "chalk";

/**
 * @param {(s: string) => void} write
 * @param {{ enabled?: boolean }} [opts]
 */
export function writeStartupUwu(write, { enabled = true } = {}) {
  if (!enabled) return;
  write(
    "\n" +
      chalk.dim("      ") +
      "/\\_/\\\n" +
      chalk.dim("     ") +
      chalk.rgb(255, 155, 175)("(") +
      chalk.white(" ·ω· ") +
      chalk.rgb(255, 155, 175)(")") +
      "\n" +
      chalk.dim("      u   u") +
      "\n\n",
  );
}
