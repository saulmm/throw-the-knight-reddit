/**
 * Trigonometry from polynomials. Math.sin and Math.cos can differ in the last
 * bits between JS engines, and the server must reproduce client results.
 * These use only + and *, which IEEE 754 makes exact on every engine.
 */

/** Taylor series to x^15. Error below 1e-11 on [0, PI/2]. */
export function polySin(x: number): number {
  const x2 = x * x;
  return (
    x *
    (1 +
      x2 *
        (-1 / 6 +
          x2 *
            (1 / 120 +
              x2 *
                (-1 / 5040 +
                  x2 *
                    (1 / 362880 +
                      x2 *
                        (-1 / 39916800 +
                          x2 *
                            (1 / 6227020800 + x2 * (-1 / 1307674368000))))))))
  );
}

/** Taylor series to x^16. Error below 1e-11 on [0, PI/2]. */
export function polyCos(x: number): number {
  const x2 = x * x;
  return (
    1 +
    x2 *
      (-1 / 2 +
        x2 *
          (1 / 24 +
            x2 *
              (-1 / 720 +
                x2 *
                  (1 / 40320 +
                    x2 *
                      (-1 / 3628800 +
                        x2 *
                          (1 / 479001600 +
                            x2 *
                              (-1 / 87178291200 +
                                x2 * (1 / 20922789888000))))))))
  );
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}
