/* What a rider can see, from every few metres of the road: over the tree tops, and some way in between the trunks.
   Built and called by tools/loop/world.py. All maps have the same points, row 0 in the north, `step` metres apart. */
#include <math.h>
#include <stdint.h>
#include <string.h>

/* far_: for every point the greatest distance from which it can be seen (0: never). squares: one row of `side` x `side` marks for each stretch of the road. */
void look(const float *ground, const float *trees, int n, double half, double step, const double *eye, const int32_t *stretch, int eyes, int rays, double reach,
          double thick, double most, float *far_, uint8_t *squares, int side, int from, int to) {
  double cell = 2 * half / side;
  for (int k = from; k < to; k++) {
    double x = eye[k * 3], y = eye[k * 3 + 1], z = eye[k * 3 + 2]; uint8_t *mark = squares + (size_t)stretch[k] * side * side;
    for (int a = 0; a < rays; a++) {
      double t = 6.283185307179586 * (a + .5) / rays, dx = sin(t), dy = cos(t), sky = -9, deep = 0, shut = -9;
      for (double d = step; d < reach; d += step * (d < 300 ? 1 : d < 900 ? 1.5 : 2)) {
        double e = x + dx * d, m = y + dy * d; int i = (int)((half - m) / step + .5), j = (int)((e + half) / step + .5);
        if (i < 0 || j < 0 || i >= n || j >= n) break;
        size_t o = (size_t)i * n + j; double g = ground[o], h = trees[o], top = (g + h - z) / d, low = (g - z) / d;
        /* Bare ground hides what lies behind it at once, a wood only when there is enough of it in the way. */
        if (low > sky) sky = low;
        int seen = top >= sky && (deep < most || top > shut + .0006);
        if (h > 2.5) { if (deep >= most && top > shut) shut = top; if (seen) { if (d > far_[o]) far_[o] = d; mark[(int)((half - m) / cell) * side + (int)((e + half) / cell)] = 1; } deep += step * (d < 300 ? 1 : d < 900 ? 1.5 : 2) * thick * (h > 7 ? 1 : 1.6); }
      }
    }
  }
}
