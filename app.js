(async () => {
  const byId = id => document.getElementById(id);
  const status = byId("status");

  function announce(message, error = false) {
    status.dataset.error = String(error);
    status.textContent = message;
  }

  async function loadCore() {
    if (location.protocol !== "file:") {
      return Promise.all([import("./core/synth.js"), import("./core/wav.js")]);
    }

    // The embedded copies avoid the browser's cross-origin checks on file imports.
    const moduleURL = source => URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
    const synthURL = moduleURL(byId("local-synth").textContent);
    const wavURL = moduleURL(byId("local-wav").textContent.replace("./synth.js", synthURL));
    try {
      return await Promise.all([import(synthURL), import(wavURL)]);
    } finally {
      URL.revokeObjectURL(synthURL);
      URL.revokeObjectURL(wavURL);
    }
  }

  try {
    const [
      { DEFAULT_SEED, MAX_STROKE_POINTS, SAMPLE_RATE, prepareStroke, synthesizeV2, variations },
      { encodeWav }
    ] = await loadCore();

    const presets = [
      {
        text: "zwoosh-THUD", hardness: 0.43, weight: 0.75, tail: 0.39,
        stroke: [
          { t: 0, y: 0.80 }, { t: 0.36, y: 0.72 }, { t: 0.69, y: 0.90 },
          { t: 0.80, y: 0.02 }, { t: 0.83, y: 0.15 }, { t: 0.88, y: 0.70 },
          { t: 1, y: 0.94 }
        ]
      },
      {
        text: "pew!", hardness: 0.65, weight: 0.18, tail: 0.18,
        stroke: [{ t: 0, y: 0.12 }, { t: 0.35, y: 0.31 }, { t: 1, y: 0.79 }]
      },
      { text: "clink", hardness: 0.86, weight: 0.3, tail: 0.27, stroke: [] }
    ];
    const form = byId("settings");
    const text = byId("sound-text");
    const hardness = byId("hardness");
    const weight = byId("weight");
    const tail = byId("tail");
    const duration = byId("duration");
    const timeInput = byId("point-time");
    const heightInput = byId("point-height");
    const pad = byId("waveform");
    const playButton = byId("play");
    const downloadButton = byId("download");
    const audioKey = byId("audio-key");
    const presetButtons = [...byId("presets").querySelectorAll("button")];
    const takeButtons = [...byId("variations").querySelectorAll("button")];
    const takeCanvases = takeButtons.map(button => button.querySelector("canvas"));
    const colors = getComputedStyle(document.documentElement);
    const ink = colors.getPropertyValue("--ink").trim();
    const muted = colors.getPropertyValue("--muted").trim();
    const accent = colors.getPropertyValue("--accent").trim();
    const rule = colors.getPropertyValue("--control-border").trim();
    let points = [];
    let pointerId = null;
    let base;
    let takes;
    let selected;
    let audioContext;
    let source;
    let request = 0;

    function settings() {
      return {
        text: text.value,
        stroke: points,
        hardness: hardness.valueAsNumber,
        weight: weight.valueAsNumber,
        tail: tail.valueAsNumber,
        durationMs: duration.value === "" ? undefined : duration.valueAsNumber,
        seed: DEFAULT_SEED
      };
    }

    function canvasArea(canvas) {
      const { width, height } = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      const pixelWidth = Math.max(1, Math.round(width * ratio));
      const pixelHeight = Math.max(1, Math.round(height * ratio));
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      const context = canvas.getContext("2d");
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);
      return { context, width, height };
    }

    function trace(context, samples, left, width, middle, scale, color) {
      const columns = Math.max(1, Math.floor(width));
      if (width <= 0) return;
      context.beginPath();
      context.strokeStyle = rule;
      context.lineWidth = 0.7;
      context.moveTo(left, middle);
      context.lineTo(left + width, middle);
      context.stroke();
      if (!samples) return;

      context.beginPath();
      for (let column = 0; column < columns; column++) {
        let low = 0;
        let high = 0;
        const start = Math.floor(column * samples.length / columns);
        const end = Math.ceil((column + 1) * samples.length / columns);
        for (let i = start; i < end; i++) {
          low = Math.min(low, samples[i]);
          high = Math.max(high, samples[i]);
        }
        const x = left + column + 0.5;
        context.moveTo(x, middle - high * scale);
        context.lineTo(x, middle - low * scale);
      }
      context.lineWidth = 1.15;
      context.strokeStyle = color;
      context.stroke();
    }

    function drawWave() {
      const { context, width, height } = canvasArea(pad);
      const edge = width < 450 ? 9 : 18;
      const top = 26;
      const bottom = 14;
      const span = width - 2 * edge;
      const x = t => edge + t * span;
      const y = value => top + value * (height - top - bottom);
      trace(context, selected?.samples, edge, span, y(0.63), (height - top - bottom) * 0.34, accent);

      const sorted = prepareStroke(points);
      if (sorted.length) {
        context.beginPath();
        context.strokeStyle = ink;
        context.lineWidth = 2;
        context.lineJoin = "round";
        context.moveTo(x(0), y(sorted[0].y));
        for (const point of sorted) context.lineTo(x(point.t), y(point.y));
        context.lineTo(x(1), y(sorted.at(-1).y));
        context.stroke();
      }
      for (const point of sorted.length <= 16 ? sorted : []) {
        context.beginPath();
        context.fillStyle = ink;
        context.arc(x(point.t), y(point.y), 2.6, 0, 2 * Math.PI);
        context.fill();
      }

      const letters = text.value.trim();
      if (letters.length > Math.floor(span / 19) || !/^[a-z !-]+$/i.test(letters)) return;
      const fontSize = width < 450 ? 13 : 20;
      context.font = "700 " + fontSize + "px system-ui";
      context.textAlign = "center";
      context.fillStyle = muted;
      for (let i = 0; i < letters.length; i++) {
        const time = (i + 0.5) / letters.length;
        const next = sorted.findIndex(point => point.t > time);
        let heightAt = sorted.at(-1)?.y ?? 0.44;
        if (next === 0) heightAt = sorted[0].y;
        if (next > 0) {
          const left = sorted[next - 1];
          const right = sorted[next];
          heightAt = left.y + (right.y - left.y) * (time - left.t) / (right.t - left.t);
        }
        const baseline = Math.max(top + fontSize + 1, y(heightAt) - 9);
        context.fillText(letters[i], x(time), baseline);
      }
    }

    function drawTakes() {
      for (const [index, canvas] of takeCanvases.entries()) {
        const { context, width, height } = canvasArea(canvas);
        trace(context, takes?.[index].samples, 0, width, height / 2, height * 0.65,
          selected === takes?.[index] ? accent : muted);
      }
    }

    function updateDials() {
      for (const input of [hardness, weight, tail]) {
        input.previousElementSibling.style.setProperty("--sweep", input.valueAsNumber * 270 + "deg");
        input.setAttribute("aria-valuetext", Math.round(input.valueAsNumber * 100) + "%");
      }
    }

    function updateStrokeLabel() {
      const count = prepareStroke(points).length;
      byId("stroke-count").textContent = count ? count + (count === 1 ? " stroke point" : " stroke points") : "No stroke";
    }

    function setPlaying(playing) {
      playButton.dataset.playing = String(playing);
      byId("play-label").textContent = playing ? "Stop" : "Play";
    }

    function stopAudio() {
      request++;
      if (source) {
        source.onended = null;
        source.stop();
        source.disconnect();
        source = undefined;
      }
      setPlaying(false);
    }

    function showResult(result, index) {
      selected = result;
      const length = Math.round(result.samples.length * 1000 / SAMPLE_RATE);
      const label = index === undefined ? "Original" : "Variation " + (index + 1);
      byId("wave-meta").textContent = label + " · " + length + " ms";
      audioKey.hidden = false;
      downloadButton.disabled = false;
      for (const [takeIndex, button] of takeButtons.entries()) {
        button.disabled = false;
        button.setAttribute("aria-pressed", String(index === takeIndex));
      }
      drawWave();
      drawTakes();
      return result.name + ", " + length + " milliseconds.";
    }

    function invalidate() {
      stopAudio();
      base = undefined;
      takes = undefined;
      selected = undefined;
      byId("wave-meta").textContent = "Ready to render";
      audioKey.hidden = true;
      for (const button of takeButtons) {
        button.disabled = true;
        button.setAttribute("aria-pressed", "false");
      }
      drawWave();
      drawTakes();
      announce("");
    }

    function setPreset(index) {
      const preset = presets[index];
      text.value = preset.text;
      hardness.value = preset.hardness;
      weight.value = preset.weight;
      tail.value = preset.tail;
      duration.value = "";
      points = preset.stroke.map(point => ({ ...point }));
      for (const [presetIndex, button] of presetButtons.entries()) {
        button.setAttribute("aria-pressed", String(index === presetIndex));
      }
      text.removeAttribute("aria-invalid");
      duration.removeAttribute("aria-invalid");
      updateDials();
      updateStrokeLabel();
      invalidate();
    }

    function fieldError(input, message) {
      input.setAttribute("aria-invalid", "true");
      input.focus();
      announce(message, true);
      return false;
    }

    function validSettings() {
      if (!/^(?=[a-z !-]*[a-z])[a-z !-]{1,48}$/i.test(text.value)) {
        return fieldError(text, "Enter 1–48 characters using A–Z, spaces, hyphens or !, with at least one letter.");
      }
      if (!duration.validity.valid) {
        byId("stroke-controls").open = true;
        return fieldError(duration, "Enter a whole duration from 120 to 2500 ms, or leave it blank.");
      }
      return true;
    }

    function render(index) {
      if (!base) {
        const config = settings();
        const name = config.text.trim();
        const original = { name, samples: synthesizeV2(config) };
        const alternatives = variations(config.text, config.stroke, takeButtons.length, DEFAULT_SEED, config)
          .map((take, i) => ({ name: name + " variation " + (i + 1), samples: synthesizeV2(take) }));
        base = original;
        takes = alternatives;
      }
      return index === undefined ? base : takes[index];
    }

    async function play(index) {
      if (!validSettings()) return;
      const stopping = index === undefined && playButton.dataset.playing === "true";
      stopAudio();
      if (stopping) {
        announce("Playback stopped.");
        return;
      }

      const current = request;
      let description;
      try {
        const result = render(index);
        description = showResult(result, index);
        announce("Waveform generated for " + description);
        const Audio = window.AudioContext || window.webkitAudioContext;
        audioContext ??= new Audio();
        if (index === undefined) setPlaying(true);
        if (audioContext.state !== "running") await audioContext.resume();
        if (current !== request) return;
        const buffer = audioContext.createBuffer(1, result.samples.length, SAMPLE_RATE);
        buffer.getChannelData(0).set(result.samples);
        const playing = audioContext.createBufferSource();
        playing.buffer = buffer;
        playing.connect(audioContext.destination);
        playing.onended = () => {
          playing.disconnect();
          if (source === playing) {
            source = undefined;
            setPlaying(false);
          }
        };
        playing.start();
        source = playing;
        announce("Playing " + description);
      } catch {
        if (current !== request) return;
        setPlaying(false);
        announce(description ? "Waveform ready. Audio playback is unavailable. Download WAV to save it."
          : "Could not generate the sound. Check the sound settings and try Play again.", true);
      }
    }

    function markEdited() {
      for (const button of presetButtons) button.setAttribute("aria-pressed", "false");
      invalidate();
    }

    function pointerPoint(event) {
      const rect = pad.getBoundingClientRect();
      const edge = rect.width < 450 ? 9 : 18;
      const fraction = value => Math.min(1, Math.max(0, value));
      if (points.length === MAX_STROKE_POINTS) points = points.filter((_, i) => i % 2 === 0);
      points.push({
        t: fraction((event.clientX - rect.left - edge) / (rect.width - 2 * edge)),
        y: fraction((event.clientY - rect.top - 26) / (rect.height - 40))
      });
    }

    pad.addEventListener("pointerdown", event => {
      if (pointerId !== null || event.button !== 0) return;
      pad.setPointerCapture(event.pointerId);
      pointerId = event.pointerId;
      points = [];
      pointerPoint(event);
      markEdited();
    });
    pad.addEventListener("pointermove", event => {
      if (event.pointerId !== pointerId) return;
      pointerPoint(event);
      drawWave();
    });
    function finishStroke(event) {
      if (event.pointerId !== pointerId) return;
      if (event.type === "pointerup") pointerPoint(event);
      pointerId = null;
      updateStrokeLabel();
      drawWave();
      announce("Stroke updated. Press Play to hear it.");
    }
    for (const event of ["pointerup", "pointercancel", "lostpointercapture"]) {
      pad.addEventListener(event, finishStroke);
    }

    const addPoint = byId("add-point");
    addPoint.addEventListener("click", () => {
      for (const field of [timeInput, heightInput]) {
        if (!field.validity.valid) {
          fieldError(field, "Enter a time and height from 0 to 1, in steps of 0.01.");
          return;
        }
        field.removeAttribute("aria-invalid");
      }
      const point = { t: timeInput.valueAsNumber, y: heightInput.valueAsNumber };
      const previous = prepareStroke(points).filter(item => item.t !== point.t);
      if (previous.length >= MAX_STROKE_POINTS) {
        announce("Clear the stroke or update an existing point.", true);
        return;
      }
      points = [...previous, point];
      markEdited();
      updateStrokeLabel();
      announce("Point set. " + byId("stroke-count").textContent + ".");
    });
    byId("clear-stroke").addEventListener("click", () => {
      points = [];
      markEdited();
      updateStrokeLabel();
      announce("Stroke cleared.");
    });
    for (const [index, button] of presetButtons.entries()) {
      button.addEventListener("click", () => {
        setPreset(index);
        announce(presets[index].text + " loaded. Press Play to hear it.");
      });
    }
    for (const [index, button] of takeButtons.entries()) {
      button.addEventListener("click", () => play(index));
    }
    for (const input of [text, hardness, weight, tail, duration]) {
      input.addEventListener("input", () => {
        input.removeAttribute("aria-invalid");
        updateDials();
        markEdited();
      });
    }
    for (const input of [timeInput, heightInput]) {
      input.addEventListener("input", () => input.removeAttribute("aria-invalid"));
      input.addEventListener("keydown", event => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        addPoint.click();
      });
    }
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (event.target === form) play();
    });
    downloadButton.addEventListener("click", () => {
      if (!validSettings()) return;
      try {
        const result = selected ?? render();
        if (!selected) showResult(result);
        const filename = result.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + ".wav";
        const url = URL.createObjectURL(new Blob([encodeWav(result.samples)], { type: "audio/wav" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = filename;
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        announce("Prepared " + filename + " for download.");
      } catch {
        announce("Could not prepare the WAV. Check the sound settings and try again.", true);
      }
    });

    setPreset(0);
    playButton.disabled = false;
    const resize = new ResizeObserver(() => {
      drawWave();
      drawTakes();
    });
    resize.observe(pad);
    resize.observe(takeCanvases[0]);
  } catch {
    announce("Type a Thud could not load its audio engine. Open the complete folder or try the hosted page.", true);
  }
})();
