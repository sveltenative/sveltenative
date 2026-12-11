<script lang="ts">
  const marks = [
    ..."!\"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~¡«»¿×÷°±¬",
    ...[0x2019, 0x2014, 0x2013, 0xa0].map((code) => String.fromCodePoint(code)),
  ];
  const pairs: Array<string> = [];
  for (const mark of marks) {
    for (const next of ["a", "1", "(", "$"]) pairs.push(`a${mark}${next}a`);
    for (const last of ["a", "1", "-", "?", ")"]) pairs.push(`${last}${mark}a`);
  }
  pairs.push(
    "aa-1",
    "-1a",
    "a-$a",
    'a?"a',
    "a?'a",
    "a’s",
    "a’ b",
    "a. b",
    "a ) b",
    "a ( b",
  );
</script>

{#each pairs as pair, index (index)}
  <span>{pair}</span>
{/each}

<style>
  span {
    display: inline-block;
    width: min-content;
    font-size: 4px;
  }
</style>
