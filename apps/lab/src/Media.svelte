<script lang="ts">
  import Button from "#lib/components/ui/button.svelte";

  let video = $state<HTMLVideoElement>();
  let still = $state<HTMLCanvasElement>();
  let status = $state("Not loaded");
  let time = $state(0);
  let frames = $state(0);

  function grab(): void {
    if (video == null || still == null) return;
    still.getContext("2d")?.drawImage(video, 0, 0, still.width, still.height);
  }

  function watch(): void {
    video?.requestVideoFrameCallback((_now, metadata) => {
      frames = metadata.presentedFrames;
      watch();
    });
  }

  async function full(): Promise<void> {
    await video?.requestFullscreen();
  }
</script>

<section class="media flex flex-col gap-3 rounded-lg border border-border p-4">
  <h2 class="font-medium">Media</h2>
  <video
    bind:this={video}
    class="aspect-video w-full rounded-md bg-black object-contain"
    controls
    playsinline
    preload="metadata"
    poster="/media/poster.jpg"
    onloadedmetadata={() => {
      status = `Ready, ${video?.duration.toFixed(1)} s`;
      watch();
    }}
    onplay={() => (status = "Playing")}
    onpause={() => (status = "Paused")}
    onended={() => (status = "Ended")}
    ontimeupdate={() => (time = video?.currentTime ?? 0)}
  >
    <source src="/media/clip.mp4" type="video/mp4" />
    <source src="/media/clip.webm" type="video/webm" />
  </video>
  <p class="status text-sm text-muted-foreground">
    {status} at {time.toFixed(1)} s, {frames} frames
  </p>
  <div class="flex flex-wrap gap-2">
    <Button variant="outline" onclick={() => video?.play()}>Play</Button>
    <Button variant="outline" onclick={() => video?.pause()}>Pause</Button>
    <Button
      variant="outline"
      onclick={() => {
        if (video != null) video.currentTime = 2;
      }}>Seek to 2 s</Button
    >
    <Button variant="outline" onclick={full}>Full screen</Button>
    <Button variant="outline" onclick={grab}>Capture a frame</Button>
  </div>
  <canvas
    bind:this={still}
    class="still h-[90px] w-40 rounded-md border border-border"
    width="160"
    height="90"
  ></canvas>
  <audio class="w-full" controls src="/media/tone.mp3"></audio>
</section>
