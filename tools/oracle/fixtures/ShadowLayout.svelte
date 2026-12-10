<script lang="ts">
  import { shadow } from "#shadow";

  const row = shadow({
    css: `
      :host { display: flex; gap: 6px; align-items: flex-start; width: 300px; }
      .edge { width: 20px; height: 30px; flex: none; }
      ::slotted(*) { min-width: 0; min-height: 0; }
    `,
    html: `<div class="edge"></div><slot></slot><div class="edge"></div>`,
  });

  const card = shadow({
    css: `
      :host { display: block; width: 260px; padding: 4px; border: 2px solid black; }
      header { height: 24px; }
      main { padding: 5px 10px; }
      footer { margin-top: 8px; }
      .fallback { display: block; height: 14px; width: 50px; }
    `,
    html: `<header><slot name="title"></slot></header><main><slot></slot></main><footer><slot name="footer"><span class="fallback">Fall</span></slot></footer>`,
  });

  const columns = shadow({
    css: `
      :host { display: flex; flex-direction: column; width: 200px; }
      slot[name="end"] { display: block; padding: 3px; }
      ::slotted(*) { display: block; min-width: 0; min-height: 0; }
    `,
    html: `<slot name="start"></slot><slot></slot><slot name="end"><p>End fallback</p></slot>`,
  });

  const outer = shadow({
    css: `
      :host { display: block; width: 280px; padding: 6px; }
      .inner { display: block; margin-left: 12px; }
    `,
    html: `<div class="inner"><slot name="forwarded" slot="item"></slot><span>Inner light</span></div>`,
    hosts: {
      ".inner": {
        css: `
          :host { display: flex; gap: 4px; }
          .frame { padding: 2px; border: 1px solid gray; }
        `,
        html: `<div class="frame"><slot name="item"></slot></div><slot></slot>`,
      },
    },
  });
</script>

<sn-row {@attach row}>
  <div class="grow">Grow</div>
  <div class="fixed">Fix</div>
  text
</sn-row>

<sn-card {@attach card}>
  <h3 slot="title">Title</h3>
  <p>Body text</p>
  <span slot="missing">Unassigned</span>
</sn-card>

<sn-card {@attach card}>
  <div slot="footer" class="footer">Own footer</div>
</sn-card>

<sn-columns {@attach columns}>
  <span slot="end">End</span>
  <span>Middle one</span>
  <span slot="start">Start</span>
  <span>Middle two</span>
</sn-columns>

<sn-outer {@attach outer}>
  <span slot="forwarded">Forwarded</span>
  <span slot="forwarded" class="second">Again</span>
  <span>Dropped</span>
</sn-outer>

<style>
  .grow {
    flex: 1;
    height: 20px;
  }

  .fixed {
    width: 40px;
    height: 40px;
  }

  h3 {
    margin: 0;
    font-size: 20px;
  }

  .footer {
    height: 18px;
  }

  .second {
    display: inline-block;
    width: 30px;
  }
</style>
