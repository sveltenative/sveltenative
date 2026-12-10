<script lang="ts">
  import { shadow } from "#shadow";

  const card = shadow({
    html: `<slot name="heading"></slot><label for="field">Name</label><input id="field" type="text"><ul><slot></slot></ul><button aria-describedby="hint">Save</button><span id="hint">Saves the card</span>`,
  });

  const labeled = shadow({
    html: `<span id="own">Inner name</span><div role="button" tabindex="0" aria-labelledby="own"></div><slot></slot>`,
  });

  const outer = shadow({
    html: `<nav class="inner" aria-label="Inner nav"><slot name="link" slot="item"></slot></nav>`,
    hosts: {
      ".inner": { html: `<h3>Nested heading</h3><slot name="item"></slot>` },
    },
  });
</script>

<sn-card role="region" aria-label="Card" {@attach card}>
  <h2 slot="heading">Profile</h2>
  <li>First item</li>
  <li>Second item</li>
  <p slot="missing">Unassigned text</p>
</sn-card>

<sn-labeled role="group" aria-label="Group" {@attach labeled}>
  <a href="#light">Light link</a>
</sn-labeled>

<sn-outer {@attach outer}>
  <a slot="link" href="#forwarded">Forwarded link</a>
</sn-outer>

<sn-plain role="button" tabindex="0" {@attach card}>
  <li>Host item</li>
</sn-plain>
