/**
 * Minimum days covered for an average to be "qualified", like the minimum plate
 * appearances baseball-reference requires before ranking a rate stat. Unqualified
 * averages are still computed and stored; they are just not comparable with full terms.
 *
 * Kept in its own dependency-free module so the site can import it at build time.
 */
export const QUALIFYING_DAYS = 365;
