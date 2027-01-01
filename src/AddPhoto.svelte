<script lang="ts">
  import { tick } from "svelte";

  let { token, siteUrl }: { token: string; siteUrl: string } = $props();

  const MAX_SIDE = 1600;
  const QUALITY = 0.85;
  const TIMEOUT_MS = 90_000;

  type Step = "choose" | "preview" | "sending" | "sent" | "error";
  /** What can fix an error: sending again, another photo, or only a new link. */
  type Fix = "send" | "photo" | "link";

  let step = $state<Step>("choose");
  let fix = $state<Fix>("send");
  let message = $state("");
  let photo = $state.raw<File | null>(null);
  let preview = $state("");
  let fromCamera = $state(true);

  let camera: HTMLInputElement;
  let library: HTMLInputElement;
  let heading: HTMLHeadingElement;

  // Runs when the preview changes and when the page closes.
  $effect(() => {
    const url = preview;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  });

  const title = $derived(
    step === "choose"
      ? "Add a photo"
      : step === "sent"
        ? "Photo sent"
        : step === "error"
          ? "The photo wasn't sent"
          : "Send this photo?",
  );

  async function go(next: Step) {
    step = next;
    // The button that was pressed may be gone, so move focus to what's new.
    await tick();
    heading?.focus();
  }

  function pick(event: Event & { currentTarget: HTMLInputElement }) {
    const input = event.currentTarget;
    const file = input.files?.[0];
    input.value = ""; // So the same photo can be picked again.
    if (!file || step === "sending") return;
    photo = file;
    preview = URL.createObjectURL(file);
    fromCamera = input === camera;
    void go("preview");
  }

  function another() {
    if (step === "sending") return;
    (fromCamera ? camera : library).click();
  }

  function fail(how: Fix, why: string) {
    fix = how;
    message = why;
    void go("error");
  }

  const cantOpen = () => fail("photo", "This browser can't open that photo. Try a JPEG or PNG.");

  /** Redraws the photo smaller. Only pixels survive, so location data is dropped. */
  async function shrink(file: File) {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    try {
      const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("No canvas");
      ctx.fillStyle = "#fff"; // JPEG has no transparency.
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      return await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/jpeg", QUALITY),
      );
    } finally {
      bitmap.close();
    }
  }

  /** The link works once, so it shouldn't stay in the address bar or history. */
  function forgetLink() {
    history.replaceState(history.state, "", location.pathname + location.search);
  }

  async function send() {
    if (step === "sending" || step === "sent" || !photo) return;
    step = "sending";

    let body: Blob;
    try {
      body = await shrink(photo);
    } catch {
      return cantOpen();
    }

    let status: number;
    let reply = "";
    try {
      const response = await fetch(`${siteUrl}/photo`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/jpeg" },
        body,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      const json: unknown = await response.json().catch(() => null);
      if (json && typeof json === "object" && "message" in json) reply = String(json.message);
    } catch {
      return fail("send", "Couldn't reach the server. Check your connection and try again.");
    }

    if (status === 200) {
      forgetLink();
      photo = null;
      preview = "";
      message = reply || "The 3D draft takes a minute or two.";
      return go("sent");
    }
    if (status === 401) {
      forgetLink();
      return fail("link", reply || "This link was already used or has expired. Ask for a new one.");
    }
    if (status === 413 || status === 415) {
      return fail("photo", reply || "That photo can't be used. Try another one.");
    }
    fail("send", reply || "Something went wrong. Try again.");
  }

  const button =
    "flex min-h-12 w-full cursor-pointer items-center justify-center rounded-md px-4 py-3 text-center text-base font-medium focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-ink";
  const primary = `${button} bg-teal text-paper`;
  const secondary = `${button} border border-ink-soft bg-paper text-ink`;
</script>

<main class="h-dvh overflow-y-auto bg-wall text-ink">
  <div class="mx-auto flex min-h-full max-w-md flex-col gap-5 px-5 py-8">
    <h1 bind:this={heading} tabindex="-1" class="text-2xl font-semibold text-balance outline-none">
      {title}
    </h1>

    {#if step === "error" || step === "sent"}
      <p role={step === "error" ? "alert" : "status"}>{message}</p>
    {/if}

    {#if step === "choose"}
      <p>Take a photo of one thing. An AI model uses it to make a 3D drawing.</p>
      <p class="text-ink-soft">
        The photo stays private. Location data is removed before it's sent.
      </p>
    {:else if step === "sent"}
      <p class="text-ink-soft">
        The item stays private until you publish it. This link is used up, so you can close this page.
      </p>
    {:else if preview && !(step === "error" && fix !== "send")}
      <img
        src={preview}
        alt="The one you picked"
        onerror={cantOpen}
        class="max-h-[55dvh] w-full rounded-md border border-line bg-paper object-contain"
      />
      <p class="text-ink-soft">This photo stays private.</p>
    {/if}

    <div class="flex flex-col gap-3">
      {#if step === "choose"}
        <button type="button" class={primary} onclick={() => camera.click()}>Take a photo</button>
        <button type="button" class={secondary} onclick={() => library.click()}>
          Choose from library
        </button>
      {:else if step === "preview" || step === "sending" || (step === "error" && fix === "send")}
        <button type="button" class={primary} aria-busy={step === "sending"} onclick={send}>
          <span aria-live="polite">
            {step === "sending" ? "Sending…" : step === "error" ? "Try again" : "Send photo"}
          </span>
        </button>
        {#if step !== "sending"}
          <button type="button" class={secondary} onclick={another}>
            {fromCamera ? "Take another" : "Choose another"}
          </button>
        {/if}
      {:else if step === "error" && fix === "photo"}
        <button type="button" class={primary} onclick={another}>
          {fromCamera ? "Take another" : "Choose another"}
        </button>
      {/if}
    </div>

    <input
      bind:this={camera}
      type="file"
      accept="image/*"
      capture="environment"
      aria-label="Take a photo"
      class="hidden"
      onchange={pick}
    />
    <input
      bind:this={library}
      type="file"
      accept="image/*"
      aria-label="Choose from library"
      class="hidden"
      onchange={pick}
    />
  </div>
</main>
