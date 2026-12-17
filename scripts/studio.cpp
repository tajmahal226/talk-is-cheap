// Optional CPU renderer for the synthetic guide. Run through make-guide.py.
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <random>
#include <vector>

using namespace std;
struct V {
  float x, y, z;
  V operator+(V q) const { return {x + q.x, y + q.y, z + q.z}; }
  V operator-(V q) const { return {x - q.x, y - q.y, z - q.z}; }
  V operator*(float s) const { return {x * s, y * s, z * s}; }
  float dot(V b) const { return x * b.x + y * b.y + z * b.z; }
  V cross(V b) const { return {y * b.z - z * b.y, z * b.x - x * b.z, x * b.y - y * b.x}; }
  V unit() const { return *this * (1.f / sqrtf(max(1e-10f, dot(*this)))); }
  V rotate(float yaw, float pitch, float roll) const {
    float X = x * cosf(yaw) + z * sinf(yaw), Z = z * cosf(yaw) - x * sinf(yaw);
    float Y = y * cosf(pitch) - Z * sinf(pitch);
    return {X * cosf(roll) - Y * sinf(roll), X * sinf(roll) + Y * cosf(roll),
            y * sinf(pitch) + Z * cosf(pitch)};
  }
};
float sq(float v) { return v * v; }
float bell(float v) { return expf(-sq(v)); }
float sat(float v) { return clamp(v, 0.f, 1.f); }
float p4(float v) { return sq(sq(v)); }
constexpr int W = 1280, H = 720;
constexpr float S = 27.6f;
struct Color {
  unsigned char r, g, b;
};
Color convert(V v) {
  return {(unsigned char)clamp(v.x, 0.f, 255.f), (unsigned char)clamp(v.y, 0.f, 255.f),
          (unsigned char)clamp(v.z, 0.f, 255.f)};
}
Color img[W * H], background[W * H];
float depth[W * H];
V neutral[468], model[478], projected[478], normal[478];
int idx[898][3];
float voice[660];
void readFile(const char *path, void *data, size_t bytes) {
  FILE *input = fopen(path, "rb");
  if (!input || fread(data, bytes, 1, input) != 1) {
    fprintf(stderr, "Invalid render input %s\n", path);
    exit(1);
  }
  fclose(input);
}
// The background is static, so render it once.
void setup() {
  readFile("xyz.f32", neutral, sizeof(neutral));
  readFile("tri.i32", idx, sizeof(idx));
  readFile("lips.f32", voice, sizeof(voice));
  mt19937 gen(73);
  uniform_real_distribution<float> rnd;
  vector<V> sky(W * H);
  for (int y = 0; y < H; y++)
    for (int x = 0; x < W; x++) {
      float a = (x - W * .5f) / H, b = (y - H * .42f) / H;
      auto c = V{7, 13, 24} + V{12, 38, 64} * bell(hypotf(a, b) * 1.9f) +
               V{16, 61, 70} * bell(hypotf(a + .44f, b + .07f) * 2.65f) +
               V{45, 29, 75} * bell(hypotf(a - .39f, b - .16f) * 2.5f);
      float grid = (x % 56 == 24) + (y % 56 == 24);
      if (x % 112 == 24 && abs(y % 112 - 24) < 4 || y % 112 == 24 && abs(x % 112 - 24) < 4)
        grid += 5;
      float rad = hypotf(x - 640, y - 322);
      c = c + V{4, 7, 8} *
                  (grid * .72f + 1.7f * bell((rad - 294) * 1.4f) + .7f * bell((rad - 312) * 1.6f));
      sky[y * W + x] = c + V{1, 1, 1} * ((rnd(gen) - .5f) * 4);
    }
  for (int i = 0; i < 480; i++) {
    float x = W * rnd(gen), y = H * rnd(gen),
          size = i % 7 == 0 ? 2 + 8 * rnd(gen) : .42f + 1.4f * rnd(gen);
    V c = V{89, 168, 172} * ((.1f + rnd(gen) * .5f) / (1 + size * .55f));
    for (int v = max(0, int(y - size * 3)); v < min(H, int(y + size * 3 + 1)); v++)
      for (int u = max(0, int(x - size * 3)); u < min(W, int(x + size * 3 + 1)); u++)
        sky[v * W + u] = sky[v * W + u] + c * bell(hypotf(u - x, v - y) / size);
  }
  for (int i = 0; i < W * H; i++)
    background[i] = convert(sky[i]);
}
// An ambient gradient, a soft key and two colored edge lights.
V shade(V n, V q, float seam) {
  n = n.unit();
  float key = sat(n.dot({-.62f, .69f, .38f})), soft = sat(n.dot({.62f, .3f, .56f}));
  float rim = p4(1 - sat(n.z));
  float l = p4(sat(-n.x * .92f + n.z * .36f));
  float r = p4(sat(n.x * .89f + n.z * .45f));
  float highlight = p4(p4(sat(n.dot({-.38f, .45f, .807f}))));
  float top = sat(.5f + q.y * .065f);
  V c = V{12, 23, 47} + V{38, 63, 80} * (.24f + top * .5f) + V{109, 145, 154} * key +
        V{85, 65, 102} * soft;
  c = c + V{35, 139, 144} * l + V{113, 84, 158} * r + V{79, 80, 78} * highlight +
      V{74, 155, 174} * rim;
  c = c + V{25, 34, 46} * (.5f * bell((q.y + .12f * q.x - 4.f) * .5f) + .34f * (seam < .025f));
  float occlusion = .35f * bell((abs(q.x) - 3.24f) / 1.52f) * bell((q.y - 2.61f) / .95f) +
                    .29f * bell((q.y + 1.81f) / .6f) * bell(q.x / 1.5f);
  c = c * (.5f + .23f * sq(1 - sat(n.z))) + V{88, 100, 108} * p4(highlight) +
      V{125, 192, 228} * sat(.5f * rim);
  float ex = abs(q.x) - 3.13f;
  if (abs(ex) < 1.38f && abs(q.y - 2.65f) < .65f) {
    float dx = q.x - model[q.x < 0 ? 468 : 473].x, dy = q.y - 2.64f;
    float d = hypotf(dx, dy);
    float h = (1 - sq(ex / 1.35f)) * (model[159].y - model[145].y) * .55f;
    float gap = h - abs(dy - .041f * ex);
    if (gap > 0) {
      c = V{26, 53, 65} * (.58f + .42f * sat(gap * 7));
      if (d < .411f)
        c = V{20, 53, 69} + V{57, 247, 235} * bell((d - .28f) / .078f) +
            V{240, 251, 239} * bell(hypotf(dx + .12f, dy - .11f) / .075f);
    } else
      c = c * (1 - .63f * bell(gap / .11f));
  }
  float brow = abs(q.x) - 3.49f;
  c = c * (1 - .58f * bell((q.y - 4.22f + .137f * sq(brow)) / .18f) * expf(-p4(brow / 1.87f)));
  float mouth = (model[13].y - model[14].y) * .5f * (1 - sq(q.x / 2.07f));
  float lip = abs(q.y - (model[13].y + model[14].y) * .5f - .048f * sq(q.x));
  if (mouth > lip)
    c = V{9, 19, 36};
  return c * (1 - occlusion);
}
// Interpolate positions and normals across a triangle with a depth buffer.
void draw(int a, int b, int c) {
  V A = projected[a], B = projected[b], C = projected[c], AB = B - A, AC = C - A;
  float det = AB.x * AC.y - AB.y * AC.x;
  if (abs(det) < .001f)
    return;
  int x1 = ceilf(min({A.x, B.x, C.x})), x2 = floorf(max({A.x, B.x, C.x}));
  int y1 = ceilf(min({A.y, B.y, C.y})), y2 = floorf(max({A.y, B.y, C.y}));
  for (int y = y1; y <= y2; y++)
    for (int x = x1; x <= x2; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H)
        continue;
      float u = ((x - A.x) * AC.y - (y - A.y) * AC.x) / det,
            v = ((y - A.y) * AB.x - (x - A.x) * AB.y) / det, w = 1 - u - v;
      if (min({u, v, w}) < -.0001f)
        continue;
      int i = y * W + x;
      float z = A.z + u * AB.z + v * AC.z;
      if (z < depth[i])
        continue;
      depth[i] = z;
      V n = normal[a] * w + normal[b] * u + normal[c] * v;
      V pos = model[a] * w + model[b] * u + model[c] * v;
      img[i] = convert(shade(n, pos, min({u, v, w})));
    }
}
int main() {
  setup();
  FILE *cache = fopen("guide.bin", "wb");
  if (!cache)
    return 1;
  for (int frame = 0; frame < 660; frame++) {

    float t = frame / 30.f;
    float yaw =
        .35f * sinf(1.04f * t + 1.3f) + .09f * sinf(2.72f * t) - .61f * bell((t - 5.7f) * 1.2f);
    float pitch = .052f * sinf(2.08f * t) + .026f * sinf(t * 6) - .035f;
    float roll = .047f * sinf(t * 1.57f) + .022f * cosf(t * 2.91f);
    float blink = 0;
    for (float b : {1.62f, 3.6f, 7.35f, 10.14f, 10.52f, 14.6f, 17.47f, 20.9f})
      blink += bell((b - t) * 13);
    float gaze = .112f * tanhf(sinf(t * 2.1f) * 3.f) + .063f * sinf(t * 4.6f) -
                 .34f * bell((t - 5.6f) * 1.1f);
    // Animate the generic face with the voice envelope and a few gaze and blink keys.
    for (int i = 0; i < 468; i++) {
      V p = neutral[i];
      float eye = bell((abs(p.x) - 3.17f) / 1.49f) * bell((p.y - 2.65f) / .91f);
      p.y += (2.62f - p.y) * min(.97f, blink * eye * 1.18f);
      float lips = bell(p.x / 2.28f) * bell((p.y + 4.22f) / 1.72f);
      p.y += tanhf((p.y + 4.3f) * 7.f) * lips * (voice[frame] * .387f - .225f) -
             voice[frame] * .24f * sat((-p.y - 4) / 2);
      p.y += .125f * bell((p.y - 4.8f) / .8f) * sin(t * 3.2f + .4f * p.x);
      p.y += .58f * bell((abs(p.x) - 2.43f) / 1.15f) * bell((p.y + 4.3f) / 1.2f);
      model[i] = p;
    }
    for (int i = 468; i < 478; i++) {
      int k = i < 473 ? 1 : -1;
      model[i] = {-k * 3.16f + gaze, 2.63f, 3.82f + gaze * k * .22f};
    }
    for (int i = 0; i < 478; i++) {
      V p = (model[i] - V{0, -.5f, 2.2f}).rotate(yaw, pitch, roll);
      projected[i] = {W * .5f + S * p.x + 12 * sinf(t * 1.7f),
                      H * .442f - S * p.y + 4 * sinf(t * 2.2f), p.z};
      normal[i] = {};
      // Store landmarks at half the video frame rate, in the same space as uploaded clips.
      if (frame % 2 == 0) {
        int16_t packed[] = {int16_t(round(projected[i].x * 10000 / W)),
                            int16_t(round(projected[i].y * 10000 / H)),
                            int16_t(round(-p.z * 10000 * S / W))};
        fwrite(packed, sizeof(packed), 1, cache);
      }
    }
    for (auto &f : idx) {
      int a = f[0], b = f[1], c = f[2];
      V n = (model[b] - model[a]).cross(model[c] - model[a]).unit().rotate(yaw, pitch, roll);
      for (int i : f)
        normal[i] = normal[i] + n;
    }
    for (V &n : normal)
      n = n.unit();
    copy_n(background, W * H, img);
    fill_n(depth, W * H, -100.f);
    for (auto &f : idx)
      draw(f[0], f[1], f[2]);
    fwrite(img, sizeof(img), 1, stdout);
  }
  fclose(cache);
}
