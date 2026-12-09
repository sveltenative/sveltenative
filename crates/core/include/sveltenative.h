#ifndef SVELTENATIVE_H
#define SVELTENATIVE_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

typedef struct SnCore SnCore;

typedef struct {
  float width;
  float height;
  float baseline;
} SnMeasured;

typedef struct {
  const uint8_t *ptr;
  size_t len;
} SnStr;

typedef struct {
  SnStr family;
  float size;
  uint16_t weight;
  bool italic;
  float letter_spacing;
  float line_height;
  bool wraps;
} SnFont;

typedef SnMeasured (*SnMeasure)(void *context, SnStr text, const SnFont *font, float max_width);

typedef struct {
  float width;
  float height;
  float font_scale;
  bool dark;
  bool hover;
  bool coarse_pointer;
  bool reduced_motion;
} SnEnv;

typedef struct {
  float r;
  float g;
  float b;
  float a;
} SnColor;

typedef struct {
  uint32_t id;
  uint32_t parent;
  SnStr tag;
  bool disabled;
  float x;
  float y;
  float width;
  float height;
  bool visible;
  bool clips;
  float opacity;
  SnColor background;
  float border_width[4];
  SnColor border_color[4];
  float border_radius[4];
  float padding[4];
  SnStr text;
  SnColor color;
  SnFont font;
  uint8_t text_align;
} SnNode;

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

SnCore *sn_core_new(void *context, SnMeasure measure);

void sn_core_free(SnCore *core);

bool sn_core_apply(SnCore *core,
                   const uint32_t *words,
                   size_t word_count,
                   const SnStr *strings,
                   size_t string_count);

void sn_core_set_env(SnCore *core, SnEnv env);

const SnNode *sn_core_render(SnCore *core, size_t *count);

uint32_t sn_core_hit_test(SnCore *core, float x, float y);

void sn_core_press(SnCore *core, uint32_t id);

SnStr sn_core_computed(SnCore *core, uint32_t id, SnStr property);

#ifdef __cplusplus
}  // extern "C"
#endif  // __cplusplus

#endif  /* SVELTENATIVE_H */
